import { IntrigueAction, Objective } from './entities';
import { AssassinationResult, ClientGameState, CoronationResult } from './state';

// ── Client → Server ──────────────────────────────────────────────────────────

export interface CreateRoomPayload {
  roomId?: string;          // leave blank for auto-generated code
  displayName: string;
  roomName?: string;        // human-readable name shown in the browser
  isPublic: boolean;
  password?: string;
  objective?: Objective | 'random'; // which scoring objective; default 'random'
  reconnectToken?: string;
}

export interface JoinRoomPayload {
  roomId: string;
  displayName: string;
  password?: string;
  reconnectToken?: string;
}

export interface StartGamePayload {
  roomId: string;
}

export interface PlayExpansionPayload {
  roomId: string;
  pileIndex: 0 | 1 | 2;
  boardRow: number;
  boardCol: number;
}

export interface PlayIntriguePayload {
  roomId: string;
  action: IntrigueAction;
}

export interface VoteAssassinationPayload {
  roomId: string;
  targetPlayerId: string; // or 'neutral'
}

export interface AddBotPayload {
  roomId: string;
}

export interface RemoveBotPayload {
  roomId: string;
  botPlayerId: string;
}

// ── Server → Client ──────────────────────────────────────────────────────────

export interface ErrorPayload {
  code: string;
  message: string;
}

export interface GameFinishedPayload {
  winnerIds: string[];
  winnerNames: string[];
  regentSurvived: boolean;
  finalState: ClientGameState;
}

export interface RoomInfo {
  roomId: string;
  roomName: string;
  playerCount: number;
  maxPlayers: number;
  phase: string;
  hasPassword: boolean;
  objective: Objective | 'random'; // 'random' = not yet determined (LOBBY phase)
  createdAt: number;
}

// ── Chat (server sees only ciphertext, never plaintext) ──────────

export interface SendChatPayload {
  roomId: string;
  iv: string;        // base64 AES-GCM IV
  ciphertext: string; // base64 encrypted message
}

export interface ChatMessagePayload {
  senderId: string;
  senderName: string;
  iv: string;
  ciphertext: string;
  timestamp: number;
}

// ── Voice (WebRTC signaling relay) ──────────────────────────────

export interface VoiceSignalPayload {
  roomId: string;
  targetId: string;
  signal: Record<string, unknown>; // SDP offer/answer or ICE candidate
}

// Typed event maps for Socket.io
export interface ServerToClientEvents {
  game_state: (payload: ClientGameState) => void;
  phase_change: (payload: { phase: string; message: string }) => void;
  move_applied: (payload: { playerId: string; actionType: string }) => void;
  coronation_result: (payload: CoronationResult) => void;
  assassination_result: (payload: AssassinationResult) => void;
  game_finished: (payload: GameFinishedPayload) => void;
  chat_message: (payload: ChatMessagePayload) => void;
  room_list: (rooms: RoomInfo[]) => void;
  room_created: (payload: { roomId: string }) => void;
  error: (payload: ErrorPayload) => void;
  // voice
  voice_peers: (payload: { peers: string[] }) => void;
  voice_peer_joined: (payload: { peerId: string }) => void;
  voice_peer_left: (payload: { peerId: string }) => void;
  voice_signal: (payload: { fromId: string; signal: Record<string, unknown> }) => void;
}

export interface ClientToServerEvents {
  create_room: (payload: CreateRoomPayload) => void;
  join_room: (payload: JoinRoomPayload) => void;
  leave_room: (payload: { roomId: string }) => void;
  start_game: (payload: StartGamePayload) => void;
  play_expansion: (payload: PlayExpansionPayload) => void;
  play_intrigue: (payload: PlayIntriguePayload) => void;
  vote_assassination: (payload: VoteAssassinationPayload) => void;
  send_chat: (payload: SendChatPayload) => void;
  list_rooms: () => void;
  change_objective: (payload: { roomId: string; objective: Objective | 'random' }) => void;
  // voice
  voice_join: (payload: { roomId: string }) => void;
  voice_leave: (payload: { roomId: string }) => void;
  voice_signal: (payload: VoiceSignalPayload) => void;
  add_bot: (payload: AddBotPayload) => void;
  remove_bot: (payload: RemoveBotPayload) => void;
}
