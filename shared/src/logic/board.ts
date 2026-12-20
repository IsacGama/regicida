import { Board } from '../types/entities';
import { BOARD_SIZE, VIRTUAL_BOARD_SIZE, VIRTUAL_CENTER } from '../types/constants';

// The board forms dynamically: the first tile anchors at the virtual center
// (it has no absolute position — it simply becomes the origin), and every
// later tile must touch an existing one. The 6×6 frame is not pre-drawn; it
// emerges as the bounding box of placed tiles, which may never exceed
// BOARD_SIZE in width or height. With all 36 connected tiles inside a ≤6×6
// box, the final shape is always a completely filled 6×6 block.

export interface BoardBounds {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

export function createEmptyBoard(): Board {
  return Array.from({ length: VIRTUAL_BOARD_SIZE }, () =>
    Array(VIRTUAL_BOARD_SIZE).fill(null)
  );
}

export function inVirtualBounds(row: number, col: number): boolean {
  return Number.isInteger(row) && Number.isInteger(col) &&
    row >= 0 && row < VIRTUAL_BOARD_SIZE && col >= 0 && col < VIRTUAL_BOARD_SIZE;
}

export function isBoardEmpty(board: Board): boolean {
  return board.every(row => row.every(cell => cell === null));
}

/** Bounding box of occupied cells, or null when the board is empty. */
export function getOccupiedBounds(board: Board): BoardBounds | null {
  let minRow = Infinity, maxRow = -Infinity, minCol = Infinity, maxCol = -Infinity;
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      if (board[r][c] === null) continue;
      if (r < minRow) minRow = r;
      if (r > maxRow) maxRow = r;
      if (c < minCol) minCol = c;
      if (c > maxCol) maxCol = c;
    }
  }
  if (minRow === Infinity) return null;
  return { minRow, maxRow, minCol, maxCol };
}

export function isAdjacentToExisting(board: Board, row: number, col: number): boolean {
  const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  return dirs.some(([dr, dc]) => {
    const r = row + dr;
    const c = col + dc;
    return inVirtualBounds(r, c) && board[r][c] !== null;
  });
}

/**
 * A placement is legal when:
 *  - empty board: only the virtual center (the first tile is the origin);
 *  - otherwise: the cell is free, touches an existing tile, and the resulting
 *    bounding box still fits in BOARD_SIZE × BOARD_SIZE.
 */
export function isLegalPlacement(board: Board, row: number, col: number): boolean {
  if (!inVirtualBounds(row, col)) return false;
  if (board[row][col] !== null) return false;

  const bounds = getOccupiedBounds(board);
  if (!bounds) return row === VIRTUAL_CENTER && col === VIRTUAL_CENTER;

  if (!isAdjacentToExisting(board, row, col)) return false;

  const height = Math.max(bounds.maxRow, row) - Math.min(bounds.minRow, row) + 1;
  const width = Math.max(bounds.maxCol, col) - Math.min(bounds.minCol, col) + 1;
  return height <= BOARD_SIZE && width <= BOARD_SIZE;
}

/** All currently legal placement cells (the growing frontier of the board). */
export function getLegalPlacementCells(board: Board): [number, number][] {
  if (isBoardEmpty(board)) return [[VIRTUAL_CENTER, VIRTUAL_CENTER]];

  const cells: [number, number][] = [];
  const seen = new Set<string>();
  const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      if (board[r][c] === null) continue;
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        const key = `${nr},${nc}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (isLegalPlacement(board, nr, nc)) cells.push([nr, nc]);
      }
    }
  }
  return cells;
}
