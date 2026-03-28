import { v4 as uuidv4 } from 'uuid';
import {
  Player,
  HouseId,
  HOUSES,
  Objective,
  PlayExpansionPayload,
  VoteAssassinationPayload,
  IntrigueAction,
  AIPersonality,
  AI_PERSONALITIES,
  BOT_NAME_POOL,
  MAX_PLAYERS,
} from '@regicida/shared';
import { ServerGameState } from '@regicida/shared';
import { createEmptyBoard } from './board';
import { runSetup, pickObjective } from './phases/setup';
import { validateExpansion, applyExpansion } from './phases/expansion';
import { validateIntrigue, applyIntrigue } from './phases/intrigue';
import { runCoronation } from './phases/coronation';
import { validateVote, applyVote, allVotesCast, resolveAssassination } from './phases/assassination';

export interface RoomOptions {
  roomName?: string;
  isPublic?: boolean;
  password?: string;
  objective?: Objective | 'random';
}

export class GameInstance {
  state: ServerGameState;

  // Room metadata (not part of game state)
  roomName: string;
  isPublic: boolean;
  password: string | undefined;
  selectedObjective: Objective | 'random';
  createdAt: number;

  constructor(roomId: string, options: RoomOptions = {}) {
    this.roomName = options.roomName || roomId;
    this.isPublic = options.isPublic ?? true;
    this.password = options.password || undefined;
    // Resolve 'random' immediately so all clients see the chosen objective in the lobby
    const raw = options.objective ?? 'random';
    const resolved: Objective = raw === 'random' ? pickObjective() : raw;
    this.selectedObjective = resolved;
    this.createdAt = Date.now();

    this.state = {
      roomId,
      phase: 'LOBBY',
      players: [],
      board: createEmptyBoard(),
      piles: [],
      objective: 'center_control', // overwritten at game start
      selectedObjective: resolved,
      successionLine: [],
      currentTurnPlayerId: null,
      turnOrder: [],
      turnIndex: 0,
      regentPlayerId: null,
      votes: [],
      coronationResult: null,
      assassinationResult: null,
      intrigueRound: 0,
    };
  }

  changeObjective(socketId: string, objective: Objective | 'random'): string | null {
    if (this.state.phase !== 'LOBBY') return 'Partida já iniciada';
    if (this.state.players[0]?.id !== socketId) return 'Apenas o anfitrião pode mudar o objetivo';
    const resolved: Objective = objective === 'random' ? pickObjective() : objective;
    this.selectedObjective = resolved;
    this.state.selectedObjective = resolved;
    return null;
  }

  addPlayer(socketId: string, displayName: string): Player {
    const player: Player = {
      id: socketId,
      reconnectToken: uuidv4(),
      displayName,
      house: 'A', // overwritten during setup
      isNeutral: false,
      isEliminated: false,
      isConnected: true,
      actionsRemaining: 0,
      isBot: false,
    };
    this.state.players.push(player);
    return player;
  }

  addBot(): Player | string {
    if (this.state.phase !== 'LOBBY') return 'Partida já iniciada';
    if (this.state.players.length >= MAX_PLAYERS) return 'Sala cheia (máx. 6)';

    const botId = `bot-${uuidv4()}`;

    // Pick random personality
    const personality = AI_PERSONALITIES[Math.floor(Math.random() * AI_PERSONALITIES.length)];

    // Pick random name not already in use
    const usedNames = new Set(this.state.players.map(p => p.displayName));
    const available = BOT_NAME_POOL.filter(n => !usedNames.has(n));
    const displayName = available.length > 0
      ? available[Math.floor(Math.random() * available.length)]
      : `Bot ${this.state.players.filter(p => p.isBot).length + 1}`;

    const player: Player = {
      id: botId,
      reconnectToken: '',
      displayName,
      house: 'A',
      isNeutral: false,
      isEliminated: false,
      isConnected: true,
      actionsRemaining: 0,
      isBot: true,
      botPersonality: personality,
    };
    this.state.players.push(player);
    return player;
  }

  removeBot(botId: string): string | null {
    if (this.state.phase !== 'LOBBY') return 'Partida já iniciada';
    const idx = this.state.players.findIndex(p => p.id === botId && p.isBot);
    if (idx === -1) return 'Bot não encontrado';
    this.state.players.splice(idx, 1);
    return null;
  }

  reconnectPlayer(socketId: string, token: string): Player | null {
    const player = this.state.players.find(p => p.reconnectToken === token);
    if (!player) return null;
    player.id = socketId;
    player.isConnected = true;
    return player;
  }

  disconnectPlayer(socketId: string): void {
    const player = this.state.players.find(p => p.id === socketId);
    if (player) player.isConnected = false;
  }

  connectedPlayerCount(): number {
    return this.state.players.filter(p => p.isConnected).length;
  }

  startGame(): string | null {
    if (this.state.phase !== 'LOBBY') return 'Game already started';
    if (this.state.players.length < 2) return 'Need at least 2 players';

    // Pre-set the objective if the host chose a specific one (setup will respect it)
    const useRandom = this.selectedObjective === 'random';
    if (!useRandom) {
      this.state.objective = this.selectedObjective as Objective;
    }

    this.state.phase = 'SETUP';
    runSetup(this.state, useRandom);
    this.state.phase = 'EXPANSION';
    return null;
  }

  playExpansion(playerId: string, payload: PlayExpansionPayload): string | null {
    const err = validateExpansion(this.state, playerId, payload);
    if (err) return err;
    applyExpansion(this.state, playerId, payload);
    return null;
  }

  playIntrigue(playerId: string, action: IntrigueAction): string | null {
    const err = validateIntrigue(this.state, playerId, action);
    if (err) return err;
    applyIntrigue(this.state, playerId, action);
    if (this.state.phase === 'CORONATION') {
      runCoronation(this.state);
    }
    return null;
  }

  voteAssassination(playerId: string, payload: VoteAssassinationPayload): string | null {
    const err = validateVote(this.state, playerId, payload);
    if (err) return err;
    applyVote(this.state, playerId, payload);
    if (allVotesCast(this.state)) {
      resolveAssassination(this.state);
    }
    return null;
  }

  getPlayer(socketId: string): Player | undefined {
    return this.state.players.find(p => p.id === socketId);
  }
}
