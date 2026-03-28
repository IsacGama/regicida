import { Server } from 'socket.io';
import { ClientGameState, PublicPlayer } from '@regicida/shared';
import { ServerGameState } from '@regicida/shared';
import { ServerToClientEvents, ClientToServerEvents } from '@regicida/shared';
import { GameInstance } from '../game/GameInstance';

function projectState(state: ServerGameState, playerId: string): ClientGameState {
  const player = state.players.find(p => p.id === playerId);
  const myHouse = player?.house ?? 'A';
  const isHost = state.players.filter(p => !p.isNeutral)[0]?.id === playerId;

  const publicPlayers: PublicPlayer[] = state.players
    .filter(p => !p.isNeutral)
    .map(p => ({
      id: p.id,
      displayName: p.displayName,
      isEliminated: p.isEliminated,
      isConnected: p.isConnected,
      actionsRemaining: p.actionsRemaining,
      isBot: p.isBot,
      house: state.phase === 'FINISHED' ? p.house : undefined,
    }));

  const visibleTiles: [any, any, any] = [
    state.piles[0]?.visibleTile ?? null,
    state.piles[1]?.visibleTile ?? null,
    state.piles[2]?.visibleTile ?? null,
  ];

  const pileCounts: [number, number, number] = [
    state.piles[0]?.faceDownTiles.length ?? 0,
    state.piles[1]?.faceDownTiles.length ?? 0,
    state.piles[2]?.faceDownTiles.length ?? 0,
  ];

  const hasVoted = state.votes.some(v => v.voterId === playerId);

  // Only reveal assassination result after the phase is FINISHED
  const assassinationResult =
    state.phase === 'FINISHED' || state.phase === 'ASSASSINATION'
      ? state.assassinationResult
      : null;

  return {
    roomId: state.roomId,
    phase: state.phase,
    players: publicPlayers,
    myId: playerId,
    myHouse,
    board: state.board,
    visibleTiles,
    pileCounts,
    objective: state.objective,
    selectedObjective: state.selectedObjective,
    isHost,
    successionLine: state.successionLine,
    currentTurnPlayerId: state.currentTurnPlayerId,
    turnOrder: state.turnOrder,
    regentPlayerId: state.phase === 'FINISHED'
      ? state.regentPlayerId
      : null, // hide regent until game ends
    myActionsRemaining: player?.actionsRemaining ?? 0,
    hasVoted,
    coronationResult: state.coronationResult,
    assassinationResult,
    intrigueRound: state.intrigueRound,
    hasNeutralHouses: state.players.filter(p => !p.isNeutral).length < 6,
  };
}

export function emitAll(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  game: GameInstance
): void {
  const { state } = game;
  for (const player of state.players) {
    if (player.isNeutral || !player.isConnected || player.isBot) continue;
    const clientState = projectState(state, player.id);
    io.to(player.id).emit('game_state', clientState);
  }
}

export function emitToPlayer(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  game: GameInstance,
  playerId: string
): void {
  const clientState = projectState(game.state, playerId);
  io.to(playerId).emit('game_state', clientState);
}
