import { HouseId, SuccessionEntry } from '@regicida/shared';
import { shuffle } from './shuffle';

export function buildSuccessionLine(houses: HouseId[]): SuccessionEntry[] {
  const shuffled = shuffle(houses);
  return shuffled.map((house, i) => ({ house, rank: i + 1 }));
}

export function getSuccessionRank(
  successionLine: SuccessionEntry[],
  house: HouseId
): number {
  return successionLine.find(e => e.house === house)?.rank ?? 999;
}
