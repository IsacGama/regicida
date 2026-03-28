import React from 'react';
import { ClientGameState } from '@regicida/shared';
import { ExpansionView } from './ExpansionView';
import { CoronationView } from './CoronationView';
import { AssassinationView } from './AssassinationView';
import '../../styles/phases.css';

interface PhasePanelProps {
  gameState: ClientGameState;
  selectedPile: 0 | 1 | 2 | null;
  onSelectPile: (pile: 0 | 1 | 2 | null) => void;
}

export function PhasePanel({ gameState, selectedPile, onSelectPile }: PhasePanelProps) {
  switch (gameState.phase) {
    case 'LOBBY':
      return <LobbyWaiting gameState={gameState} />;
    case 'EXPANSION':
      return (
        <ExpansionView
          gameState={gameState}
          selectedPile={selectedPile}
          onSelectPile={onSelectPile}
        />
      );
    case 'INTRIGUE':
      return <IntrigueInfo gameState={gameState} />;
    case 'CORONATION':
      return <CoronationView gameState={gameState} />;
    case 'ASSASSINATION':
    case 'FINISHED':
      return <AssassinationView gameState={gameState} />;
    default:
      return null;
  }
}

function IntrigueInfo({ gameState }: { gameState: ClientGameState }) {
  const isMyTurn = gameState.currentTurnPlayerId === gameState.myId;
  const currentPlayer = gameState.players.find(
    p => p.id === gameState.currentTurnPlayerId
  );

  return (
    <div className="phase-panel intrigue-panel">
      <h2 className="phase-title">Fase de Intriga</h2>

      <div className="turn-info">
        {isMyTurn ? (
          <span className="your-turn">
            ✦ Sua vez! — Rodadas restantes: {gameState.myActionsRemaining}
          </span>
        ) : (
          <span className="waiting">
            Vez de <strong>{currentPlayer?.displayName ?? '...'}</strong>
          </span>
        )}
      </div>

      {isMyTurn && (
        <div className="intrigue-steps">
          <div className="step-item">
            <span className="step-num">1</span>
            <span>Clique em uma ficha (amarelo = disponíveis)</span>
          </div>
          <div className="step-item">
            <span className="step-num">2</span>
            <span>Clique em uma ficha adjacente para trocar</span>
          </div>
          <div className="step-item">
            <span className="step-num">3</span>
            <span>Clique em uma das duas para virar ao lado escuro</span>
          </div>
        </div>
      )}

      <div className="intrigue-legend">
        <div className="legend-item">
          <div className="tile-sample light-sample" />
          <span>Lado claro — pode sofrer intriga</span>
        </div>
        <div className="legend-item">
          <div className="tile-sample dark-sample" />
          <span>Lado escuro — imune a intrigas</span>
        </div>
      </div>
    </div>
  );
}

function LobbyWaiting({ gameState }: { gameState: ClientGameState }) {
  const isHost = gameState.players.length > 0 && gameState.players[0].id === gameState.myId;
  return (
    <div className="phase-panel">
      <h2 className="phase-title">Sala de Espera</h2>
      <p className="phase-desc">
        Aguardando jogadores entrarem. Compartilhe o código da sala com os outros participantes.
      </p>
      <div className="turn-info">
        <span className="waiting">
          {gameState.players.length} jogador(es) na sala
        </span>
      </div>
      {isHost ? (
        <p className="phase-hint">
          Você é o anfitrião. Clique em "Iniciar Partida" quando todos estiverem prontos.
        </p>
      ) : (
        <p className="phase-hint">Aguardando o anfitrião iniciar a partida...</p>
      )}
    </div>
  );
}
