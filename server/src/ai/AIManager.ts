/**
 * AIManager — Orchestrates bot turns.
 * After each state emission, checks if the current turn belongs to a bot
 * and schedules the bot's action with a humanized delay.
 */
import { Server } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents } from '@regicida/shared';
import { GameInstance } from '../game/GameInstance';
import { createStrategy, IAIStrategy } from './AIPersonality';
import { emitAll } from '../socket/emitters';

type TypedServer = Server<ClientToServerEvents, ServerToClientEvents>;

// Cache strategies per bot player id to preserve personality state (e.g. decoy house)
const strategyCache = new Map<string, IAIStrategy>();

function getStrategy(botId: string, personality: string): IAIStrategy {
  if (!strategyCache.has(botId)) {
    strategyCache.set(botId, createStrategy(personality as any));
  }
  return strategyCache.get(botId)!;
}

/** Clear cached strategies (called when a game ends or room is cleaned up). */
export function clearStrategies(roomId: string, botIds: string[]): void {
  for (const id of botIds) {
    strategyCache.delete(id);
  }
}

// Track rooms currently executing a bot turn to prevent re-entry
const pendingRooms = new Set<string>();

/**
 * Check if the current turn is a bot's and schedule its action.
 * Called after every emitAll.
 */
export function checkAndPlayBotTurn(io: TypedServer, game: GameInstance): void {
  const { state } = game;
  const roomId = state.roomId;

  // Don't re-enter if we're already processing this room
  if (pendingRooms.has(roomId)) return;

  if (state.phase === 'EXPANSION' || state.phase === 'INTRIGUE') {
    const currentPlayer = state.players.find(p => p.id === state.currentTurnPlayerId);
    if (!currentPlayer || !currentPlayer.isBot) return;

    pendingRooms.add(roomId);

    // Humanized delay: 1-3 seconds depending on personality
    const delay = getDelay(currentPlayer.botPersonality);

    setTimeout(() => {
      pendingRooms.delete(roomId);

      // Re-validate that it's still this bot's turn (game state may have changed)
      if (state.currentTurnPlayerId !== currentPlayer.id) return;

      try {
        if (state.phase === 'EXPANSION') {
          playBotExpansion(io, game, currentPlayer.id);
        } else if (state.phase === 'INTRIGUE') {
          playBotIntrigue(io, game, currentPlayer.id);
        }
      } catch (e) {
        console.error(`[AI] Error during bot turn for ${currentPlayer.displayName}:`, e);
        pendingRooms.delete(roomId);
      }
    }, delay);
  } else if (state.phase === 'ASSASSINATION') {
    // All bots cast their votes with a small delay
    scheduleBotVotes(io, game);
  }
}

function getDelay(personality?: string): number {
  switch (personality) {
    case 'maestro': return 2000 + Math.random() * 1500;    // 2-3.5s (thinking hard)
    case 'novato': return 800 + Math.random() * 1200;      // 0.8-2s (acts quickly)
    case 'traiceiro': return 1500 + Math.random() * 1500;  // 1.5-3s
    case 'agressor': return 600 + Math.random() * 1000;    // 0.6-1.6s (aggressive, fast)
    case 'calculista': return 2500 + Math.random() * 1500; // 2.5-4s (deliberate)
    default: return 1500;
  }
}

function playBotExpansion(io: TypedServer, game: GameInstance, botId: string): void {
  const bot = game.getPlayer(botId);
  if (!bot || !bot.isBot || !bot.botPersonality) return;

  const strategy = getStrategy(botId, bot.botPersonality);
  const choice = strategy.chooseExpansion(game.state, bot.house);

  const phaseBefore = game.state.phase;
  const err = game.playExpansion(botId, {
    roomId: game.state.roomId,
    pileIndex: choice.pileIndex,
    boardRow: choice.boardRow,
    boardCol: choice.boardCol,
  });

  if (err) {
    console.warn(`[AI] Expansion rejected for ${bot.displayName}: ${err}`);
    return;
  }

  console.log(`[AI] ${bot.displayName} placed tile at (${choice.boardRow},${choice.boardCol}) from pile ${choice.pileIndex}`);

  if (game.state.phase !== phaseBefore) {
    io.to(game.state.roomId).emit('phase_change', {
      phase: game.state.phase,
      message: 'Fase de Intriga!',
    });
  }

  emitAll(io, game);
  // Recursively check if next turn is also a bot
  checkAndPlayBotTurn(io, game);
}

function playBotIntrigue(io: TypedServer, game: GameInstance, botId: string): void {
  const bot = game.getPlayer(botId);
  if (!bot || !bot.isBot || !bot.botPersonality) return;

  const strategy = getStrategy(botId, bot.botPersonality);

  // Bot needs to play all its remaining actions
  const playOneAction = () => {
    if (game.state.currentTurnPlayerId !== botId) {
      // Turn moved to someone else, possibly a phase change
      emitAll(io, game);
      handlePhaseTransitions(io, game);
      checkAndPlayBotTurn(io, game);
      return;
    }

    const currentBot = game.getPlayer(botId);
    if (!currentBot || currentBot.actionsRemaining <= 0) {
      checkAndPlayBotTurn(io, game);
      return;
    }

    const action = strategy.chooseIntrigueAction(game.state, bot.house);
    const phaseBefore = game.state.phase;
    const err = game.playIntrigue(botId, action);

    if (err) {
      console.warn(`[AI] Intrigue rejected for ${bot.displayName}: ${err}`);
      return;
    }

    console.log(`[AI] ${bot.displayName} intrigue: swap (${action.posA})↔(${action.posB}), flip (${action.flipPos})`);

    emitAll(io, game);

    if (game.state.phase !== phaseBefore) {
      handlePhaseTransitions(io, game);
      checkAndPlayBotTurn(io, game);
      return;
    }

    // If bot still has actions, schedule next one
    if (game.state.currentTurnPlayerId === botId) {
      const nextBot = game.getPlayer(botId);
      if (nextBot && nextBot.actionsRemaining > 0) {
        setTimeout(playOneAction, getDelay(bot.botPersonality) * 0.6);
        return;
      }
    }

    checkAndPlayBotTurn(io, game);
  };

  playOneAction();
}

function handlePhaseTransitions(io: TypedServer, game: GameInstance): void {
  const { state } = game;

  if (state.phase === 'CORONATION') {
    io.to(state.roomId).emit('phase_change', {
      phase: 'ASSASSINATION',
      message: 'Fase de Assassinato! Vote com sabedoria.',
    });
  }

  if (state.phase === 'FINISHED') {
    const result = state.assassinationResult!;
    const winners = state.players.filter(p => result.winnerIds.includes(p.id));
    io.to(state.roomId).emit('game_finished', {
      winnerIds: result.winnerIds,
      winnerNames: winners.map(w => w.displayName),
      regentSurvived: result.regentSurvived,
      finalState: {} as any,
    });
  }
}

function scheduleBotVotes(io: TypedServer, game: GameInstance): void {
  const { state } = game;

  const botsToVote = state.players.filter(
    p => p.isBot && !p.isEliminated && !state.votes.some(v => v.voterId === p.id)
  );

  if (botsToVote.length === 0) return;

  // Stagger bot votes with small delays
  botsToVote.forEach((bot, i) => {
    setTimeout(() => {
      if (state.phase !== 'ASSASSINATION') return;
      if (state.votes.some(v => v.voterId === bot.id)) return; // already voted

      const strategy = getStrategy(bot.id, bot.botPersonality!);
      const target = strategy.chooseAssassinationVote(state, bot.id);

      const err = game.voteAssassination(bot.id, {
        roomId: state.roomId,
        targetPlayerId: target,
      });

      if (err) {
        console.warn(`[AI] Vote rejected for ${bot.displayName}: ${err}`);
        return;
      }

      console.log(`[AI] ${bot.displayName} voted for ${target}`);

      emitAll(io, game);

      if ((state.phase as string) === 'FINISHED') {
        handlePhaseTransitions(io, game);
      }
    }, getDelay(bot.botPersonality) * (i + 1) * 0.5);
  });
}
