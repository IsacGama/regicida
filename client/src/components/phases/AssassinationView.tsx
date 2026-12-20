import React, { useState } from 'react';
import { ClientGameState } from '@regicida/shared';
import { HOUSE_NAMES, HOUSE_ASSET_NAMES } from '@regicida/shared';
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

  const rulingHouse = gameState.coronationResult?.rulingHouse;
  // An opponent who returns gets a new socket id. Ask for a fresh selection.
  const targetAvailable = selectedTarget === 'neutral'
    ? gameState.hasNeutralHouses
    : targets.some(player => player.id === selectedTarget);
  const handleVote = () => {
    if (!socket.connected || !selectedTarget || !targetAvailable) return;
    socket.emit('vote_assassination', {
      roomId: gameState.roomId,
      targetPlayerId: selectedTarget,
    });
  };

  return (
    <div className="phase-panel assassination-panel">
      <h2 className="phase-title">Fase de Assassinato</h2>

      {rulingHouse && (
        <p className="phase-desc">
          Casa regente <strong>{HOUSE_NAMES[rulingHouse]}</strong> · {gameState.players.length <= 3 ? '1 voto basta' : 'São necessários 2 votos'}
        </p>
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
            {gameState.hasNeutralHouses && (
              <div
                className={`vote-option neutral-option ${selectedTarget === 'neutral' ? 'vote-selected' : ''}`}
                onClick={() => setSelectedTarget('neutral')}
              >
                Neutro (casa sem jogador)
              </div>
            )}
          </div>
          <button
            className="btn btn-primary"
            disabled={!targetAvailable}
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

  const hasWinners = result.winnerIds.length > 0;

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
        <div className="winners-label">Vencedor(es):</div>
        {hasWinners ? (
          <div className="winners-list">
            {result.winnerIds.map(id => {
              const player = gameState.players.find(p => p.id === id);
              if (!player || !player.house) return null;
              const crestImg = `/assets/houses/${HOUSE_ASSET_NAMES[player.house] || player.house.toLowerCase()}_house.png`;
              return (
                <div key={id} className="winner-badge">
                  <img src={crestImg} alt={`Casa ${player.house}`} className="winner-crest" />
                  <div className="winner-details">
                    <span className="winner-house-name">Casa {HOUSE_NAMES[player.house] || player.house}</span>
                    <span className="winner-player-name">{player.displayName}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="winners-list">
            <strong>Ninguém (Todos perderam!)</strong>
          </div>
        )}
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
          <h4>
            Pontuação final (Regente: Casa {HOUSE_NAMES[gameState.coronationResult.rulingHouse] || gameState.coronationResult.rulingHouse})
          </h4>
          {Object.entries(gameState.coronationResult.scores)
            .sort(([, a], [, b]) => b - a)
            .map(([house, score]) => {
              const owner = gameState.players.find(p => p.house === house);
              const ownerName = owner ? owner.displayName : 'Casa Neutra';
              const receivedVotes = result.votes.filter(v => 
                v.targetPlayerId === (owner ? owner.id : 'neutral')
              ).length;
              const crestImg = `/assets/houses/${HOUSE_ASSET_NAMES[house] || house.toLowerCase()}_house.png`;

              return (
                <div key={house} className="score-line">
                  <div className="score-house-info">
                    <img className="score-crest" src={crestImg} alt={`Casa ${house}`} />
                    <div className="score-names">
                      <span className="score-house-name">Casa {HOUSE_NAMES[house] || house}</span>
                      <span className="score-player-name">{ownerName}</span>
                    </div>
                  </div>
                  <div className="score-stats">
                    <span className="score-pts">{score} pts</span>
                    {receivedVotes > 0 && (
                      <span className="score-votes">({receivedVotes} {receivedVotes === 1 ? 'voto' : 'votos'})</span>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
