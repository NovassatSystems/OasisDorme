import { MAX_PLAYERS, MIN_PLAYERS, getNightActionsStatus, getCurrentActivePlayer } from './game-logic.js';

const CHARACTER_ASSET_BASE = '/assets/characters';

export class UIManager {
  constructor(gameManager) {
    this.gameManager = gameManager;
    this.currentGameData = null;
    this.activeNightFocus = null;
    this.nightFocusKey = null;
    this.nightFocusHoldUntil = 0;
    this.nightFocusTimeout = null;
    this.nightFocusDelay = 2000;
    this.pendingAgnosticMode = null;
    this.pendingAgnosticSelection = {
      redirectTarget: null,
      swapFirst: null,
      swapSecond: null
    };
    // Temporizador de ações noturnas
    this.nightActionTimer = null;
    this.nightActionTimerInterval = null;
    this.nightActionTimerStartTime = null;
    this.nightActionTimerActionId = null;
    this.NIGHT_ACTION_TIMEOUT = 60000; // 60 segundos
  }

  showLobby(onShow) {
    document.getElementById('app').innerHTML = `
      <div class="lobby-container">
        <h1>🏜️ Oásis Dorme</h1>
        <p>Organize seus fiéis, vigie os pagãos e mantenha a fé viva.</p>
        <div class="lobby-options">
          <div class="option-card">
            <h3>Criar Novo Oásis</h3>
            <input type="text" id="hostName" placeholder="Seu nome" maxlength="20">
            <button id="createRoom">Criar Sala</button>
          </div>
          <div class="option-card">
            <h3>Entrar em um Oásis</h3>
            <input type="text" id="roomCode" placeholder="Código da sala" maxlength="6">
            <input type="text" id="playerName" placeholder="Seu nome" maxlength="20">
            <button id="joinRoom">Entrar</button>
          </div>
        </div>
      </div>
    `;

    if (typeof onShow === 'function') {
      onShow();
    }

    this.bindLobbyEvents();
  }

  showWaitingRoom(gameData) {
    const players = Object.values(gameData.players || {});
    const isHost = gameData.players?.[this.gameManager.playerId]?.isHost;

    document.getElementById('app').innerHTML = `
      <div class="waiting-room">
        <h2>Oásis: ${this.gameManager.gameId}</h2>
        <p>Jogadores necessários para iniciar: ${MIN_PLAYERS}</p>
        <div class="players-list">
          <h3>Peregrinos (${players.length}/${MAX_PLAYERS})</h3>
          ${players.map((player) => `
            <div class="player-item">
              <span>${player.name}</span>
              ${player.isHost ? '<span class="host-badge">HOST</span>' : ''}
            </div>
          `).join('')}
        </div>
        ${isHost && players.length >= MIN_PLAYERS ?
        '<button id="startGame" class="start-btn">Iniciar o Oásis</button>' :
        `<p class="waiting-text">${players.length < MIN_PLAYERS ? 'Aguardando mais peregrinos...' : 'Esperando o host iniciar.'}</p>`
      }
        <button id="leaveRoom" class="leave-btn">Sair</button>
      </div>
    `;

    this.bindWaitingRoomEvents();
  }

  showGame(gameData) {
    const currentPlayer = gameData.players?.[this.gameManager.playerId];
    if (!currentPlayer) {
      this.handleMissingPlayer();
      return;
    }

    const focus = gameData.phase === 'night' ? this.activeNightFocus : null;
    const focusReady = !focus || Date.now() >= this.nightFocusHoldUntil;

    const body = document.body;
    if (gameData.phase === 'night') {
      body.classList.add('night-theme');
    } else {
      body.classList.remove('night-theme');
    }

    body.classList.forEach((className) => {
      if (className.startsWith('role-')) {
        body.classList.remove(className);
      }
    });
    if (currentPlayer.role) {
      body.classList.add(`role-${currentPlayer.role}`);
    }

    const activeIds = focus && focusReady ? new Set(focus.activeIds || []) : new Set();
    const shouldDimAll = gameData.phase === 'night' && focus && (!focusReady || focus.keepDim);
    const isActiveUser = !shouldDimAll && (
      gameData.phase !== 'night' ||
      !focus ||
      !focus.activeIds?.length ||
      activeIds.has(this.gameManager.playerId)
    );
    const containerClass = `game-container${(!isActiveUser || shouldDimAll) ? ' dimmed-screen' : ''}`;

    const alivePlayers = Object.entries(gameData.players || {})
      .filter(([, player]) => player.alive)
      .map(([id, player]) => ({ id, ...player }));

    const eliminatedPlayers = Object.entries(gameData.players || {})
      .filter(([, player]) => !player.alive)
      .map(([id, player]) => ({ id, ...player }));

    const popeInsights = gameData.nightActions?.popeInsights?.[this.gameManager.playerId];
    const popeInvestigations = gameData.gameState?.popeInvestigations || {};
    const currentRoleDisplay = this.getPlayerRoleDisplay(currentPlayer);

    document.getElementById('app').innerHTML = `
      <div class="${containerClass}">
        <div class="game-header">
          <div class="phase-indicator ${gameData.phase}">
            ${this.getPhaseText(gameData.phase)}
          </div>
          <div class="player-role">
            Você é: <span class="role-${currentPlayer.role}">${currentRoleDisplay}</span>
          </div>
          <div class="round-info">
            Rodada: ${gameData.gameState?.round ?? 0}
          </div>
          <button id="logoutBtn" class="logout-btn">Sair</button>
        </div>

        <div class="game-content">
          <div class="players-grid">
            ${alivePlayers.map((player) => {
      const image = this.getPlayerCardImage(player, currentPlayer, gameData);
      const falseBadge = this.shouldShowFalsePopeBadge(player, currentPlayer) ? '<div class="false-pope-badge"></div>' : '';
      return `
                <div class="player-slot ${player.id === this.gameManager.playerId ? 'current-player' : ''} ${this.getInvestigationClass(player.id, popeInvestigations, currentPlayer)} ${this.getPlayerFocusClass(gameData, player, focus, focusReady, activeIds, isActiveUser)}" data-player-id="${player.id}">
                  <div class="player-card">
                    ${falseBadge}
                    <div class="player-image" style="background-image: url('${image}');"></div>
                  </div>
                  <div class="player-name">${player.name}</div>
                </div>
              `;
    }).join('')}
            ${eliminatedPlayers.length ? `
              <div class="player-section-title">Eliminados</div>
              ${eliminatedPlayers.map((player) => {
      const image = this.getPlayerCardImage(player, currentPlayer, gameData, true);
      const falseBadge = this.shouldShowFalsePopeBadge(player, currentPlayer) ? '<div class="false-pope-badge"></div>' : '';
      return `
                  <div class="player-slot eliminated ${this.getInvestigationClass(player.id, popeInvestigations, currentPlayer)} ${this.getPlayerFocusClass(gameData, player, focus, focusReady, activeIds, isActiveUser)}" data-player-id="${player.id}">
                    <div class="player-card">
                      ${falseBadge}
                      <div class="player-image" style="background-image: url('${image}');"></div>
                    </div>
                    <div class="player-name">${player.name}</div>
                  </div>
                `;
    }).join('')}
            ` : ''}
          </div>

          <div class="game-actions">
            ${this.renderPhaseControls(gameData, currentPlayer)}
            ${this.renderNightActionTimer(gameData, currentPlayer)}
            ${this.renderGameActions(gameData, currentPlayer)}
            ${this.renderRoundSummary(gameData, currentPlayer)}
          </div>

          <div class="chat-container">
            <div class="messages" id="messages">
              ${(gameData.messages || []).map((msg) => `
                <div class="message ${msg.playerId === 'system' ? 'system' : ''}">
                  <strong>${this.getPlayerName(gameData.players, msg.playerId)}:</strong>
                  ${msg.message}
                </div>
              `).join('')}
            </div>
            ${gameData.phase === 'day' && currentPlayer.alive ? `
              <div class="chat-input">
                <input type="text" id="messageInput" placeholder="Compartilhe sua visão..." maxlength="120">
                <button id="sendMessage">Enviar</button>
              </div>
            ` : '<p class="chat-info">O debate é permitido apenas durante o amanhecer.</p>'}
          </div>
        </div>
      </div>
    `;

    this.bindGameEvents(gameData, currentPlayer);
    this.scrollMessagesToBottom();
  }

  renderPhaseControls(gameData, currentPlayer) {
    if (!currentPlayer?.isHost) {
      return '';
    }

    if (gameData.phase === 'night') {
      const nightStatus = getNightActionsStatus(gameData);
      const disabledAttr = nightStatus.complete ? '' : 'disabled';
      const label = nightStatus.complete ? 'Encerrar Noite' : 'Aguardando ações';
      const buttonClass = `phase-btn resolve-night${nightStatus.complete ? ' ready' : ''}`;
      const hint = nightStatus.complete
        ? '<p class="phase-success">Todas as ações noturnas foram concluídas. Encerre a noite quando desejar.</p>'
        : `<p class="phase-hint">${nightStatus.descriptions.join('<br>')}</p>`;

      return `
        <div class="phase-controls">
          <button class="${buttonClass}" ${disabledAttr}>${label}</button>
        </div>
        ${hint}
      `;
    }

    if (gameData.phase === 'day') {
      return `
        <div class="phase-controls">
          <button class="phase-btn resolve-day">Encerrar Votação</button>
        </div>
      `;
    }

    return '';
  }

  // Renderiza o temporizador de ação noturna para o jogador atual
  renderNightActionTimer(gameData, currentPlayer) {
    if (gameData.phase !== 'night' || !currentPlayer?.alive) {
      return '';
    }

    const activeInfo = getCurrentActivePlayer(gameData, this.gameManager.playerId);
    if (!activeInfo || !activeInfo.isActive) {
      return '';
    }

    const remainingTime = this.getRemainingTime();
    if (remainingTime <= 0) {
      return '<div class="night-timer expired">⏱️ Tempo esgotado! Sua ação será pulada.</div>';
    }

    const seconds = Math.ceil(remainingTime / 1000);
    const isUrgent = remainingTime < 15000; // Últimos 15 segundos
    const timerClass = `night-timer ${isUrgent ? 'urgent' : ''}`;

    return `
      <div class="${timerClass}">
        <div class="timer-icon">⏱️</div>
        <div class="timer-text">
          <strong>Tempo restante:</strong> ${seconds}s
        </div>
        <div class="timer-description">${activeInfo.description || 'Complete sua ação noturna'}</div>
      </div>
    `;
  }

  // Inicia o temporizador de ação noturna
  startNightActionTimer(gameData, forceRestart = false) {
    if (gameData.phase !== 'night') {
      this.stopNightActionTimer();
      return;
    }

    const activeInfo = getCurrentActivePlayer(gameData, this.gameManager.playerId);
    if (!activeInfo || !activeInfo.isActive) {
      this.stopNightActionTimer();
      return;
    }

    // Se já existe um timer para a mesma ação, não reinicia (a menos que forceRestart)
    const currentActionId = this.nightActionTimerActionId;
    if (!forceRestart && currentActionId === activeInfo.actionId && this.nightActionTimer) {
      return; // Timer já está rodando para esta ação
    }

    this.stopNightActionTimer();
    this.nightActionTimerActionId = activeInfo.actionId;
    this.nightActionTimerStartTime = Date.now();
    
    // Atualiza o timer a cada segundo
    this.nightActionTimerInterval = setInterval(() => {
      const remaining = this.getRemainingTime();
      
      // Atualiza a UI
      const timerElement = document.querySelector('.night-timer');
      if (timerElement) {
        const seconds = Math.ceil(remaining / 1000);
        const timerText = timerElement.querySelector('.timer-text');
        if (timerText) {
          timerText.innerHTML = `<strong>Tempo restante:</strong> ${seconds}s`;
        }
        
        if (remaining < 15000) {
          timerElement.classList.add('urgent');
        } else {
          timerElement.classList.remove('urgent');
        }
      }

      // Auto-skip após timeout
      if (remaining <= 0) {
        this.handleNightActionTimeout(gameData, activeInfo);
      }
    }, 1000);

    // Timeout final
    this.nightActionTimer = setTimeout(() => {
      this.handleNightActionTimeout(gameData, activeInfo);
    }, this.NIGHT_ACTION_TIMEOUT);
  }

  // Para o temporizador
  stopNightActionTimer() {
    if (this.nightActionTimer) {
      clearTimeout(this.nightActionTimer);
      this.nightActionTimer = null;
    }
    if (this.nightActionTimerInterval) {
      clearInterval(this.nightActionTimerInterval);
      this.nightActionTimerInterval = null;
    }
    this.nightActionTimerStartTime = null;
    this.nightActionTimerActionId = null;
  }

  // Retorna o tempo restante em milissegundos
  getRemainingTime() {
    if (!this.nightActionTimerStartTime) {
      return this.NIGHT_ACTION_TIMEOUT;
    }
    const elapsed = Date.now() - this.nightActionTimerStartTime;
    return Math.max(0, this.NIGHT_ACTION_TIMEOUT - elapsed);
  }

  // Trata o timeout de ação noturna (auto-skip)
  async handleNightActionTimeout(gameData, activeInfo) {
    this.stopNightActionTimer();

    // Determina qual ação pular baseado no actionId
    try {
      // Tenta pular a ação automaticamente
      await this.gameManager.skipNightAction(activeInfo.actionId);
      
      // Atualiza a UI para mostrar que a ação foi pulada
      const timerElement = document.querySelector('.night-timer');
      if (timerElement) {
        timerElement.classList.add('expired');
        timerElement.innerHTML = `
          <div class="timer-icon">⏱️</div>
          <div class="timer-text">Tempo esgotado</div>
          <div class="timer-description">Sua ação foi pulada automaticamente.</div>
        `;
      }
    } catch (error) {
      console.error('Erro ao processar timeout de ação:', error);
      // Se não conseguir pular, apenas mostra aviso
      const timerElement = document.querySelector('.night-timer');
      if (timerElement) {
        timerElement.classList.add('expired');
        timerElement.innerHTML = `
          <div class="timer-icon">⏱️</div>
          <div class="timer-text">Tempo esgotado</div>
          <div class="timer-description">Aguarde a próxima fase.</div>
        `;
      }
    }
  }

  renderGameActions(gameData, currentPlayer) {
    if (!currentPlayer.alive) {
      return '<p class="dead-message">Sua alma observa os eventos do Oásis.</p>';
    }

    switch (gameData.phase) {
      case 'night':
        return this.renderNightActions(gameData, currentPlayer);
      case 'day':
        return this.renderDayActions(gameData);
      case 'ended':
        return this.renderGameEndActions(gameData, currentPlayer);
      default:
        return '';
    }
  }

  renderNightActions(gameData, currentPlayer) {
    const players = gameData.players || {};
    const alivePlayers = Object.entries(players)
      .filter(([id, player]) => player.alive && id !== this.gameManager.playerId)
      .map(([id, player]) => ({ id, ...player }));

    const ownPlayer = { id: this.gameManager.playerId, ...players[this.gameManager.playerId] };
    const guardianTargets = [ownPlayer, ...alivePlayers];

    const popeInsight = gameData.nightActions?.popeInsights?.[this.gameManager.playerId];
    const agnosticRedirectUsed = gameData.gameState?.agnosticRedirectUsed;
    const paganTargetId = gameData.nightActions?.paganTarget;
    const paganTargetName = this.getPlayerName(players, paganTargetId);

    switch (currentPlayer.role) {
      case 'pagan': {
        const alivePaganEntries = Object.entries(players)
          .filter(([, player]) => player.alive && player.role === 'pagan');
        const potential = alivePlayers.filter((player) => player.role !== 'pagan');
        const isHarasser = gameData.nightActions?.harasserId === this.gameManager.playerId;
        const hasPaganTarget = Boolean(gameData.nightActions?.paganTarget);
        const harassAlreadyChosen = Boolean(gameData.nightActions?.harassTarget);
        const harassStageActive = hasPaganTarget && !harassAlreadyChosen;
        const showVoteSection = !hasPaganTarget;
        const showHarassSection = isHarasser && harassStageActive;
        const harassTargets = Object.entries(players)
          .filter(([id, player]) => player.alive && player.role !== 'pagan' && id !== this.gameManager.playerId)
          .map(([id, player]) => ({ id, ...player }));
        const harassDisabled = !this.canExecuteAction('paganHarass', gameData);
        const votes = gameData.nightActions?.paganVotes || {};
        const voteRows = alivePaganEntries.map(([id, player]) => {
          const vote = votes[id];
          return `<div class="pagan-vote-row">${player.name}: ${vote ? this.getPlayerName(players, vote) : '<em>aguardando</em>'}</div>`;
        }).join('');
        const chatMessages = (gameData.nightActions?.paganChat || []).slice(-50);

        const consensusReady = hasPaganTarget;

        return `
          <div class="night-action" data-action="pagan">
            <h3>🔥 Pagãos: escolham uma alma para perder</h3>
            <p>Conversem no sigilo e confirmem o alvo. É necessário consenso entre todos os pagãos vivos.</p>
            ${showVoteSection ? `
              <div class="pagan-vote-section">
                <div class="target-selection">
                  ${potential.map((player) => `
                    <button class="target-btn ${votes[this.gameManager.playerId] === player.id ? 'selected' : ''}" data-target="${player.id}" data-action="pagan">
                      ${player.name}
                    </button>
                  `).join('')}
                </div>
                <button class="confirm-btn confirm-night-btn" data-action="pagan" ${votes[this.gameManager.playerId] ? '' : 'disabled'}>
                  ${votes[this.gameManager.playerId] ? 'Atualizar voto' : 'Confirmar voto'}
                </button>
              </div>
            ` : `
              <div class="pagan-vote-section locked">
                <p class="pagan-consensus ready">Consenso confirmado. Aguardando o pagão escolhido para importunar.</p>
              </div>
            `}
            <div class="pagan-votes">
              <h4>Votos dos pagãos</h4>
              ${voteRows}
              ${consensusReady ? '' : '<p class="pagan-consensus pending">Aguardando todos votarem no mesmo jogador.</p>'}
            </div>
            ${showHarassSection ? `
              <div class="pagan-harass-section">
                <h4>Escolha um fiel para importunar</h4>
                <p>Se for o Totus Tuus, você será convertido.</p>
                <div class="target-selection" data-harass-selection>
                  ${harassTargets.map((player) => `
                    <button class="target-btn" data-target="${player.id}" data-action="paganHarass">
                      ${player.name}
                    </button>
                  `).join('')}
                </div>
                <button class="confirm-btn confirm-night-btn" data-action="paganHarass" ${harassDisabled ? 'disabled' : ''}>Confirmar importunação</button>
              </div>
            ` : harassStageActive ? `
              <div class="pagan-harass-section locked">
                <p class="pagan-consensus pending">Aguardando o pagão sorteado concluir a importunação.</p>
              </div>
            ` : ''}
            <div class="pagan-chat">
              <h4>Conversa secreta</h4>
              <div class="pagan-chat-messages">
                ${chatMessages.length ? chatMessages.map((entry) => `
                  <div class="pagan-chat-message"><strong>${this.getPlayerName(players, entry.playerId)}:</strong> ${entry.message}</div>
                `).join('') : '<p class="chat-info">Nenhuma mensagem ainda.</p>'}
              </div>
              <div class="pagan-chat-input">
                <input type="text" id="paganChatMessage" placeholder="Converse em segredo..." maxlength="120">
                <button id="sendPaganChat">Enviar</button>
              </div>
            </div>
          </div>
        `;
      }
      case 'guardian': {
        const harasserId = gameData.nightActions?.harasserId;
        const harasserAlive = harasserId && players[harasserId]?.alive && players[harasserId]?.role === 'pagan';
        const guardianHint = !gameData.nightActions?.paganTarget
          ? '<p class="chat-info">Aguarde os pagãos decidirem a vítima.</p>'
          : (harasserAlive && !gameData.nightActions?.harassTarget
            ? '<p class="chat-info">Aguarde o pagão sorteado importunar um fiel.</p>'
            : '');
        const guardianButtonDisabled = !this.canExecuteAction('guardian', gameData);
        return `
          <div class="night-action" data-action="guardian">
            <h3>🛡️ Anjo da Guarda: proteja uma alma</h3>
            ${guardianHint}
            <div class="target-selection">
              ${guardianTargets.map((player) => `
                <button class="target-btn" data-target="${player.id}" data-action="guardian">
                  ${player.id === this.gameManager.playerId ? 'Você mesmo' : player.name}
                </button>
              `).join('')}
            </div>
            <button class="confirm-btn confirm-night-btn" data-action="guardian" ${guardianButtonDisabled ? 'disabled' : ''}>${guardianButtonDisabled ? 'Aguardando ordem' : 'Confirmar proteção'}</button>
          </div>
        `;
      }
      case 'pope': {
        const guardianDone = Boolean(gameData.nightActions?.guardian);
        const popeHint = guardianDone ? '' : '<p class="chat-info">Aguarde o Anjo da Guarda antes de investigar.</p>';
        const popeButtonDisabled = !guardianDone;
        return `
          <div class="night-action" data-action="pope">
            <h3>⛪ Papa: investigue um fiel</h3>
            ${popeHint}
            <div class="target-selection">
              ${guardianTargets.map((player) => `
                <button class="target-btn" data-target="${player.id}" data-action="pope">
                  ${player.name}
                </button>
              `).join('')}
            </div>
            <button class="confirm-btn confirm-night-btn" data-action="pope" ${popeButtonDisabled ? 'disabled' : ''}>${popeButtonDisabled ? 'Aguardando proteção' : 'Confirmar investigação'}</button>
            ${popeInsight ? `
              <div class="insight-box">
                <strong>Última visão:</strong> ${this.getPlayerName(players, popeInsight.target)} é ${this.getRoleText(popeInsight.role)}
              </div>
            ` : ''}
          </div>
        `;
      }
      case 'agnostic': {
        const paganTargetId = gameData.nightActions?.paganTarget || null;
        const paganTargetName = paganTargetId ? this.getPlayerName(players, paganTargetId) : null;
        const agnosticRedirectUsed = !!gameData.gameState?.agnosticRedirectUsed;
        const actionAlreadyTaken = Boolean(gameData.nightActions?.agnostic);
        const canRedirectNow = this.canExecuteAction('agnosticRedirect', gameData) && !agnosticRedirectUsed;
        const canSwapNow = this.canExecuteAction('agnosticSwap', gameData);
        const canSkipNow = this.canExecuteAction('agnosticSkip', gameData);
        const chosenMode = this.pendingAgnosticMode;
        const aliveForChoice = Object.entries(players)
          .filter(([, player]) => player.alive)
          .map(([id, player]) => ({ id, ...player }));

        if ((chosenMode === 'redirect' && !canRedirectNow) || (chosenMode === 'swap' && !canSwapNow)) {
          this.pendingAgnosticMode = null;
          this.pendingAgnosticSelection.redirectTarget = null;
          this.pendingAgnosticSelection.swapFirst = null;
          this.pendingAgnosticSelection.swapSecond = null;
        }

        if (actionAlreadyTaken) {
          return `
            <div class="night-action" data-action="agnostic">
              <h3>🤹 Agnóstico: caos instaurado</h3>
              <p class="chat-info">Você já interveio nesta noite.</p>
            </div>
          `;
        }

        let redirectHint = '';
        if (!paganTargetId) {
          redirectHint = '<p class="chat-info">Os pagãos ainda não decidiram quem será perdido.</p>';
        } else if (!gameData.nightActions?.guardian) {
          redirectHint = '<p class="chat-info">Aguarde o Anjo da Guarda concluir a proteção.</p>';
        } else {
          const popeEntry = Object.entries(players).find(([, player]) => player.alive && player.role === 'pope');
          if (popeEntry && !(gameData.nightActions?.popeTargets || {})[popeEntry[0]]) {
            redirectHint = '<p class="chat-info">Aguarde o Papa investigar antes de intervir.</p>';
          } else if (paganTargetName) {
            redirectHint = `<p class="chat-info">Alvo atual dos pagãos: <strong>${paganTargetName}</strong></p>`;
          }
        }

        if (!chosenMode) {
          return `
            <div class="night-action" data-action="agnostic">
              <h3>🤹 Agnóstico: cause caos no Oásis</h3>
              ${agnosticRedirectUsed ? '<p class="chat-info">Você já salvou uma vítima nesta partida.</p>' : ''}
              ${redirectHint}
              <div class="agnostic-choice">
                <button id="agnosticChooseRedirect" class="agnostic-primary" ${canRedirectNow ? '' : 'disabled'}>
                  Salvar a vítima e escolher outra alma
                </button>
                <button id="agnosticChooseSwap" class="agnostic-secondary" ${canSwapNow ? '' : 'disabled'}>
                  Trocar vocações
                </button>
                <button class="confirm-btn skip-agnostic" ${canSkipNow ? '' : 'disabled'}>Deixar o Oásis seguir</button>
              </div>
            </div>
          `;
        }

        if (chosenMode === 'redirect') {
          const redirectTargetSelected = this.pendingAgnosticSelection.redirectTarget;
          return `
            <div class="night-action" data-action="agnostic">
              <h3>🤹 Agnóstico: salvar a alma escolhida</h3>
              ${redirectHint}
              <p class="chat-info">Selecione quem será eliminado no lugar de ${paganTargetName || 'a vítima atual'}.</p>
              <div class="target-selection" data-agnostic="redirect">
                ${aliveForChoice.map((player) => `
                  <button class="target-btn ${redirectTargetSelected === player.id ? 'selected' : ''}" data-target="${player.id}" data-action="agnosticRedirect">
                    ${player.name}
                  </button>
                `).join('')}
              </div>
              <div class="agnostic-stage-actions">
                <button class="agnostic-back">Voltar</button>
                <button class="confirm-btn confirm-agnostic-redirect" ${redirectTargetSelected ? '' : 'disabled'} data-target="${redirectTargetSelected || ''}">Confirmar novo alvo</button>
              </div>
            </div>
          `;
        }

        if (chosenMode === 'swap') {
          const { swapFirst, swapSecond } = this.pendingAgnosticSelection;
          return `
            <div class="night-action" data-action="agnostic">
              <h3>🤹 Agnóstico: trocar vocações</h3>
              <p class="chat-info">Escolha duas almas vivas para trocarem suas cartas.</p>
              <div class="agnostic-swap-wrapper">
                <div class="target-selection agnostic-swap" data-slot="first">
                  <h4>Primeira alma</h4>
                  ${aliveForChoice.map((player) => `
                    <button class="target-btn ${swapFirst === player.id ? 'selected' : ''}" data-target="${player.id}" data-action="agnosticSwap" data-slot="first">
                      ${player.name}
                    </button>
                  `).join('')}
                </div>
                <div class="target-selection agnostic-swap" data-slot="second">
                  <h4>Segunda alma</h4>
                  ${aliveForChoice.map((player) => `
                    <button class="target-btn ${swapSecond === player.id ? 'selected' : ''}" data-target="${player.id}" data-action="agnosticSwap" data-slot="second">
                      ${player.name}
                    </button>
                  `).join('')}
                </div>
              </div>
              <div class="agnostic-stage-actions">
                <button class="agnostic-back">Voltar</button>
                <button class="confirm-btn confirm-agnostic-swap" ${swapFirst && swapSecond && swapFirst !== swapSecond ? '' : 'disabled'} data-first="${swapFirst || ''}" data-second="${swapSecond || ''}">Trocar cartas</button>
              </div>
            </div>
          `;
        }

        return '';
      }
      case 'totusTuus':
        return '<p class="night-message">🌙 O Totus Tuus reza em silêncio. Se os pagãos o escolherem, a graça divina agirá.</p>';
      case 'faithful':
      default:
        return '<p class="night-message">🌙 Oásis em silêncio. Permaneça vigilante.</p>';
    }
  }

  renderDayActions(gameData) {
    const alivePlayers = Object.entries(gameData.players || {})
      .filter(([id, player]) => player.alive && id !== this.gameManager.playerId)
      .map(([id, player]) => ({ id, ...player }));

    const votes = gameData.votes || {};
    const hasVoted = this.gameManager.playerId in votes;

    return `
      <div class="day-action">
        <h3>☀️ Votação no Oásis</h3>
        ${hasVoted ?
        `<p class="voted-message">Você votou em: ${this.getPlayerName(gameData.players, votes[this.gameManager.playerId])}</p>` :
        `<div class="vote-selection">
            ${alivePlayers.map((player) => `
              <button class="vote-btn" data-target="${player.id}">
                Votar em ${player.name}
              </button>
            `).join('')}
          </div>
          <button class="confirm-btn confirm-vote-btn" disabled>Confirmar voto</button>`
      }
        <div class="vote-count">
          <h4>Contagem de votos:</h4>
          ${this.renderVoteCount(gameData)}
        </div>
      </div>
      <div class="pope-declaration">
        <button id="declarePopeBtn" class="declare-pope-btn">Declarar-se Papa</button>
        ${this.renderPopeDeclarations(gameData)}
      </div>
    `;
  }

  renderVoteCount(gameData) {
    const votes = gameData.votes || {};
    const voteCount = {};

    Object.values(votes).forEach((target) => {
      voteCount[target] = (voteCount[target] || 0) + 1;
    });

    const entries = Object.entries(voteCount).sort(([, a], [, b]) => b - a);
    if (!entries.length) {
      return '<p>Nenhum voto ainda</p>';
    }

    return entries.map(([playerId, count]) => `
      <div class="vote-item">
        ${this.getPlayerName(gameData.players, playerId)}: ${count} voto(s)
      </div>
    `).join('');
  }

  renderPopeDeclarations(gameData) {
    const declarations = gameData.gameState?.popeDeclarations || {};
    const entries = Object.entries(declarations);
    if (!entries.length) {
      return '<p class="pope-declaration-empty">Nenhum jogador se declarou Papa ainda.</p>';
    }
    const sorted = entries.sort(([, a], [, b]) => {
      const timeA = this.normalizeTimestamp(a.timestamp);
      const timeB = this.normalizeTimestamp(b.timestamp);
      return timeA - timeB;
    });

    return `
      <ul class="pope-declaration-list">
        ${sorted.map(([, entry]) => `
          <li>
            <strong>${entry.name}</strong> declarou-se Papa às ${this.formatTime(entry.timestamp)}
          </li>
        `).join('')}
      </ul>
    `;
  }

  renderGameEndActions(gameData, currentPlayer) {
    const finalRoles = (Object.entries(gameData.players || {}).map(([_, player]) => `
      <div class="role-reveal">
        ${player.name}: ${this.getRoleText(player.role)}
      </div>
    `).join(''));

    const hostControls = currentPlayer?.isHost ? `
      <button id="restartGame" class="restart-btn">Jogar novamente</button>
      <p class="restart-hint">Os peregrinos permanecem na sala. Inicie uma nova vigília com papéis sorteados.</p>
    ` : `
      <p class="waiting-rematch">Aguardando o host iniciar nova partida...</p>
    `;

    return `
      <div class="end-summary">
        <h3>${gameData.gameState?.winner === 'pagans' ? '🔥 Os Pagãos dominaram o Oásis!' : '🌟 Os Fiéis prevaleceram!'}</h3>
        <div class="final-roles">
          ${finalRoles}
        </div>
        ${hostControls}
        <button id="newGame" class="new-game-btn">Voltar ao Lobby</button>
      </div>
    `;
  }

  renderRoundSummary(gameData, currentPlayer) {
    const players = gameData.players || {};
    const history = [];

    if (gameData.gameState?.lastEliminated) {
      history.push(`Eliminado na noite: ${this.getPlayerName(players, gameData.gameState.lastEliminated)}`);
    }

    if (gameData.gameState?.lastProtected) {
      history.push('Proteção do Anjo: uma alma foi guardada do perigo.');
    }

    if (gameData.gameState?.lastConversion?.paganId) {
      history.push(`${this.getPlayerName(players, gameData.gameState.lastConversion.paganId)} foi convertido pelo Totus Tuus.`);
    }

    if (currentPlayer.role === 'pope' && gameData.gameState?.lastInvestigation) {
      const insight = gameData.gameState.lastInvestigation;
      history.push(`Investigação: ${this.getPlayerName(players, insight.target)} é ${this.getRoleText(insight.role)}`);
    }

    const agnosticAction = gameData.gameState?.agnosticLastAction;
    if (agnosticAction) {
      if (agnosticAction.mode === 'redirect') {
        history.push(`O Agnóstico redirecionou a eliminação para ${this.getPlayerName(players, agnosticAction.target)}.`);
      } else if (agnosticAction.mode === 'swap') {
        history.push(`O Agnóstico trocou os papéis de ${this.getPlayerName(players, agnosticAction.first)} e ${this.getPlayerName(players, agnosticAction.second)}.`);
      }
    }

    if (!history.length) {
      return '';
    }

    return `
      <div class="round-summary">
        ${history.map((item) => `<p>${item}</p>`).join('')}
      </div>
    `;
  }

  getPhaseText(phase) {
    const phases = {
      waiting: '⏳ Oásis aguardando peregrinos',
      night: '🌙 Oásis Dorme',
      day: '☀️ Oásis Acorda',
      ended: '🏁 Vigília encerrada'
    };
    return phases[phase] || phase;
  }

  getRoleText(role) {
    const roles = {
      faithful: '🙏 Fiel Católico',
      pagan: '🔥 Pagão',
      guardian: '🛡️ Anjo da Guarda',
      pope: '⛪ Papa',
      totusTuus: '🌙 Totus Tuus',
      agnostic: '🤹 Agnóstico'
    };
    return roles[role] || 'Desconhecido';
  }

  getPlayerRoleDisplay(player) {
    if (!player) {
      return 'Desconhecido';
    }
    if (player.role === 'pagan' && player.paganTitle) {
      return `🔥 ${player.paganTitle} (Pagão)`;
    }
    return this.getRoleText(player.role);
  }

  getPlayerCardImage(player, currentPlayer, gameData, forceReveal = false) {
    if (!player) {
      return `${CHARACTER_ASSET_BASE}/unknown.svg`;
    }
    const samePlayer = currentPlayer && player.id === this.gameManager.playerId;
    const viewerRole = currentPlayer?.role;
    const isDead = player.alive === false;
    const gameEnded = gameData?.phase === 'ended';

    if (samePlayer) {
      return this.getPersonalRoleImage(player);
    }

    if (forceReveal || gameEnded || isDead) {
      return this.getRevealedRoleImage(player);
    }

    if (viewerRole === 'pope') {
      const insight = gameData?.gameState?.popeInvestigations?.[player.id];
      if (insight) {
        return insight.role === 'pagan'
          ? `${CHARACTER_ASSET_BASE}/pope-insight-pagan.svg`
          : `${CHARACTER_ASSET_BASE}/pope-insight-faithful.svg`;
      }
    }

    if (viewerRole === 'pagan' && player.role === 'pagan') {
      return this.getPaganRoleImage(player);
    }

    return `${CHARACTER_ASSET_BASE}/faithful-generic.svg`;
  }

  getPersonalRoleImage(player) {
    switch (player.role) {
      case 'faithful':
        return `${CHARACTER_ASSET_BASE}/faithful-self.svg`;
      case 'pagan':
        return this.getPaganRoleImage(player);
      case 'guardian':
        return `${CHARACTER_ASSET_BASE}/guardian.svg`;
      case 'pope':
        return `${CHARACTER_ASSET_BASE}/pope.svg`;
      case 'totusTuus':
        return `${CHARACTER_ASSET_BASE}/totus-tuus.svg`;
      case 'agnostic':
        return `${CHARACTER_ASSET_BASE}/agnostic.svg`;
      default:
        return `${CHARACTER_ASSET_BASE}/unknown.svg`;
    }
  }

  getRevealedRoleImage(player) {
    if (!player) {
      return `${CHARACTER_ASSET_BASE}/unknown.svg`;
    }
    if (player.role === 'pagan') {
      return this.getPaganRoleImage(player);
    }
    return this.getPersonalRoleImage(player);
  }

  getPaganRoleImage(player) {
    const slug = this.slugifyPaganTitle(player?.paganTitle);
    if (slug) {
      return `${CHARACTER_ASSET_BASE}/pagan-${slug}.svg`;
    }
    return `${CHARACTER_ASSET_BASE}/faithful-generic.svg`;
  }

  slugifyPaganTitle(title) {
    if (!title) {
      return '';
    }
    return title
      .toString()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
  }

  shouldShowFalsePopeBadge(player, currentPlayer) {
    if (!player?.isFalsePope) {
      return false;
    }
    return currentPlayer?.role === 'pagan';
  }

  getPlayerName(players = {}, playerId) {
    if (!playerId) {
      return 'Desconhecido';
    }
    if (playerId === 'system') {
      return 'Sistema';
    }
    return players[playerId]?.name || 'Jogador desconhecido';
  }

  getPlayerFocusClass(gameData, player, focus, focusReady, activeIds, isActiveUser) {
    if (gameData.phase !== 'night' || !focus) {
      return '';
    }
    if (!focusReady) {
      return 'dimmed-card';
    }
    if (focus.keepDim) {
      return 'dimmed-card';
    }
    if (!focus.activeIds || !focus.activeIds.length) {
      return '';
    }
    if (!isActiveUser) {
      return 'dimmed-card';
    }
    return activeIds.has(player.id) ? 'active-card' : 'dimmed-card';
  }

  getInvestigationClass(playerId, investigations, currentPlayer) {
    if (!currentPlayer || currentPlayer.role !== 'pope' || !currentPlayer.alive) {
      return '';
    }
    const entry = investigations?.[playerId];
    if (!entry) {
      return '';
    }
    return entry.role === 'pagan' ? 'investigated-pagan' : 'investigated-faithful';
  }

  normalizeTimestamp(value) {
    if (!value) {
      return 0;
    }
    if (typeof value.toDate === 'function') {
      return value.toDate().getTime();
    }
    if (value.seconds) {
      return value.seconds * 1000 + (value.nanoseconds || 0) / 1e6;
    }
    return Number(value) || 0;
  }

  formatTime(value) {
    const millis = this.normalizeTimestamp(value);
    if (!millis) {
      return 'tempo desconhecido';
    }
    return new Date(millis).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  resetAgnosticFlow() {
    this.pendingAgnosticMode = null;
    this.pendingAgnosticSelection = {
      redirectTarget: null,
      swapFirst: null,
      swapSecond: null
    };
  }

  canExecuteAction(action, dataOverride) {
    const data = dataOverride || this.currentGameData;
    if (!data) {
      return false;
    }
    const players = data.players || {};
    const aliveEntries = Object.entries(players).filter(([, player]) => player.alive);
    const harasserId = data.nightActions?.harasserId;
    const harasserAlive = harasserId && players[harasserId]?.alive && players[harasserId]?.role === 'pagan';
    const guardianEntry = aliveEntries.find(([, player]) => player.role === 'guardian');
    const guardianId = guardianEntry?.[0];
    const guardianDone = Boolean(data.nightActions?.guardian);
    const popeEntry = aliveEntries.find(([, player]) => player.role === 'pope');
    const popeId = popeEntry?.[0];
    const agnosticEntry = aliveEntries.find(([, player]) => player.role === 'agnostic');
    const agnosticId = agnosticEntry?.[0];

    switch (action) {
      case 'pagan':
        return true;
      case 'paganHarass':
        return harasserId === this.gameManager.playerId &&
          Boolean(data.nightActions?.paganTarget) &&
          !data.nightActions?.harassTarget;
      case 'guardian':
        return guardianId === this.gameManager.playerId &&
          Boolean(data.nightActions?.paganTarget) &&
          (!harasserAlive || Boolean(data.nightActions?.harassTarget)) &&
          !guardianDone;
      case 'pope':
        return popeId === this.gameManager.playerId &&
          guardianDone &&
          !(data.nightActions?.popeTargets || {})[popeId];
      case 'agnosticRedirect':
        return agnosticId === this.gameManager.playerId &&
          !data.gameState?.agnosticRedirectUsed &&
          Boolean(data.nightActions?.paganTarget) &&
          guardianDone &&
          (!popeId || (data.nightActions?.popeTargets || {})[popeId]) &&
          !data.nightActions?.agnostic;
      case 'agnosticSwap':
        return agnosticId === this.gameManager.playerId &&
          guardianDone &&
          (!popeId || (data.nightActions?.popeTargets || {})[popeId]) &&
          !data.nightActions?.agnostic;
      case 'agnosticSkip':
        return agnosticId === this.gameManager.playerId &&
          guardianDone &&
          (!popeId || (data.nightActions?.popeTargets || {})[popeId]) &&
          !data.nightActions?.agnostic;
      default:
        return true;
    }
  }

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
          await this.gameManager.startGame();
        } catch (error) {
          alert('Erro ao iniciar jogo: ' + error.message);
        }
      });
    }

    document.getElementById('leaveRoom').addEventListener('click', async () => {
      await this.gameManager.leaveRoom();
      this.showLobby();
    });
  }

  bindGameEvents(gameData, currentPlayer) {
    // Seleção genérica (pagão, anjo, papa)
    document.querySelectorAll('.target-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        if (!action) return;

        if (action === 'paganHarass') {
          const harassConfirm = document.querySelector('.confirm-night-btn[data-action="paganHarass"]');
          if (harassConfirm) {
            harassConfirm.dataset.target = btn.dataset.target;
            harassConfirm.disabled = !this.canExecuteAction('paganHarass');
          }
        }

        if (action === 'agnosticSwap') {
          const slot = btn.dataset.slot;
          if (!slot) return;

          const container = document.querySelectorAll(`.agnostic-swap[data-slot="${slot}"]`);
          container.forEach((group) => {
            group.querySelectorAll('.target-btn').forEach((node) => node.classList.remove('selected'));
          });
          btn.classList.add('selected');

          const swapConfirm = document.querySelector('.confirm-agnostic-swap');
          if (swapConfirm) {
            swapConfirm.dataset[slot] = btn.dataset.target;
            const selectionKey = slot === 'first' ? 'swapFirst' : 'swapSecond';
            this.pendingAgnosticSelection[selectionKey] = btn.dataset.target;
            if (swapConfirm.dataset.first && swapConfirm.dataset.second && swapConfirm.dataset.first !== swapConfirm.dataset.second) {
              swapConfirm.disabled = !this.canExecuteAction('agnosticSwap');
            } else {
              swapConfirm.disabled = true;
            }
          }
          return;
        }

        if (action === 'agnosticRedirect') {
          const selection = btn.closest('[data-agnostic="redirect"]');
          if (selection) {
            selection.querySelectorAll('.target-btn').forEach((node) => node.classList.remove('selected'));
          }
          btn.classList.add('selected');
          const redirectConfirm = document.querySelector('.confirm-agnostic-redirect');
          if (redirectConfirm) {
            redirectConfirm.dataset.target = btn.dataset.target;
            this.pendingAgnosticSelection.redirectTarget = btn.dataset.target;
            redirectConfirm.disabled = !this.canExecuteAction('agnosticRedirect');
          }
          return;
        }

        const container = btn.closest(`.night-action[data-action="${action}"]`);
        if (container) {
          container.querySelectorAll('.target-btn').forEach((node) => node.classList.remove('selected'));
        }
        btn.classList.add('selected');

        const confirmBtn = container?.querySelector('.confirm-night-btn');
        if (confirmBtn) {
          confirmBtn.dataset.target = btn.dataset.target;
          const allow = this.canExecuteAction(action);
          confirmBtn.disabled = !allow;
        }

        const voteSelection = btn.closest('.vote-selection');
        if (voteSelection) {
          voteSelection.querySelectorAll('.vote-btn').forEach((node) => node.classList.remove('selected'));
          btn.classList.add('selected');
          const confirmVote = document.querySelector('.confirm-vote-btn');
          if (confirmVote) {
            confirmVote.dataset.target = btn.dataset.target;
            confirmVote.disabled = false;
            confirmVote.textContent = 'Confirmar voto';
          }
        }
      });
    });

    document.querySelectorAll('.confirm-night-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.action;
        const target = btn.dataset.target;
        if (!action || !target) {
          alert('Selecione uma alma antes de confirmar.');
          return;
        }
        if (!this.canExecuteAction(action)) {
          alert('Aguarde a ordem correta das ações noturnas.');
          return;
        }

        const originalText = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Enviando...';

        try {
          await this.gameManager.nightAction(action, target);
          btn.textContent = 'Ação enviada';
          // Para o temporizador quando ação é completada
          this.stopNightActionTimer();
        } catch (error) {
          alert('Erro ao realizar ação: ' + error.message);
          btn.disabled = false;
          btn.textContent = originalText;
        }
      });
    });

    const confirmAgnosticRedirect = document.querySelector('.confirm-agnostic-redirect');
    if (confirmAgnosticRedirect) {
      confirmAgnosticRedirect.addEventListener('click', async () => {
        const target = confirmAgnosticRedirect.dataset.target || this.pendingAgnosticSelection.redirectTarget;
        if (!target) {
          alert('Escolha quem sofrerá a nova eliminação.');
          return;
        }
        if (!this.canExecuteAction('agnosticRedirect')) {
          alert('Aguarde as etapas anteriores antes de redirecionar.');
          return;
        }
        const originalText = confirmAgnosticRedirect.textContent;
        confirmAgnosticRedirect.disabled = true;
        confirmAgnosticRedirect.textContent = 'Enviando...';
        try {
          await this.gameManager.nightAction('agnosticRedirect', target);
          confirmAgnosticRedirect.textContent = 'Intervenção registrada';
        } catch (error) {
          alert('Erro na intervenção do agnóstico: ' + error.message);
          confirmAgnosticRedirect.disabled = false;
          confirmAgnosticRedirect.textContent = originalText;
        }
      });
    }

    const confirmAgnosticSwap = document.querySelector('.confirm-agnostic-swap');
    if (confirmAgnosticSwap) {
      confirmAgnosticSwap.addEventListener('click', async () => {
        const first = confirmAgnosticSwap.dataset.first || this.pendingAgnosticSelection.swapFirst;
        const second = confirmAgnosticSwap.dataset.second || this.pendingAgnosticSelection.swapSecond;
        if (!first || !second || first === second) {
          alert('Selecione duas almas diferentes para trocar.');
          return;
        }
        if (!this.canExecuteAction('agnosticSwap')) {
          alert('Aguarde as etapas anteriores antes de trocar papéis.');
          return;
        }
        const originalText = confirmAgnosticSwap.textContent;
        confirmAgnosticSwap.disabled = true;
        confirmAgnosticSwap.textContent = 'Enviando...';
        try {
          await this.gameManager.nightAction('agnosticSwap', { first, second });
          confirmAgnosticSwap.textContent = 'Cartas trocadas';
        } catch (error) {
          alert('Erro ao trocar cartas: ' + error.message);
          confirmAgnosticSwap.disabled = false;
          confirmAgnosticSwap.textContent = originalText;
        }
      });
    }

    const skipAgnostic = document.querySelector('.skip-agnostic');
    if (skipAgnostic) {
      skipAgnostic.addEventListener('click', async () => {
        if (!this.canExecuteAction('agnosticSkip')) {
          alert('Aguarde as etapas anteriores antes de prosseguir.');
          return;
        }
        const originalText = skipAgnostic.textContent;
        skipAgnostic.disabled = true;
        skipAgnostic.textContent = 'Registrando...';
        try {
          await this.gameManager.nightAction('agnosticSkip');
          skipAgnostic.textContent = 'Silêncio registrado';
        } catch (error) {
          alert('Erro ao registrar silêncio do agnóstico: ' + error.message);
          skipAgnostic.disabled = false;
          skipAgnostic.textContent = originalText;
        }
      });
    }

    const confirmVoteBtn = document.querySelector('.confirm-vote-btn');
    if (confirmVoteBtn) {
      confirmVoteBtn.addEventListener('click', async () => {
        const target = confirmVoteBtn.dataset.target;
        if (!target) {
          alert('Selecione quem você deseja votar.');
          return;
        }
        const originalText = confirmVoteBtn.textContent;
        confirmVoteBtn.disabled = true;
        confirmVoteBtn.textContent = 'Enviando...';
        try {
          await this.gameManager.vote(target);
          confirmVoteBtn.textContent = 'Voto enviado';
        } catch (error) {
          confirmVoteBtn.disabled = false;
          confirmVoteBtn.textContent = originalText;
          alert('Erro ao votar: ' + error.message);
        }
      });
    }

    const resolveNightBtn = document.querySelector('.resolve-night');
    if (resolveNightBtn) {
      resolveNightBtn.addEventListener('click', async () => {
        if (resolveNightBtn.disabled) {
          return;
        }
        try {
          await this.gameManager.resolveNight();
        } catch (error) {
          alert('Erro ao encerrar a noite: ' + error.message);
        }
      });
    }

    const resolveDayBtn = document.querySelector('.resolve-day');
    if (resolveDayBtn) {
      resolveDayBtn.addEventListener('click', async () => {
        try {
          await this.gameManager.resolveDay();
        } catch (error) {
          alert('Erro ao encerrar a votação: ' + error.message);
        }
      });
    }

    const sendBtn = document.getElementById('sendMessage');
    const messageInput = document.getElementById('messageInput');
    if (sendBtn && messageInput) {
      const sendMessage = async () => {
        const message = messageInput.value.trim();
        if (!message) return;
        try {
          await this.gameManager.sendMessage(message);
          messageInput.value = '';
        } catch (error) {
          alert('Erro ao enviar mensagem: ' + error.message);
        }
      };

      sendBtn.addEventListener('click', sendMessage);
      messageInput.addEventListener('keypress', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          sendMessage();
        }
      });
    }

    const newGameBtn = document.getElementById('newGame');
    if (newGameBtn) {
      newGameBtn.addEventListener('click', async () => {
        await this.gameManager.leaveRoom();
        this.showLobby();
      });
    }

    const restartBtn = document.getElementById('restartGame');
    if (restartBtn) {
      restartBtn.addEventListener('click', async () => {
        try {
          await this.gameManager.restartGame();
        } catch (error) {
          alert('Erro ao iniciar nova vigília: ' + error.message);
        }
      });
    }

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        try {
          await this.gameManager.leaveRoom();
        } catch (error) {
          console.error('Erro ao sair da sala:', error);
        } finally {
          this.showLobby();
        }
      });
    }

    const paganChatBtn = document.getElementById('sendPaganChat');
    const paganChatInput = document.getElementById('paganChatMessage');
    if (paganChatBtn && paganChatInput) {
      const sendPaganChat = async () => {
        const message = paganChatInput.value.trim();
        if (!message) {
          return;
        }
        paganChatBtn.disabled = true;
        try {
          await this.gameManager.sendPaganMessage(message);
          paganChatInput.value = '';
        } catch (error) {
          alert('Erro ao enviar mensagem secreta: ' + error.message);
        } finally {
          paganChatBtn.disabled = false;
          paganChatInput.focus();
          const chatBox = document.querySelector('.pagan-chat-messages');
          if (chatBox) {
            chatBox.scrollTop = chatBox.scrollHeight;
          }
        }
      };

      paganChatBtn.addEventListener('click', sendPaganChat);
      paganChatInput.addEventListener('keypress', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          sendPaganChat();
        }
      });

      const chatBox = document.querySelector('.pagan-chat-messages');
      if (chatBox) {
        chatBox.scrollTop = chatBox.scrollHeight;
      }
    }

    const declareBtn = document.getElementById('declarePopeBtn');
    if (declareBtn) {
      declareBtn.addEventListener('click', async () => {
        if (!currentPlayer.alive) {
          alert('Jogadores eliminados não podem se declarar.');
          return;
        }
        let proceed = true;
        if (currentPlayer.role !== 'pope' && !currentPlayer.isFalsePope) {
          proceed = window.confirm('Você não é o Papa nem o falso papa. Declarar-se pode confundir o Oásis. Deseja continuar mesmo assim?');
        }
        if (!proceed) {
          return;
        }
        declareBtn.disabled = true;
        try {
          await this.gameManager.declarePope();
        } catch (error) {
          alert('Erro ao fazer declaração: ' + error.message);
        } finally {
          declareBtn.disabled = false;
        }
      });
    }

    const chooseRedirect = document.getElementById('agnosticChooseRedirect');
    if (chooseRedirect) {
      chooseRedirect.addEventListener('click', () => {
        if (chooseRedirect.disabled || !this.canExecuteAction('agnosticRedirect')) {
          return;
        }
        this.pendingAgnosticMode = 'redirect';
        this.pendingAgnosticSelection.redirectTarget = null;
        this.pendingAgnosticSelection.swapFirst = null;
        this.pendingAgnosticSelection.swapSecond = null;
        this.showGame(this.currentGameData);
      });
    }

    const chooseSwap = document.getElementById('agnosticChooseSwap');
    if (chooseSwap) {
      chooseSwap.addEventListener('click', () => {
        if (chooseSwap.disabled || !this.canExecuteAction('agnosticSwap')) {
          return;
        }
        this.pendingAgnosticMode = 'swap';
        this.pendingAgnosticSelection.redirectTarget = null;
        this.pendingAgnosticSelection.swapFirst = null;
        this.pendingAgnosticSelection.swapSecond = null;
        this.showGame(this.currentGameData);
      });
    }

    document.querySelectorAll('.agnostic-back').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.resetAgnosticFlow();
        this.showGame(this.currentGameData);
      });
    });
  }

  handleGameUpdate(gameData) {
    if (!gameData) {
      alert('A sala foi encerrada.');
      this.gameManager.stopListening();
      this.gameManager.clearSession();
      this.showLobby();
      return;
    }

    if (gameData.phase !== 'night' || gameData.nightActions?.agnostic) {
      this.resetAgnosticFlow();
    }

    // Gerencia temporizador de ações noturnas
    if (gameData.phase === 'night') {
      this.startNightActionTimer(gameData);
    } else {
      this.stopNightActionTimer();
    }

    this.currentGameData = gameData;
    this.updateNightFocus(gameData);

    switch (gameData.phase) {
      case 'waiting':
        this.showWaitingRoom(gameData);
        break;
      case 'night':
      case 'day':
        this.showGame(gameData);
        break;
      case 'ended':
        this.showGame(gameData);
        break;
      default:
        this.showLobby();
    }
  }

  handleMissingPlayer() {
    alert('Você foi removido da sala.');
    this.gameManager.stopListening();
    this.gameManager.clearSession();
    this.showLobby();
  }

  scrollMessagesToBottom() {
    const messagesContainer = document.getElementById('messages');
    if (messagesContainer) {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
  }

  getNightFocusState(gameData) {
    if (gameData.phase !== 'night') {
      return { key: 'day', activeIds: [] };
    }
    const players = gameData.players || {};
    const aliveEntries = Object.entries(players).filter(([, player]) => player.alive);
    const alivePagans = aliveEntries.filter(([, player]) => player.role === 'pagan');
    const paganVotes = gameData.nightActions?.paganVotes || {};
    const pendingPagans = alivePagans.filter(([id]) => !paganVotes[id]);
    if (pendingPagans.length) {
      return {
        key: 'paganVote',
        activeIds: pendingPagans.map(([id]) => id)
      };
    }
    if (!gameData.nightActions?.paganTarget) {
      return {
        key: 'paganConsensus',
        activeIds: alivePagans.map(([id]) => id)
      };
    }
    const harasserId = gameData.nightActions?.harasserId;
    if (harasserId && players[harasserId]?.alive && !gameData.nightActions?.harassTarget) {
      return {
        key: 'paganHarass',
        activeIds: [harasserId]
      };
    }
    const guardianEntry = aliveEntries.find(([, player]) => player.role === 'guardian');
    if (guardianEntry && !gameData.nightActions?.guardian) {
      return {
        key: 'guardian',
        activeIds: [guardianEntry[0]]
      };
    }
    const popeEntry = aliveEntries.find(([, player]) => player.role === 'pope');
    if (popeEntry) {
      const popeTargets = gameData.nightActions?.popeTargets || {};
      if (!popeTargets[popeEntry[0]]) {
        return {
          key: 'pope',
          activeIds: [popeEntry[0]]
        };
      }
    }
    const agnosticEntry = aliveEntries.find(([, player]) => player.role === 'agnostic');
    if (agnosticEntry && !gameData.nightActions?.agnostic) {
      return {
        key: 'agnostic',
        activeIds: [agnosticEntry[0]]
      };
    }
    return { key: 'awaitResolve', activeIds: [], keepDim: true };
  }

  updateNightFocus(gameData) {
    if (gameData.phase !== 'night') {
      this.activeNightFocus = null;
      this.nightFocusKey = null;
      this.nightFocusHoldUntil = 0;
      if (this.nightFocusTimeout) {
        clearTimeout(this.nightFocusTimeout);
        this.nightFocusTimeout = null;
      }
      return;
    }
    const focus = this.getNightFocusState(gameData);
    const focusKey = `${focus.key}|${focus.activeIds.join(',')}`;
    const activeInfo = getCurrentActivePlayer(gameData, this.gameManager.playerId);
    const actionKey = activeInfo?.actionId || 'none';
    const fullKey = `${focusKey}|${actionKey}`;
    
    if (fullKey !== this.nightFocusKey) {
      this.nightFocusKey = fullKey;
      this.activeNightFocus = focus;
      this.nightFocusHoldUntil = Date.now() + this.nightFocusDelay;
      
      // Reinicia temporizador quando a ação muda
      if (activeInfo?.isActive) {
        this.startNightActionTimer(gameData, true);
      } else {
        this.stopNightActionTimer();
      }
      
      if (this.nightFocusTimeout) {
        clearTimeout(this.nightFocusTimeout);
      }
      this.nightFocusTimeout = setTimeout(() => {
        this.nightFocusTimeout = null;
        if (this.currentGameData && this.nightFocusKey === fullKey) {
          this.showGame(this.currentGameData);
        }
      }, this.nightFocusDelay);
    } else {
      this.activeNightFocus = focus;
    }
  }
}
