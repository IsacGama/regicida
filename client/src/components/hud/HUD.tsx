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
}

export function HUD({ gameState }: HUDProps) {
  // In LOBBY, first player in the players list is the host
  const isHost =
    gameState.phase === 'LOBBY'
      ? gameState.players[0]?.id === gameState.myId
      : gameState.turnOrder[0] === gameState.myId;

  return (
    <div className="hud">
      <div className="hud-top">
        <div className="hud-left">
          <h1 className="hud-title">REGICIDA</h1>
          <PhaseIndicator phase={gameState.phase} />
        </div>
        <div className="hud-center">
          {gameState.phase !== 'LOBBY' && (
            <ObjectiveCard objective={gameState.objective} />
          )}
        </div>
        <div className="hud-right">
          <IdentityCard house={gameState.myHouse} />
        </div>
      </div>
      <div className="hud-bottom">
        <PlayerList gameState={gameState} />
        {gameState.phase === 'LOBBY' && isHost && (
          <button
            className="btn btn-primary btn-start"
            onClick={() =>
              socket.emit('start_game', { roomId: gameState.roomId })
            }
          >
            Iniciar Partida
          </button>
        )}
      </div>
    </div>
  );
}
