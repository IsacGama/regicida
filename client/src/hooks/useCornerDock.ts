import { useCallback, useEffect, useRef, useState } from 'react';

export type Corner = 'tl' | 'tr' | 'bl' | 'br';

const DRAG_THRESHOLD_PX = 6;
const CORNER_MARGIN_PX = 16;
/** Horizontal distance between stacked widgets (FAB width + gap). */
const STACK_STEP_PX = 60;

// ── Shared corner registry ─────────────────────────────────────────
// Widgets docked to the same corner stack side by side instead of
// overlapping. Map insertion order decides who sits innermost; a widget
// dragged onto an occupied corner re-registers and stacks outward.
const occupants = new Map<string, Corner>();
const listeners = new Set<() => void>();

function notifyAll() {
  listeners.forEach(l => l());
}

function stackIndexOf(key: string): number {
  const corner = occupants.get(key);
  let index = 0;
  for (const [k, c] of occupants) {
    if (k === key) break;
    if (c === corner) index++;
  }
  return index;
}

interface CornerDock {
  corner: Corner;
  dragging: boolean;
  /** Inline style for the widget root (drag position or stack offset). */
  style: React.CSSProperties | undefined;
  /** Attach to the widget's toggle button (the drag handle). */
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  /**
   * Call at the start of the button's onClick: returns true when the click
   * was actually the end of a drag and should be ignored.
   */
  consumeDrag: () => boolean;
}

function loadCorner(storageKey: string, fallback: Corner): Corner {
  const saved = localStorage.getItem(storageKey);
  return saved === 'tl' || saved === 'tr' || saved === 'bl' || saved === 'br'
    ? saved
    : fallback;
}

/**
 * Makes a floating widget draggable by its toggle button, snapping to the
 * nearest screen corner on release. The chosen corner persists per widget.
 * Clicks (movement below the threshold) pass through untouched.
 */
export function useCornerDock(storageKey: string, defaultCorner: Corner): CornerDock {
  const [corner, setCorner] = useState<Corner>(() => loadCorner(storageKey, defaultCorner));
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [stackIndex, setStackIndex] = useState(0);

  const didDragRef = useRef(false);
  const grabOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  // Register in the shared corner registry; re-registering after a corner
  // change moves this widget to the end of the map (outermost slot).
  useEffect(() => {
    occupants.set(storageKey, corner);
    const update = () => setStackIndex(stackIndexOf(storageKey));
    listeners.add(update);
    notifyAll();
    return () => {
      listeners.delete(update);
      occupants.delete(storageKey);
      notifyAll();
    };
  }, [storageKey, corner]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const handle = e.currentTarget;
    const rect = handle.getBoundingClientRect();
    grabOffsetRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    didDragRef.current = false;

    const startX = e.clientX;
    const startY = e.clientY;

    const onMove = (ev: PointerEvent) => {
      if (
        !didDragRef.current &&
        Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD_PX
      ) {
        return;
      }
      didDragRef.current = true;
      setDragging(true);
      setDragPos({
        x: ev.clientX - grabOffsetRef.current.dx,
        y: ev.clientY - grabOffsetRef.current.dy,
      });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (!didDragRef.current) return;

      const next: Corner = `${ev.clientY < window.innerHeight / 2 ? 't' : 'b'}${
        ev.clientX < window.innerWidth / 2 ? 'l' : 'r'
      }` as Corner;
      // Re-register even when the corner is unchanged so a drag always
      // sends this widget to the outermost slot of its corner.
      occupants.delete(storageKey);
      occupants.set(storageKey, next);
      setCorner(next);
      localStorage.setItem(storageKey, next);
      setDragging(false);
      setDragPos(null);
      notifyAll();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, [storageKey]);

  const consumeDrag = useCallback(() => {
    const was = didDragRef.current;
    didDragRef.current = false;
    return was;
  }, []);

  let style: React.CSSProperties | undefined;
  if (dragging && dragPos) {
    style = { left: dragPos.x, top: dragPos.y, right: 'auto', bottom: 'auto' };
  } else if (stackIndex > 0) {
    const offset = CORNER_MARGIN_PX + stackIndex * STACK_STEP_PX;
    style = corner.endsWith('r') ? { right: offset } : { left: offset };
  }

  return { corner, dragging, style, onPointerDown, consumeDrag };
}
