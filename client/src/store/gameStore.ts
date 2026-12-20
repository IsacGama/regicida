import { ClientGameState } from '@regicida/shared';

export interface GameStoreState {
  connected: boolean;
  gameState: ClientGameState | null;
  errorMessage: string | null;
  phaseMessage: string | null;
}

export type GameAction =
  | { type: 'SET_CONNECTED'; connected: boolean }
  | { type: 'GAME_STATE'; state: ClientGameState }
  | { type: 'PHASE_CHANGE'; phase: string; message: string }
  | { type: 'ERROR'; message: string }
  | { type: 'DISMISS_ERROR' }
  | { type: 'DISMISS_PHASE_MSG' }
  | { type: 'LEFT_ROOM'; connected: boolean };

export const initialState: GameStoreState = {
  connected: false,
  gameState: null,
  errorMessage: null,
  phaseMessage: null,
};

export function gameReducer(state: GameStoreState, action: GameAction): GameStoreState {
  switch (action.type) {
    case 'SET_CONNECTED':
      return { ...state, connected: action.connected, phaseMessage: null };
    case 'GAME_STATE':
      return { ...state, connected: true, gameState: action.state };
    case 'PHASE_CHANGE':
      return { ...state, phaseMessage: action.message };
    case 'ERROR':
      return { ...state, errorMessage: action.message };
    case 'DISMISS_ERROR':
      return { ...state, errorMessage: null };
    case 'DISMISS_PHASE_MSG':
      return { ...state, phaseMessage: null };
    case 'LEFT_ROOM':
      return { ...initialState, connected: action.connected };
    default:
      return state;
  }
}
