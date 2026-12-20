import type { ClientGameState, ErrorPayload } from '@regicida/shared';
import type { GameAction } from '../store/gameStore';
import type { AppSocket } from './socket';

type Seat = { roomId: string; displayName: string; reconnectToken: string };

// Never carry an identity into a manual join. The reservation belongs to this
// tab on this server only, and only an automatic resume sends its token.
export class RoomSession {
  private seat: Seat | null = null;
  private resuming = false;
  private leaving = false;
  private lastSocketId?: string;

  constructor(private socket: AppSocket, private storageKey: string) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
      if (typeof saved?.roomId === 'string' && typeof saved.displayName === 'string'
          && typeof saved.reconnectToken === 'string' && saved.reconnectToken) {
        this.seat = saved;
      }
    } catch {
      // Storage may be disabled. Network recovery still works in memory.
    }
  }

  get roomId() { return this.seat?.roomId; }

  private remember(seat: Seat | null) {
    this.seat = seat;
    try {
      if (seat) sessionStorage.setItem(this.storageKey, JSON.stringify(seat));
      else sessionStorage.removeItem(this.storageKey);
    } catch { /* Keep the in-memory reservation. */ }
  }

  listen(dispatch: (action: GameAction) => void) {
    const { socket } = this;
    const connected = () => {
      if (!this.seat) {
        dispatch({ type: 'SET_CONNECTED', connected: true });
      } else if (socket.id !== this.lastSocketId) {
        this.resuming = true;
        this.lastSocketId = socket.id;
        socket.emit('join_room', this.seat);
      }
    };
    const disconnected = () => {
      this.lastSocketId = undefined;
      this.leaving = false;
      this.resuming = false;
      dispatch({ type: 'SET_CONNECTED', connected: false });
    };
    const received = (state: ClientGameState) => {
      if (this.leaving || state.myId !== socket.id) return;
      this.resuming = false;
      this.lastSocketId = socket.id;
      if (this.seat?.reconnectToken !== state.reconnectToken) {
        const me = state.players.find(p => p.id === state.myId);
        if (me && state.reconnectToken) {
          this.remember({ roomId: state.roomId, displayName: me.displayName, reconnectToken: state.reconnectToken });
        }
      }
      dispatch({ type: 'GAME_STATE', state });
    };
    const phaseChanged = ({ phase, message }: { phase: string; message: string }) => {
      if (!this.leaving) dispatch({ type: 'PHASE_CHANGE', phase, message });
    };
    const returnedToLobby = () => {
      if (!this.leaving) return;
      this.leaving = false;
      dispatch({ type: 'SET_CONNECTED', connected: true });
    };
    const failed = ({ code, message }: ErrorPayload) => {
      if (this.leaving) return;
      if (this.resuming || code === 'RECONNECT_FAILED' || (this.seat && code === 'NO_ROOM')) {
        this.resuming = false;
        this.remember(null);
        dispatch({ type: 'LEFT_ROOM', connected: socket.connected });
      }
      dispatch({ type: 'ERROR', message });
    };

    socket.on('connect', connected);
    socket.on('disconnect', disconnected);
    socket.on('game_state', received);
    socket.on('phase_change', phaseChanged);
    socket.on('room_list', returnedToLobby);
    socket.on('error', failed);
    if (socket.connected) connected();
    else socket.connect();

    return () => {
      socket.off('connect', connected);
      socket.off('disconnect', disconnected);
      socket.off('game_state', received);
      socket.off('phase_change', phaseChanged);
      socket.off('room_list', returnedToLobby);
      socket.off('error', failed);
    };
  }

  leave(dispatch: (action: GameAction) => void) {
    const roomId = this.roomId;
    this.remember(null);
    this.resuming = false;
    dispatch({ type: 'LEFT_ROOM', connected: false });
    if (roomId && this.socket.connected) {
      // Keep the transport open until leave_room has reached the server.
      // Its next room_list reply is ordered after any old game_state packets.
      this.leaving = true;
      this.socket.emit('leave_room', { roomId });
      this.socket.emit('list_rooms');
    } else {
      this.socket.connect();
    }
  }
}
