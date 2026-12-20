import React, { useReducer, useEffect, useState } from 'react';
import { socket } from './socket/socket';
import { RoomSession } from './socket/roomSession';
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

  const [session] = useState(() =>
    new RoomSession(socket, `regicida.seat:${import.meta.env.VITE_SERVER_URL || 'local'}`));
  const { gameState, connected } = store;
  useEffect(() => session.listen(dispatch), [session]);
  useEffect(() => { setSelectedPile(null); }, [connected, gameState?.phase]);

  const leave = () => {
    if (gameState && gameState.phase !== 'LOBBY' && gameState.phase !== 'FINISHED'
        && !window.confirm('Sair da partida? Você perderá seu lugar na mesa.')) return;
    session.leave(dispatch);
  };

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

      {!connected && session.roomId ? (
        <div className="lobby">
          <div className="lobby-card">
            <p className="connect-banner" role="status">Retomando a sala {session.roomId}…</p>
            <button className="btn" onClick={leave}>Sair da sala</button>
          </div>
        </div>
      ) : !gameState || !connected ? (
        <Lobby connected={connected} />
      ) : (
        <div className="game-layout">
          <HUD gameState={gameState} onLeave={leave} />
          <div className="game-main">
            {gameState.phase === 'LOBBY' ? (
              <LobbyRoom gameState={gameState} />
            ) : (
              <>
                <GameBoard
                  gameState={gameState}
                  selectedPile={selectedPile}
                  onPileUsed={() => setSelectedPile(null)}
                />
                <PhasePanel
                  gameState={gameState}
                  selectedPile={selectedPile}
                  onSelectPile={setSelectedPile}
                />
              </>
            )}
          </div>
          <ChatBox roomId={gameState.roomId} myId={gameState.myId} />
          <VoiceChat
            roomId={gameState.roomId}
            myId={gameState.myId}
            players={gameState.players}
          />
        </div>
      )}
    </div>
  );
}
