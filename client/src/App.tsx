import React, { useReducer, useEffect, useState } from 'react';
import { socket } from './socket/socket';
import { gameReducer, initialState } from './store/gameStore';
import { Lobby } from './components/lobby/Lobby';
import { GameBoard } from './components/board/Board';
import { HUD } from './components/hud/HUD';
import { PhasePanel } from './components/phases/PhasePanel';
import { ErrorToast } from './components/shared/ErrorToast';
import { PhaseMessage } from './components/shared/PhaseMessage';
import { ChatBox } from './components/chat/ChatBox';
import { VoiceChat } from './components/voice/VoiceChat';
import { LobbyRoom } from './components/hud/LobbyRoom';
import './styles/global.css';

export default function App() {
  const [store, dispatch] = useReducer(gameReducer, initialState);
  const [selectedPile, setSelectedPile] = useState<0 | 1 | 2 | null>(null);

  useEffect(() => {
    socket.on('connect', () => dispatch({ type: 'SET_CONNECTED', connected: true }));
    socket.on('disconnect', () => dispatch({ type: 'SET_CONNECTED', connected: false }));
    socket.on('game_state', state => {
      dispatch({ type: 'GAME_STATE', state });
      // Save reconnect token if this is the first state we receive
      if (state.myId && !store.reconnectToken) {
        // Token is embedded in the game_state for reconnection — handled separately
      }
    });
    socket.on('phase_change', ({ phase, message }) => {
      dispatch({ type: 'PHASE_CHANGE', phase, message });
      setSelectedPile(null); // reset pile selection on phase change
    });
    socket.on('error', ({ message }) => dispatch({ type: 'ERROR', message }));

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('game_state');
      socket.off('phase_change');
      socket.off('error');
    };
  }, []);

  // Show game view as soon as we have state (LOBBY phase = waiting room)
  const isInGame = store.gameState !== null;

  return (
    <div className="app">
      {store.errorMessage && (
        <ErrorToast
          message={store.errorMessage}
          onDismiss={() => dispatch({ type: 'DISMISS_ERROR' })}
        />
      )}
      {store.phaseMessage && (
        <PhaseMessage
          message={store.phaseMessage}
          onDismiss={() => dispatch({ type: 'DISMISS_PHASE_MSG' })}
        />
      )}

      {!isInGame ? (
        <Lobby
          connected={store.connected}
          reconnectToken={store.reconnectToken}
          onTokenReceived={token => dispatch({ type: 'SET_RECONNECT_TOKEN', token })}
        />
      ) : (
        <div className="game-layout">
          <HUD gameState={store.gameState!} />
          <div className="game-main">
            {store.gameState!.phase === 'LOBBY' ? (
              <LobbyRoom gameState={store.gameState!} />
            ) : (
              <>
                <GameBoard
                  gameState={store.gameState!}
                  selectedPile={selectedPile}
                  onPileUsed={() => setSelectedPile(null)}
                />
                <PhasePanel
                  gameState={store.gameState!}
                  selectedPile={selectedPile}
                  onSelectPile={setSelectedPile}
                />
              </>
            )}
          </div>
          <ChatBox roomId={store.gameState!.roomId} myId={store.gameState!.myId} />
          <VoiceChat
            roomId={store.gameState!.roomId}
            myId={store.gameState!.myId}
            players={store.gameState!.players}
          />
        </div>
      )}
    </div>
  );
}
