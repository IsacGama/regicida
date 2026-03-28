/**
 * Board evaluation utilities for AI decision-making.
 * Reuses scoring logic from coronation.ts to simulate outcomes.
 */
import { Board, HouseId, Objective, BOARD_SIZE, AllyTile, IntrigueAction } from '@regicida/shared';
import {
  findConnectedGroups,
  countGroupsPerHouse,
  getCell,
  setCell,
  cloneBoard,
  inBounds,
  isAdjacentToExisting,
  isBoardEmpty,
  getNeighbors,
  isAdjacent,
} from '../game/board';

// ── Score computation (mirrors coronation.ts) ────────────────────────────────

function scoreCenterControl(board: Board, house: HouseId): number {
  let count = 0;
  for (let r = 1; r <= 4; r++) {
    for (let c = 1; c <= 4; c++) {
      const tile = getCell(board, r, c);
      if (tile && tile.house === house) count++;
    }
  }
  return count;
}

function scoreOuterBorder(board: Board, house: HouseId): number {
  let count = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (r !== 0 && r !== BOARD_SIZE - 1 && c !== 0 && c !== BOARD_SIZE - 1) continue;
      const tile = getCell(board, r, c);
      if (tile && tile.house === house) count++;
    }
  }
  return count;
}

function scoreLargestGroup(board: Board, house: HouseId): number {
  const groups = findConnectedGroups(board);
  return groups.get(house) ?? 0;
}

function scoreMostDispersion(board: Board, house: HouseId): number {
  const groups = countGroupsPerHouse(board);
  return groups.get(house) ?? 0;
}

/** Evaluate how many points a house has for a given objective on the board. */
export function evaluateBoard(board: Board, objective: Objective, house: HouseId): number {
  switch (objective) {
    case 'center_control': return scoreCenterControl(board, house);
    case 'outer_border': return scoreOuterBorder(board, house);
    case 'largest_group': return scoreLargestGroup(board, house);
    case 'most_dispersion': return scoreMostDispersion(board, house);
  }
}

/** Evaluate scores for ALL houses. */
export function evaluateBoardAll(board: Board, objective: Objective): Map<HouseId, number> {
  const scores = new Map<HouseId, number>();
  const houses: HouseId[] = ['A', 'B', 'C', 'D', 'E', 'F'];
  for (const h of houses) {
    scores.set(h, evaluateBoard(board, objective, h));
  }
  return scores;
}

// ── Expansion helpers ────────────────────────────────────────────────────────

/** Get all valid cells where a tile can be placed. */
export function getValidExpansionCells(board: Board): [number, number][] {
  const cells: [number, number][] = [];
  const empty = isBoardEmpty(board);
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] !== null) continue;
      if (empty || isAdjacentToExisting(board, r, c)) {
        cells.push([r, c]);
      }
    }
  }
  return cells;
}

/** Simulate placing a tile and return the delta in score for the given house. */
export function simulateExpansion(
  board: Board,
  objective: Objective,
  house: HouseId,
  tile: AllyTile,
  row: number,
  col: number
): number {
  const before = evaluateBoard(board, objective, house);
  const simBoard = cloneBoard(board);
  setCell(simBoard, row, col, { ...tile });
  const after = evaluateBoard(simBoard, objective, house);
  return after - before;
}

// ── Intrigue helpers ─────────────────────────────────────────────────────────

/** Get all valid intrigue actions on the board (adjacent pairs, neither darkSideUsed). */
export function getValidIntrigueActions(board: Board): IntrigueAction[] {
  const actions: IntrigueAction[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const tileA = getCell(board, r, c);
      if (!tileA || tileA.darkSideUsed) continue;
      for (const [nr, nc] of getNeighbors(r, c)) {
        // Avoid duplicate pairs (only consider right and down neighbors)
        if (nr < r || (nr === r && nc < c)) continue;
        const tileB = getCell(board, nr, nc);
        if (!tileB || tileB.darkSideUsed) continue;
        // Two flip choices
        actions.push({ posA: [r, c], posB: [nr, nc], flipPos: [r, c] });
        actions.push({ posA: [r, c], posB: [nr, nc], flipPos: [nr, nc] });
      }
    }
  }
  return actions;
}

/** Simulate an intrigue action and return the new board state. */
export function simulateIntrigue(board: Board, action: IntrigueAction): Board {
  const sim = cloneBoard(board);
  const { posA, posB, flipPos } = action;

  // Swap
  const tileA = getCell(sim, posA[0], posA[1]);
  const tileB = getCell(sim, posB[0], posB[1]);
  setCell(sim, posA[0], posA[1], tileB);
  setCell(sim, posB[0], posB[1], tileA);

  // Flip
  const toFlip = getCell(sim, flipPos[0], flipPos[1])!;
  toFlip.face = 'dark';
  toFlip.darkSideUsed = true;

  return sim;
}

/** Score delta for myHouse after an intrigue action. */
export function evaluateIntrigueAction(
  board: Board,
  objective: Objective,
  myHouse: HouseId,
  action: IntrigueAction
): number {
  const before = evaluateBoard(board, objective, myHouse);
  const simBoard = simulateIntrigue(board, action);
  const after = evaluateBoard(simBoard, objective, myHouse);
  return after - before;
}

/** Get the house with highest score (excluding myHouse), i.e. the leader to sabotage. */
export function findLeaderHouse(board: Board, objective: Objective, excludeHouse: HouseId): HouseId {
  const scores = evaluateBoardAll(board, objective);
  let best: HouseId = 'A';
  let bestScore = -1;
  scores.forEach((score, house) => {
    if (house !== excludeHouse && score > bestScore) {
      bestScore = score;
      best = house;
    }
  });
  return best;
}
