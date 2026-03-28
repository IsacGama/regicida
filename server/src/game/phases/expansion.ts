import { PlayExpansionPayload } from '@regicida/shared';
import { ServerGameState } from '@regicida/shared';
import {
  inBounds,
  isAdjacentToExisting,
  isBoardEmpty,
  setCell,
} from '../board';

export type ExpansionError =
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'INVALID_PILE'
  | 'PILE_EMPTY'
  | 'OUT_OF_BOUNDS'
  | 'CELL_OCCUPIED'
  | 'NOT_ADJACENT';

export function validateExpansion(
  state: ServerGameState,
  playerId: string,
  payload: PlayExpansionPayload
): ExpansionError | null {
  if (state.phase !== 'EXPANSION') return 'WRONG_PHASE';
  if (state.currentTurnPlayerId !== playerId) return 'NOT_YOUR_TURN';

  const pile = state.piles[payload.pileIndex];
  if (!pile) return 'INVALID_PILE';
  if (!pile.visibleTile) return 'PILE_EMPTY';

  const { boardRow: r, boardCol: c } = payload;
  if (!inBounds(r, c)) return 'OUT_OF_BOUNDS';
  if (state.board[r][c] !== null) return 'CELL_OCCUPIED';

  if (!isBoardEmpty(state.board) && !isAdjacentToExisting(state.board, r, c)) {
    return 'NOT_ADJACENT';
  }

  return null;
}

export function applyExpansion(
  state: ServerGameState,
  playerId: string,
  payload: PlayExpansionPayload
): void {
  const pile = state.piles[payload.pileIndex];
  const tile = pile.visibleTile!;

  // Place tile on board
  setCell(state.board, payload.boardRow, payload.boardCol, tile);

  // Draw next tile for this pile
  if (pile.faceDownTiles.length > 0) {
    pile.visibleTile = pile.faceDownTiles.pop()!;
  } else {
    pile.visibleTile = null;
  }

  advanceTurn(state);
}

function advanceTurn(state: ServerGameState): void {
  state.turnIndex++;
  if (state.turnIndex >= state.turnOrder.length) {
    // Check if there are still tiles to place
    const tilesLeft = state.piles.some(p => p.visibleTile !== null);
    if (!tilesLeft) {
      // All tiles placed — move to INTRIGUE
      startIntriguePhase(state);
      return;
    }
    // Another round of expansion
    state.turnIndex = 0;
  }
  state.currentTurnPlayerId = state.turnOrder[state.turnIndex];
}

function startIntriguePhase(state: ServerGameState): void {
  state.phase = 'INTRIGUE';
  state.intrigueRound = 1;
  state.turnIndex = 0;
  state.currentTurnPlayerId = state.turnOrder[0];
  // Round-robin: 1 action per player per round
  state.players
    .filter(p => !p.isNeutral && !p.isEliminated)
    .forEach(p => {
      p.actionsRemaining = 1;
    });
}
