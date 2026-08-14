import React from 'react';
import { ClientGameState, AllyTile } from '@regicida/shared';
import { AllyTileView } from '../board/AllyTileView';
import { registerPileTile } from '../board/flightRegistry';
import '../../styles/phases.css';

interface ExpansionViewProps {
  gameState: ClientGameState;
  selectedPile: 0 | 1 | 2 | null;
  onSelectPile: (pile: 0 | 1 | 2 | null) => void;
}

export function ExpansionView({ gameState, selectedPile, onSelectPile }: ExpansionViewProps) {
  const isMyTurn = gameState.currentTurnPlayerId === gameState.myId;
  const currentPlayer = gameState.players.find(
    p => p.id === gameState.currentTurnPlayerId
  );

  return (
    <div className="phase-panel expansion-panel">
      <h2 className="phase-title">Fase de Expansão</h2>

      <div className="turn-info">
        {isMyTurn ? (
          <span className="your-turn">✦ Sua vez!</span>
        ) : (
          <span className="waiting">
            Vez de <strong>{currentPlayer?.displayName ?? '...'}</strong>
          </span>
        )}
      </div>

      {isMyTurn ? (
        selectedPile === null ? (
          <p className="phase-desc step-prompt">
            1. Clique em uma pilha abaixo para selecionar a ficha.
          </p>
        ) : (
          <p className="phase-desc step-prompt selected-hint">
            2. Pilha {selectedPile + 1} selecionada. Clique em uma célula amarela no tabuleiro.
          </p>
        )
      ) : (
        <p className="phase-desc">Aguarde sua vez para colocar uma ficha.</p>
      )}

      <div className={`pile-strip ${!isMyTurn ? 'piles-disabled' : ''}`}>
        {gameState.visibleTiles.map((tile, i) => {
          const idx = i as 0 | 1 | 2;
          const isSelected = selectedPile === idx;
          const isEmpty = !tile;
          const count = gameState.pileCounts[idx];
          return (
            <div
              key={i}
              className={[
                'pile-slot',
                isSelected ? 'pile-selected' : '',
                isEmpty ? 'pile-disabled' : '',
                !isMyTurn ? 'pile-not-my-turn' : '',
              ].filter(Boolean).join(' ')}
              onClick={() => {
                if (!isMyTurn || !tile) return;
                onSelectPile(isSelected ? null : idx);
              }}
            >
              <div className="pile-header">
                <span className="pile-label">Pilha {i + 1}</span>
                <span className="pile-count">{count} restante{count !== 1 ? 's' : ''}</span>
              </div>
              <div
                className="pile-tile-wrap"
                ref={el => registerPileTile((tile as AllyTile | null)?.id ?? '', el)}
              >
                {tile ? (
                  <AllyTileView tile={tile as AllyTile} />
                ) : (
                  <div className="pile-empty">Vazia</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
