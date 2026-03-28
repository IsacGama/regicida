import { IntrigueAction } from '@regicida/shared';
import { ServerGameState } from '@regicida/shared';
import { inBounds, isAdjacent, getCell, setCell } from '../board';

export type IntrigueError =
  | 'WRONG_PHASE'
  | 'NOT_YOUR_TURN'
  | 'OUT_OF_BOUNDS'
  | 'CELL_EMPTY'
  | 'NOT_ADJACENT'
  | 'DARK_SIDE_IMMUNE'
  | 'NO_ACTIONS_LEFT'
  | 'INVALID_FLIP_POS';

export function validateIntrigue(
  state: ServerGameState,
  playerId: string,
  action: IntrigueAction
): IntrigueError | null {
  if (state.phase !== 'INTRIGUE') return 'WRONG_PHASE';
  if (state.currentTurnPlayerId !== playerId) return 'NOT_YOUR_TURN';

  const player = state.players.find(p => p.id === playerId);
  if (!player || player.actionsRemaining <= 0) return 'NO_ACTIONS_LEFT';

  const { posA, posB, flipPos } = action;

  if (!inBounds(...posA) || !inBounds(...posB)) return 'OUT_OF_BOUNDS';
  if (!isAdjacent(posA, posB)) return 'NOT_ADJACENT';

  const tileA = getCell(state.board, posA[0], posA[1]);
  const tileB = getCell(state.board, posB[0], posB[1]);
  if (!tileA || !tileB) return 'CELL_EMPTY';
  if (tileA.darkSideUsed || tileB.darkSideUsed) return 'DARK_SIDE_IMMUNE';

  const isFlipA = flipPos[0] === posA[0] && flipPos[1] === posA[1];
  const isFlipB = flipPos[0] === posB[0] && flipPos[1] === posB[1];
  if (!isFlipA && !isFlipB) return 'INVALID_FLIP_POS';

  return null;
}

export function applyIntrigue(
  state: ServerGameState,
  playerId: string,
  action: IntrigueAction
): void {
  const { posA, posB, flipPos } = action;

  // 1. Swap the two tiles
  const tileA = getCell(state.board, posA[0], posA[1]);
  const tileB = getCell(state.board, posB[0], posB[1]);
  setCell(state.board, posA[0], posA[1], tileB);
  setCell(state.board, posB[0], posB[1], tileA);

  // 2. Flip the tile now sitting at flipPos
  const tileToFlip = getCell(state.board, flipPos[0], flipPos[1])!;
  tileToFlip.face = 'dark';
  tileToFlip.darkSideUsed = true;

  // 3. Decrement action counter
  const player = state.players.find(p => p.id === playerId)!;
  player.actionsRemaining--;

  if (player.actionsRemaining === 0) {
    advanceIntrigueTurn(state);
  }
}

function advanceIntrigueTurn(state: ServerGameState): void {
  state.turnIndex++;

  // Find next eligible player in this round
  while (state.turnIndex < state.turnOrder.length) {
    const pid = state.turnOrder[state.turnIndex];
    const p = state.players.find(pl => pl.id === pid);
    if (p && !p.isEliminated && !p.isNeutral) break;
    state.turnIndex++;
  }

  if (state.turnIndex >= state.turnOrder.length) {
    // All players have had their turn this round
    if (state.intrigueRound >= 3) {
      // All 3 rounds done → move to coronation
      state.phase = 'CORONATION';
      state.currentTurnPlayerId = null;
      return;
    }

    // Start next round
    state.intrigueRound++;
    state.turnIndex = 0;

    // Reset actions for all active players
    state.players
      .filter(p => !p.isNeutral && !p.isEliminated)
      .forEach(p => {
        p.actionsRemaining = 1;
      });

    // Find first eligible player in new round
    while (state.turnIndex < state.turnOrder.length) {
      const pid = state.turnOrder[state.turnIndex];
      const p = state.players.find(pl => pl.id === pid);
      if (p && !p.isEliminated && !p.isNeutral) break;
      state.turnIndex++;
    }

    if (state.turnIndex >= state.turnOrder.length) {
      // Edge case: no eligible players
      state.phase = 'CORONATION';
      state.currentTurnPlayerId = null;
      return;
    }
  }

  state.currentTurnPlayerId = state.turnOrder[state.turnIndex];
  // Ensure current player has 1 action
  const currentPlayer = state.players.find(p => p.id === state.currentTurnPlayerId);
  if (currentPlayer) currentPlayer.actionsRemaining = 1;
}
