import { PlayExpansionPayload, VIRTUAL_CENTER } from '@regicida/shared';
import { ServerGameState } from '@regicida/shared';
import {
  inBounds,
  isAdjacentToExisting,
  isBoardEmpty,
  isLegalPlacement,
  setCell,
} from '../board';

export type ExpansionError =
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'INVALID_PILE'
  | 'PILE_EMPTY'
  | 'OUT_OF_BOUNDS'
  | 'CELL_OCCUPIED'
  | 'NOT_ADJACENT'
  | 'EXCEEDS_LIMIT';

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

  // The first tile has no absolute position — it becomes the board's origin
  // (normalized to the virtual center in applyExpansion), so any target is fine.
  if (isBoardEmpty(state.board)) return null;

  const { boardRow: r, boardCol: c } = payload;
  if (!inBounds(r, c)) return 'OUT_OF_BOUNDS';
  if (state.board[r][c] !== null) return 'CELL_OCCUPIED';
  if (!isAdjacentToExisting(state.board, r, c)) return 'NOT_ADJACENT';
  // Adjacent and free, so the only way isLegalPlacement rejects is the 6×6 cap
  if (!isLegalPlacement(state.board, r, c)) return 'EXCEEDS_LIMIT';

  return null;
}

export function applyExpansion(
  state: ServerGameState,
  playerId: string,
  payload: PlayExpansionPayload
): void {
  const pile = state.piles[payload.pileIndex];
  const tile = pile.visibleTile!;

  // First tile anchors the board at the virtual center regardless of the
  // requested cell — it has no absolute position until neighbors define one.
  const row = isBoardEmpty(state.board) ? VIRTUAL_CENTER : payload.boardRow;
  const col = isBoardEmpty(state.board) ? VIRTUAL_CENTER : payload.boardCol;
  setCell(state.board, row, col, tile);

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
