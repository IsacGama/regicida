import React from 'react';
import { ClientGameState } from '@regicida/shared';
import '../../styles/hud.css';

interface PlayerListProps {
  gameState: ClientGameState;
}

export function PlayerList({ gameState }: PlayerListProps) {
  return (
    <div className="player-list">
      {gameState.players.map(player => {
        const isMe = player.id === gameState.myId;
        const isCurrentTurn = player.id === gameState.currentTurnPlayerId;
        const classes = [
          'player-entry',
          isMe ? 'player-me' : '',
          isCurrentTurn ? 'player-turn' : '',
          player.isEliminated ? 'player-eliminated' : '',
          !player.isConnected ? 'player-disconnected' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <div key={player.id} className={classes}>
            <span
              className={`conn-dot ${player.isConnected ? 'connected' : 'disconnected'}`}
            />
            <span className="player-name">
              {player.isBot ? '🤖 ' : ''}
              {player.displayName}
              {isMe ? ' (você)' : ''}
              {player.isAutoPlaying ? ' (IA)' : ''}
            </span>
            {isCurrentTurn && <span className="turn-badge">▶</span>}
            {player.isEliminated && <span className="eliminated-badge">✕</span>}
          </div>
        );
      })}
    </div>
  );
}
