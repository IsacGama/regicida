import { Server } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, Player, AIPersonality } from '@regicida/shared';
import { GameInstance } from '../game/GameInstance';
import { gameManager } from '../game/GameManager';
import { createStrategy, IAIStrategy } from './AIPersonality';
import { chooseVoteTarget } from './deduction';
import { emitAction } from '../socket/emitters';

type TypedServer = Server<ClientToServerEvents, ServerToClientEvents>;

// Seat objects retain a strategy across reconnects without keeping old rooms alive.
const strategies = new WeakMap<Player, IAIStrategy>();
const pending = new WeakSet<Player>();
const baseDelay: Record<AIPersonality, number> = {
  maestro: 1350, novato: 900, traiceiro: 1150, agressor: 850, calculista: 1500,
};

function needsAction(game: GameInstance, player: Player): boolean {
  if (!player.isBot && !player.isAutoPlaying) return false;
  const { state } = game;
  if (state.phase === 'ASSASSINATION') {
    return !player.isEliminated && !state.votes.some(v => v.voterId === player.id);
  }
  return (state.phase === 'EXPANSION' || state.phase === 'INTRIGUE')
    && state.currentTurnPlayerId === player.id;
}

/** Feed decisions back through the same validation used for human moves. */
export function playAutomatedAction(game: GameInstance, player: Player): string | null {
  const { state } = game;
  if (!needsAction(game, player)) return 'NOT_AUTOMATED_TURN';
  const personality = player.botPersonality ?? 'calculista';
  const strategy = strategies.get(player) ?? createStrategy(personality);
  strategies.set(player, strategy);

  if (state.phase === 'EXPANSION') {
    const choice = strategy.chooseExpansion(state, player.house);
    return game.playExpansion(player.id, { roomId: state.roomId, ...choice });
  }
  if (state.phase === 'INTRIGUE') {
    return game.playIntrigue(player.id, strategy.chooseIntrigueAction(state, player.house));
  }
  const opponents = state.players.filter(p => p !== player && !p.isNeutral && !p.isEliminated);
  const targetPlayerId = chooseVoteTarget(
    opponents, state.coronationResult!.rulingHouse, player.house, personality
  );
  return game.voteAssassination(player.id, { roomId: state.roomId, targetPlayerId });
}

/** One timer per seat, including concurrent secret votes. Don't advance a game
 * with no human present, nor move on behalf of someone who just returned. */
export function checkAndPlayBotTurn(io: TypedServer, game: GameInstance): void {
  if (!game.connectedPlayerCount()) return;
  for (const player of game.state.players) {
    if (pending.has(player) || !needsAction(game, player)) continue;
    pending.add(player);
    const delay = baseDelay[player.botPersonality ?? 'calculista'] + Math.random() * 450;
    setTimeout(() => {
      pending.delete(player);
      const { phase, roomId } = game.state;
      if (gameManager.get(roomId) !== game || !game.connectedPlayerCount()) return;
      if (!needsAction(game, player)) return;
      try {
        const error = playAutomatedAction(game, player);
        if (error) {
          console.error('[AI] Ação rejeitada:', error);
          return;
        }
        emitAction(io, game, player.id, phase);
        checkAndPlayBotTurn(io, game);
      } catch (error) {
        console.error('[AI] Erro durante a jogada:', error);
      }
    }, delay).unref();
  }
}
