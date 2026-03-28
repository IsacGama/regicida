/**
 * Agressor — Focuses on sabotaging opponents.
 * Expansion: places opponent tiles in bad positions.
 * Intrigue: all 3 actions target the leader, reducing their score.
 * Assassination: always votes against the regent.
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
  findLeaderHouse,
} from '../scoring';

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class AgressorAI implements IAIStrategy {
  personality = 'agressor' as const;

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
    let bestScore = -Infinity;

    for (const { pile, index } of availablePiles) {
      const tile = pile.visibleTile!;

      for (const [r, c] of validCells) {
        let score: number;

        if (tile.house === myHouse) {
          // Place own tiles well
          score = simulateExpansion(state.board, state.objective, myHouse, tile, r, c) + 0.5;
        } else {
          // Place opponent tiles in BAD positions (minimize their score gain)
          const theirDelta = simulateExpansion(state.board, state.objective, tile.house, tile, r, c);
          score = -theirDelta; // the worse for them, the better for us
        }

        if (score > bestScore) {
          bestScore = score;
          bestChoice = { pileIndex: index, boardRow: r, boardCol: c };
        }
      }
    }

    return bestChoice;
  }

  chooseIntrigueAction(state: ServerGameState, myHouse: HouseId): IntrigueAction {
    const actions = getValidIntrigueActions(state.board);
    if (actions.length === 0) return actions[0];

    const leader = findLeaderHouse(state.board, state.objective, myHouse);

    // Find the action that reduces the leader's score the most
    let bestAction = actions[0];
    let bestSabotage = -Infinity;

    for (const action of actions) {
      const leaderBefore = evaluateBoard(state.board, state.objective, leader);
      const simBoard = simulateIntrigue(state.board, action);
      const leaderAfter = evaluateBoard(simBoard, state.objective, leader);
      const sabotageValue = leaderBefore - leaderAfter; // how much we hurt them

      // Also slightly prefer actions that help us
      const myDelta = evaluateIntrigueAction(state.board, state.objective, myHouse, action);
      const composite = sabotageValue * 2 + myDelta;

      if (composite > bestSabotage) {
        bestSabotage = composite;
        bestAction = action;
      }
    }

    return bestAction;
  }

  chooseAssassinationVote(state: ServerGameState, myPlayerId: string): string {
    // Always vote against the regent (aggressive play)
    if (state.regentPlayerId && state.regentPlayerId !== myPlayerId) {
      return state.regentPlayerId;
    }
    // If we are the regent, vote neutral
    return 'neutral';
  }
}
