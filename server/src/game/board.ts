import { Board, BoardCell, HouseId, AllyTile } from '@regicida/shared';
import { inVirtualBounds } from '@regicida/shared';

export {
  createEmptyBoard,
  isBoardEmpty,
  isAdjacentToExisting,
  isLegalPlacement,
  getLegalPlacementCells,
  getOccupiedBounds,
  inVirtualBounds,
} from '@regicida/shared';
export type { BoardBounds } from '@regicida/shared';

export function getCell(board: Board, row: number, col: number): BoardCell {
  return board[row][col];
}

export function setCell(board: Board, row: number, col: number, tile: BoardCell): void {
  board[row][col] = tile;
}

export function inBounds(row: number, col: number): boolean {
  return inVirtualBounds(row, col);
}

export function getNeighbors(row: number, col: number): [number, number][] {
  const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  return dirs
    .map(([dr, dc]) => [row + dr, col + dc] as [number, number])
    .filter(([r, c]) => inVirtualBounds(r, c));
}

export function isAdjacent(posA: [number, number], posB: [number, number]): boolean {
  const [r1, c1] = posA;
  const [r2, c2] = posB;
  return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1;
}

// BFS to find max connected group size per house
export function findConnectedGroups(board: Board): Map<HouseId, number> {
  const visited = new Set<string>();
  const maxGroupByHouse = new Map<HouseId, number>();

  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const key = `${r},${c}`;
      const tile = board[r][c];
      if (!tile || visited.has(key)) continue;

      // BFS
      const house = tile.house;
      const queue: [number, number][] = [[r, c]];
      let size = 0;
      while (queue.length > 0) {
        const [cr, cc] = queue.shift()!;
        const ck = `${cr},${cc}`;
        if (visited.has(ck)) continue;
        const cell = board[cr][cc];
        if (!cell || cell.house !== house) continue;
        visited.add(ck);
        size++;
        for (const [nr, nc] of getNeighbors(cr, cc)) {
          if (!visited.has(`${nr},${nc}`)) queue.push([nr, nc]);
        }
      }

      const prev = maxGroupByHouse.get(house) ?? 0;
      if (size > prev) maxGroupByHouse.set(house, size);
    }
  }

  return maxGroupByHouse;
}

// Count the number of distinct connected components per house
export function countGroupsPerHouse(board: Board): Map<HouseId, number> {
  const visited = new Set<string>();
  const groupCount = new Map<HouseId, number>();

  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const key = `${r},${c}`;
      const tile = board[r][c];
      if (!tile || visited.has(key)) continue;

      const house = tile.house;
      const queue: [number, number][] = [[r, c]];
      while (queue.length > 0) {
        const [cr, cc] = queue.shift()!;
        const ck = `${cr},${cc}`;
        if (visited.has(ck)) continue;
        const cell = board[cr][cc];
        if (!cell || cell.house !== house) continue;
        visited.add(ck);
        for (const [nr, nc] of getNeighbors(cr, cc)) {
          if (!visited.has(`${nr},${nc}`)) queue.push([nr, nc]);
        }
      }

      groupCount.set(house, (groupCount.get(house) ?? 0) + 1);
    }
  }

  return groupCount;
}

// Deep clone a board (tiles are plain objects so JSON clone is fine)
export function cloneBoard(board: Board): Board {
  return board.map(row => row.map(cell => (cell ? { ...cell } : null)));
}

// Count tiles per house on the board (optionally only light-face)
export function countTilesPerHouse(
  board: Board,
  lightOnly = false
): Map<HouseId, number> {
  const counts = new Map<HouseId, number>();
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const tile = board[r][c] as AllyTile | null;
      if (!tile) continue;
      if (lightOnly && tile.face !== 'light') continue;
      counts.set(tile.house, (counts.get(tile.house) ?? 0) + 1);
    }
  }
  return counts;
}
