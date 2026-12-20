import {
  AllyTile,
  Board,
  GamePhase,
  HouseId,
  Objective,
  Player,
  SuccessionEntry,
  VoteRecord,
} from './entities';

export interface Pile {
  id: 0 | 1 | 2;
  faceDownTiles: AllyTile[]; // server-side only — never sent to clients
  visibleTile: AllyTile | null;
}

export interface CoronationResult {
  scores: Record<HouseId, number>;
  lightOnlyScores: Record<HouseId, number>;
  rulingHouse: HouseId;
  rulingPlayerId: string | null; // null if a neutral house wins
  objective: Objective;
}

export interface AssassinationResult {
  votes: VoteRecord[]; // revealed after resolution
  eliminatedPlayerIds: string[];
  regentSurvived: boolean;
  winnerIds: string[]; // player ids
}

// Canonical server-side truth — never sent raw to any client
export interface ServerGameState {
  roomId: string;
  phase: GamePhase;
  players: Player[];
  board: Board;
  piles: Pile[];
  objective: Objective;
  selectedObjective: Objective; // resolved before game starts; updated by host in LOBBY
  successionLine: SuccessionEntry[];
  currentTurnPlayerId: string | null;
  turnOrder: string[]; // player ids for EXPANSION and INTRIGUE turns
  turnIndex: number; // index into turnOrder
  regentPlayerId: string | null;
  votes: VoteRecord[];
  coronationResult: CoronationResult | null;
  assassinationResult: AssassinationResult | null;
  intrigueRound: number; // 1-3, tracks round-robin progress
}

// Per-player projection — secret fields stripped, personal secrets injected
export interface PublicPlayer {
  id: string;
  displayName: string;
  isEliminated: boolean;
  isConnected: boolean;
  actionsRemaining: number;
  isBot: boolean;
  isAutoPlaying?: boolean; // temporary stand-in for a disconnected human
  house?: HouseId; // Only revealed when phase === 'FINISHED'
}

export interface ClientGameState {
  roomId: string;
  phase: GamePhase;
  players: PublicPlayer[];
  myId: string;
  reconnectToken: string; // private to this seat; never broadcast the projection
  myHouse: HouseId; // only the receiving player's house
  board: Board;
  visibleTiles: [AllyTile | null, AllyTile | null, AllyTile | null];
  pileCounts: [number, number, number]; // face-down tiles remaining per pile
  objective: Objective;
  selectedObjective: Objective; // resolved objective shown in lobby (host can change)
  isHost: boolean;
  successionLine: SuccessionEntry[];
  currentTurnPlayerId: string | null;
  turnOrder: string[];
  regentPlayerId: string | null;
  myActionsRemaining: number;
  hasVoted: boolean;
  coronationResult: CoronationResult | null;
  assassinationResult: AssassinationResult | null; // null until phase resolves
  intrigueRound: number; // 1-3 during intrigue, 0 otherwise
  hasNeutralHouses: boolean;
}
