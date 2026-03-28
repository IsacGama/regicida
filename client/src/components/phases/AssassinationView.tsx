import React, { useState } from 'react';
import { ClientGameState } from '@regicida/shared';
import { socket } from '../../socket/socket';
import '../../styles/phases.css';

export function AssassinationView({ gameState }: { gameState: ClientGameState }) {
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);

  const hasVoted = gameState.hasVoted;
  const result = gameState.assassinationResult;
  const isFinished = gameState.phase === 'FINISHED';

  if (isFinished && result) {
    return <ResultScreen gameState={gameState} />;
  }

  const targets = gameState.players.filter(
    p => !p.isEliminated && p.id !== gameState.myId
  );

  const handleVote = () => {
    if (!selectedTarget) return;
    socket.emit('vote_assassination', {
      roomId: gameState.roomId,
      targetPlayerId: selectedTarget,
    });
  };

  return (
    <div className="phase-panel assassination-panel">
      <h2 className="phase-title">Fase de Assassinato</h2>

      {gameState.regentPlayerId && (
        <div className="regent-reveal">
          <span className="crown-icon">♛</span>
          <span>
            Casa Regente:{' '}
            <strong>
              {gameState.players.find(p => p.id === gameState.regentPlayerId)?.displayName ??
                'Desconhecido'}
            </strong>
          </span>
        </div>
      )}

      {hasVoted ? (
        <p className="voted-msg">Voto registrado. Aguardando outros jogadores...</p>
      ) : (
        <>
          <p className="phase-desc">Escolha quem eliminar (voto secreto):</p>
          <div className="vote-list">
            {targets.map(player => (
              <div
                key={player.id}
                className={`vote-option ${selectedTarget === player.id ? 'vote-selected' : ''}`}
                onClick={() => setSelectedTarget(player.id)}
              >
                {player.displayName}
              </div>
            ))}
            <div
              className={`vote-option neutral-option ${selectedTarget === 'neutral' ? 'vote-selected' : ''}`}
              onClick={() => setSelectedTarget('neutral')}
            >
              Neutro (abstain)
            </div>
          </div>
          <button
            className="btn btn-primary"
            disabled={!selectedTarget}
            onClick={handleVote}
          >
            Confirmar Voto
          </button>
        </>
      )}
    </div>
  );
}

function ResultScreen({ gameState }: { gameState: ClientGameState }) {
  const result = gameState.assassinationResult!;

  const winners = result.winnerIds
    .map(id => gameState.players.find(p => p.id === id)?.displayName ?? 'Desconhecido')
    .join(', ');

  return (
    <div className="phase-panel result-panel">
      <h2 className="phase-title">Resultado Final</h2>

      <div className={`result-banner ${result.regentSurvived ? 'regent-wins' : 'assassins-win'}`}>
        {result.regentSurvived ? (
          <>
            <span className="result-icon">♛</span>
            <h3>A Casa Regente sobreviveu!</h3>
          </>
        ) : (
          <>
            <span className="result-icon">☠</span>
            <h3>O Regente foi assassinado!</h3>
          </>
        )}
        <p className="winners-label">Vencedor(es): <strong>{winners}</strong></p>
      </div>

      <div className="vote-reveal">
        <h4>Votos:</h4>
        {result.votes.map((v, i) => {
          const voter = gameState.players.find(p => p.id === v.voterId);
          const target = gameState.players.find(p => p.id === v.targetPlayerId);
          return (
            <div key={i} className="vote-record">
              <span>{voter?.displayName ?? '?'}</span>
              <span className="vote-arrow">→</span>
              <span>{target?.displayName ?? (v.targetPlayerId === 'neutral' ? 'Neutro' : '?')}</span>
            </div>
          );
        })}
      </div>

      {gameState.coronationResult && (
        <div className="final-scores">
          <h4>Pontuação final (Casa Regente: Casa {gameState.coronationResult.rulingHouse}):</h4>
          {Object.entries(gameState.coronationResult.scores)
            .sort(([, a], [, b]) => b - a)
            .map(([house, score]) => (
              <div key={house} className="score-line">
                <span className={`house-badge house-${house.toLowerCase()}`}>{house}</span>
                <span>{score} pts</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
