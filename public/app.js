import { initAuth } from './firebase-config.js';
import { GameManager } from './game-logic.js';
import { UIManager } from './ui-components.js';

class OasisApp {
  constructor() {
    this.gameManager = new GameManager();
    this.uiManager = new UIManager(this.gameManager);
  }

  async init() {
    try {
      await initAuth();
      console.log('Firebase inicializado com sucesso');

      const existingSession = this.gameManager.getStoredSession();
      console.log('[App] Sessão encontrada:', existingSession);

      if (existingSession?.gameId && existingSession?.playerId) {
        try {
          console.log('[App] Tentando restaurar sessão...');
          const initialData = await this.gameManager.restoreSession(
            existingSession.gameId,
            existingSession.playerId
          );

          console.log('[App] Sessão restaurada com sucesso, configurando listener...');
          this.gameManager.listenToGame((snapshot) => {
            this.uiManager.handleGameUpdate(snapshot.data());
          });

          if (initialData) {
            console.log('[App] Atualizando UI com dados iniciais...');
            this.uiManager.handleGameUpdate(initialData);
          } else {
            console.log('[App] Nenhum dado inicial recebido');
          }

          return;
        } catch (error) {
          console.error('[App] Erro ao restaurar sessão:', error);
          console.error('[App] Stack trace:', error.stack);
          this.gameManager.clearSession();
        }
      } else {
        console.log('[App] Nenhuma sessão encontrada, mostrando lobby');
      }

      this.uiManager.showLobby(() => {
        this.gameManager.clearSession();
      });
    } catch (error) {
      console.error('Erro ao inicializar app:', error);
      alert('Erro ao conectar com o servidor. Recarregue a página.');
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new OasisApp();
  app.init();
});
