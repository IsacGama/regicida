/**
 * Novato (Iniciante) — Makes mistakes.
 * Expansion: mostly random, 30% chance of good placement.
 * Intrigue: random actions, can accidentally flip own tiles.
 * Assassination: votes semi-randomly.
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
} from '../scoring';

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class NovatoAI implements IAIStrategy {
  personality = 'novato' as const;

  chooseExpansion(state: ServerGameState, myHouse: HouseId): ExpansionChoice {
    const validCells = getValidExpansionCells(state.board);
    const availablePiles = state.piles
      .map((p, i) => ({ pile: p, index: i as 0 | 1 | 2 }))
      .filter(({ pile }) => pile.visibleTile !== null);

    // 30% chance: try to make a smart move
    if (Math.random() < 0.3) {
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
          if (delta > bestDelta) {
            bestDelta = delta;
            bestChoice = { pileIndex: index, boardRow: r, boardCol: c };
          }
        }
      }
      return bestChoice;
    }

    // 70% chance: random pile, random position
    const randomPile = pick(availablePiles);
    const randomCell = pick(validCells);
    return {
      pileIndex: randomPile.index,
      boardRow: randomCell[0],
      boardCol: randomCell[1],
    };
  }

  chooseIntrigueAction(state: ServerGameState, myHouse: HouseId): IntrigueAction {
    const actions = getValidIntrigueActions(state.board);
    if (actions.length === 0) return actions[0];

    // 40% chance: accidentally choose an action that flips own tiles (giving away identity)
    if (Math.random() < 0.4) {
      const ownFlips = actions.filter(a => {
        const flipTile = state.board[a.flipPos[0]][a.flipPos[1]];
        return flipTile && flipTile.house === myHouse;
      });
      if (ownFlips.length > 0) return pick(ownFlips);
    }

    // 60% chance: random action
    return pick(actions);
  }

  chooseAssassinationVote(state: ServerGameState, myPlayerId: string): string {
    const activePlayers = state.players.filter(p => !p.isNeutral && !p.isEliminated && !p.isBot);
    const allTargets = state.players.filter(p => !p.isNeutral && !p.isEliminated);

    // 40% chance: vote against regent (correct play)
    if (Math.random() < 0.4 && state.regentPlayerId && state.regentPlayerId !== myPlayerId) {
      return state.regentPlayerId;
    }

    // 30% chance: vote neutral
    if (Math.random() < 0.5) return 'neutral';

    // 30% chance: vote against a random player (could even be themselves in spirit;
    // but we don't vote for ourselves — pick a random non-self player)
    const others = allTargets.filter(p => p.id !== myPlayerId);
    if (others.length > 0) return pick(others).id;

    return 'neutral';
  }
}
