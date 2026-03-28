/**
 * Calculista — Plays subtly without drawing attention.
 * Expansion: positions tiles well but stays in the middle of rankings.
 * Intrigue: distributes actions between small self-benefit and mild sabotage.
 * Assassination: votes against whoever has the highest score (may not be regent).
 */
import { IAIStrategy, ExpansionChoice } from '../AIPersonality';
import { ServerGameState } from '@regicida/shared';
import { HouseId, IntrigueAction } from '@regicida/shared';
import {
  evaluateBoard,
  getValidExpansionCells,
  simulateExpansion,
  getValidIntrigueActions,
  evaluateIntrigueAction,
  simulateIntrigue,
  evaluateBoardAll,
} from '../scoring';

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class CalculistaAI implements IAIStrategy {
  personality = 'calculista' as const;
  private intrigueActionCount = 0;

  chooseExpansion(state: ServerGameState, myHouse: HouseId): ExpansionChoice {
    const validCells = getValidExpansionCells(state.board);
    const availablePiles = state.piles
      .map((p, i) => ({ pile: p, index: i as 0 | 1 | 2 }))
      .filter(({ pile }) => pile.visibleTile !== null);

    // Evaluate current scores to understand our standing
    const currentScores = evaluateBoardAll(state.board, state.objective);
    const myCurrentScore = currentScores.get(myHouse) ?? 0;

    let bestChoice: ExpansionChoice = {
      pileIndex: availablePiles[0].index,
      boardRow: validCells[0][0],
      boardCol: validCells[0][1],
    };
    let bestFitness = -Infinity;

    for (const { pile, index } of availablePiles) {
      const tile = pile.visibleTile!;

      for (const [r, c] of validCells) {
        const delta = simulateExpansion(state.board, state.objective, myHouse, tile, r, c);

        // Calculate what our score would be after this move
        const futureScore = myCurrentScore + delta;

        // Find the max opponent score
        let maxOpponentScore = 0;
        currentScores.forEach((s, h) => {
          if (h !== myHouse && s > maxOpponentScore) maxOpponentScore = s;
        });

        // Prefer being slightly below the leader — not too high (draws attention), not too low
        const gap = maxOpponentScore - futureScore;
        // Sweet spot: 0-1 points behind the leader
        const subtletyBonus = gap >= 0 && gap <= 1 ? 1 : gap > 1 ? 0.3 : -0.5;

        const fitness = delta * 0.7 + subtletyBonus;
        if (fitness > bestFitness) {
          bestFitness = fitness;
          bestChoice = { pileIndex: index, boardRow: r, boardCol: c };
        }
      }
    }

    return bestChoice;
  }

  chooseIntrigueAction(state: ServerGameState, myHouse: HouseId): IntrigueAction {
    const actions = getValidIntrigueActions(state.board);
    if (actions.length === 0) return actions[0];

    this.intrigueActionCount++;

    if (this.intrigueActionCount === 1) {
      // 1st action: mild sabotage — reduce the highest-scoring opponent slightly
      const scores = evaluateBoardAll(state.board, state.objective);
      let targetHouse = myHouse;
      let maxScore = -1;
      scores.forEach((s, h) => {
        if (h !== myHouse && s > maxScore) {
          maxScore = s;
          targetHouse = h;
        }
      });

      // Find action that hurts targetHouse the most
      let bestAction = pick(actions);
      let bestHurt = -Infinity;
      for (const action of actions) {
        const before = evaluateBoard(state.board, state.objective, targetHouse);
        const sim = simulateIntrigue(state.board, action);
        const after = evaluateBoard(sim, state.objective, targetHouse);
        const hurt = before - after;
        if (hurt > bestHurt) {
          bestHurt = hurt;
          bestAction = action;
        }
      }
      return bestAction;
    }

    // 2nd and 3rd actions: subtle self-benefit
    if (this.intrigueActionCount >= 3) this.intrigueActionCount = 0; // reset

    let bestAction = actions[0];
    let bestDelta = -Infinity;
    for (const action of actions) {
      const delta = evaluateIntrigueAction(state.board, state.objective, myHouse, action);
      if (delta > bestDelta) {
        bestDelta = delta;
        bestAction = action;
      }
    }
    return bestAction;
  }

  chooseAssassinationVote(state: ServerGameState, myPlayerId: string): string {
    // Vote against the highest-scoring player (not necessarily the regent)
    const scores = state.coronationResult?.scores;
    if (!scores) return state.regentPlayerId !== myPlayerId ? (state.regentPlayerId ?? 'neutral') : 'neutral';

    const activePlayers = state.players.filter(
      p => !p.isNeutral && !p.isEliminated && p.id !== myPlayerId
    );

    if (activePlayers.length === 0) return 'neutral';

    // Sort by score descending
    const sorted = [...activePlayers].sort(
      (a, b) => (scores[b.house] ?? 0) - (scores[a.house] ?? 0)
    );

    return sorted[0].id;
  }
}
