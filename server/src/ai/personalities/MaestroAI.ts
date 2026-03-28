/**
 * Maestro (Gênio) — Plays optimally.
 * Expansion: picks the placement that maximizes its own score.
 * Intrigue: each action maximizes own score delta (greedy).
 * Assassination: if regent, votes neutral; otherwise votes against regent.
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

export class MaestroAI implements IAIStrategy {
  personality = 'maestro' as const;

  chooseExpansion(state: ServerGameState, myHouse: HouseId): ExpansionChoice {
    const validCells = getValidExpansionCells(state.board);
    const availablePiles = state.piles
      .map((p, i) => ({ pile: p, index: i as 0 | 1 | 2 }))
      .filter(({ pile }) => pile.visibleTile !== null);

    let bestChoice: ExpansionChoice = {
      pileIndex: availablePiles[0].index,
      boardRow: validCells[0][0],
      boardCol: validCells[0][1],
    };
    let bestDelta = -Infinity;

    for (const { pile, index } of availablePiles) {
      const tile = pile.visibleTile!;
      for (const [r, c] of validCells) {
        const delta = simulateExpansion(state.board, state.objective, myHouse, tile, r, c);
        // Prefer tiles of own house; penalize placing opponent tiles in good spots
        const bonus = tile.house === myHouse ? 0.5 : -0.3;
        const score = delta + bonus;
        if (score > bestDelta) {
          bestDelta = score;
          bestChoice = { pileIndex: index, boardRow: r, boardCol: c };
        }
      }
    }

    return bestChoice;
  }

  chooseIntrigueAction(state: ServerGameState, myHouse: HouseId): IntrigueAction {
    const actions = getValidIntrigueActions(state.board);
    if (actions.length === 0) {
      // Fallback: should not happen, but return a no-op-like action
      return actions[0];
    }

    let bestAction = actions[0];
    let bestDelta = -Infinity;

    for (const action of actions) {
      const delta = evaluateIntrigueAction(state.board, state.objective, myHouse, action);
      // Also consider reducing the leader's score
      const simBoard = simulateIntrigue(state.board, action);
      const allScores = evaluateBoardAll(simBoard, state.objective);
      const myScore = allScores.get(myHouse) ?? 0;

      // Find best opponent score
      let maxOpponent = 0;
      allScores.forEach((s, h) => {
        if (h !== myHouse && s > maxOpponent) maxOpponent = s;
      });

      // Composite: maximize own score while minimizing gap with leader
      const composite = delta + (myScore - maxOpponent) * 0.3;
      if (composite > bestDelta) {
        bestDelta = composite;
        bestAction = action;
      }
    }

    return bestAction;
  }

  chooseAssassinationVote(state: ServerGameState, myPlayerId: string): string {
    // If I'm the regent, vote neutral (survive = win)
    if (state.regentPlayerId === myPlayerId) return 'neutral';

    // Otherwise, vote against the regent
    return state.regentPlayerId ?? 'neutral';
  }
}
