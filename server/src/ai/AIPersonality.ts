/**
 * AI strategy interface and factory.
 * Each personality implements this interface to decide actions in each phase.
 */
import { IntrigueAction, HouseId, Objective, AIPersonality, AllyTile } from '@regicida/shared';
import { ServerGameState } from '@regicida/shared';

export interface ExpansionChoice {
  pileIndex: 0 | 1 | 2;
  boardRow: number;
  boardCol: number;
}

export interface IAIStrategy {
  personality: AIPersonality;

  /** Choose which pile to pick from and where to place the tile. */
  chooseExpansion(state: ServerGameState, myHouse: HouseId): ExpansionChoice;

  /** Choose a single intrigue action (called up to 3 times per turn). */
  chooseIntrigueAction(state: ServerGameState, myHouse: HouseId): IntrigueAction;

  /** Choose who to vote for in the assassination phase. */
  chooseAssassinationVote(state: ServerGameState, myPlayerId: string): string;
}

// Factory import — lazy to avoid circular deps
export function createStrategy(personality: AIPersonality): IAIStrategy {
  // Dynamic imports would be cleaner but we keep it sync for simplicity
  switch (personality) {
    case 'maestro': return new (require('./personalities/MaestroAI').MaestroAI)();
    case 'novato': return new (require('./personalities/NovatoAI').NovatoAI)();
    case 'traiceiro': return new (require('./personalities/TraiceiroAI').TraiceiroAI)();
    case 'agressor': return new (require('./personalities/AgressorAI').AgressorAI)();
    case 'calculista': return new (require('./personalities/CalculistaAI').CalculistaAI)();
  }
}
