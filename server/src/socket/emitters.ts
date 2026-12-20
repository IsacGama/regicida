import { Server } from 'socket.io';
import {
  ClientGameState, PublicPlayer, Player, ServerToClientEvents, ClientToServerEvents, GamePhase,
} from '@regicida/shared';
import { GameInstance } from '../game/GameInstance';
import { gameManager } from '../game/GameManager';

type TypedServer = Server<ClientToServerEvents, ServerToClientEvents>;

export function projectState(game: GameInstance, player: Player): ClientGameState {
  const { state } = game;
  const finished = state.phase === 'FINISHED';
  const publicPlayers: PublicPlayer[] = state.players
    .filter(p => !p.isNeutral)
    .map(p => ({
      id: p.id,
      displayName: p.displayName,
      isEliminated: p.isEliminated,
      isConnected: p.isConnected,
      actionsRemaining: p.actionsRemaining,
      isBot: p.isBot,
      isAutoPlaying: p.isAutoPlaying,
      house: finished ? p.house : undefined,
    }));

  return {
    roomId: state.roomId,
    phase: state.phase,
    players: publicPlayers,
    myId: player.id,
    reconnectToken: player.reconnectToken,
    myHouse: player.house,
    board: state.board,
    visibleTiles: [
      state.piles[0]?.visibleTile ?? null,
      state.piles[1]?.visibleTile ?? null,
      state.piles[2]?.visibleTile ?? null,
    ],
    pileCounts: [
      state.piles[0]?.faceDownTiles.length ?? 0,
      state.piles[1]?.faceDownTiles.length ?? 0,
      state.piles[2]?.faceDownTiles.length ?? 0,
    ],
    objective: state.objective,
    selectedObjective: state.selectedObjective,
    isHost: game.hostId === player.id,
    successionLine: state.successionLine,
    currentTurnPlayerId: state.currentTurnPlayerId,
    turnOrder: state.turnOrder,
    regentPlayerId: finished ? state.regentPlayerId : null,
    myActionsRemaining: player.actionsRemaining,
    hasVoted: state.votes.some(v => v.voterId === player.id),
    coronationResult: finished || !state.coronationResult
      ? state.coronationResult
      : { ...state.coronationResult, rulingPlayerId: null },
    assassinationResult: finished ? state.assassinationResult : null,
    intrigueRound: state.intrigueRound,
    hasNeutralHouses: publicPlayers.length < 6,
  };
}

export function emitAll(io: TypedServer, game: GameInstance): void {
  for (const player of game.state.players) {
    if (player.isNeutral || !player.isConnected || player.isBot) continue;
    io.to(player.id).emit('game_state', projectState(game, player));
  }
}

// Human and AI actions must have the same observable effects. In particular,
// the last voter can be a bot and must still trigger the results and cleanup.
export function emitAction(
  io: TypedServer, game: GameInstance, actorId: string, previous: GamePhase
): void {
  const { state } = game;
  const room = io.to(state.roomId);
  if (previous === 'EXPANSION' || previous === 'INTRIGUE') {
    room.emit('move_applied', { playerId: actorId, actionType: previous.toLowerCase() });
  }
  if (previous !== state.phase && state.phase === 'INTRIGUE') {
    room.emit('phase_change', { phase: state.phase, message: 'Fase de Intriga!' });
  }
  if (previous !== state.phase && state.phase === 'ASSASSINATION') {
    room.emit('coronation_result', { ...state.coronationResult!, rulingPlayerId: null });
    room.emit('phase_change', { phase: state.phase, message: 'Fase de Assassinato! Vote com sabedoria.' });
  }
  emitAll(io, game);
  if (state.phase !== 'FINISHED' || !state.assassinationResult) return;

  const result = state.assassinationResult;
  const winnerNames = result.winnerIds.map(id => game.getPlayer(id)!.displayName);
  room.emit('assassination_result', result);
  for (const player of state.players) {
    if (player.isNeutral || !player.isConnected || player.isBot) continue;
    // finalState still contains the player's personal reconnect token.
    io.to(player.id).emit('game_finished', {
      winnerIds: result.winnerIds,
      winnerNames,
      regentSurvived: result.regentSurvived,
      finalState: projectState(game, player),
    });
  }
  gameManager.scheduleFinishedCleanup(state.roomId);
}
