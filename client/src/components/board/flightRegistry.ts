// Registry of on-screen positions of the visible pile tiles, keyed by tile id.
// ExpansionView records rects on every render; the board reads them when a new
// tile appears to animate its flight from the pile to the destination cell.
export const pileTileRects = new Map<string, DOMRect>();

export function registerPileTile(tileId: string, el: HTMLElement | null): void {
  if (el && tileId) pileTileRects.set(tileId, el.getBoundingClientRect());
}
