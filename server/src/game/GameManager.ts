import { RoomInfo } from '@regicida/shared';
import { GameInstance, RoomOptions } from './GameInstance';

// How long to keep an empty room before deleting it (ms)
const EMPTY_ROOM_TTL   = 5  * 60 * 1000; // 5 minutes
const FINISHED_ROOM_TTL = 15 * 60 * 1000; // 15 minutes

class GameManager {
  readonly rooms = new Map<string, GameInstance>();
  private cleanupTimers = new Map<string, ReturnType<typeof setTimeout>>();

  create(roomId: string, options: RoomOptions = {}): GameInstance | string {
    if (this.rooms.has(roomId)) return 'ROOM_EXISTS';
    const instance = new GameInstance(roomId, options);
    this.rooms.set(roomId, instance);
    return instance;
  }

  get(roomId: string): GameInstance | undefined {
    return this.rooms.get(roomId);
  }

  delete(roomId: string): void {
    this.cancelCleanup(roomId);
    this.rooms.get(roomId)?.onClose?.();
    this.rooms.delete(roomId);
  }

  validatePassword(roomId: string, password?: string): boolean {
    const game = this.rooms.get(roomId);
    if (!game) return false;
    if (!game.password) return true;
    return game.password === (password ?? '');
  }

  listPublicRooms(): RoomInfo[] {
    const result: RoomInfo[] = [];
    this.rooms.forEach((game, roomId) => {
      if (game.isPublic && game.state.phase !== 'FINISHED' && game.connectedPlayerCount() > 0) {
        result.push({
          roomId,
          roomName: game.roomName,
          playerCount: game.state.players.length, // disconnected seats are still reserved
          maxPlayers: 6,
          phase: game.state.phase,
          hasPassword: !!game.password,
          // Once the game starts the real objective is set; lobby shows the selection
          objective: game.state.phase === 'LOBBY'
            ? game.selectedObjective
            : game.state.objective,
          createdAt: game.createdAt,
        });
      }
    });
    return result.sort((a, b) => b.createdAt - a.createdAt);
  }

  forEachRoom(fn: (game: GameInstance, roomId: string) => void): void {
    this.rooms.forEach((game, roomId) => fn(game, roomId));
  }

  // ── Auto-cleanup ────────────────────────────────────────────────────────────

  /** Schedule a room for deletion. Cancels any existing timer first. */
  scheduleCleanup(roomId: string, delay = EMPTY_ROOM_TTL): void {
    this.cancelCleanup(roomId);
    const timer = setTimeout(() => {
      this.delete(roomId);
      console.log(`[rooms] auto-closed room: ${roomId}`);
    }, delay);
    timer.unref();
    this.cleanupTimers.set(roomId, timer);
  }

  /** Cancel a pending cleanup for a room (e.g. when a player reconnects). */
  cancelCleanup(roomId: string): void {
    const timer = this.cleanupTimers.get(roomId);
    if (timer) {
      clearTimeout(timer);
      this.cleanupTimers.delete(roomId);
    }
  }

  scheduleFinishedCleanup(roomId: string): void {
    this.scheduleCleanup(roomId, FINISHED_ROOM_TTL);
  }
}

export const gameManager = new GameManager();
