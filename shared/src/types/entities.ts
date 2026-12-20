import { HOUSES, AIPersonality } from './constants';

export type HouseId = (typeof HOUSES)[number]; // 'A' | 'B' | 'C' | 'D' | 'E' | 'F'

export type TileFace = 'light' | 'dark';

export interface AllyTile {
  id: string; // e.g. "A-1", "B-3"
  house: HouseId;
  face: TileFace;
  darkSideUsed: boolean; // true once permanently flipped — immune to further intrigue
}

// null = empty cell
export type BoardCell = AllyTile | null;

// Row-major: board[row][col], 0-indexed, sized VIRTUAL_BOARD_SIZE². The real
// board is the bounding box of placed tiles (capped at 6×6); the first tile
// anchors at the virtual center and the frame emerges around it.
export type Board = BoardCell[][];

// Positional objectives are measured relative to the final 6×6 bounding box.
export type Objective =
  | 'center_control' // most tiles in the inner 4x4 of the bounding box
  | 'outer_border' // most tiles on the bounding box perimeter
  | 'largest_group' // largest orthogonally-connected group of own tiles
  | 'most_dispersion'; // most distinct groups (isolated tiles count individually)

export interface Player {
  id: string; // socket.id
  reconnectToken: string; // UUID, sent privately to the owning seat
  displayName: string;
  house: HouseId;
  isNeutral: boolean; // true if this house has no human player
  isEliminated: boolean;
  isConnected: boolean;
  actionsRemaining: number; // intrigue actions remaining this phase
  isBot: boolean;
  isAutoPlaying?: boolean;
  botPersonality?: AIPersonality;
}

export interface SuccessionEntry {
  house: HouseId;
  rank: number; // 1 = highest priority in tiebreaks
}

export type GamePhase =
  | 'LOBBY'
  | 'SETUP'
  | 'EXPANSION'
  | 'INTRIGUE'
  | 'CORONATION'
  | 'ASSASSINATION'
  | 'FINISHED';

export interface VoteRecord {
  voterId: string; // player id
  targetPlayerId: string; // player id, or 'neutral'
}

// One intrigue turn = swap posA↔posB then flip the tile now at flipPos.
// flipPos must equal posA or posB (i.e. you flip one of the two involved tiles).
export interface IntrigueAction {
  posA: [number, number];
  posB: [number, number]; // must be orthogonally adjacent to posA
  flipPos: [number, number]; // posA or posB — which tile to flip after the swap
}
