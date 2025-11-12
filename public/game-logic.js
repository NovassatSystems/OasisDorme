import {
    db,
    doc,
    setDoc,
    updateDoc,
    runTransaction,
    onSnapshot,
    getDoc,
    arrayUnion,
    serverTimestamp,
    increment
} from './firebase-config.js';

export const MAX_PLAYERS = 15;
export const MIN_PLAYERS = 4;
const SESSION_KEY_PREFIX = 'oasisSession';
const SESSION_ID_KEY = 'oasisTabId';

function buildSessionKey(identifier, gameId) {
    if (!identifier && !gameId) {
        return SESSION_KEY_PREFIX;
    }
    if (!gameId) {
        return `${SESSION_KEY_PREFIX}:${identifier}`;
    }
    return `${SESSION_KEY_PREFIX}:${identifier}:${gameId}`;
}

function getTabIdentifier() {
    try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
            let identifier = window.sessionStorage.getItem(SESSION_ID_KEY);
            if (!identifier) {
                identifier = generatePlayerId();
                window.sessionStorage.setItem(SESSION_ID_KEY, identifier);
            }
            return identifier;
        }
    } catch (error) {
        console.warn('Não foi possível acessar sessionStorage:', error);
    }
    return generatePlayerId();
}

function getStoredSession(storage, key) {
    if (!storage || !key) {
        return null;
    }
    try {
        const raw = storage.getItem(key);
        if (!raw) {
            return null;
        }
        return JSON.parse(raw);
    } catch (error) {
        console.warn('Não foi possível ler sessão armazenada:', error);
        return null;
    }
}

const ROLE_FAITHFUL = 'faithful';
const ROLE_PAGAN = 'pagan';
const ROLE_GUARDIAN = 'guardian';
const ROLE_POPE = 'pope';
const ROLE_TOTUS = 'totusTuus';
const ROLE_AGNOSTIC = 'agnostic';

const PAGAN_TITLES = ['Comunistinha', 'Ateuzinho', 'Maçonzinho'];
const MAX_PAGANS = 3;

function getStorage() {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            return window.localStorage;
        }
    } catch (error) {
        console.warn('Storage indisponível:', error);
    }
    return null;
}

function generatePlayerId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `player_${crypto.randomUUID()}`;
    }
    return `player_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
}

function sanitizeName(name) {
    if (!name) return '';
    return name.replace(/\s+/g, ' ').trim().substring(0, 20);
}

function shuffle(array) {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

// Retorna um elemento aleatório do array informado.
function getRandomElement(array) {
    if (!array.length) return null;
    const index = Math.floor(Math.random() * array.length);
    return array[index];
}

// Retorna o alvo mais votado ou null em caso de empate/ausência.
function computeMajority(votes) {
    const tally = {};
    Object.values(votes || {}).forEach((target) => {
        if (!target) return;
        tally[target] = (tally[target] || 0) + 1;
    });

    const sorted = Object.entries(tally).sort(([, a], [, b]) => b - a);
    if (!sorted.length) {
        return null;
    }

    if (sorted.length > 1 && sorted[0][1] === sorted[1][1]) {
        return null;
    }

    return sorted[0][0];
}

// Cria estrutura padrão de mensagem para o log do jogo.
function createMessage(playerId, message) {
    return {
        playerId,
        message,
        timestamp: Date.now()
    };
}

// Verifica se alguma equipe atingiu condição de vitória.
function calculateWinner(players) {
    const alive = Object.values(players).filter((p) => p.alive);
    const paganCount = alive.filter((p) => p.role === ROLE_PAGAN).length;
    const faithfulCount = alive.length - paganCount;

    if (paganCount === 0) return 'faithfuls';
    if (paganCount >= faithfulCount) return 'pagans';
    return null;
}

// Reatribui títulos para pagãos e mantém/define falso papa conforme regras (apenas reassigna em reinício ou troca do agnóstico).
function assignPaganMetadata(players, currentFalsePopeId = null, allowAssignNewFalsePope = false) {
    const updated = { ...players };
    const paganIds = Object.keys(updated).filter((id) => updated[id].role === ROLE_PAGAN);
    const alivePaganIds = paganIds.filter((id) => updated[id].alive);

    paganIds.forEach((id, index) => {
        updated[id] = {
            ...updated[id],
            paganTitle: PAGAN_TITLES[index % PAGAN_TITLES.length],
            isFalsePope: false
        };
    });

    let falsePopeId = null;
    if (currentFalsePopeId && alivePaganIds.includes(currentFalsePopeId)) {
        falsePopeId = currentFalsePopeId;
    } else if (allowAssignNewFalsePope && alivePaganIds.length >= 2) {
        falsePopeId = alivePaganIds[0];
    }

    if (falsePopeId) {
        updated[falsePopeId] = {
            ...updated[falsePopeId],
            isFalsePope: true
        };
    }

    Object.keys(updated)
        .filter((id) => updated[id].role !== ROLE_PAGAN)
        .forEach((id) => {
            if (updated[id].paganTitle || updated[id].isFalsePope) {
                updated[id] = {
                    ...updated[id],
                    paganTitle: null,
                    isFalsePope: false
                };
            }
        });

    return { players: updated, falsePopeId };
}

// Seleciona aleatoriamente qual pagão importunará um fiel na noite.
function pickPaganHarasser(players) {
    const paganIds = Object.entries(players)
        .filter(([, player]) => player.role === ROLE_PAGAN && player.alive)
        .map(([id]) => id);
    if (paganIds.length <= 1) {
        return null;
    }
    return getRandomElement(paganIds);
}

// Cria a estrutura padrão de ações noturnas para uma rodada.
function buildNightActions(players) {
    return {
        paganVotes: {},
        paganTarget: null,
        harasserId: pickPaganHarasser(players),
        harassTarget: null,
        guardian: null,
        popeTargets: {},
        popeInsights: {},
        agnostic: null,
        paganChat: []
    };
}

// Retorna os jogadores vivos que atuam na noite (pagãos, anjo, papa e agnóstico).
function getNightActors(gameData = {}) {
    const players = gameData.players || {};
    const aliveEntries = Object.entries(players).filter(([, player]) => player.alive);

    return {
        pagans: aliveEntries.filter(([, player]) => player.role === ROLE_PAGAN),
        guardian: aliveEntries.find(([, player]) => player.role === ROLE_GUARDIAN) || null,
        pope: aliveEntries.find(([, player]) => player.role === ROLE_POPE) || null,
        agnostic: aliveEntries.find(([, player]) => player.role === ROLE_AGNOSTIC) || null
    };
}

// Sistema de verificação dinâmica de ações noturnas
// Cada verificador define uma ação noturna que precisa ser completada
const NIGHT_ACTION_VERIFIERS = [
    {
        id: 'paganVotes',
        priority: 1,
        required: true,
        check: (gameData) => {
            const nightActions = gameData.nightActions || {};
            const players = gameData.players || {};
            const alivePagans = Object.entries(players)
                .filter(([, player]) => player.alive && player.role === ROLE_PAGAN);
            
            if (alivePagans.length === 0) return { complete: true };
            
            const paganVotes = nightActions.paganVotes || {};
            const pagansStillVoting = alivePagans.filter(([id]) => !paganVotes[id]);
            
            if (pagansStillVoting.length > 0) {
                return {
                    complete: false,
                    description: 'Os pagãos precisam escolher uma vítima.',
                    activePlayerIds: pagansStillVoting.map(([id]) => id)
                };
            }
            return { complete: true };
        }
    },
    {
        id: 'paganConsensus',
        priority: 2,
        required: true,
        check: (gameData) => {
            const nightActions = gameData.nightActions || {};
            const players = gameData.players || {};
            const alivePagans = Object.entries(players)
                .filter(([, player]) => player.alive && player.role === ROLE_PAGAN);
            
            if (alivePagans.length === 0) return { complete: true };
            if (!nightActions.paganTarget) {
                return {
                    complete: false,
                    description: 'Os pagãos precisam chegar a um consenso sobre a vítima.',
                    activePlayerIds: alivePagans.map(([id]) => id)
                };
            }
            return { complete: true };
        }
    },
    {
        id: 'paganHarass',
        priority: 3,
        required: true,
        check: (gameData) => {
            const nightActions = gameData.nightActions || {};
            const players = gameData.players || {};
            const harasserId = nightActions.harasserId;
            
            if (!harasserId) return { complete: true };
            
            const harasser = players[harasserId];
            const harassTarget = nightActions.harassTarget;
            // null significa que foi pulado, então está completo
            if (harasser?.alive && harasser.role === ROLE_PAGAN && harassTarget === undefined) {
                return {
                    complete: false,
                    description: 'O pagão sorteado ainda não importunou um fiel.',
                    activePlayerIds: [harasserId]
                };
            }
            return { complete: true };
        }
    },
    {
        id: 'guardian',
        priority: 4,
        required: true,
        check: (gameData) => {
            const nightActions = gameData.nightActions || {};
            const players = gameData.players || {};
            const aliveEntries = Object.entries(players).filter(([, player]) => player.alive);
            const guardianEntry = aliveEntries.find(([, player]) => player.role === ROLE_GUARDIAN);
            
            if (!guardianEntry) return { complete: true };
            // null significa que foi pulado, então está completo
            if (nightActions.guardian === undefined) {
                return {
                    complete: false,
                    description: 'O Anjo da Guarda aguarda para proteger uma alma.',
                    activePlayerIds: [guardianEntry[0]]
                };
            }
            return { complete: true };
        }
    },
    {
        id: 'pope',
        priority: 5,
        required: true,
        check: (gameData) => {
            const nightActions = gameData.nightActions || {};
            const players = gameData.players || {};
            const aliveEntries = Object.entries(players).filter(([, player]) => player.alive);
            const popeEntry = aliveEntries.find(([, player]) => player.role === ROLE_POPE);
            
            if (!popeEntry) return { complete: true };
            
            const popeTargets = nightActions.popeTargets || {};
            const popeTarget = popeTargets[popeEntry[0]];
            // null significa que foi pulado, então está completo
            if (popeTarget === undefined) {
                return {
                    complete: false,
                    description: 'O Papa ainda não investigou ninguém nesta noite.',
                    activePlayerIds: [popeEntry[0]]
                };
            }
            return { complete: true };
        }
    },
    {
        id: 'agnostic',
        priority: 6,
        required: true,
        check: (gameData) => {
            const nightActions = gameData.nightActions || {};
            const players = gameData.players || {};
            const aliveEntries = Object.entries(players).filter(([, player]) => player.alive);
            const agnosticEntry = aliveEntries.find(([, player]) => player.role === ROLE_AGNOSTIC);
            
            if (!agnosticEntry) return { complete: true };
            if (!nightActions.agnostic) {
                return {
                    complete: false,
                    description: 'O Agnóstico precisa decidir se irá interferir.',
                    activePlayerIds: [agnosticEntry[0]]
                };
            }
            return { complete: true };
        }
    }
];

// Registra um novo verificador de ação noturna (para extensibilidade futura)
export function registerNightActionVerifier(verifier) {
    if (!verifier.id || !verifier.check || typeof verifier.check !== 'function') {
        console.warn('Verificador inválido:', verifier);
        return;
    }
    
    const existingIndex = NIGHT_ACTION_VERIFIERS.findIndex(v => v.id === verifier.id);
    if (existingIndex >= 0) {
        NIGHT_ACTION_VERIFIERS[existingIndex] = { ...NIGHT_ACTION_VERIFIERS[existingIndex], ...verifier };
    } else {
        NIGHT_ACTION_VERIFIERS.push(verifier);
        NIGHT_ACTION_VERIFIERS.sort((a, b) => (a.priority || 999) - (b.priority || 999));
    }
}

// Retorna se as ações noturnas obrigatórias já foram concluídas e mensagens pendentes.
export function getNightActionsStatus(gameData = {}) {
    const pendingDescriptions = [];
    const pendingActions = [];
    let allComplete = true;

    // Executa verificadores em ordem de prioridade
    for (const verifier of NIGHT_ACTION_VERIFIERS) {
        if (!verifier.required) continue;
        
        try {
            const result = verifier.check(gameData);
            if (!result.complete) {
                allComplete = false;
                if (result.description) {
                    pendingDescriptions.push(result.description);
                }
                pendingActions.push({
                    id: verifier.id,
                    description: result.description || `Ação ${verifier.id} pendente`,
                    activePlayerIds: result.activePlayerIds || []
                });
            }
        } catch (error) {
            console.error(`Erro ao verificar ação ${verifier.id}:`, error);
        }
    }

    return {
        complete: allComplete,
        pending: !allComplete,
        descriptions: pendingDescriptions,
        pendingActions: pendingActions
    };
}

// Retorna informações sobre qual jogador deve agir agora (para temporizador)
export function getCurrentActivePlayer(gameData = {}, playerId) {
    const status = getNightActionsStatus(gameData);
    if (status.complete) {
        return null;
    }
    
    // Encontra a primeira ação pendente que inclui o jogador atual
    for (const action of status.pendingActions) {
        if (action.activePlayerIds.includes(playerId)) {
            return {
                actionId: action.id,
                description: action.description,
                isActive: true
            };
        }
    }
    
    return {
        actionId: null,
        description: null,
        isActive: false
    };
}

function updateInvestigations(stateInvestigations, popeInsights, currentPopeIds = []) {
    const allowed = new Set(currentPopeIds || []);
    const next = {};

    Object.entries(stateInvestigations || {}).forEach(([targetId, entry]) => {
        if (!allowed.size || allowed.has(entry.popeId)) {
            next[targetId] = entry;
        }
    });

    Object.entries(popeInsights || {}).forEach(([popeId, insight]) => {
        if (!insight || !insight.target) {
            return;
        }
        if (allowed.size && !allowed.has(popeId)) {
            return;
        }
        next[insight.target] = {
            role: insight.role,
            timestamp: Date.now(),
            popeId
        };
    });

    return next;
}

// Gerencia interações do jogador com a partida (criação, ações, sessões e listeners).
export class GameManager {
    // Inicializa variáveis de controle de sala, jogador e listener ativo.
    constructor() {
        this.gameId = null;
        this.playerId = null;
        this.unsubscribe = null;
        this.currentSessionKey = null;
        this.tabIdentifier = getTabIdentifier();
    }

    // Gera um código numérico de seis dígitos para a sala.
    generateRoomCode() {
        return String(Math.floor(100000 + Math.random() * 900000));
    }

    // Cria uma nova sala no Firestore e registra o jogador como host.
    async createRoom(playerName) {
        const name = sanitizeName(playerName);
        if (!name) {
            throw new Error('Nome inválido.');
        }

        this.playerId = generatePlayerId();

        let created = false;
        while (!created) {
            const candidateId = this.generateRoomCode();
            const gameRef = doc(db, 'games', candidateId);
            const existing = await getDoc(gameRef);

            if (existing.exists()) {
                continue;
            }

            const gameData = {
                phase: 'waiting',
                players: {
                    [this.playerId]: {
                        name,
                        role: null,
                        alive: true,
                        isHost: true
                    }
                },
                votes: {},
                nightActions: buildNightActions({
                    [this.playerId]: {
                        role: null,
                        alive: true
                    }
                }),
                messages: [],
                gameState: {
                    round: 0,
                    lastEliminated: null,
                    lastProtected: null,
                    lastInvestigation: null,
                    lastConversion: null,
                    lastHarass: null,
                    agnosticRedirectUsed: false,
                    popeInvestigations: {},
                    popeDeclarations: {},
                    winner: null
                },
                settings: {
                    maxPlayers: MAX_PLAYERS,
                    minPlayers: MIN_PLAYERS
                },
                createdAt: serverTimestamp()
            };

            await setDoc(gameRef, gameData);
            this.gameId = candidateId;
            created = true;
        }

        this.saveSession();
        return this.gameId;
    }

    // Tenta ingressar em uma sala existente garantindo limites e nome único.
    async joinRoom(gameId, playerName) {
        const name = sanitizeName(playerName);
        if (!name) {
            throw new Error('Nome inválido.');
        }

        const storage = getStorage();
        const sessionKey = buildSessionKey(this.tabIdentifier, gameId);
        const existingSession = getStoredSession(storage, sessionKey);

        const playerId = existingSession?.playerId || generatePlayerId();
        this.currentSessionKey = sessionKey;

        const gameRef = doc(db, 'games', gameId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            if (data.phase !== 'waiting') {
                throw new Error('O jogo já foi iniciado.');
            }

            const players = data.players || {};
            if (Object.keys(players).length >= MAX_PLAYERS) {
                throw new Error('Sala cheia (máximo 15 jogadores).');
            }

            const nameExists = Object.values(players).some(
                (player) => player.name.toLowerCase() === name.toLowerCase()
            );

            if (nameExists) {
                throw new Error('Já existe um jogador com esse nome na sala.');
            }

            transaction.update(gameRef, {
                [`players.${playerId}`]: {
                    name,
                    role: null,
                    alive: true,
                    isHost: false
                }
            });
        });

        this.gameId = gameId;
        this.playerId = playerId;
        this.saveSession();
    }

    // Remove o jogador da sala, transfere host e limpa sessão local.
    async leaveRoom() {
        if (!this.gameId || !this.playerId) {
            return;
        }

        const gameRef = doc(db, 'games', this.gameId);
        const leavingPlayerId = this.playerId;

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                return;
            }

            const data = snapshot.data();
            const players = { ...(data.players || {}) };

            if (!players[leavingPlayerId]) {
                return;
            }

            const wasHost = players[leavingPlayerId].isHost;
            delete players[leavingPlayerId];

            const remainingIds = Object.keys(players);
            if (!remainingIds.length) {
                transaction.delete(gameRef);
                return;
            }

            if (wasHost) {
                const newHostId = remainingIds[0];
                players[newHostId] = {
                    ...players[newHostId],
                    isHost: true
                };
            }

            transaction.update(gameRef, {
                players
            });
        });

        this.stopListening();
        this.clearSession();
        this.gameId = null;
        this.playerId = null;
    }

    // Distribui papéis e inicia a primeira noite do jogo.
    async startGame() {
        if (!this.gameId || !this.playerId) {
            throw new Error('Sala não encontrada.');
        }

        const gameRef = doc(db, 'games', this.gameId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            const players = data.players || {};
            const player = players[this.playerId];
            if (!player?.isHost) {
                throw new Error('Apenas o host pode iniciar o jogo.');
            }

            if (data.phase !== 'waiting') {
                throw new Error('O jogo já foi iniciado.');
            }

            const playerIds = Object.keys(players);
            if (playerIds.length < MIN_PLAYERS) {
                throw new Error('São necessários ao menos 4 jogadores.');
            }

            const roles = this.generateRoles(playerIds.length);
            const updatedPlayers = { ...players };

            playerIds.forEach((id, index) => {
                const role = roles[index];
                updatedPlayers[id] = {
                    ...updatedPlayers[id],
                    role,
                    alive: true,
                    paganTitle: null,
                    isFalsePope: false
                };
            });

            const { players: normalizedPlayers, falsePopeId } = assignPaganMetadata(updatedPlayers, null, true);

            transaction.update(gameRef, {
                players: normalizedPlayers,
                phase: 'night',
                votes: {},
                nightActions: buildNightActions(normalizedPlayers),
                'gameState.round': 1,
                'gameState.lastEliminated': null,
                'gameState.lastProtected': null,
                'gameState.lastInvestigation': null,
                'gameState.lastConversion': null,
                'gameState.lastHarass': null,
                'gameState.agnosticRedirectUsed': false,
                'gameState.popeInvestigations': {},
                'gameState.popeDeclarations': {},
                'gameState.falsePopeId': falsePopeId,
                'gameState.winner': null
            });
        });
    }

    // Determina a composição de papéis conforme o número de jogadores.
    generateRoles(totalPlayers) {
        const roles = [];
        let paganCount = 1;
        if (totalPlayers >= 8) paganCount = 2;
        if (totalPlayers >= 12) paganCount = 3;
        paganCount = Math.min(paganCount, MAX_PAGANS);
        paganCount = Math.min(paganCount, totalPlayers - 1);

        for (let i = 0; i < paganCount; i++) {
            roles.push(ROLE_PAGAN);
        }

        if (totalPlayers >= 4) {
            roles.push(ROLE_GUARDIAN);
        }

        if (totalPlayers >= 5) {
            roles.push(ROLE_POPE);
        }

        if (totalPlayers >= 5) {
            roles.push(ROLE_TOTUS);
        }

        if (totalPlayers >= 6) {
            roles.push(ROLE_AGNOSTIC);
        }

        while (roles.length < totalPlayers) {
            roles.push(ROLE_FAITHFUL);
        }

        return shuffle(roles);
    }

    // Registra o voto diurno do jogador para ser contado ao final da fase.
    async vote(targetPlayerId) {
        if (!this.gameId || !this.playerId) {
            throw new Error('Jogador não está em uma sala.');
        }

        const gameRef = doc(db, 'games', this.gameId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            if (data.phase !== 'day') {
                throw new Error('Votação disponível apenas durante o dia.');
            }

            const players = data.players || {};
            const voter = players[this.playerId];
            if (!voter?.alive) {
                throw new Error('Jogadores eliminados não podem votar.');
            }

            const target = players[targetPlayerId];
            if (!target?.alive) {
                throw new Error('Escolha um jogador vivo para votar.');
            }

            transaction.update(gameRef, {
                [`votes.${this.playerId}`]: targetPlayerId
            });
        });
    }

    // Pula uma ação noturna automaticamente (usado pelo temporizador)
    async skipNightAction(actionId) {
        if (!this.gameId || !this.playerId) {
            throw new Error('Jogador não está em uma sala.');
        }

        const gameRef = doc(db, 'games', this.gameId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            if (data.phase !== 'night') {
                return; // Não está mais na noite, ignora
            }

            const players = data.players || {};
            const actor = players[this.playerId];
            if (!actor?.alive) {
                return; // Jogador morto, ignora
            }

            const nightActions = data.nightActions || {};
            const updates = {};

            // Apenas ações que podem ser puladas automaticamente
            switch (actionId) {
                case 'guardian':
                    if (actor.role === ROLE_GUARDIAN && !nightActions.guardian) {
                        // Pula proteção (não protege ninguém)
                        updates['nightActions.guardian'] = null; // Marca como pulado
                    }
                    break;
                case 'pope':
                    if (actor.role === ROLE_POPE) {
                        const popeTargets = { ...(nightActions.popeTargets || {}) };
                        if (!popeTargets[this.playerId]) {
                            // Pula investigação (não investiga ninguém)
                            popeTargets[this.playerId] = null; // Marca como pulado
                            updates['nightActions.popeTargets'] = popeTargets;
                        }
                    }
                    break;
                case 'agnostic':
                    if (actor.role === ROLE_AGNOSTIC && !nightActions.agnostic) {
                        // Pula ação do agnóstico (escolhe skip)
                        updates['nightActions.agnostic'] = { mode: 'skip' };
                    }
                    break;
                case 'paganHarass':
                    if (actor.role === ROLE_PAGAN && nightActions.harasserId === this.playerId && !nightActions.harassTarget) {
                        // Pula importunação (não importuna ninguém)
                        updates['nightActions.harassTarget'] = null; // Marca como pulado
                    }
                    break;
                // paganVotes e paganConsensus não podem ser pulados (precisam de consenso)
                default:
                    return; // Ação não pode ser pulada
            }

            if (Object.keys(updates).length > 0) {
                transaction.update(gameRef, updates);
            }
        });
    }

    // Trata ações individuais executadas durante a noite (pagãos, anjo, papa, agnóstico).
    async nightAction(action, target = null) {
        if (!this.gameId || !this.playerId) {
            throw new Error('Jogador não está em uma sala.');
        }

        const gameRef = doc(db, 'games', this.gameId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            if (data.phase !== 'night') {
                throw new Error('Ações noturnas só podem ocorrer à noite.');
            }

            const players = data.players || {};
            const actor = players[this.playerId];
            if (!actor?.alive) {
                throw new Error('Jogadores eliminados não podem agir.');
            }

            const nightActions = data.nightActions || {};
            const updates = {};

            switch (action) {
                case 'pagan': {
                    if (actor.role !== ROLE_PAGAN) {
                        throw new Error('Somente pagãos podem escolher a vítima.');
                    }
                    if (!players[target]?.alive) {
                        throw new Error('Escolha um fiel válido.');
                    }
                    const paganVotes = { ...(nightActions.paganVotes || {}) };
                    paganVotes[this.playerId] = target;

                    const alivePaganIds = Object.entries(players)
                        .filter(([, player]) => player.alive && player.role === ROLE_PAGAN)
                        .map(([id]) => id);

                    let consensusTarget = null;
                    if (alivePaganIds.length) {
                        const firstVote = paganVotes[alivePaganIds[0]];
                        if (firstVote) {
                            const allAgree = alivePaganIds.every((id) => paganVotes[id] === firstVote);
                            const allVoted = alivePaganIds.every((id) => Boolean(paganVotes[id]));
                            if (allAgree && allVoted) {
                                consensusTarget = firstVote;
                            }
                        }
                    }

                    updates['nightActions.paganVotes'] = paganVotes;
                    updates['nightActions.paganTarget'] = consensusTarget;
                    if (!consensusTarget) {
                        updates['nightActions.harassTarget'] = null;
                    }
                    break;
                }
                case 'guardian': {
                    if (actor.role !== ROLE_GUARDIAN) {
                        throw new Error('Somente o Anjo da Guarda pode proteger.');
                    }
                    if (!nightActions.paganTarget) {
                        throw new Error('Aguarde os pagãos escolherem a vítima antes de proteger.');
                    }
                    const harasserId = nightActions.harasserId;
                    if (harasserId && players[harasserId]?.alive && !nightActions.harassTarget) {
                        throw new Error('Aguarde o pagão sorteado importunar um fiel.');
                    }
                    if (!players[target]?.alive && target !== this.playerId) {
                        throw new Error('Escolha um jogador vivo para proteger.');
                    }
                    updates['nightActions.guardian'] = target;
                    break;
                }
                case 'pope': {
                    if (actor.role !== ROLE_POPE) {
                        throw new Error('Somente o Papa pode investigar.');
                    }
                    // Verifica se guardian foi concluído ou pulado (null)
                    if (nightActions.guardian === undefined) {
                        throw new Error('Aguarde o Anjo da Guarda concluir a proteção.');
                    }
                    if (!players[target]?.alive) {
                        throw new Error('Escolha um jogador vivo para investigar.');
                    }
                    const popeTargets = { ...(nightActions.popeTargets || {}) };
                    popeTargets[this.playerId] = target;
                    updates['nightActions.popeTargets'] = popeTargets;
                    break;
                }
                case 'paganHarass': {
                    if (actor.role !== ROLE_PAGAN) {
                        throw new Error('Somente pagãos podem importunar.');
                    }
                    if (nightActions.harasserId !== this.playerId) {
                        throw new Error('Apenas o pagão sorteado pode importunar um fiel nesta noite.');
                    }
                    if (!nightActions.paganTarget) {
                        throw new Error('Aguarde a votação dos pagãos antes de importunar.');
                    }
                    if (!players[target]?.alive) {
                        throw new Error('Escolha um jogador vivo para importunar.');
                    }
                    if (players[target]?.role === ROLE_PAGAN) {
                        throw new Error('Escolha apenas fiéis para importunar.');
                    }
                    updates['nightActions.harassTarget'] = target;
                    break;
                }
                case 'agnosticRedirect': {
                    if (actor.role !== ROLE_AGNOSTIC) {
                        throw new Error('Somente o Agnóstico pode intervir.');
                    }
                    if (data.gameState?.agnosticRedirectUsed) {
                        throw new Error('O Agnóstico já utilizou seu poder nesta partida.');
                    }
                    if (nightActions.agnostic) {
                        throw new Error('Você já agiu nesta noite.');
                    }
                    if (!nightActions.paganTarget) {
                        throw new Error('Aguarde os pagãos decidirem a vítima antes de intervir.');
                    }
                    // Verifica se guardian foi concluído ou pulado (null)
                    if (nightActions.guardian === undefined) {
                        throw new Error('Aguarde o Anjo da Guarda concluir a proteção.');
                    }
                    const popeEntry = getNightActors(data).pope;
                    const popeTargets = nightActions.popeTargets || {};
                    // Verifica se pope foi concluído ou pulado (null)
                    if (popeEntry && popeTargets[popeEntry[0]] === undefined) {
                        throw new Error('Aguarde o Papa concluir a investigação.');
                    }
                    if (!players[target]?.alive) {
                        throw new Error('Selecione um jogador vivo para direcionar a eliminação.');
                    }
                    updates['nightActions.agnostic'] = {
                        mode: 'redirect',
                        target
                    };
                    break;
                }
                case 'agnosticSwap': {
                    if (actor.role !== ROLE_AGNOSTIC) {
                        throw new Error('Somente o Agnóstico pode intervir.');
                    }
                    if (nightActions.agnostic) {
                        throw new Error('Você já agiu nesta noite.');
                    }
                    // Verifica se guardian foi concluído ou pulado (null)
                    if (nightActions.guardian === undefined) {
                        throw new Error('Aguarde o Anjo da Guarda concluir a proteção.');
                    }
                    const popeEntry = getNightActors(data).pope;
                    const popeTargets = nightActions.popeTargets || {};
                    // Verifica se pope foi concluído ou pulado (null)
                    if (popeEntry && popeTargets[popeEntry[0]] === undefined) {
                        throw new Error('Aguarde o Papa concluir a investigação.');
                    }
                    const payload = target || {};
                    const { first, second } = payload;
                    if (!first || !second || first === second) {
                        throw new Error('Selecione dois jogadores distintos para trocar as cartas.');
                    }
                    if (!players[first] || !players[second]) {
                        throw new Error('Jogadores inválidos para troca.');
                    }
                    updates['nightActions.agnostic'] = {
                        mode: 'swap',
                        first,
                        second
                    };
                    break;
                }
                case 'agnosticSkip': {
                    if (actor.role !== ROLE_AGNOSTIC) {
                        throw new Error('Somente o Agnóstico pode intervir.');
                    }
                    if (nightActions.agnostic) {
                        throw new Error('Você já agiu nesta noite.');
                    }
                    // Verifica se guardian foi concluído ou pulado (null)
                    if (nightActions.guardian === undefined) {
                        throw new Error('Aguarde o Anjo da Guarda concluir a proteção.');
                    }
                    const popeEntry = getNightActors(data).pope;
                    const popeTargets = nightActions.popeTargets || {};
                    // Verifica se pope foi concluído ou pulado (null)
                    if (popeEntry && popeTargets[popeEntry[0]] === undefined) {
                        throw new Error('Aguarde o Papa concluir a investigação.');
                    }
                    updates['nightActions.agnostic'] = {
                        mode: 'skip'
                    };
                    break;
                }
                default:
                    throw new Error('Ação inválida.');
            }

            transaction.update(gameRef, updates);
        });
    }

    // Consolida o fim da noite aplicando conversões, proteções e eliminações.
    async resolveNight() {
        if (!this.gameId || !this.playerId) {
            throw new Error('Jogador não está em uma sala.');
        }

        const gameRef = doc(db, 'games', this.gameId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            const players = data.players || {};
            const actor = players[this.playerId];
            if (!actor?.isHost) {
                throw new Error('Apenas o host pode avançar a fase.');
            }

            if (data.phase !== 'night') {
                throw new Error('A fase atual não é noite.');
            }

            const nightStatus = getNightActionsStatus(data);
            if (!nightStatus.complete) {
                throw new Error(nightStatus.descriptions.join(' • '));
            }

            const nightActions = data.nightActions || {};
            const paganVotes = nightActions.paganVotes || {};
            let plannedTarget = nightActions.paganTarget || null;
            const guardianTarget = nightActions.guardian;
            const popeTargets = nightActions.popeTargets || {};
            const agnosticAction = nightActions.agnostic;

            const updatedPlayers = { ...players };
            let eliminated = null;
            let savedByGuardian = null;
            let investigationResult = null;
            let agnosticResult = null;

            // Papa investigações (ignora null = ações puladas)
            const popeInsights = {};
            Object.entries(popeTargets).forEach(([popeId, targetId]) => {
                if (targetId === null) return; // Ação pulada, ignora
                const targetPlayer = players[targetId];
                if (targetPlayer) {
                    popeInsights[popeId] = {
                        target: targetId,
                        role: targetPlayer.role
                    };
                    investigationResult = {
                        popeId,
                        target: targetId,
                        role: targetPlayer.role
                    };
                }
            });

            // Ação do Agnóstico
            const agnosticRedirectAlreadyUsed = data.gameState?.agnosticRedirectUsed || false;
            let agnosticRedirectUsedNow = false;
            if (!agnosticRedirectAlreadyUsed && agnosticAction?.mode === 'redirect' && agnosticAction.target) {
                plannedTarget = agnosticAction.target;
                agnosticRedirectUsedNow = true;
                agnosticResult = {
                    mode: 'redirect',
                    target: agnosticAction.target
                };
            }

            if (agnosticAction?.mode === 'swap' && agnosticAction.first && agnosticAction.second) {
                const firstPlayer = updatedPlayers[agnosticAction.first];
                const secondPlayer = updatedPlayers[agnosticAction.second];
                if (firstPlayer && secondPlayer) {
                    const firstSnapshot = { ...firstPlayer };
                    const secondSnapshot = { ...secondPlayer };
                    updatedPlayers[agnosticAction.first] = {
                        ...firstPlayer,
                        role: secondSnapshot.role,
                        paganTitle: secondSnapshot.role === ROLE_PAGAN ? secondSnapshot.paganTitle : null,
                        isFalsePope: false
                    };
                    updatedPlayers[agnosticAction.second] = {
                        ...secondPlayer,
                        role: firstSnapshot.role,
                        paganTitle: firstSnapshot.role === ROLE_PAGAN ? firstSnapshot.paganTitle : null,
                        isFalsePope: false
                    };
                    agnosticResult = {
                        mode: 'swap',
                        first: agnosticAction.first,
                        second: agnosticAction.second
                    };
                }
            }

            // Totus Tuus nunca é eliminado pelo ataque coletivo.
            if (plannedTarget && updatedPlayers[plannedTarget]?.role === ROLE_TOTUS) {
                plannedTarget = null;
            }

            // Proteção do Anjo da Guarda.
            // Ignora proteção se foi pulada (null)
            if (plannedTarget && guardianTarget && guardianTarget !== null && guardianTarget === plannedTarget) {
                savedByGuardian = plannedTarget;
                plannedTarget = null;
            }

            // Conversão do pagão que importuna o Totus Tuus.
            let conversionByHarasser = null;
            const harasserId = nightActions.harasserId;
            const harassTarget = nightActions.harassTarget;
            // Ignora se foi pulado (null)
            if (harasserId && harassTarget && harassTarget !== null) {
                const harasserPlayer = updatedPlayers[harasserId];
                if (harasserPlayer?.alive && harasserPlayer.role === ROLE_PAGAN) {
                    const targetPlayer = updatedPlayers[harassTarget];
                    if (targetPlayer?.role === ROLE_TOTUS) {
                        updatedPlayers[harasserId] = {
                            ...harasserPlayer,
                            role: ROLE_FAITHFUL,
                            paganTitle: null,
                            isFalsePope: false
                        };
                        conversionByHarasser = {
                            paganId: harasserId,
                            newRole: ROLE_FAITHFUL
                        };
                    }
                }
            }

            if (plannedTarget && updatedPlayers[plannedTarget]?.alive) {
                updatedPlayers[plannedTarget] = {
                    ...updatedPlayers[plannedTarget],
                    alive: false
                };
                eliminated = plannedTarget;
            }

            const { players: normalizedPlayers, falsePopeId: updatedFalsePopeId } = assignPaganMetadata(
                updatedPlayers,
                data.gameState?.falsePopeId || null,
                agnosticAction?.mode === 'swap'
            );

            const currentPopeIds = Object.entries(normalizedPlayers)
                .filter(([, player]) => player.alive && player.role === ROLE_POPE)
                .map(([id]) => id);

            const updatedInvestigations = updateInvestigations(data.gameState?.popeInvestigations, popeInsights, currentPopeIds);

            const winner = calculateWinner(normalizedPlayers);

            const updates = {
                players: normalizedPlayers,
                phase: winner ? 'ended' : 'day',
                votes: {},
                nightActions: buildNightActions(normalizedPlayers),
                'gameState.lastEliminated': eliminated,
                'gameState.lastProtected': savedByGuardian,
                'gameState.lastInvestigation': investigationResult,
                'gameState.lastConversion': conversionByHarasser,
                'gameState.agnosticLastAction': agnosticResult,
                'gameState.lastHarass': harasserId && harassTarget ? { harasserId, target: harassTarget } : null,
                'gameState.agnosticRedirectUsed': agnosticRedirectAlreadyUsed || agnosticRedirectUsedNow,
                'gameState.popeInvestigations': updatedInvestigations,
                'gameState.falsePopeId': updatedFalsePopeId,
                'gameState.winner': winner
            };

            transaction.update(gameRef, updates);

            const messagesToAdd = [];
            if (conversionByHarasser) {
                const convertedName = players[conversionByHarasser.paganId]?.name || 'Um pagão';
                messagesToAdd.push(createMessage('system', `${convertedName} tentou perder o Totus Tuus e foi convertido!`));
            }

            if (savedByGuardian) {
                messagesToAdd.push(createMessage('system', 'O Anjo da Guarda agiu durante a noite, impedindo uma perda.'));
            }

            if (agnosticResult) {
                if (agnosticResult.mode === 'redirect') {
                    const redirectedName = players[agnosticResult.target]?.name || 'um alvo misterioso';
                    messagesToAdd.push(createMessage('system', `O Agnóstico mudou o destino da noite, apontando para ${redirectedName}.`));
                } else if (agnosticResult.mode === 'swap') {
                    const firstName = players[agnosticResult.first]?.name || 'um jogador';
                    const secondName = players[agnosticResult.second]?.name || 'outro jogador';
                    messagesToAdd.push(createMessage('system', `O Agnóstico confundiu o oásis trocando os papéis entre ${firstName} e ${secondName}.`));
                }
            }

            if (eliminated) {
                const eliminatedName = players[eliminated]?.name || 'Um jogador';
                messagesToAdd.push(createMessage('system', `${eliminatedName} teve a alma perdida durante a noite.`));
            } else if (!conversionByHarasser) {
                messagesToAdd.push(createMessage('system', 'A noite passou sem que nenhuma alma fosse levada.'));
            }

            if (messagesToAdd.length) {
                transaction.update(gameRef, {
                    messages: arrayUnion(...messagesToAdd)
                });
            }
        });
    }

    // Fecha a fase diurna aplicando a votação e verificando condições de vitória.
    async resolveDay() {
        if (!this.gameId || !this.playerId) {
            throw new Error('Jogador não está em uma sala.');
        }

        const gameRef = doc(db, 'games', this.gameId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            const players = data.players || {};
            const actor = players[this.playerId];
            if (!actor?.isHost) {
                throw new Error('Apenas o host pode avançar a fase.');
            }

            if (data.phase !== 'day') {
                throw new Error('A fase atual não é dia.');
            }

            const votes = data.votes || {};
            const majorityTarget = computeMajority(votes);

            const updatedPlayers = { ...players };
            let eliminated = null;

            if (majorityTarget && players[majorityTarget]?.alive) {
                updatedPlayers[majorityTarget] = {
                    ...updatedPlayers[majorityTarget],
                    alive: false
                };
                eliminated = majorityTarget;
            }

            const { players: normalizedPlayers, falsePopeId: updatedFalsePopeId } = assignPaganMetadata(
                updatedPlayers,
                data.gameState?.falsePopeId || null,
                false
            );

            const currentPopeIds = Object.entries(normalizedPlayers)
                .filter(([, player]) => player.alive && player.role === ROLE_POPE)
                .map(([id]) => id);

            const updatedInvestigations = updateInvestigations(data.gameState?.popeInvestigations, data.nightActions?.popeInsights, currentPopeIds);

            const winner = calculateWinner(normalizedPlayers);

            const updates = {
                players: normalizedPlayers,
                phase: winner ? 'ended' : 'night',
                votes: {},
                nightActions: buildNightActions(normalizedPlayers),
                'gameState.round': winner ? data.gameState.round : increment(1),
                'gameState.lastEliminated': eliminated,
                'gameState.lastProtected': null,
                'gameState.lastInvestigation': null,
                'gameState.lastConversion': null,
                'gameState.agnosticLastAction': null,
                'gameState.lastHarass': null,
                'gameState.agnosticRedirectUsed': data.gameState?.agnosticRedirectUsed || false,
                'gameState.popeInvestigations': updatedInvestigations,
                'gameState.falsePopeId': updatedFalsePopeId,
                'gameState.winner': winner
            };

            if (!winner) {
                // Nova noite iniciará
            }

            transaction.update(gameRef, updates);

            if (eliminated) {
                const eliminatedName = players[eliminated]?.name || 'Um jogador';
                transaction.update(gameRef, {
                    messages: arrayUnion(createMessage('system', `${eliminatedName} foi expulso pelo Oásis ao amanhecer.`))
                });
            } else {
                transaction.update(gameRef, {
                    messages: arrayUnion(createMessage('system', 'A votação terminou sem expulsões.'))
                });
            }

            if (winner) {
                transaction.update(gameRef, {
                    messages: arrayUnion(
                        createMessage(
                            'system',
                            winner === 'pagans' ? 'Os pagãos dominaram o Oásis!' : 'Os fiéis venceram e trouxeram paz ao Oásis!'
                        )
                    )
                });
            }
        });
    }

    // Reinicia a partida mantendo jogadores conectados e redistribuindo papéis.
    async restartGame() {
        if (!this.gameId || !this.playerId) {
            throw new Error('Jogador não está em uma sala.');
        }

        const gameRef = doc(db, 'games', this.gameId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            const players = data.players || {};
            const actor = players[this.playerId];

            if (!actor?.isHost) {
                throw new Error('Apenas o host pode reiniciar a partida.');
            }

            if (data.phase !== 'ended') {
                throw new Error('A partida atual ainda não terminou.');
            }

            const playerIds = Object.keys(players);
            if (playerIds.length < MIN_PLAYERS) {
                throw new Error('São necessários ao menos 4 jogadores para uma nova partida.');
            }

            const roles = this.generateRoles(playerIds.length);
            const updatedPlayers = { ...players };
            playerIds.forEach((id, index) => {
                updatedPlayers[id] = {
                    ...updatedPlayers[id],
                    role: roles[index],
                    alive: true,
                    paganTitle: null,
                    isFalsePope: false
                };
            });

            const { players: normalizedPlayers, falsePopeId } = assignPaganMetadata(updatedPlayers, null, true);

            transaction.update(gameRef, {
                players: normalizedPlayers,
                phase: 'night',
                votes: {},
                nightActions: buildNightActions(normalizedPlayers),
                'gameState.round': 1,
                'gameState.lastEliminated': null,
                'gameState.lastProtected': null,
                'gameState.lastInvestigation': null,
                'gameState.lastConversion': null,
                'gameState.lastHarass': null,
                'gameState.agnosticLastAction': null,
                'gameState.agnosticRedirectUsed': false,
                'gameState.popeInvestigations': {},
                'gameState.popeDeclarations': {},
                'gameState.falsePopeId': falsePopeId,
                'gameState.winner': null
            });

            transaction.update(gameRef, {
                messages: arrayUnion(createMessage('system', 'Uma nova vigília começou no Oásis! Preparem-se.'))
            });
        });
    }

    // Restaura a sessão local certificando-se de que o jogador ainda pertence à sala.
    async restoreSession(gameId, playerId) {
        const storage = getStorage();
        const resolvedGameId = typeof gameId === 'string' ? gameId.trim() : '';
        const resolvedPlayerId = typeof playerId === 'string' ? playerId.trim() : '';

        console.log('[Session] Restaurando sessão:', { gameId: resolvedGameId, playerId: resolvedPlayerId });

        if (!resolvedGameId || !resolvedPlayerId) {
            throw new Error('Sessão inválida.');
        }

        const gameRef = doc(db, 'games', resolvedGameId);
        const snapshot = await getDoc(gameRef);
        if (!snapshot.exists()) {
            console.log('[Session] Sala não encontrada no Firestore');
            throw new Error('Sala não encontrada.');
        }

        const data = snapshot.data();
        if (!data.players?.[resolvedPlayerId]) {
            console.log('[Session] Jogador não encontrado na sala');
            throw new Error('Você não faz mais parte desta sala.');
        }

        this.gameId = resolvedGameId;
        this.playerId = resolvedPlayerId;
        this.currentSessionKey = buildSessionKey(this.tabIdentifier, resolvedGameId);
        const baseKey = buildSessionKey(this.tabIdentifier);

        const payload = {
            gameId: this.gameId,
            playerId: this.playerId
        };

        if (storage) {
            storage.setItem(this.currentSessionKey, JSON.stringify(payload));
            storage.setItem(baseKey, JSON.stringify(payload));
            console.log('[Session] Sessão restaurada e salva:', {
                currentSessionKey: this.currentSessionKey,
                baseKey: baseKey,
                payload: payload
            });
        }

        return data;
    }

    // Envia mensagens no chat durante a fase do dia.
    async sendMessage(message) {
        if (!this.gameId || !this.playerId) {
            throw new Error('Jogador não está em uma sala.');
        }

        const trimmed = (message || '').trim();
        if (!trimmed) {
            return;
        }

        const gameRef = doc(db, 'games', this.gameId);
        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            if (data.phase !== 'day') {
                throw new Error('O chat só está disponível durante o dia.');
            }

            const players = data.players || {};
            if (!players[this.playerId]?.alive) {
                throw new Error('Jogadores eliminados não podem enviar mensagens.');
            }

            transaction.update(gameRef, {
                messages: arrayUnion(createMessage(this.playerId, trimmed))
            });
        });
    }

    async sendPaganMessage(message) {
        if (!this.gameId || !this.playerId) {
            throw new Error('Jogador não está em uma sala.');
        }
        const trimmed = (message || '').trim();
        if (!trimmed) {
            return;
        }

        const gameRef = doc(db, 'games', this.gameId);
        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            if (data.phase !== 'night') {
                throw new Error('O chat dos pagãos só está disponível durante a noite.');
            }

            const players = data.players || {};
            const actor = players[this.playerId];
            if (!actor?.alive || actor.role !== ROLE_PAGAN) {
                throw new Error('Apenas pagãos vivos podem enviar mensagens privadas.');
            }

            transaction.update(gameRef, {
                'nightActions.paganChat': arrayUnion(createMessage(this.playerId, trimmed))
            });
        });
    }

    async declarePope() {
        if (!this.gameId || !this.playerId) {
            throw new Error('Jogador não está em uma sala.');
        }

        const gameRef = doc(db, 'games', this.gameId);

        await runTransaction(db, async (transaction) => {
            const snapshot = await transaction.get(gameRef);
            if (!snapshot.exists()) {
                throw new Error('Sala não encontrada.');
            }

            const data = snapshot.data();
            if (data.phase !== 'day') {
                throw new Error('As declarações só podem ocorrer durante o dia.');
            }

            const players = data.players || {};
            const actor = players[this.playerId];
            if (!actor?.alive) {
                throw new Error('Jogadores eliminados não podem se declarar.');
            }

            const declarationPath = `gameState.popeDeclarations.${this.playerId}`;
            const declarationData = {
                playerId: this.playerId,
                name: actor.name,
                role: actor.role,
                isFalsePope: !!actor.isFalsePope,
                timestamp: serverTimestamp()
            };

            transaction.update(gameRef, {
                [declarationPath]: declarationData,
                messages: arrayUnion(createMessage('system', `${actor.name} se declarou Papa perante o Oásis.`))
            });
        });
    }

    // Inicia o listener em tempo real para receber atualizações do jogo.
    listenToGame(callback) {
        if (!this.gameId) {
            throw new Error('Sala não encontrada.');
        }

        if (this.unsubscribe) {
            this.unsubscribe();
        }

        this.unsubscribe = onSnapshot(doc(db, 'games', this.gameId), callback, (error) => {
            console.error('Erro no listener do jogo:', error);
        });
    }

    // Remove o listener cadastrado anteriormente.
    stopListening() {
        if (this.unsubscribe) {
            this.unsubscribe();
            this.unsubscribe = null;
        }
    }

    // Recupera do storage local a sessão persistida anteriormente.
    getStoredSession() {
        const storage = getStorage();
        if (!storage) {
            console.log('[Session] Storage não disponível');
            return null;
        }

        try {
            if (!this.tabIdentifier) {
                console.log('[Session] Tab identifier não definido');
                return null;
            }

            const prefix = `${SESSION_KEY_PREFIX}:${this.tabIdentifier}`;
            console.log('[Session] Procurando sessão com prefixo:', prefix);

            const baseKey = buildSessionKey(this.tabIdentifier);
            const baseRaw = storage.getItem(baseKey);

            if (baseRaw) {
                console.log('[Session] Chave base encontrada:', baseKey);
                const baseParsed = JSON.parse(baseRaw);
                if (baseParsed?.gameId && baseParsed?.playerId) {
                    this.currentSessionKey = buildSessionKey(this.tabIdentifier, baseParsed.gameId);
                    console.log('[Session] Sessão restaurada da chave base:', this.currentSessionKey, baseParsed);
                    return baseParsed;
                }
            }

            for (let i = 0; i < storage.length; i += 1) {
                const key = storage.key(i);
                if (key && key.startsWith(prefix + ':')) {
                    const raw = storage.getItem(key);
                    if (raw) {
                        const parsed = JSON.parse(raw);
                        if (parsed?.gameId && parsed?.playerId) {
                            this.currentSessionKey = key;
                            console.log('[Session] Sessão encontrada via fallback:', key, parsed);
                            return parsed;
                        }
                    }
                }
            }

            console.log('[Session] Nenhuma sessão encontrada');
        } catch (error) {
            console.warn('[Session] Erro ao carregar sessão:', error);
        }
        return null;
    }

    // Armazena no storage local o identificador da sala e do jogador.
    saveSession() {
        const storage = getStorage();
        if (!storage || !this.gameId || !this.playerId || !this.tabIdentifier) {
            console.log('[Session] Não é possível salvar - dados faltando:', {
                hasStorage: !!storage,
                gameId: this.gameId,
                playerId: this.playerId,
                tabIdentifier: this.tabIdentifier
            });
            return;
        }

        this.currentSessionKey = buildSessionKey(this.tabIdentifier, this.gameId);
        const baseKey = buildSessionKey(this.tabIdentifier);

        const payload = {
            gameId: this.gameId,
            playerId: this.playerId
        };

        try {
            storage.setItem(this.currentSessionKey, JSON.stringify(payload));
            storage.setItem(baseKey, JSON.stringify(payload));
            console.log('[Session] Sessão salva:', {
                currentSessionKey: this.currentSessionKey,
                baseKey: baseKey,
                payload: payload
            });
        } catch (error) {
            console.warn('[Session] Erro ao salvar sessão:', error);
        }
    }

    // Limpa os dados de sessão persistidos localmente.
    clearSession() {
        const storage = getStorage();
        if (!storage) {
            return;
        }

        try {
            const keysToRemove = [];
            if (this.tabIdentifier) {
                const prefix = `${SESSION_KEY_PREFIX}:${this.tabIdentifier}`;
                for (let i = 0; i < storage.length; i += 1) {
                    const key = storage.key(i);
                    if (key && key.startsWith(prefix)) {
                        keysToRemove.push(key);
                    }
                }
                keysToRemove.push(buildSessionKey(this.tabIdentifier));
            }

            if (this.currentSessionKey) {
                keysToRemove.push(this.currentSessionKey);
            }

            keysToRemove.forEach((key) => {
                if (key) {
                    storage.removeItem(key);
                }
            });

            this.currentSessionKey = null;
        } catch (error) {
            console.warn('Não foi possível limpar sessão:', error);
        }
    }
}
