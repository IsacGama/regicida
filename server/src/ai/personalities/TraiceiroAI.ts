/**
 * Traiçoeiro (Blefador) — Bluffs by favoring another house.
 * Expansion: places other houses' tiles in good spots to misdirect.
 * Intrigue: first 2 actions favor a decoy house, 3rd action benefits self.
 * Assassination: votes unpredictably.
 */
import { IAIStrategy, ExpansionChoice } from '../AIPersonality';
import { ServerGameState } from '@regicida/shared';
import { HouseId, IntrigueAction, HOUSES } from '@regicida/shared';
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

export class TraiceiroAI implements IAIStrategy {
  personality = 'traiceiro' as const;
  private decoyHouse: HouseId | null = null;
  private intrigueActionCount = 0;

  private getDecoyHouse(myHouse: HouseId): HouseId {
    if (!this.decoyHouse) {
      // Pick a random house that isn't ours as a decoy
      const others = (HOUSES as readonly string[]).filter(h => h !== myHouse) as HouseId[];
      this.decoyHouse = pick(others);
    }
    return this.decoyHouse;
  }

  chooseExpansion(state: ServerGameState, myHouse: HouseId): ExpansionChoice {
    const validCells = getValidExpansionCells(state.board);
    const availablePiles = state.piles
      .map((p, i) => ({ pile: p, index: i as 0 | 1 | 2 }))
      .filter(({ pile }) => pile.visibleTile !== null);

    const decoy = this.getDecoyHouse(myHouse);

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

        if (tile.house === decoy) {
          // Place decoy house tiles in GOOD positions (make it look like we're that house)
          score = simulateExpansion(state.board, state.objective, decoy, tile, r, c) + 1;
        } else if (tile.house === myHouse) {
          // Place own tiles in mediocre positions (don't stand out)
          score = simulateExpansion(state.board, state.objective, myHouse, tile, r, c) * 0.3;
        } else {
          // Other houses: place somewhat randomly
          score = Math.random() * 0.5;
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

    this.intrigueActionCount++;
    const decoy = this.getDecoyHouse(myHouse);

    if (this.intrigueActionCount <= 2) {
      // First 2 actions: favor the decoy house (make observers think we're that house)
      let bestAction = actions[0];
      let bestDelta = -Infinity;
      for (const action of actions) {
        const delta = evaluateIntrigueAction(state.board, state.objective, decoy, action);
        if (delta > bestDelta) {
          bestDelta = delta;
          bestAction = action;
        }
      }
      return bestAction;
    }

    // 3rd action: betray! Maximize own score
    this.intrigueActionCount = 0; // reset for next turn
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
    const others = state.players.filter(
      p => !p.isNeutral && !p.isEliminated && p.id !== myPlayerId
    );
    if (others.length === 0) return 'neutral';

    // Unpredictable: 33% regent, 33% random, 33% neutral
    const roll = Math.random();
    if (roll < 0.33 && state.regentPlayerId && state.regentPlayerId !== myPlayerId) {
      return state.regentPlayerId;
    }
    if (roll < 0.66) return pick(others).id;
    return 'neutral';
  }
}
