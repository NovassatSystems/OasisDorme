# Histórico de Conversas - Oasis Dorme / Cidade Dorme

Total de conversas encontradas: 16

## Conversa 1

### Pergunta:

# 🎯 **Prompt Completo para Cursor - Jogo Cidade Dorme**

## **CONTEXTO DO PROJETO**
Crie um jogo multiplayer "Cidade Dorme" (Mafia/Werewolf) que roda no navegador usando Firebase como backend. O jogo deve ser totalmente funcional com tempo real, sistema de salas, papéis secretos e votação.

## **STACK TECNOLÓGICA**
- **Frontend**: HTML5 + CSS3 + JavaScript (Vanilla)
- **Backend**: Firebase (Firestore + Auth + Hosting)
- **Tempo Real**: Firebase Realtime listeners
- **Deploy**: Firebase Hosting

## **ESTRUTURA DO PROJETO**
```
cidade-dorme/
├── public/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── firebase-config.js
│   ├── game-logic.js
│   └── ui-components.js
├── firebase.json
├── .firebaserc
└── package.json
```

## **FUNCIONALIDADES OBRIGATÓRIAS**

### **1. Sistema de Salas**
- Criar sala com código único (6 dígitos)
- Entrar em sala existente
- Lista de jogadores em tempo real
- Mínimo 4 jogadores para iniciar

### **2. Papéis do Jogo**
- **Cidadãos**: Maioria, ganham eliminando todos os mafiosos
- **Mafiosos**: Minoria, ganham eliminando todos os cidadãos
- **Detetive**: Pode investigar um jogador por noite
- **Médico**: Pode proteger um jogador por noite

### **3. Mecânicas do Jogo**
- **Fase Noite**: Mafiosos escolhem vítima, detetive investiga, médico protege
- **Fase Dia**: Discussão livre e votação para eliminar suspeito
- Sistema de votação com contagem em tempo real
- Chat durante fase do dia

### **4. Interface do Usuário**
- Tela de lobby (criar/entrar sala)
- Tela de espera (lista jogadores)
- Tela de jogo principal
- Chat integrado
- Indicadores visuais de fases
- Notificações de eventos

## **CONFIGURAÇÃO FIREBASE**

### **Firestore Collections Structure:**
```javascript
// Collection: games
{
  gameId: {
    phase: "waiting" | "night" | "day" | "ended",
    players: {
      playerId: {
        name: string,
        role: "citizen" | "mafia" | "detective" | "doctor",
        alive: boolean,
        isHost: boolean
      }
    },
    votes: {
      playerId: "targetPlayerId"
    },
    nightActions: {
      mafia: "targetPlayerId",
      detective: "targetPlayerId", 
      doctor: "targetPlayerId"
    },
    messages: [
      {
        playerId: string,
        message: string,
        timestamp: timestamp
      }
    ],
    gameState: {
      round: number,
      lastEliminated: string,
      winner: null | "mafia" | "citizens"
    },
    createdAt: timestamp
  }
}
```

### **Firebase Rules:**
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /games/{gameId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

## **IMPLEMENTAÇÃO DETALHADA**

### **1. Firebase Configuration (firebase-config.js)**
```javascript
// Configurar Firebase com suas credenciais
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth, signInAnonymously } from 'firebase/auth';

const firebaseConfig = {
  // SUBSTITUIR pelas credenciais reais do projeto Firebase
  apiKey: "your-api-key",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project-id",
  storageBucket: "your-project.appspot.com",
  messagingSenderId: "123456789",
  appId: "your-app-id"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// Auto login anônimo
export async function initAuth() {
  try {
    await signInAnonymously(auth);
    return auth.currentUser.uid;
  } catch (error) {
    console.error("Erro no login:", error);
  }
}
```

### **2. Game Logic (game-logic.js)**
```javascript
import { db } from './firebase-config.js';
import { 
  doc, 
  setDoc, 
  updateDoc, 
  onSnapshot, 
  arrayUnion,
  serverTimestamp,
  increment 
} from 'firebase/firestore';

export class GameManager {
  constructor() {
    this.gameId = null;
    this.playerId = null;
    this.unsubscribe = null;
  }

  // Gerar código da sala
  generateRoomCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  // Criar nova sala
  async createRoom(playerName) {
    this.gameId = this.generateRoomCode();
    this.playerId = `player_${Date.now()}`;
    
    const gameData = {
      phase: "waiting",
      players: {
        [this.playerId]: {
          name: playerName,
          role: null,
          alive: true,
          isHost: true
        }
      },
      votes: {},
      nightActions: {},
      messages: [],
      gameState: {
        round: 0,
        lastEliminated: null,
        winner: null
      },
      createdAt: serverTimestamp()
    };

    await setDoc(doc(db, 'games', this.gameId), gameData);
    return this.gameId;
  }

  // Entrar em sala existente
  async joinRoom(gameId, playerName) {
    this.gameId = gameId;
    this.playerId = `player_${Date.now()}`;

    await updateDoc(doc(db, 'games', gameId), {
      [`players.${this.playerId}`]: {
        name: playerName,
        role: null,
        alive: true,
        isHost: false
      }
    });
  }

  // Distribuir papéis aleatoriamente
  async distributeRoles(players) {
    const playerIds = Object.keys(players);
    const totalPlayers = playerIds.length;
    
    // Calcular quantidade de cada papel
    const mafiaCount = Math.floor(totalPlayers / 3);
    const hasDetective = totalPlayers >= 5;
    const hasDoctor = totalPlayers >= 6;
    
    const roles = [];
    
    // Adicionar mafiosos
    for (let i = 0; i < mafiaCount; i++) {
      roles.push('mafia');
    }
    
    // Adicionar papéis especiais
    if (hasDetective) roles.push('detective');
    if (hasDoctor) roles.push('doctor');
    
    // Preencher resto com cidadãos
    while (roles.length < totalPlayers) {
      roles.push('citizen');
    }
    
    // Embaralhar papéis
    for (let i = roles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [roles[i], roles[j]] = [roles[j], roles[i]];
    }
    
    // Atribuir papéis aos jogadores
    const updates = {};
    playerIds.forEach((playerId, index) => {
      updates[`players.${playerId}.role`] = roles[index];
    });
    
    await updateDoc(doc(db, 'games', this.gameId), updates);
  }

  // Iniciar jogo
  async startGame() {
    await updateDoc(doc(db, 'games', this.gameId), {
      phase: "night",
      "gameState.round": increment(1)
    });
  }

  // Votar para eliminar jogador
  async vote(targetPlayerId) {
    await updateDoc(doc(db, 'games', this.gameId), {
      [`votes.${this.playerId}`]: targetPlayerId
    });
  }

  // Ação noturna
  async nightAction(action, targetPlayerId) {
    await updateDoc(doc(db, 'games', this.gameId), {
      [`nightActions.${action}`]: targetPlayerId
    });
  }

  // Enviar mensagem no chat
  async sendMessage(message) {
    await updateDoc(doc(db, 'games', this.gameId), {
      messages: arrayUnion({
        playerId: this.playerId,
        message: message,
        timestamp: serverTimestamp()
      })
    });
  }

  // Escutar mudanças do jogo
  listenToGame(callback) {
    this.unsubscribe = onSnapshot(doc(db, 'games', this.gameId), callback);
  }

  // Parar de escutar
  stopListening() {
    if (this.unsubscribe) {
      this.unsubscribe();
    }
  }
}
```

### **3. UI Components (ui-components.js)**
```javascript
export class UIManager {
  constructor(gameManager) {
    this.gameManager = gameManager;
    this.currentGameData = null;
  }

  // Mostrar tela de lobby
  showLobby() {
    document.getElementById('app').innerHTML = `
      <div class="lobby-container">
        <h1>🌙 Cidade Dorme</h1>
        <div class="lobby-options">
          <div class="option-card">
            <h3>Criar Nova Sala</h3>
            <input type="text" id="hostName" placeholder="Seu nome" maxlength="20">
            <button id="createRoom">Criar Sala</button>
          </div>
          <div class="option-card">
            <h3>Entrar em Sala</h3>
            <input type="text" id="roomCode" placeholder="Código da sala" maxlength="6">
            <input type="text" id="playerName" placeholder="Seu nome" maxlength="20">
            <button id="joinRoom">Entrar</button>
          </div>
        </div>
      </div>
    `;

    this.bindLobbyEvents();
  }

  // Mostrar sala de espera
  showWaitingRoom(gameData) {
    const players = Object.values(gameData.players);
    const isHost = gameData.players[this.gameManager.playerId]?.isHost;
    
    document.getElementById('app').innerHTML = `
      <div class="waiting-room">
        <h2>Sala: ${this.gameManager.gameId}</h2>
        <div class="players-list">
          <h3>Jogadores (${players.length}/8)</h3>
          ${players.map(player => `
            <div class="player-item">
              <span>${player.name}</span>
              ${player.isHost ? '<span class="host-badge">HOST</span>' : ''}
            </div>
          `).join('')}
        </div>
        ${isHost && players.length >= 4 ? 
          '<button id="startGame" class="start-btn">Iniciar Jogo</button>' : 
          '<p class="waiting-text">Aguardando host iniciar o jogo...</p>'
        }
        <button id="leaveRoom" class="leave-btn">Sair da Sala</button>
      </div>
    `;

    this.bindWaitingRoomEvents();
  }

  // Mostrar jogo principal
  showGame(gameData) {
    const currentPlayer = gameData.players[this.gameManager.playerId];
    const alivePlayers = Object.entries(gameData.players)
      .filter(([id, player]) => player.alive)
      .map(([id, player]) => ({ id, ...player }));

    document.getElementById('app').innerHTML = `
      <div class="game-container">
        <div class="game-header">
          <div class="phase-indicator ${gameData.phase}">
            ${this.getPhaseText(gameData.phase)}
          </div>
          <div class="player-role">
            Você é: <span class="role-${currentPlayer.role}">${this.getRoleText(currentPlayer.role)}</span>
          </div>
        </div>

        <div class="game-content">
          <div class="players-grid">
            ${alivePlayers.map(player => `
              <div class="player-card ${player.id === this.gameManager.playerId ? 'current-player' : ''}" 
                   data-player-id="${player.id}">
                <div class="player-name">${player.name}</div>
                <div class="player-status ${player.alive ? 'alive' : 'dead'}">
                  ${player.alive ? '😊' : '💀'}
                </div>
              </div>
            `).join('')}
          </div>

          <div class="game-actions">
            ${this.renderGameActions(gameData, currentPlayer)}
          </div>

          <div class="chat-container">
            <div class="messages" id="messages">
              ${gameData.messages?.map(msg => `
                <div class="message">
                  <strong>${this.getPlayerName(gameData.players, msg.playerId)}:</strong>
                  ${msg.message}
                </div>
              `).join('') || ''}
            </div>
            ${gameData.phase === 'day' ? `
              <div class="chat-input">
                <input type="text" id="messageInput" placeholder="Digite sua mensagem...">
                <button id="sendMessage">Enviar</button>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;

    this.bindGameEvents(gameData);
  }

  // Renderizar ações específicas da fase
  renderGameActions(gameData, currentPlayer) {
    if (!currentPlayer.alive) {
      return '<p class="dead-message">Você foi eliminado. Observe o jogo!</p>';
    }

    switch (gameData.phase) {
      case 'night':
        return this.renderNightActions(gameData, currentPlayer);
      case 'day':
        return this.renderDayActions(gameData);
      default:
        return '';
    }
  }

  renderNightActions(gameData, currentPlayer) {
    const alivePlayers = Object.entries(gameData.players)
      .filter(([id, player]) => player.alive && id !== this.gameManager.playerId)
      .map(([id, player]) => ({ id, ...player }));

    switch (currentPlayer.role) {
      case 'mafia':
        return `
          <div class="night-action">
            <h3>🔪 Escolha sua vítima:</h3>
            <div class="target-selection">
              ${alivePlayers.map(player => `
                <button class="target-btn" data-target="${player.id}" data-action="mafia">
                  ${player.name}
                </button>
              `).join('')}
            </div>
          </div>
        `;
      
      case 'detective':
        return `
          <div class="night-action">
            <h3>🔍 Investigar jogador:</h3>
            <div class="target-selection">
              ${alivePlayers.map(player => `
                <button class="target-btn" data-target="${player.id}" data-action="detective">
                  ${player.name}
                </button>
              `).join('')}
            </div>
          </div>
        `;
      
      case 'doctor':
        return `
          <div class="night-action">
            <h3>💊 Proteger jogador:</h3>
            <div class="target-selection">
              ${alivePlayers.map(player => `
                <button class="target-btn" data-target="${player.id}" data-action="doctor">
                  ${player.name}
                </button>
              `).join('')}
            </div>
          </div>
        `;
      
      default:
        return '<p class="night-message">🌙 A cidade dorme... Aguarde o amanhecer.</p>';
    }
  }

  renderDayActions(gameData) {
    const alivePlayers = Object.entries(gameData.players)
      .filter(([id, player]) => player.alive && id !== this.gameManager.playerId)
      .map(([id, player]) => ({ id, ...player }));

    const votes = gameData.votes || {};
    const hasVoted = this.gameManager.playerId in votes;

    return `
      <div class="day-action">
        <h3>☀️ Votação para eliminação:</h3>
        ${hasVoted ? 
          `<p class="voted-message">Você já votou em: ${this.getPlayerName(gameData.players, votes[this.gameManager.playerId])}</p>` :
          `<div class="vote-selection">
            ${alivePlayers.map(player => `
              <button class="vote-btn" data-target="${player.id}">
                Votar em ${player.name}
              </button>
            `).join('')}
          </div>`
        }
        
        <div class="vote-count">
          <h4>Contagem de votos:</h4>
          ${this.renderVoteCount(gameData)}
        </div>
      </div>
    `;
  }

  renderVoteCount(gameData) {
    const votes = gameData.votes || {};
    const voteCount = {};
    
    Object.values(votes).forEach(target => {
      voteCount[target] = (voteCount[target] || 0) + 1;
    });

    return Object.entries(voteCount)
      .sort(([,a], [,b]) => b - a)
      .map(([playerId, count]) => `
        <div class="vote-item">
          ${this.getPlayerName(gameData.players, playerId)}: ${count} voto(s)
        </div>
      `).join('') || '<p>Nenhum voto ainda</p>';
  }

  // Métodos auxiliares
  getPhaseText(phase) {
    const phases = {
      waiting: '⏳ Aguardando jogadores',
      night: '🌙 Noite',
      day: '☀️ Dia',
      ended: '🏁 Jogo encerrado'
    };
    return phases[phase] || phase;
  }

  getRoleText(role) {
    const roles = {
      citizen: '👨‍💼 Cidadão',
      mafia: '🔪 Mafioso',
      detective: '🔍 Detetive',
      doctor: '💊 Médico'
    };
    return roles[role] || role;
  }

  getPlayerName(players, playerId) {
    return players[playerId]?.name || 'Jogador desconhecido';
  }

  // Event Bindings
  bindLobbyEvents() {
    document.getElementById('createRoom').addEventListener('click', async () => {
      const name = document.getElementById('hostName').value.trim();
      if (!name) {
        alert('Digite seu nome!');
        return;
      }
      
      try {
        const roomCode = await this.gameManager.createRoom(name);
        alert(`Sala criada! Código: ${roomCode}`);
        this.gameManager.listenToGame((snapshot) => {
          this.handleGameUpdate(snapshot.data());
        });
      } catch (error) {
        alert('Erro ao criar sala: ' + error.message);
      }
    });

    document.getElementById('joinRoom').addEventListener('click', async () => {
      const roomCode = document.getElementById('roomCode').value.trim().toUpperCase();
      const name = document.getElementById('playerName').value.trim();
      
      if (!roomCode || !name) {
        alert('Digite o código da sala e seu nome!');
        return;
      }
      
      try {
        await this.gameManager.joinRoom(roomCode, name);
        this.gameManager.listenToGame((snapshot) => {
          this.handleGameUpdate(snapshot.data());
        });
      } catch (error) {
        alert('Erro ao entrar na sala: ' + error.message);
      }
    });
  }

  bindWaitingRoomEvents() {
    const startBtn = document.getElementById('startGame');
    if (startBtn) {
      startBtn.addEventListener('click', async () => {
        try {
          await this.gameManager.distributeRoles(this.currentGameData.players);
          await this.gameManager.startGame();
        } catch (error) {
          alert('Erro ao iniciar jogo: ' + error.message);
        }
      });
    }

    document.getElementById('leaveRoom').addEventListener('click', () => {
      this.gameManager.stopListening();
      this.showLobby();
    });
  }

  bindGameEvents(gameData) {
    // Ações noturnas
    document.querySelectorAll('.target-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const target = btn.dataset.target;
        const action = btn.dataset.action;
        
        try {
          await this.gameManager.nightAction(action, target);
          btn.textContent = '✓ Ação realizada';
          btn.disabled = true;
        } catch (error) {
          alert('Erro ao realizar ação: ' + error.message);
        }
      });
    });

    // Votação
    document.querySelectorAll('.vote-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const target = btn.dataset.target;
        
        try {
          await this.gameManager.vote(target);
        } catch (error) {
          alert('Erro ao votar: ' + error.message);
        }
      });
    });

    // Chat
    const sendBtn = document.getElementById('sendMessage');
    const messageInput = document.getElementById('messageInput');
    
    if (sendBtn && messageInput) {
      const sendMessage = async () => {
        const message = messageInput.value.trim();
        if (message) {
          try {
            await this.gameManager.sendMessage(message);
            messageInput.value = '';
          } catch (error) {
            alert('Erro ao enviar mensagem: ' + error.message);
          }
        }
      };

      sendBtn.addEventListener('click', sendMessage);
      messageInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          sendMessage();
        }
      });
    }
  }

  // Atualizar interface com dados do jogo
  handleGameUpdate(gameData) {
    if (!gameData) return;
    
    this.currentGameData = gameData;
    
    switch (gameData.phase) {
      case 'waiting':
        this.showWaitingRoom(gameData);
        break;
      case 'night':
      case 'day':
        this.showGame(gameData);
        break;
      case 'ended':
        this.showGameEnd(gameData);
        break;
    }
  }

  showGameEnd(gameData) {
    const winner = gameData.gameState.winner;
    const winnerText = winner === 'mafia' ? '🔪 A Máfia Venceu!' : '👨‍💼 Os Cidadãos Venceram!';
    
    document.getElementById('app').innerHTML = `
      <div class="game-end">
        <h1>${winnerText}</h1>
        <div class="final-roles">
          <h3>Papéis revelados:</h3>
          ${Object.entries(gameData.players).map(([id, player]) => `
            <div class="role-reveal">
              ${player.name}: ${this.getRoleText(player.role)}
            </div>
          `).join('')}
        </div>
        <button id="newGame" class="new-game-btn">Novo Jogo</button>
      </div>
    `;

    document.getElementById('newGame').addEventListener('click', () => {
      this.gameManager.stopListening();
      this.showLobby();
    });
  }
}
```

### **4. CSS Styles (styles.css)**
```css
/* Reset e Base */
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
  background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%);
  min-height: 100vh;
  color: #fff;
}

#app {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

/* Lobby */
.lobby-container {
  text-align: center;
  max-width: 600px;
  width: 100%;
}

.lobby-container h1 {
  font-size: 3rem;
  margin-bottom: 2rem;
  text-shadow: 2px 2px 4px rgba(0,0,0,0.3);
}

.lobby-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2rem;
}

.option-card {
  background: rgba(255,255,255,0.1);
  padding: 2rem;
  border-radius: 15px;
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255,255,255,0.2);
}

.option-card h3 {
  margin-bottom: 1rem;
  color: #fff;
}

.option-card input {
  width: 100%;
  padding: 12px;
  margin: 8px 0;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  background: rgba(255,255,255,0.9);
}

.option-card button {
  width: 100%;
  padding: 12px;
  margin-top: 10px;
  border: none;
  border-radius: 8px;
  background: #4CAF50;
  color: white;
  font-size: 16px;
  font-weight: bold;
  cursor: pointer;
  transition: background 0.3s;
}

.option-card button:hover {
  background: #45a049;
}

/* Sala de Espera */
.waiting-room {
  text-align: center;
  max-width: 500px;
  width: 100%;
  background: rgba(255,255,255,0.1);
  padding: 2rem;
  border-radius: 15px;
  backdrop-filter: blur(10px);
}

.waiting-room h2 {
  margin-bottom: 1.5rem;
  font-size: 2rem;
}

.players-list {
  margin-bottom: 2rem;
}

.player-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px;
  margin: 5px 0;
  background: rgba(255,255,255,0.1);
  border-radius: 8px;
}

.host-badge {
  background: #ff9800;
  padding: 2px 8px;
  border-radius: 12px;
  font-size: 12px;
  font-weight: bold;
}

.start-btn {
  background: #4CAF50;
  color: white;
  border: none;
  padding: 15px 30px;
  border-radius: 8px;
  font-size: 18px;
  font-weight: bold;
  cursor: pointer;
  margin: 10px;
}

.leave-btn {
  background: #f44336;
  color: white;
  border: none;
  padding: 10px 20px;
  border-radius: 8px;
  cursor: pointer;
}

/* Jogo Principal */
.game-container {
  max-width: 1200px;
  width: 100%;
  height: 100vh;
  display: flex;
  flex-direction: column;
}

.game-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem;
  background: rgba(0,0,0,0.3);
  border-radius: 10px;
  margin-bottom: 1rem;
}

.phase-indicator {
  font-size: 1.5rem;
  font-weight: bold;
  padding: 10px 20px;
  border-radius: 25px;
}

.phase-indicator.night {
  background: #2c3e50;
  color: #ecf0f1;
}

.phase-indicator.day {
  background: #f39c12;
  color: #fff;
}

.player-role {
  font-size: 1.2rem;
}

.role-citizen { color: #3498db; }
.role-mafia { color: #e74c3c; }
.role-detective { color: #9b59b6; }
.role-doctor { color: #2ecc71; }

.game-content {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 1rem;
}

.players-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 1rem;
  align-content: start;
}

.player-card {
  background: rgba(255,255,255,0.1);
  padding: 1rem;
  border-radius: 10px;
  text-align: center;
  border: 2px solid transparent;
  transition: all 0.3s;
}

.player-card.current-player {
  border-color: #4CAF50;
  background: rgba(76, 175, 80, 0.2);
}

.player-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 5px 15px rgba(0,0,0,0.3);
}

.player-name {
  font-weight: bold;
  margin-bottom: 0.5rem;
}

.player-status {
  font-size: 2rem;
}

.game-actions {
  background: rgba(255,255,255,0.1);
  padding: 1rem;
  border-radius: 10px;
  margin-bottom: 1rem;
}

.night-action, .day-action {
  text-align: center;
}

.target-selection, .vote-selection {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 1rem;
}

.target-btn, .vote-btn {
  padding: 10px;
  border: none;
  border-radius: 5px;
  background: #3498db;
  color: white;
  cursor: pointer;
  transition: background 0.3s;
}

.target-btn:hover, .vote-btn:hover {
  background: #2980b9;
}

.target-btn:disabled {
  background: #95a5a6;
  cursor: not-allowed;
}

.vote-count {
  margin-top: 1rem;
  padding: 1rem;
  background: rgba(0,0,0,0.2);
  border-radius: 8px;
}

.vote-item {
  padding: 5px;
  margin: 2px 0;
  background: rgba(255,255,255,0.1);
  border-radius: 4px;
}

/* Chat */
.chat-container {
  background: rgba(255,255,255,0.1);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  height: 400px;
}

.messages {
  flex: 1;
  padding: 1rem;
  overflow-y: auto;
  border-bottom: 1px solid rgba(255,255,255,0.2);
}

.message {
  margin-bottom: 0.5rem;
  padding: 5px;
  background: rgba(255,255,255,0.1);
  border-radius: 5px;
}

.chat-input {
  display: flex;
  padding: 1rem;
}

.chat-input input {
  flex: 1;
  padding: 10px;
  border: none;
  border-radius: 5px 0 0 5px;
  background: rgba(255,255,255,0.9);
}

.chat-input button {
  padding: 10px 15px;
  border: none;
  border-radius: 0 5px 5px 0;
  background: #4CAF50;
  color: white;
  cursor: pointer;
}

/* Game End */
.game-end {
  text-align: center;
  max-width: 600px;
  width: 100%;
  background: rgba(255,255,255,0.1);
  padding: 2rem;
  border-radius: 15px;
  backdrop-filter: blur(10px);
}

.game-end h1 {
  font-size: 2.5rem;
  margin-bottom: 2rem;
}

.final-roles {
  margin-bottom: 2rem;
}

.role-reveal {
  padding: 10px;
  margin: 5px 0;
  background: rgba(255,255,255,0.1);
  border-radius: 8px;
}

.new-game-btn {
  background: #4CAF50;
  color: white;
  border: none;
  padding: 15px 30px;
  border-radius: 8px;
  font-size: 18px;
  font-weight: bold;
  cursor: pointer;
}

/* Responsive */
@media (max-width: 768px) {
  .lobby-options {
    grid-template-columns: 1fr;
  }
  
  .game-content {
    grid-template-columns: 1fr;
  }
  
  .players-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  
  .game-header {
    flex-direction: column;
    gap: 1rem;
  }
}
```

### **5. Main App (app.js)**
```javascript
import { initAuth } from './firebase-config.js';
import { GameManager } from './game-logic.js';
import { UIManager } from './ui-components.js';

class CidadeDormeApp {
  constructor() {
    this.gameManager = new GameManager();
    this.uiManager = new UIManager(this.gameManager);
  }

  async init() {
    try {
      // Inicializar autenticação Firebase
      await initAuth();
      console.log('Firebase inicializado com sucesso');
      
      // Mostrar tela inicial
      this.uiManager.showLobby();
      
    } catch (error) {
      console.error('Erro ao inicializar app:', error);
      alert('Erro ao conectar com o servidor. Recarregue a página.');
    }
  }
}

// Inicializar app quando DOM estiver pronto
document.addEventListener('DOMContentLoaded', () => {
  const app = new CidadeDormeApp();
  app.init();
});
```

### **6. HTML Principal (index.html)**
```html
<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>🌙 Cidade Dorme - Jogo Online</title>
    <link rel="stylesheet" href="styles.css">
    <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🌙</text></svg>">
</head>
<body>
    <div id="app">
        <div class="loading">
            <h2>🌙 Carregando Cidade Dorme...</h2>
        </div>
    </div>

    <!-- Firebase SDK -->
    <script type="module">
        import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
        import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
        import { getAuth } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
        
        // Tornar Firebase disponível globalmente
        window.Firebase = { initializeApp, getFirestore, getAuth };
    </script>
    
    <!-- App Principal -->
    <script type="module" src="app.js"></script>
</body>
</html>
```

### **7. Configuração Firebase (firebase.json)**
```json
{
  "hosting": {
    "public": "public",
    "ignore": [
      "firebase.json",
      "**/.*",
      "**/node_modules/**"
    ],
    "rewrites": [
      {
        "source": "**",
        "destination": "/index.html"
      }
    ]
  },
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  }
}
```

### **8. Package.json**
```json
{
  "name": "cidade-dorme",
  "version": "1.0.0",
  "description": "Jogo Cidade Dorme multiplayer online",
  "main": "public/app.js",
  "scripts": {
    "dev": "firebase serve",
    "build": "echo 'No build needed for vanilla JS'",
    "deploy": "firebase deploy"
  },
  "dependencies": {},
  "devDependencies": {
    "firebase-tools": "^13.0.0"
  }
}
```

## **INSTRUÇÕES DE IMPLEMENTAÇÃO**

### **Passo 1: Setup Firebase**
1. Criar projeto no Firebase Console
2. Ativar Firestore Database
3. Ativar Authentication (Anonymous)
4. Ativar Hosting
5. Configurar regras de segurança
6. Copiar credenciais para firebase-config.js

### **Passo 2: Lógica do Jogo**
1. Implementar todas as classes e métodos
2. Adicionar validações de estado
3. Implementar lógica de vitória/derrota
4. Adicionar tratamento de erros

### **Passo 3: Interface**
1. Criar todas as telas conforme especificado
2. Implementar responsividade
3. Adicionar animações e transições
4. Testar em diferentes dispositivos

### **Passo 4: Deploy**
1. Instalar Firebase CLI
2. Configurar projeto local
3. Fazer deploy para Firebase Hosting
4. Testar em produção

## **FUNCIONALIDADES EXTRAS (Implementar se houver tempo)**
- Sistema de ranking
- Histórico de partidas
- Diferentes modos de jogo
- Sons e efeitos visuais
- Sistema de amigos
- Chat de voz

## **VALIDAÇÕES OBRIGATÓRIAS**
- Mínimo 4 jogadores para iniciar
- Máximo 8 jogadores por sala
- Validação de nomes únicos
- Prevenção de ações inválidas
- Reconexão automática
- Tratamento de desconexões

**IMPORTANTE**: Substitua todas as credenciais do Firebase pelas reais do seu projeto antes de fazer deploy!

Mas gostaria de expandir o máximo de jogadores para 15 e não apenas 8.

**Data:** 11/11/2025 16:26:43

### Resposta:

# 🎯 **Prompt Completo para Cursor - Jogo Cidade Dorme**

## **CONTEXTO DO PROJETO**
Crie um jogo multiplayer "Cidade Dorme" (Mafia/Werewolf) que roda no navegador usando Firebase como backend. O jogo deve ser totalmente funcional com tempo real, sistema de salas, papéis secretos e votação.

## **STACK TECNOLÓGICA**
- **Frontend**: HTML5 + CSS3 + JavaScript (Vanilla)
- **Backend**: Firebase (Firestore + Auth + Hosting)
- **Tempo Real**: Firebase Realtime listeners
- **Deploy**: Firebase Hosting

## **ESTRUTURA DO PROJETO**
```
cidade-dorme/
├── public/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── firebase-config.js
│   ├── game-logic.js
│   └── ui-components.js
├── firebase.json
├── .firebaserc
└── package.json
```

## **FUNCIONALIDADES OBRIGATÓRIAS**

### **1. Sistema de Salas**
- Criar sala com código único (6 dígitos)
- Entrar em sala existente
- Lista de jogadores em tempo real
- Mínimo 4 jogadores para iniciar

### **2. Papéis do Jogo**
- **Cidadãos**: Maioria, ganham eliminando todos os mafiosos
- **Mafiosos**: Minoria, ganham eliminando todos os cidadãos
- **Detetive**: Pode investigar um jogador por noite
- **Médico**: Pode proteger um jogador por noite

### **3. Mecânicas do Jogo**
- **Fase Noite**: Mafiosos escolhem vítima, detetive investiga, médico protege
- **Fase Dia**: Discussão livre e votação para eliminar suspeito
- Sistema de votação com contagem em tempo real
- Chat durante fase do dia

### **4. Interface do Usuário**
- Tela de lobby (criar/entrar sala)
- Tela de espera (lista jogadores)
- Tela de jogo principal
- Chat integrado
- Indicadores visuais de fases
- Notificações de eventos

## **CONFIGURAÇÃO FIREBASE**

### **Firestore Collections Structure:**
```javascript
// Collection: games
{
  gameId: {
    phase: "waiting" | "night" | "day" | "ended",
    players: {
      playerId: {
        name: string,
        role: "citizen" | "mafia" | "detective" | "doctor",
        alive: boolean,
        isHost: boolean
      }
    },
    votes: {
      playerId: "targetPlayerId"
    },
    nightActions: {
      mafia: "targetPlayerId",
      detective: "targetPlayerId", 
      doctor: "targetPlayerId"
    },
    messages: [
      {
        playerId: string,
        message: string,
        timestamp: timestamp
      }
    ],
    gameState: {
      round: number,
      lastEliminated: string,
      winner: null | "mafia" | "citizens"
    },
    createdAt: timestamp
  }
}
```

### **Firebase Rules:**
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /games/{gameId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

## **IMPLEMENTAÇÃO DETALHADA**

### **1. Firebase Configuration (firebase-config.js)**
```javascript
// Configurar Firebase com suas credenciais
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth, signInAnonymously } from 'firebase/auth';

const firebaseConfig = {
  // SUBSTITUIR pelas credenciais reais do projeto Firebase
  apiKey: "your-api-key",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project-id",
  storageBucket: "your-project.appspot.com",
  messagingSenderId: "123456789",
  appId: "your-app-id"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// Auto login anônimo
export async function initAuth() {
  try {
    await signInAnonymously(auth);
    return auth.currentUser.uid;
  } catch (error) {
    console.error("Erro no login:", error);
  }
}
```

### **2. Game Logic (game-logic.js)**
```javascript
import { db } from './firebase-config.js';
import { 
  doc, 
  setDoc, 
  updateDoc, 
  onSnapshot, 
  arrayUnion,
  serverTimestamp,
  increment 
} from 'firebase/firestore';

export class GameManager {
  constructor() {
    this.gameId = null;
    this.playerId = null;
    this.unsubscribe = null;
  }

  // Gerar código da sala
  generateRoomCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  // Criar nova sala
  async createRoom(playerName) {
    this.gameId = this.generateRoomCode();
    this.playerId = `player_${Date.now()}`;
    
    const gameData = {
      phase: "waiting",
      players: {
        [this.playerId]: {
          name: playerName,
          role: null,
          alive: true,
          isHost: true
        }
      },
      votes: {},
      nightActions: {},
      messages: [],
      gameState: {
        round: 0,
        lastEliminated: null,
        winner: null
      },
      createdAt: serverTimestamp()
    };

    await setDoc(doc(db, 'games', this.gameId), gameData);
    return this.gameId;
  }

  // Entrar em sala existente
  async joinRoom(gameId, playerName) {
    this.gameId = gameId;
    this.playerId = `player_${Date.now()}`;

    await updateDoc(doc(db, 'games', gameId), {
      [`players.${this.playerId}`]: {
        name: playerName,
        role: null,
        alive: true,
        isHost: false
      }
    });
  }

  // Distribuir papéis aleatoriamente
  async distributeRoles(players) {
    const playerIds = Object.keys(players);
    const totalPlayers = playerIds.length;
    
    // Calcular quantidade de cada papel
    const mafiaCount = Math.floor(totalPlayers / 3);
    const hasDetective = totalPlayers >= 5;
    const hasDoctor = totalPlayers >= 6;
    
    const roles = [];
    
    // Adicionar mafiosos
    for (let i = 0; i < mafiaCount; i++) {
      roles.push('mafia');
    }
    
    // Adicionar papéis especiais
    if (hasDetective) roles.push('detective');
    if (hasDoctor) roles.push('doctor');
    
    // Preencher resto com cidadãos
    while (roles.length < totalPlayers) {
      roles.push('citizen');
    }
    
    // Embaralhar papéis
    for (let i = roles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [roles[i], roles[j]] = [roles[j], roles[i]];
    }
    
    // Atribuir papéis aos jogadores
    const updates = {};
    playerIds.forEach((playerId, index) => {
      updates[`players.${playerId}.role`] = roles[index];
    });
    
    await updateDoc(doc(db, 'games', this.gameId), updates);
  }

  // Iniciar jogo
  async startGame() {
    await updateDoc(doc(db, 'games', this.gameId), {
      phase: "night",
      "gameState.round": increment(1)
    });
  }

  // Votar para eliminar jogador
  async vote(targetPlayerId) {
    await updateDoc(doc(db, 'games', this.gameId), {
      [`votes.${this.playerId}`]: targetPlayerId
    });
  }

  // Ação noturna
  async nightAction(action, targetPlayerId) {
    await updateDoc(doc(db, 'games', this.gameId), {
      [`nightActions.${action}`]: targetPlayerId
    });
  }

  // Enviar mensagem no chat
  async sendMessage(message) {
    await updateDoc(doc(db, 'games', this.gameId), {
      messages: arrayUnion({
        playerId: this.playerId,
        message: message,
        timestamp: serverTimestamp()
      })
    });
  }

  // Escutar mudanças do jogo
  listenToGame(callback) {
    this.unsubscribe = onSnapshot(doc(db, 'games', this.gameId), callback);
  }

  // Parar de escutar
  stopListening() {
    if (this.unsubscribe) {
      this.unsubscribe();
    }
  }
}
```

### **3. UI Components (ui-components.js)**
```javascript
export class UIManager {
  constructor(gameManager) {
    this.gameManager = gameManager;
    this.currentGameData = null;
  }

  // Mostrar tela de lobby
  showLobby() {
    document.getElementById('app').innerHTML = `
      <div class="lobby-container">
        <h1>🌙 Cidade Dorme</h1>
        <div class="lobby-options">
          <div class="option-card">
            <h3>Criar Nova Sala</h3>
            <input type="text" id="hostName" placeholder="Seu nome" maxlength="20">
            <button id="createRoom">Criar Sala</button>
          </div>
          <div class="option-card">
            <h3>Entrar em Sala</h3>
            <input type="text" id="roomCode" placeholder="Código da sala" maxlength="6">
            <input type="text" id="playerName" placeholder="Seu nome" maxlength="20">
            <button id="joinRoom">Entrar</button>
          </div>
        </div>
      </div>
    `;

    this.bindLobbyEvents();
  }

  // Mostrar sala de espera
  showWaitingRoom(gameData) {
    const players = Object.values(gameData.players);
    const isHost = gameData.players[this.gameManager.playerId]?.isHost;
    
    document.getElementById('app').innerHTML = `
      <div class="waiting-room">
        <h2>Sala: ${this.gameManager.gameId}</h2>
        <div class="players-list">
          <h3>Jogadores (${players.length}/8)</h3>
          ${players.map(player => `
            <div class="player-item">
              <span>${player.name}</span>
              ${player.isHost ? '<span class="host-badge">HOST</span>' : ''}
            </div>
          `).join('')}
        </div>
        ${isHost && players.length >= 4 ? 
          '<button id="startGame" class="start-btn">Iniciar Jogo</button>' : 
          '<p class="waiting-text">Aguardando host iniciar o jogo...</p>'
        }
        <button id="leaveRoom" class="leave-btn">Sair da Sala</button>
      </div>
    `;

    this.bindWaitingRoomEvents();
  }

  // Mostrar jogo principal
  showGame(gameData) {
    const currentPlayer = gameData.players[this.gameManager.playerId];
    const alivePlayers = Object.entries(gameData.players)
      .filter(([id, player]) => player.alive)
      .map(([id, player]) => ({ id, ...player }));

    document.getElementById('app').innerHTML = `
      <div class="game-container">
        <div class="game-header">
          <div class="phase-indicator ${gameData.phase}">
            ${this.getPhaseText(gameData.phase)}
          </div>
          <div class="player-role">
            Você é: <span class="role-${currentPlayer.role}">${this.getRoleText(currentPlayer.role)}</span>
          </div>
        </div>

        <div class="game-content">
          <div class="players-grid">
            ${alivePlayers.map(player => `
              <div class="player-card ${player.id === this.gameManager.playerId ? 'current-player' : ''}" 
                   data-player-id="${player.id}">
                <div class="player-name">${player.name}</div>
                <div class="player-status ${player.alive ? 'alive' : 'dead'}">
                  ${player.alive ? '😊' : '💀'}
                </div>
              </div>
            `).join('')}
          </div>

          <div class="game-actions">
            ${this.renderGameActions(gameData, currentPlayer)}
          </div>

          <div class="chat-container">
            <div class="messages" id="messages">
              ${gameData.messages?.map(msg => `
                <div class="message">
                  <strong>${this.getPlayerName(gameData.players, msg.playerId)}:</strong>
                  ${msg.message}
                </div>
              `).join('') || ''}
            </div>
            ${gameData.phase === 'day' ? `
              <div class="chat-input">
                <input type="text" id="messageInput" placeholder="Digite sua mensagem...">
                <button id="sendMessage">Enviar</button>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;

    this.bindGameEvents(gameData);
  }

  // Renderizar ações específicas da fase
  renderGameActions(gameData, currentPlayer) {
    if (!currentPlayer.alive) {
      return '<p class="dead-message">Você foi eliminado. Observe o jogo!</p>';
    }

    switch (gameData.phase) {
      case 'night':
        return this.renderNightActions(gameData, currentPlayer);
      case 'day':
        return this.renderDayActions(gameData);
      default:
        return '';
    }
  }

  renderNightActions(gameData, currentPlayer) {
    const alivePlayers = Object.entries(gameData.players)
      .filter(([id, player]) => player.alive && id !== this.gameManager.playerId)
      .map(([id, player]) => ({ id, ...player }));

    switch (currentPlayer.role) {
      case 'mafia':
        return `
          <div class="night-action">
            <h3>🔪 Escolha sua vítima:</h3>
            <div class="target-selection">
              ${alivePlayers.map(player => `
                <button class="target-btn" data-target="${player.id}" data-action="mafia">
                  ${player.name}
                </button>
              `).join('')}
            </div>
          </div>
        `;
      
      case 'detective':
        return `
          <div class="night-action">
            <h3>🔍 Investigar jogador:</h3>
            <div class="target-selection">
              ${alivePlayers.map(player => `
                <button class="target-btn" data-target="${player.id}" data-action="detective">
                  ${player.name}
                </button>
              `).join('')}
            </div>
          </div>
        `;
      
      case 'doctor':
        return `
          <div class="night-action">
            <h3>💊 Proteger jogador:</h3>
            <div class="target-selection">
              ${alivePlayers.map(player => `
                <button class="target-btn" data-target="${player.id}" data-action="doctor">
                  ${player.name}
                </button>
              `).join('')}
            </div>
          </div>
        `;
      
      default:
        return '<p class="night-message">🌙 A cidade dorme... Aguarde o amanhecer.</p>';
    }
  }

  renderDayActions(gameData) {
    const alivePlayers = Object.entries(gameData.players)
      .filter(([id, player]) => player.alive && id !== this.gameManager.playerId)
      .map(([id, player]) => ({ id, ...player }));

    const votes = gameData.votes || {};
    const hasVoted = this.gameManager.playerId in votes;

    return `
      <div class="day-action">
        <h3>☀️ Votação para eliminação:</h3>
        ${hasVoted ? 
          `<p class="voted-message">Você já votou em: ${this.getPlayerName(gameData.players, votes[this.gameManager.playerId])}</p>` :
          `<div class="vote-selection">
            ${alivePlayers.map(player => `
              <button class="vote-btn" data-target="${player.id}">
                Votar em ${player.name}
              </button>
            `).join('')}
          </div>`
        }
        
        <div class="vote-count">
          <h4>Contagem de votos:</h4>
          ${this.renderVoteCount(gameData)}
        </div>
      </div>
    `;
  }

  renderVoteCount(gameData) {
    const votes = gameData.votes || {};
    const voteCount = {};
    
    Object.values(votes).forEach(target => {
      voteCount[target] = (voteCount[target] || 0) + 1;
    });

    return Object.entries(voteCount)
      .sort(([,a], [,b]) => b - a)
      .map(([playerId, count]) => `
        <div class="vote-item">
          ${this.getPlayerName(gameData.players, playerId)}: ${count} voto(s)
        </div>
      `).join('') || '<p>Nenhum voto ainda</p>';
  }

  // Métodos auxiliares
  getPhaseText(phase) {
    const phases = {
      waiting: '⏳ Aguardando jogadores',
      night: '🌙 Noite',
      day: '☀️ Dia',
      ended: '🏁 Jogo encerrado'
    };
    return phases[phase] || phase;
  }

  getRoleText(role) {
    const roles = {
      citizen: '👨‍💼 Cidadão',
      mafia: '🔪 Mafioso',
      detective: '🔍 Detetive',
      doctor: '💊 Médico'
    };
    return roles[role] || role;
  }

  getPlayerName(players, playerId) {
    return players[playerId]?.name || 'Jogador desconhecido';
  }

  // Event Bindings
  bindLobbyEvents() {
    document.getElementById('createRoom').addEventListener('click', async () => {
      const name = document.getElementById('hostName').value.trim();
      if (!name) {
        alert('Digite seu nome!');
        return;
      }
      
      try {
        const roomCode = await this.gameManager.createRoom(name);
        alert(`Sala criada! Código: ${roomCode}`);
        this.gameManager.listenToGame((snapshot) => {
          this.handleGameUpdate(snapshot.data());
        });
      } catch (error) {
        alert('Erro ao criar sala: ' + error.message);
      }
    });

    document.getElementById('joinRoom').addEventListener('click', async () => {
      const roomCode = document.getElementById('roomCode').value.trim().toUpperCase();
      const name = document.getElementById('playerName').value.trim();
      
      if (!roomCode || !name) {
        alert('Digite o código da sala e seu nome!');
        return;
      }
      
      try {
        await this.gameManager.joinRoom(roomCode, name);
        this.gameManager.listenToGame((snapshot) => {
          this.handleGameUpdate(snapshot.data());
        });
      } catch (error) {
        alert('Erro ao entrar na sala: ' + error.message);
      }
    });
  }

  bindWaitingRoomEvents() {
    const startBtn = document.getElementById('startGame');
    if (startBtn) {
      startBtn.addEventListener('click', async () => {
        try {
          await this.gameManager.distributeRoles(this.currentGameData.players);
          await this.gameManager.startGame();
        } catch (error) {
          alert('Erro ao iniciar jogo: ' + error.message);
        }
      });
    }

    document.getElementById('leaveRoom').addEventListener('click', () => {
      this.gameManager.stopListening();
      this.showLobby();
    });
  }

  bindGameEvents(gameData) {
    // Ações noturnas
    document.querySelectorAll('.target-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const target = btn.dataset.target;
        const action = btn.dataset.action;
        
        try {
          await this.gameManager.nightAction(action, target);
          btn.textContent = '✓ Ação realizada';
          btn.disabled = true;
        } catch (error) {
          alert('Erro ao realizar ação: ' + error.message);
        }
      });
    });

    // Votação
    document.querySelectorAll('.vote-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const target = btn.dataset.target;
        
        try {
          await this.gameManager.vote(target);
        } catch (error) {
          alert('Erro ao votar: ' + error.message);
        }
      });
    });

    // Chat
    const sendBtn = document.getElementById('sendMessage');
    const messageInput = document.getElementById('messageInput');
    
    if (sendBtn && messageInput) {
      const sendMessage = async () => {
        const message = messageInput.value.trim();
        if (message) {
          try {
            await this.gameManager.sendMessage(message);
            messageInput.value = '';
          } catch (error) {
            alert('Erro ao enviar mensagem: ' + error.message);
          }
        }
      };

      sendBtn.addEventListener('click', sendMessage);
      messageInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          sendMessage();
        }
      });
    }
  }

  // Atualizar interface com dados do jogo
  handleGameUpdate(gameData) {
    if (!gameData) return;
    
    this.currentGameData = gameData;
    
    switch (gameData.phase) {
      case 'waiting':
        this.showWaitingRoom(gameData);
        break;
      case 'night':
      case 'day':
        this.showGame(gameData);
        break;
      case 'ended':
        this.showGameEnd(gameData);
        break;
    }
  }

  showGameEnd(gameData) {
    const winner = gameData.gameState.winner;
    const winnerText = winner === 'mafia' ? '🔪 A Máfia Venceu!' : '👨‍💼 Os Cidadãos Venceram!';
    
    document.getElementById('app').innerHTML = `
      <div class="game-end">
        <h1>${winnerText}</h1>
        <div class="final-roles">
          <h3>Papéis revelados:</h3>
          ${Object.entries(gameData.players).map(([id, player]) => `
            <div class="role-reveal">
              ${player.name}: ${this.getRoleText(player.role)}
            </div>
          `).join('')}
        </div>
        <button id="newGame" class="new-game-btn">Novo Jogo</button>
      </div>
    `;

    document.getElementById('newGame').addEventListener('click', () => {
      this.gameManager.stopListening();
      this.showLobby();
    });
  }
}
```

### **4. CSS Styles (styles.css)**
```css
/* Reset e Base */
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
  background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%);
  min-height: 100vh;
  color: #fff;
}

#app {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

/* Lobby */
.lobby-container {
  text-align: center;
  max-width: 600px;
  width: 100%;
}

.lobby-container h1 {
  font-size: 3rem;
  margin-bottom: 2rem;
  text-shadow: 2px 2px 4px rgba(0,0,0,0.3);
}

.lobby-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2rem;
}

.option-card {
  background: rgba(255,255,255,0.1);
  padding: 2rem;
  border-radius: 15px;
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255,255,255,0.2);
}

.option-card h3 {
  margin-bottom: 1rem;
  color: #fff;
}

.option-card input {
  width: 100%;
  padding: 12px;
  margin: 8px 0;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  background: rgba(255,255,255,0.9);
}

.option-card button {
  width: 100%;
  padding: 12px;
  margin-top: 10px;
  border: none;
  border-radius: 8px;
  background: #4CAF50;
  color: white;
  font-size: 16px;
  font-weight: bold;
  cursor: pointer;
  transition: background 0.3s;
}

.option-card button:hover {
  background: #45a049;
}

/* Sala de Espera */
.waiting-room {
  text-align: center;
  max-width: 500px;
  width: 100%;
  background: rgba(255,255,255,0.1);
  padding: 2rem;
  border-radius: 15px;
  backdrop-filter: blur(10px);
}

.waiting-room h2 {
  margin-bottom: 1.5rem;
  font-size: 2rem;
}

.players-list {
  margin-bottom: 2rem;
}

.player-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px;
  margin: 5px 0;
  background: rgba(255,255,255,0.1);
  border-radius: 8px;
}

.host-badge {
  background: #ff9800;
  padding: 2px 8px;
  border-radius: 12px;
  font-size: 12px;
  font-weight: bold;
}

.start-btn {
  background: #4CAF50;
  color: white;
  border: none;
  padding: 15px 30px;
  border-radius: 8px;
  font-size: 18px;
  font-weight: bold;
  cursor: pointer;
  margin: 10px;
}

.leave-btn {
  background: #f44336;
  color: white;
  border: none;
  padding: 10px 20px;
  border-radius: 8px;
  cursor: pointer;
}

/* Jogo Principal */
.game-container {
  max-width: 1200px;
  width: 100%;
  height: 100vh;
  display: flex;
  flex-direction: column;
}

.game-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem;
  background: rgba(0,0,0,0.3);
  border-radius: 10px;
  margin-bottom: 1rem;
}

.phase-indicator {
  font-size: 1.5rem;
  font-weight: bold;
  padding: 10px 20px;
  border-radius: 25px;
}

.phase-indicator.night {
  background: #2c3e50;
  color: #ecf0f1;
}

.phase-indicator.day {
  background: #f39c12;
  color: #fff;
}

.player-role {
  font-size: 1.2rem;
}

.role-citizen { color: #3498db; }
.role-mafia { color: #e74c3c; }
.role-detective { color: #9b59b6; }
.role-doctor { color: #2ecc71; }

.game-content {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 1rem;
}

.players-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 1rem;
  align-content: start;
}

.player-card {
  background: rgba(255,255,255,0.1);
  padding: 1rem;
  border-radius: 10px;
  text-align: center;
  border: 2px solid transparent;
  transition: all 0.3s;
}

.player-card.current-player {
  border-color: #4CAF50;
  background: rgba(76, 175, 80, 0.2);
}

.player-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 5px 15px rgba(0,0,0,0.3);
}

.player-name {
  font-weight: bold;
  margin-bottom: 0.5rem;
}

.player-status {
  font-size: 2rem;
}

.game-actions {
  background: rgba(255,255,255,0.1);
  padding: 1rem;
  border-radius: 10px;
  margin-bottom: 1rem;
}

.night-action, .day-action {
  text-align: center;
}

.target-selection, .vote-selection {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 1rem;
}

.target-btn, .vote-btn {
  padding: 10px;
  border: none;
  border-radius: 5px;
  background: #3498db;
  color: white;
  cursor: pointer;
  transition: background 0.3s;
}

.target-btn:hover, .vote-btn:hover {
  background: #2980b9;
}

.target-btn:disabled {
  background: #95a5a6;
  cursor: not-allowed;
}

.vote-count {
  margin-top: 1rem;
  padding: 1rem;
  background: rgba(0,0,0,0.2);
  border-radius: 8px;
}

.vote-item {
  padding: 5px;
  margin: 2px 0;
  background: rgba(255,255,255,0.1);
  border-radius: 4px;
}

/* Chat */
.chat-container {
  background: rgba(255,255,255,0.1);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  height: 400px;
}

.messages {
  flex: 1;
  padding: 1rem;
  overflow-y: auto;
  border-bottom: 1px solid rgba(255,255,255,0.2);
}

.message {
  margin-bottom: 0.5rem;
  padding: 5px;
  background: rgba(255,255,255,0.1);
  border-radius: 5px;
}

.chat-input {
  display: flex;
  padding: 1rem;
}

.chat-input input {
  flex: 1;
  padding: 10px;
  border: none;
  border-radius: 5px 0 0 5px;
  background: rgba(255,255,255,0.9);
}

.chat-input button {
  padding: 10px 15px;
  border: none;
  border-radius: 0 5px 5px 0;
  background: #4CAF50;
  color: white;
  cursor: pointer;
}

/* Game End */
.game-end {
  text-align: center;
  max-width: 600px;
  width: 100%;
  background: rgba(255,255,255,0.1);
  padding: 2rem;
  border-radius: 15px;
  backdrop-filter: blur(10px);
}

.game-end h1 {
  font-size: 2.5rem;
  margin-bottom: 2rem;
}

.final-roles {
  margin-bottom: 2rem;
}

.role-reveal {
  padding: 10px;
  margin: 5px 0;
  background: rgba(255,255,255,0.1);
  border-radius: 8px;
}

.new-game-btn {
  background: #4CAF50;
  color: white;
  border: none;
  padding: 15px 30px;
  border-radius: 8px;
  font-size: 18px;
  font-weight: bold;
  cursor: pointer;
}

/* Responsive */
@media (max-width: 768px) {
  .lobby-options {
    grid-template-columns: 1fr;
  }
  
  .game-content {
    grid-template-columns: 1fr;
  }
  
  .players-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  
  .game-header {
    flex-direction: column;
    gap: 1rem;
  }
}
```

### **5. Main App (app.js)**
```javascript
import { initAuth } from './firebase-config.js';
import { GameManager } from './game-logic.js';
import { UIManager } from './ui-components.js';

class CidadeDormeApp {
  constructor() {
    this.gameManager = new GameManager();
    this.uiManager = new UIManager(this.gameManager);
  }

  async init() {
    try {
      // Inicializar autenticação Firebase
      await initAuth();
      console.log('Firebase inicializado com sucesso');
      
      // Mostrar tela inicial
      this.uiManager.showLobby();
      
    } catch (error) {
      console.error('Erro ao inicializar app:', error);
      alert('Erro ao conectar com o servidor. Recarregue a página.');
    }
  }
}

// Inicializar app quando DOM estiver pronto
document.addEventListener('DOMContentLoaded', () => {
  const app = new CidadeDormeApp();
  app.init();
});
```

### **6. HTML Principal (index.html)**
```html
<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>🌙 Cidade Dorme - Jogo Online</title>
    <link rel="stylesheet" href="styles.css">
    <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🌙</text></svg>">
</head>
<body>
    <div id="app">
        <div class="loading">
            <h2>🌙 Carregando Cidade Dorme...</h2>
        </div>
    </div>

    <!-- Firebase SDK -->
    <script type="module">
        import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
        import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
        import { getAuth } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
        
        // Tornar Firebase disponível globalmente
        window.Firebase = { initializeApp, getFirestore, getAuth };
    </script>
    
    <!-- App Principal -->
    <script type="module" src="app.js"></script>
</body>
</html>
```

### **7. Configuração Firebase (firebase.json)**
```json
{
  "hosting": {
    "public": "public",
    "ignore": [
      "firebase.json",
      "**/.*",
      "**/node_modules/**"
    ],
    "rewrites": [
      {
        "source": "**",
        "destination": "/index.html"
      }
    ]
  },
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  }
}
```

### **8. Package.json**
```json
{
  "name": "cidade-dorme",
  "version": "1.0.0",
  "description": "Jogo Cidade Dorme multiplayer online",
  "main": "public/app.js",
  "scripts": {
    "dev": "firebase serve",
    "build": "echo 'No build needed for vanilla JS'",
    "deploy": "firebase deploy"
  },
  "dependencies": {},
  "devDependencies": {
    "firebase-tools": "^13.0.0"
  }
}
```

## **INSTRUÇÕES DE IMPLEMENTAÇÃO**

### **Passo 1: Setup Firebase**
1. Criar projeto no Firebase Console
2. Ativar Firestore Database
3. Ativar Authentication (Anonymous)
4. Ativar Hosting
5. Configurar regras de segurança
6. Copiar credenciais para firebase-config.js

### **Passo 2: Lógica do Jogo**
1. Implementar todas as classes e métodos
2. Adicionar validações de estado
3. Implementar lógica de vitória/derrota
4. Adicionar tratamento de erros

### **Passo 3: Interface**
1. Criar todas as telas conforme especificado
2. Implementar responsividade
3. Adicionar animações e transições
4. Testar em diferentes dispositivos

### **Passo 4: Deploy**
1. Instalar Firebase CLI
2. Configurar projeto local
3. Fazer deploy para Firebase Hosting
4. Testar em produção

## **FUNCIONALIDADES EXTRAS (Implementar se houver tempo)**
- Sistema de ranking
- Histórico de partidas
- Diferentes modos de jogo
- Sons e efeitos visuais
- Sistema de amigos
- Chat de voz

## **VALIDAÇÕES OBRIGATÓRIAS**
- Mínimo 4 jogadores para iniciar
- Máximo 8 jogadores por sala
- Validação de nomes únicos
- Prevenção de ações inválidas
- Reconexão automática
- Tratamento de desconexões

**IMPORTANTE**: Substitua todas as credenciais do Firebase pelas reais do seu projeto antes de fazer deploy!

Mas gostaria de expandir o máximo de jogadores para 15 e não apenas 8.

---

## Conversa 2

### Pergunta:

PS C:\Dev\Jogos\CidadeDorme\CidadeDorme> npm install
npm : O arquivo C:\Program Files\nodejs\npm.ps1 não pode ser carregado porque a execução de scripts foi desabilitada
neste sistema. Para obter mais informações, consulte about_Execution_Policies em
https://go.microsoft.com/fwlink/?LinkID=135170.
No linha:1 caractere:1
+ npm install
+ ~~~
    + CategoryInfo          : ErrodeSegurança: (:) [], PSSecurityException
    + FullyQualifiedErrorId : UnauthorizedAccess
PS C:\Dev\Jogos\CidadeDorme\CidadeDorme>

**Data:** 11/11/2025 16:44:02

### Resposta:

PS C:\Dev\Jogos\CidadeDorme\CidadeDorme> npm install
npm : O arquivo C:\Program Files\nodejs\npm.ps1 não pode ser carregado porque a execução de scripts foi desabilitada
neste sistema. Para obter mais informações, consulte about_Execution_Policies em
https://go.microsoft.com/fwlink/?LinkID=135170.
No linha:1 caractere:1
+ npm install
+ ~~~
    + CategoryInfo          : ErrodeSegurança: (:) [], PSSecurityException
    + FullyQualifiedErrorId : UnauthorizedAccess
PS C:\Dev\Jogos\CidadeDorme\CidadeDorme>

---

## Conversa 3

### Pergunta:

PS C:\Dev\Jogos\CidadeDorme\CidadeDorme> npm run dev

> cidade-dorme@1.0.0 dev
> firebase serve


Error: Request to https://cloudresourcemanager.googleapis.com/v1/projects/cidadedorme-3e7b7 had HTTP Error: 403, The caller does not have permission
PS C:\Dev\Jogos\CidadeDorme\CidadeDorme>


**Data:** 11/11/2025 16:49:25

### Resposta:

PS C:\Dev\Jogos\CidadeDorme\CidadeDorme> npm run dev

> cidade-dorme@1.0.0 dev
> firebase serve


Error: Request to https://cloudresourcemanager.googleapis.com/v1/projects/cidadedorme-3e7b7 had HTTP Error: 403, The caller does not have permission
PS C:\Dev\Jogos\CidadeDorme\CidadeDorme>


---

## Conversa 4

### Pergunta:

=== Serving from 'C:\Dev\Jogos\CidadeDorme\CidadeDorme'...

i  hosting[cidaded-5bb06]: Serving hosting files from: public
+  hosting[cidaded-5bb06]: Local server: http://localhost:5000
i  hosting: ::1 - - [11/Nov/2025:19:51:57 +0000] "GET / HTTP/1.1" 200 641 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:57 +0000] "GET /app.js HTTP/1.1" 200 786 "http://localhost:5000/" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:57 +0000] "GET /styles.css HTTP/1.1" 200 - "http://localhost:5000/" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:58 +0000] "GET /firebase-config.js HTTP/1.1" 200 - "http://localhost:5000/app.js" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:58 +0000] "GET /game-logic.js HTTP/1.1" 200 - "http://localhost:5000/app.js" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:58 +0000] "GET /ui-components.js HTTP/1.1" 200 - "http://localhost:5000/app.js" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:52:05 +0000] "GET / HTTP/1.1" 200 641 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:52:05 +0000] "GET /firebase-config.js HTTP/1.1" 200 - "http://localhost:5000/app.js" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"

**Data:** 11/11/2025 16:52:55

### Resposta:

=== Serving from 'C:\Dev\Jogos\CidadeDorme\CidadeDorme'...

i  hosting[cidaded-5bb06]: Serving hosting files from: public
+  hosting[cidaded-5bb06]: Local server: http://localhost:5000
i  hosting: ::1 - - [11/Nov/2025:19:51:57 +0000] "GET / HTTP/1.1" 200 641 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:57 +0000] "GET /app.js HTTP/1.1" 200 786 "http://localhost:5000/" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:57 +0000] "GET /styles.css HTTP/1.1" 200 - "http://localhost:5000/" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:58 +0000] "GET /firebase-config.js HTTP/1.1" 200 - "http://localhost:5000/app.js" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:58 +0000] "GET /game-logic.js HTTP/1.1" 200 - "http://localhost:5000/app.js" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:51:58 +0000] "GET /ui-components.js HTTP/1.1" 200 - "http://localhost:5000/app.js" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:52:05 +0000] "GET / HTTP/1.1" 200 641 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"
i  hosting: ::1 - - [11/Nov/2025:19:52:05 +0000] "GET /firebase-config.js HTTP/1.1" 200 - "http://localhost:5000/app.js" "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/122.0.0.0 (Edition std-2)"

---

## Conversa 5

### Pergunta:

base.js:1  [2025-11-11T19:57:56.682Z]  @firebase/firestore: Firestore (10.7.1): Could not reach Cloud Firestore backend. Connection failed 1 times. Most recent error: FirebaseError: [code=permission-denied]: Cloud Firestore API has not been used in project cidaded-5bb06 before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=cidaded-5bb06 then retry. If you enabled this API recently, wait a few minutes for the action to propagate to our systems and retry.
This typically indicates that your device does not have a healthy Internet connection at the moment. The client will operate in offline mode until it is able to successfully connect to the backend.

**Data:** 11/11/2025 16:58:20

### Resposta:

base.js:1  [2025-11-11T19:57:56.682Z]  @firebase/firestore: Firestore (10.7.1): Could not reach Cloud Firestore backend. Connection failed 1 times. Most recent error: FirebaseError: [code=permission-denied]: Cloud Firestore API has not been used in project cidaded-5bb06 before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=cidaded-5bb06 then retry. If you enabled this API recently, wait a few minutes for the action to propagate to our systems and retry.
This typically indicates that your device does not have a healthy Internet connection at the moment. The client will operate in offline mode until it is able to successfully connect to the backend.

---

## Conversa 6

### Pergunta:

Seguinte, precisarei colocar todo o conteudo da nossa pasta raiz em uma nova pasta, pois vamos criar uma outra variante de Cidade ?Dorme com outra temática, as duas pastas terão o nome de Cidade e outra de Oasis, este projeto pode ser colocado em Cidade e daqui a pouco puxo outro jogo na pasta Oasis. Sacou?

**Data:** 12/11/2025 09:35:34

### Resposta:

Seguinte, precisarei colocar todo o conteudo da nossa pasta raiz em uma nova pasta, pois vamos criar uma outra variante de Cidade ?Dorme com outra temática, as duas pastas terão o nome de Cidade e outra de Oasis, este projeto pode ser colocado em Cidade e daqui a pouco puxo outro jogo na pasta Oasis. Sacou?

---

## Conversa 7

### Pergunta:

Pode criar a nova pasta Oasis

**Data:** 12/11/2025 09:36:56

### Resposta:

Pode criar a nova pasta Oasis

---

## Conversa 8

### Pergunta:

Nesta pasta Oasis vamos fazer algo parecido com o Cidade Dorme, mas com os personagens e regras a seguir:

Personagens: 

- Fiel Católico: Sua função é vigiar sua vida de oração e ficar
atento a todas as investidas do inimigo, o Fiel terá a missão
de eliminar um potencial risco a sua alma a cada vez que o
Oásis Acorda. O seu time é os Fiéis.

- Pagão: Sua função é perder as almas dos fiéis católicos, ele
agirá ardilosamente quando o Oásis Dormir, pois é nas trevas
que o inimigo age. A cada noite, os pagãos se unirão e
escolherão uma vítima para ser eliminada. Durante o dia
deverão se portar como um Fiel Católico e tentar não ser
eliminado. O seu time é os Pagãos.

- Anjo da Guarda: Sua função é proteger uma criatura, seja ela
um fiel, pagão ou a si mesmo. A proteção do Anjo da Guarda livrará
o Fiel escolhido da eliminação caso ele(fiel) tenha sido
escolhido pelos pagãos, não ocorrendo uma eliminação dos
fiéis naquela noite. O seu time é os Fiéis.

-  Papa: Sua função é pastorear os fiéis, toda noite o Papa
poderá escolher um Fiel para saber qual a índole daquela
alma, caso seja boa, o narrador fará sinal de positivo, caso
ruim, fará sinal de negativo.
Não é obrigatório que ele revele sua função durante o dia,
ele pode tentar argumentar e influenciar em segredo, ou
revelar sua identidade caso seja necessário para contra
argumentar contra o papa-falso, mas cuidado, ao fazer isso
colocará um alvo em suas costas. O seu time é os Fiéis.

- Totus Tuus: Sua função é converter o pagão que escolher
você como vítima de perdição na noite. Você não é eliminado
pela escolha de todos os pagãos. Como um bom consagrado
a Virgem Maria, sua alma é penitente e sua vida de oração é
forte. O seu time é os Fiéis.

- Agnóstico: Este é zoado, sua função é quase que de um bobo
da corte, por ser uma pessoa não resolvida, que não sabe no
que acredita e que está aberta a qualquer ideologia ou
religião, ele mais confunde do que acerta. Sua única função é
confundir os outros jogadores. Uma função especial do
Agnóstico é atribular o jogo, trocando pelo menos uma vez
por jogo quem é eliminado ou não. O seu time é os Fiéis(por
increça que parível hahaha).

REGRAS
O narrador embaralha as cartas dos personagens e distribui a cada
um dos jogadores.
O jogador olhará sua carta e deixará no chão virada para baixo a
sua frente.
O narrador iniciar a partida dizendo: Oásis Dorme!
Todos deverão fechar os seus olhos e não abrir até que o narrador
diga para abrir.
Começa então a ordem das jogadas noturnas, na seguinte ordem:
1. O narrador chama: Pagãos acordem!
Os pagãos devem abrir seus olhos e se identificarem olhando
uns para o outros, na primeira noite, os 3 deverão entrar em
consenso e escolher para que um deles seja o falso papa,
após isso deverão escolher em consenso também quem será
eliminado nesta noite. Após a escolha o narrador diz: Pagãos
dormem. E os pagãos fecham os olhos.
2. O narrador chama um pagão pelo título(Comunistinha,
Ateuzinho ou Maçonzinho): Comunistinha acorda!
O pagão escolhido deverá escolher um Fiel para lhe causar
incomodo, se o fiel que ele escolher for o Totus Tuus, este é
convertido para Fiel Católico e o narrador trocará a carta do
jogador, e o jogo continua, e este jogador não acordará mais
juntamente com os outros pagãos. O narrador diz:
Comunistinha Dorme! E o jogador fecha os seus olhos.
3. O Narrador chama o Anjo: Anjo da Guarda acorde!
O Anjo da Guarda abre os olhos e escolhe um jogador para
proteger ou a si mesmo. O narrador diz Anjo dorme. O
jogador volta a fechar os olhos.
4. O Narrador chama o Papa: Papa acorde!
O Papa abrirá o olhos e escolherá um jogador para saber a
índole da alma, o narrador fará sinal de positivo ou negativo
conforme o time do jogador escolhido. O Narrador então diz:
Papa dorme. E o jogador fecha os olhos novamente.
5. O Narrador chama o Agnóstico: Agnóstico acorde!
O Narrador irá apontar para o Fiel que foi escolhido pelos
pagãos e dirá: Esta pobre alma não vigiou, e esta perto de ser
eliminada, você gostaria de alertá-la? Se a resposta for sim, a
pessoa não será eliminada, mas com efeito ele terá que
escolher outro jogador(inclusive os pagãos) para ser
eliminado no lugar do Fiel. Caso o Agnóstico não queira
salvar o Fiel a ser eliminado, o narrador pede que ele escolha
dois jogadores para trocar as cartas. O Narrador troca as
cartas e diz: Agnóstico Dorme. O jogador volta a fechar os
olhos.
6. A noite se encerra e o Narrador diz: Oásis Acorda!
Todos então abrem os seus olhos, o narrador informa(pode
ser de forma bem dramática) quem foram os eliminados da
noite e abre o tempo de discussão(a ser definido). Após o
tempo de discussão, será realizado uma votação para eliminar
uma possível ameaça aos fiéis, caso os votos não somem 50%
+ 1, ninguém é eliminado e o narrador se prepara para uma
nova rodada.
Não é permitido que o jogador revele o seu papel, a não ser que
seja o Papa ou o Falso Papa, estes poderão se revelar para os
outros durante o dia, caso ele achar que seja necessário para
argumentar ou influenciar.
O jogo termina quando todos os pagãos forem eliminados ou
quando a quantidade de fiel for igual a quantidade de pagão no
jogo.

Perceba que este jogo foi idealizado por mim e eu criei primeiramente em cartas, poderia ajustar para um jogo online nos mesmo moldes que fizemos o Cidade Dorme?

No arquivo de Rules poderia documentar o que cada método faz para que possamos dar a devida manutenção?

Qualquer dúvida pode me perguntar que vou auxiliando.

**Data:** 12/11/2025 09:44:40

### Resposta:

Nesta pasta Oasis vamos fazer algo parecido com o Cidade Dorme, mas com os personagens e regras a seguir:

Personagens: 

- Fiel Católico: Sua função é vigiar sua vida de oração e ficar
atento a todas as investidas do inimigo, o Fiel terá a missão
de eliminar um potencial risco a sua alma a cada vez que o
Oásis Acorda. O seu time é os Fiéis.

- Pagão: Sua função é perder as almas dos fiéis católicos, ele
agirá ardilosamente quando o Oásis Dormir, pois é nas trevas
que o inimigo age. A cada noite, os pagãos se unirão e
escolherão uma vítima para ser eliminada. Durante o dia
deverão se portar como um Fiel Católico e tentar não ser
eliminado. O seu time é os Pagãos.

- Anjo da Guarda: Sua função é proteger uma criatura, seja ela
um fiel, pagão ou a si mesmo. A proteção do Anjo da Guarda livrará
o Fiel escolhido da eliminação caso ele(fiel) tenha sido
escolhido pelos pagãos, não ocorrendo uma eliminação dos
fiéis naquela noite. O seu time é os Fiéis.

-  Papa: Sua função é pastorear os fiéis, toda noite o Papa
poderá escolher um Fiel para saber qual a índole daquela
alma, caso seja boa, o narrador fará sinal de positivo, caso
ruim, fará sinal de negativo.
Não é obrigatório que ele revele sua função durante o dia,
ele pode tentar argumentar e influenciar em segredo, ou
revelar sua identidade caso seja necessário para contra
argumentar contra o papa-falso, mas cuidado, ao fazer isso
colocará um alvo em suas costas. O seu time é os Fiéis.

- Totus Tuus: Sua função é converter o pagão que escolher
você como vítima de perdição na noite. Você não é eliminado
pela escolha de todos os pagãos. Como um bom consagrado
a Virgem Maria, sua alma é penitente e sua vida de oração é
forte. O seu time é os Fiéis.

- Agnóstico: Este é zoado, sua função é quase que de um bobo
da corte, por ser uma pessoa não resolvida, que não sabe no
que acredita e que está aberta a qualquer ideologia ou
religião, ele mais confunde do que acerta. Sua única função é
confundir os outros jogadores. Uma função especial do
Agnóstico é atribular o jogo, trocando pelo menos uma vez
por jogo quem é eliminado ou não. O seu time é os Fiéis(por
increça que parível hahaha).

REGRAS
O narrador embaralha as cartas dos personagens e distribui a cada
um dos jogadores.
O jogador olhará sua carta e deixará no chão virada para baixo a
sua frente.
O narrador iniciar a partida dizendo: Oásis Dorme!
Todos deverão fechar os seus olhos e não abrir até que o narrador
diga para abrir.
Começa então a ordem das jogadas noturnas, na seguinte ordem:
1. O narrador chama: Pagãos acordem!
Os pagãos devem abrir seus olhos e se identificarem olhando
uns para o outros, na primeira noite, os 3 deverão entrar em
consenso e escolher para que um deles seja o falso papa,
após isso deverão escolher em consenso também quem será
eliminado nesta noite. Após a escolha o narrador diz: Pagãos
dormem. E os pagãos fecham os olhos.
2. O narrador chama um pagão pelo título(Comunistinha,
Ateuzinho ou Maçonzinho): Comunistinha acorda!
O pagão escolhido deverá escolher um Fiel para lhe causar
incomodo, se o fiel que ele escolher for o Totus Tuus, este é
convertido para Fiel Católico e o narrador trocará a carta do
jogador, e o jogo continua, e este jogador não acordará mais
juntamente com os outros pagãos. O narrador diz:
Comunistinha Dorme! E o jogador fecha os seus olhos.
3. O Narrador chama o Anjo: Anjo da Guarda acorde!
O Anjo da Guarda abre os olhos e escolhe um jogador para
proteger ou a si mesmo. O narrador diz Anjo dorme. O
jogador volta a fechar os olhos.
4. O Narrador chama o Papa: Papa acorde!
O Papa abrirá o olhos e escolherá um jogador para saber a
índole da alma, o narrador fará sinal de positivo ou negativo
conforme o time do jogador escolhido. O Narrador então diz:
Papa dorme. E o jogador fecha os olhos novamente.
5. O Narrador chama o Agnóstico: Agnóstico acorde!
O Narrador irá apontar para o Fiel que foi escolhido pelos
pagãos e dirá: Esta pobre alma não vigiou, e esta perto de ser
eliminada, você gostaria de alertá-la? Se a resposta for sim, a
pessoa não será eliminada, mas com efeito ele terá que
escolher outro jogador(inclusive os pagãos) para ser
eliminado no lugar do Fiel. Caso o Agnóstico não queira
salvar o Fiel a ser eliminado, o narrador pede que ele escolha
dois jogadores para trocar as cartas. O Narrador troca as
cartas e diz: Agnóstico Dorme. O jogador volta a fechar os
olhos.
6. A noite se encerra e o Narrador diz: Oásis Acorda!
Todos então abrem os seus olhos, o narrador informa(pode
ser de forma bem dramática) quem foram os eliminados da
noite e abre o tempo de discussão(a ser definido). Após o
tempo de discussão, será realizado uma votação para eliminar
uma possível ameaça aos fiéis, caso os votos não somem 50%
+ 1, ninguém é eliminado e o narrador se prepara para uma
nova rodada.
Não é permitido que o jogador revele o seu papel, a não ser que
seja o Papa ou o Falso Papa, estes poderão se revelar para os
outros durante o dia, caso ele achar que seja necessário para
argumentar ou influenciar.
O jogo termina quando todos os pagãos forem eliminados ou
quando a quantidade de fiel for igual a quantidade de pagão no
jogo.

Perceba que este jogo foi idealizado por mim e eu criei primeiramente em cartas, poderia ajustar para um jogo online nos mesmo moldes que fizemos o Cidade Dorme?

No arquivo de Rules poderia documentar o que cada método faz para que possamos dar a devida manutenção?

Qualquer dúvida pode me perguntar que vou auxiliando.

---

## Conversa 9

### Pergunta:

- não acho que a proteção do anjo tem que ser declarada.

- a investigação do papa não precisa do Oasis acordar para ele ver a indole, pode pintar o card do investigado de azul caso não seja pagão e de vermelho caso seja pagão, não exatamente pintar mas contornar de com a cor.

- mesmo com a tela esmaecida, estou conseguindo realizar ações que não deveriam ser permitidas, se minha tela está esmaecida todos os botões devem ficar desabilitados, menos o de sair.

futuramente vou trocar muitas coisas por imagens, tenho bastante coisa pronta aqui, mas vamos deixar funcional e depois podemos alterar a UI.

**Data:** 12/11/2025 12:38:53

### Resposta:

Estou de acordo, pode implementar

---

## Conversa 10

### Pergunta:

poderiamos tbm trocar o fundo da tela de acordo com os estágios do oasis, quando o Oasis estiver acordado o fundo pode ser o que esá hoje com o  degrade laranjado, agora quando o oasis dormir pode ser um degrade com um azul marinho, o que acha?

**Data:** 12/11/2025 12:47:28

### Resposta:

- não acho que a proteção do anjo tem que ser declarada.

- a investigação do papa não precisa do Oasis acordar para ele ver a indole, pode pintar o card do investigado de azul caso não seja pagão e de vermelho caso seja pagão, não exatamente pintar mas contornar de com a cor.

- mesmo com a tela esmaecida, estou conseguindo realizar ações que não deveriam ser permitidas, se minha tela está esmaecida todos os botões devem ficar desabilitados, menos o de sair.

futuramente vou trocar muitas coisas por imagens, tenho bastante coisa pronta aqui, mas vamos deixar funcional e depois podemos alterar a UI.

---

## Conversa 11

### Pergunta:

eu não entendi uma coisa.... isso aqui abaixo, foi feito?

- não acho que a proteção do anjo tem que ser declarada.

- a investigação do papa não precisa do Oasis acordar para ele ver a indole, pode pintar o card do investigado de azul caso não seja pagão e de vermelho caso seja pagão, não exatamente pintar mas contornar de com a cor.

- mesmo com a tela esmaecida, estou conseguindo realizar ações que não deveriam ser permitidas, se minha tela está esmaecida todos os botões devem ficar desabilitados, menos o de sair.

futuramente vou trocar muitas coisas por imagens, tenho bastante coisa pronta aqui, mas vamos deixar funcional e depois podemos alterar a UI.

**Data:** 12/11/2025 12:49:29

### Resposta:

poderiamos tbm trocar o fundo da tela de acordo com os estágios do oasis, quando o Oasis estiver acordado o fundo pode ser o que esá hoje com o  degrade laranjado, agora quando o oasis dormir pode ser um degrade com um azul marinho, o que acha?

---

## Conversa 12

### Pergunta:

eu não entendi uma coisa.... isso aqui abaixo, foi feito?

- não acho que a proteção do anjo tem que ser declarada quando o Oasis acordar.

- a investigação do papa não precisa do Oasis acordar para ele ver a indole, pode pintar o card do investigado de azul caso não seja pagão e de vermelho caso seja pagão, não exatamente pintar mas contornar de com a cor.

- mesmo com a tela esmaecida, estou conseguindo realizar ações que não deveriam ser permitidas, se minha tela está esmaecida todos os botões devem ficar desabilitados, menos o de sair.

futuramente vou trocar muitas coisas por imagens, tenho bastante coisa pronta aqui, mas vamos deixar funcional e depois podemos alterar a UI.

**Data:** 12/11/2025 12:51:01

### Resposta:

eu não entendi uma coisa.... isso aqui abaixo, foi feito?

- não acho que a proteção do anjo tem que ser declarada.

- a investigação do papa não precisa do Oasis acordar para ele ver a indole, pode pintar o card do investigado de azul caso não seja pagão e de vermelho caso seja pagão, não exatamente pintar mas contornar de com a cor.

- mesmo com a tela esmaecida, estou conseguindo realizar ações que não deveriam ser permitidas, se minha tela está esmaecida todos os botões devem ficar desabilitados, menos o de sair.

futuramente vou trocar muitas coisas por imagens, tenho bastante coisa pronta aqui, mas vamos deixar funcional e depois podemos alterar a UI.

---

## Conversa 13

### Pergunta:

Pode adicionar mais uma funcionalidade para o Papa e o Falso Papa, um botão para declarar que ele é o papa? quando o papa ou falso papa  apertar este botão(somente habilitado quando o oasis estiver acordado) um popup de alerta deverá ir para todos os outros jogadores e ficar marcado em algum lugar esta informação "Jogador fulano se declara como papa", caso os dois tanto papa como falso papa se declararem as duas informações ficaram visiveis a todos da mesma forma. o botão de declaração ficará a disposição de todos os jogadores, caso um jogador que não é o papa e nem o falso papa apertar, deverá aparecer um alerta para o jogador dizendo que ele não é papa e nem falso papa e que esta ação poderá complicar e confundir os jogadores, e pergunta se deseja mesmo confirmar declaração.... podendo assim ter varios papas declarados.

**Data:** 12/11/2025 12:56:59

### Resposta:

lembrando que o papa pode reinvestigar qualquer um, até pq os papeis podem mudar. Caso o papel do papa seja trocado, toda a investigação é resetada, ou seja, o próximo papa não poderá ver os inqueridos do papa anterior.

---

## Conversa 14

### Pergunta:

Seguinte, pode ver na imagem que o texto de botões e o texto que fica na area de ações está sem contraste quando o estamos na noirte do Oasis, poderia melhorar os contrastes?

**Data:** 12/11/2025 13:01:45

### Resposta:

Pode adicionar mais uma funcionalidade para o Papa e o Falso Papa, um botão para declarar que ele é o papa? quando o papa ou falso papa  apertar este botão(somente habilitado quando o oasis estiver acordado) um popup de alerta deverá ir para todos os outros jogadores e ficar marcado em algum lugar esta informação "Jogador fulano se declara como papa", caso os dois tanto papa como falso papa se declararem as duas informações ficaram visiveis a todos da mesma forma. o botão de declaração ficará a disposição de todos os jogadores, caso um jogador que não é o papa e nem o falso papa apertar, deverá aparecer um alerta para o jogador dizendo que ele não é papa e nem falso papa e que esta ação poderá complicar e confundir os jogadores, e pergunta se deseja mesmo confirmar declaração.... podendo assim ter varios papas declarados.

---

## Conversa 15

### Pergunta:

veja a imagm, temos 4 jogadores, eu cliquei em iniciar oasis e não saiu desta tela, cliquei em Iniciar mais uma vez e disse que o jogo ja estava em andamento

**Data:** 12/11/2025 18:22:21

### Resposta:

continue a fase 1 de onde foi interrompido

---

## Conversa 16

### Pergunta:

Firebase inicializado com sucesso
game-logic.js:1405 [Session] Procurando sessão com prefixo: oasisSession:player_ce1e7202-4bbd-4999-a169-dcd3d87d313b
game-logic.js:1435 [Session] Nenhuma sessão encontrada
app.js:17 [App] Sessão encontrada: null
app.js:46 [App] Nenhuma sessão encontrada, mostrando lobby
game-logic.js:1466 [Session] Sessão salva: Object
ui-components.js:132  Uncaught ReferenceError: currentRoleDisplay is not defined
    at UIManager.showGame (ui-components.js:132:64)
    at UIManager.handleGameUpdate (ui-components.js:1378:14)
    at Array.<anonymous> (ui-components.js:927:16)
    at next (reference_impl.ts:714:7)
    at bundle_reader_impl.ts:43:3
ui-components.js:132  Uncaught ReferenceError: currentRoleDisplay is not defined
    at UIManager.showGame (ui-components.js:132:64)
    at ui-components.js:1480:16

**Data:** 12/11/2025 18:46:31

### Resposta:

Certo, poderia desfazer a fase 1 inteira e deixar como estava eu vou commitar a versão para deixar funcional

---

