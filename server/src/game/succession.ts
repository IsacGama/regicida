import { HouseId, SuccessionEntry } from '@regicida/shared';

export function buildSuccessionLine(houses: HouseId[]): SuccessionEntry[] {
  const shuffled = [...houses].sort(() => Math.random() - 0.5);
  return shuffled.map((house, i) => ({ house, rank: i + 1 }));
}

export function getSuccessionRank(
  successionLine: SuccessionEntry[],
  house: HouseId
): number {
  return successionLine.find(e => e.house === house)?.rank ?? 999;
}
