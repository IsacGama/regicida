import React from 'react';
import { ClientGameState } from '@regicida/shared';
import { PlayerList } from './PlayerList';
import { ObjectiveCard } from './ObjectiveCard';
import { PhaseIndicator } from './PhaseIndicator';
import { IdentityCard } from './IdentityCard';
import { socket } from '../../socket/socket';
import '../../styles/hud.css';

interface HUDProps {
  gameState: ClientGameState;
  onLeave: () => void;
}

export function HUD({ gameState, onLeave }: HUDProps) {
  const isLobby = gameState.phase === 'LOBBY';

  return (
    <div className="hud">
      <div className="hud-top">
        <div className="hud-left">
          <h1 className="hud-title">REGICIDA</h1>
          <PhaseIndicator phase={gameState.phase} />
        </div>
        <div className="hud-center">
          {!isLobby && (
            <ObjectiveCard objective={gameState.objective} />
          )}
        </div>
        <div className="hud-right">
          {!isLobby && (
            <IdentityCard house={gameState.myHouse} />
          )}
          {isLobby && gameState.isHost && (
            <button
              className="btn btn-primary btn-start"
              disabled={gameState.players.length < 2}
              onClick={() => socket.emit('start_game', { roomId: gameState.roomId })}
            >
              Iniciar Partida
            </button>
          )}
          <button className="btn" type="button" onClick={onLeave}>Sair da sala</button>
        </div>
      </div>
      {!isLobby && (
        <div className="hud-bottom">
          <PlayerList gameState={gameState} />
        </div>
      )}
    </div>
  );
}
