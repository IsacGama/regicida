import { VoteAssassinationPayload, HOUSES } from '@regicida/shared';
import { ServerGameState, AssassinationResult } from '@regicida/shared';

export type VoteError =
  | 'WRONG_PHASE'
  | 'ALREADY_VOTED'
  | 'INVALID_TARGET'
  | 'PLAYER_ELIMINATED';

export function validateVote(
  state: ServerGameState,
  voterId: string,
  payload: VoteAssassinationPayload
): VoteError | null {
  if (state.phase !== 'ASSASSINATION') return 'WRONG_PHASE';

  const voter = state.players.find(p => p.id === voterId);
  if (!voter || voter.isEliminated) return 'PLAYER_ELIMINATED';

  if (state.votes.some(v => v.voterId === voterId)) return 'ALREADY_VOTED';

  if (payload.targetPlayerId === 'neutral') {
    if (state.players.filter(p => !p.isNeutral).length >= HOUSES.length) return 'INVALID_TARGET';
  } else {
    const target = state.players.find(p => p.id === payload.targetPlayerId);
    if (!target || target === voter || target.isNeutral || target.isEliminated) return 'INVALID_TARGET';
  }

  return null;
}

export function applyVote(
  state: ServerGameState,
  voterId: string,
  payload: VoteAssassinationPayload
): void {
  state.votes.push({ voterId, targetPlayerId: payload.targetPlayerId });
}

export function allVotesCast(state: ServerGameState): boolean {
  const activePlayers = state.players.filter(p => !p.isNeutral && !p.isEliminated);
  const voterIds = new Set(state.votes.map(v => v.voterId));
  return activePlayers.every(p => voterIds.has(p.id));
}

export function resolveAssassination(state: ServerGameState): AssassinationResult {
  const activePlayers = state.players.filter(p => !p.isNeutral && !p.isEliminated);
  const threshold = activePlayers.length <= 3 ? 1 : 2;

  // Tally votes
  const voteCounts = new Map<string, number>();
  for (const vote of state.votes) {
    voteCounts.set(vote.targetPlayerId, (voteCounts.get(vote.targetPlayerId) ?? 0) + 1);
  }

  // Find eliminated players (those who received >= threshold votes)
  const eliminatedIds: string[] = [];
  voteCounts.forEach((count, targetId) => {
    if (count >= threshold && targetId !== 'neutral') {
      eliminatedIds.push(targetId);
    }
  });

  // Mark eliminated
  for (const pid of eliminatedIds) {
    const p = state.players.find(pl => pl.id === pid);
    if (p) p.isEliminated = true;
  }

  // A neutral house has no player record to mark as eliminated.
  const regentSurvived = (voteCounts.get(state.regentPlayerId ?? 'neutral') ?? 0) < threshold;

  let winnerIds: string[];

  if (regentSurvived) {
    // Regent wins (if regent is neutral, nobody wins because everyone lost)
    winnerIds = state.regentPlayerId ? [state.regentPlayerId] : [];
  } else {
    // Assassins win: players who voted for the regent (or 'neutral' if neutral regent)
    const targetId = state.regentPlayerId ?? 'neutral';
    const assassins = state.votes
      .filter(v => v.targetPlayerId === targetId)
      .map(v => v.voterId);

    if (assassins.length === 0) {
      winnerIds = [];
    } else if (assassins.length === 1) {
      winnerIds = assassins;
    } else {
      // Tiebreak among assassins: highest coronation score wins
      const scores = state.coronationResult?.scores ?? {} as Record<string, number>;
      const sorted = assassins.sort((a, b) => {
        const playerA = state.players.find(p => p.id === a)!;
        const playerB = state.players.find(p => p.id === b)!;
        return (scores[playerB.house] ?? 0) - (scores[playerA.house] ?? 0);
      });
      // All tied at top score also win
      const topScore = scores[state.players.find(p => p.id === sorted[0])!.house] ?? 0;
      winnerIds = sorted.filter(id => {
        const p = state.players.find(pl => pl.id === id)!;
        return (scores[p.house] ?? 0) === topScore;
      });
    }
  }

  const result: AssassinationResult = {
    votes: [...state.votes],
    eliminatedPlayerIds: eliminatedIds,
    regentSurvived,
    winnerIds,
  };

  state.assassinationResult = result;
  state.phase = 'FINISHED';

  return result;
}
