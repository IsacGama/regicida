import { v4 as uuidv4 } from 'uuid';
import {
  Player,
  Objective,
  PlayExpansionPayload,
  VoteAssassinationPayload,
  IntrigueAction,
  AI_PERSONALITIES,
  BOT_NAME_POOL,
  MAX_PLAYERS,
} from '@regicida/shared';
import { ServerGameState } from '@regicida/shared';
import { createEmptyBoard } from './board';
import { runSetup, pickObjective, isObjective } from './phases/setup';
import { validateExpansion, applyExpansion } from './phases/expansion';
import { validateIntrigue, applyIntrigue } from './phases/intrigue';
import { noteChoice, noteSwap } from '../ai/deduction';
import { computeScores, runCoronation } from './phases/coronation';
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
  onClose?: () => void;
  roomName: string;
  isPublic: boolean;
  password: string | undefined;
  selectedObjective: Objective;
  createdAt: number;

  constructor(roomId: string, options: RoomOptions = {}) {
    this.roomName = options.roomName || roomId;
    this.isPublic = options.isPublic ?? true;
    this.password = options.password || undefined;
    // Resolve 'random' immediately so all clients see the chosen objective in the lobby
    const raw = options.objective ?? 'random';
    const resolved = isObjective(raw) ? raw : pickObjective();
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

  get hostId(): string | undefined {
    return this.state.players.find(p => !p.isBot && !p.isNeutral && p.isConnected)?.id;
  }

  changeObjective(socketId: string, objective: Objective | 'random'): string | null {
    if (this.state.phase !== 'LOBBY') return 'Partida já iniciada';
    if (this.hostId !== socketId) return 'Apenas o anfitrião pode mudar o objetivo';
    if (objective !== 'random' && !isObjective(objective)) return 'Objetivo inválido';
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
    const state = this.state;
    const player = state.players.find(p => !p.isBot && p.reconnectToken === token);
    if (!token || !player) return null;
    const oldId = player.id;
    const replace = (id: string) => id === oldId ? socketId : id;
    player.id = socketId;
    player.isConnected = true;
    player.isAutoPlaying = false;

    // Socket.IO allocates a fresh transport id on reconnect. Rebind every
    // reference to this seat, including already submitted secret votes.
    state.turnOrder = state.turnOrder.map(replace);
    if (state.currentTurnPlayerId === oldId) state.currentTurnPlayerId = socketId;
    if (state.regentPlayerId === oldId) state.regentPlayerId = socketId;
    if (state.coronationResult?.rulingPlayerId === oldId) {
      state.coronationResult.rulingPlayerId = socketId;
    }
    state.votes = state.votes.map(v => ({
      voterId: replace(v.voterId), targetPlayerId: replace(v.targetPlayerId),
    }));
    const result = state.assassinationResult;
    if (result) {
      result.votes = [...state.votes];
      result.eliminatedPlayerIds = result.eliminatedPlayerIds.map(replace);
      result.winnerIds = result.winnerIds.map(replace);
    }
    return player;
  }

  disconnectPlayer(socketId: string): void {
    const player = this.state.players.find(p => p.id === socketId);
    if (player) player.isConnected = false;
  }

  connectedPlayerCount(): number {
    return this.state.players.filter(p => p.isConnected && !p.isBot && !p.isNeutral).length;
  }

  startGame(): string | null {
    if (this.state.phase !== 'LOBBY') return 'Partida já iniciada';
    if (this.state.players.length < 2) return 'São necessários pelo menos dois participantes';

    this.state.phase = 'SETUP';
    this.state.objective = this.selectedObjective;
    runSetup(this.state, false);
    this.state.phase = 'EXPANSION';
    return null;
  }

  playExpansion(playerId: string, payload: PlayExpansionPayload): string | null {
    const err = validateExpansion(this.state, playerId, payload);
    if (err) return err;
    const chosen = this.state.piles[payload.pileIndex].visibleTile!;
    if (this.state.piles.some(p => p.visibleTile && p.visibleTile.house !== chosen.house)) {
      noteChoice(this.getPlayer(playerId)!, chosen.house);
    }
    applyExpansion(this.state, playerId, payload);
    return null;
  }

  playIntrigue(playerId: string, action: IntrigueAction): string | null {
    const err = validateIntrigue(this.state, playerId, action);
    if (err) return err;
    const before = computeScores(this.state.board, this.state.objective, false);
    applyIntrigue(this.state, playerId, action);
    noteSwap(this.getPlayer(playerId)!, before, computeScores(this.state.board, this.state.objective, false));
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
