import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import {
  ClientGameState,
  AllyTile,
  BOARD_SIZE,
  VIRTUAL_CENTER,
  getOccupiedBounds,
  getLegalPlacementCells,
  isBoardEmpty,
} from '@regicida/shared';
import { Cell, CellAnimData } from './Cell';
import { ScoreTrack } from './ScoreTrack';
import { pileTileRects } from './flightRegistry';
import { socket } from '../../socket/socket';
import '../../styles/board.css';

interface BoardProps {
  gameState: ClientGameState;
  selectedPile: 0 | 1 | 2 | null;
  onPileUsed: () => void;
}

type IntrigueStep = 'select_a' | 'select_b' | 'select_flip';

// Snapshot type for board diff (only the fields we need for animation detection)
type TileSnapshot = { house: string; face: string } | null;
type BoardSnapshot = TileSnapshot[][];

// The visible window into the virtual board: the tiles' bounding box, plus one
// ring of frontier cells while the board can still grow. This is what makes
// the board "emerge" as pieces are placed instead of showing a fixed 6×6.
interface Viewport {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

function computeViewport(
  board: ClientGameState['board'],
  canGrow: boolean
): Viewport {
  const bounds = getOccupiedBounds(board);
  if (!bounds) {
    // Empty board: the first piece has no position — show a single cell.
    return {
      minRow: VIRTUAL_CENTER, maxRow: VIRTUAL_CENTER,
      minCol: VIRTUAL_CENTER, maxCol: VIRTUAL_CENTER,
    };
  }
  if (!canGrow) return bounds;

  const rowSpan = bounds.maxRow - bounds.minRow + 1;
  const colSpan = bounds.maxCol - bounds.minCol + 1;
  const maxIdx = board.length - 1;
  return {
    minRow: rowSpan < BOARD_SIZE ? Math.max(0, bounds.minRow - 1) : bounds.minRow,
    maxRow: rowSpan < BOARD_SIZE ? Math.min(maxIdx, bounds.maxRow + 1) : bounds.maxRow,
    minCol: colSpan < BOARD_SIZE ? Math.max(0, bounds.minCol - 1) : bounds.minCol,
    maxCol: colSpan < BOARD_SIZE ? Math.min(maxIdx, bounds.maxCol + 1) : bounds.maxCol,
  };
}

function isOrthAdjacent(a: [number, number], b: [number, number]): boolean {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
}

function snapshotBoard(board: ClientGameState['board']): BoardSnapshot {
  return board.map(row =>
    row.map(cell => {
      const tile = cell as AllyTile | null;
      return tile ? { house: tile.house, face: tile.face } : null;
    })
  );
}

export function GameBoard({ gameState, selectedPile, onPileUsed }: BoardProps) {
  const [intrigueStep, setIntrigueStep] = useState<IntrigueStep>('select_a');
  const [posA, setPosA] = useState<[number, number] | null>(null);
  const [posB, setPosB] = useState<[number, number] | null>(null);
  const [animCells, setAnimCells] = useState<Map<string, CellAnimData>>(new Map());

  const prevBoardRef = useRef<BoardSnapshot | null>(null);
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isMyTurn = gameState.currentTurnPlayerId === gameState.myId;

  // Reset intrigue state when it stops being my turn
  useEffect(() => {
    if (!isMyTurn) {
      setIntrigueStep('select_a');
      setPosA(null);
      setPosB(null);
    }
  }, [isMyTurn]);

  // Detect board changes and fire animations.
  // useLayoutEffect: flight/entrance transforms must be applied before paint,
  // or the tile flashes at its final position for one frame.
  useLayoutEffect(() => {
    const prev = prevBoardRef.current;
    const curr = gameState.board;

    if (prev && prev.length === curr.length) {
      type CellChange = {
        key: string; r: number; c: number;
        houseChanged: boolean; faceFlipped: boolean; isNew: boolean;
        prevHouse?: string; currHouse?: string;
      };

      const changes: CellChange[] = [];

      for (let r = 0; r < curr.length; r++) {
        for (let c = 0; c < curr[r].length; c++) {
          const prevTile = prev[r][c];
          const currTile = curr[r][c] as AllyTile | null;
          const currSnap = currTile ? { house: currTile.house, face: currTile.face } : null;
          const key = `${r},${c}`;

          if (!prevTile && currSnap) {
            changes.push({ key, r, c, isNew: true, houseChanged: false, faceFlipped: false });
          } else if (prevTile && currSnap) {
            const houseChanged = prevTile.house !== currSnap.house;
            const faceFlipped = prevTile.face !== currSnap.face && currSnap.face === 'dark';
            if (houseChanged || faceFlipped) {
              changes.push({ key, r, c, isNew: false, houseChanged, faceFlipped,
                prevHouse: prevTile.house, currHouse: currSnap.house });
            }
          }
        }
      }

      if (changes.length > 0) {
        const newAnims = new Map<string, CellAnimData>();

        // New tiles (expansion placement): fly in 3D from the pile they came
        // from when we know its on-screen position; otherwise just enter.
        changes.filter(ch => ch.isNew).forEach(ch => {
          const tile = curr[ch.r][ch.c] as AllyTile | null;
          const origin = tile ? pileTileRects.get(tile.id) : undefined;
          const targetEl = document.querySelector(`[data-cell="${ch.key}"]`);
          const target = targetEl?.getBoundingClientRect();
          if (origin && target && target.width > 0) {
            newAnims.set(ch.key, {
              fly: {
                dx: origin.left + origin.width / 2 - (target.left + target.width / 2),
                dy: origin.top + origin.height / 2 - (target.top + target.height / 2),
                scale: origin.width / target.width,
              },
            });
          } else {
            newAnims.set(ch.key, 'entering');
          }
        });

        // Detect swaps: two cells whose houses crossed
        const swapCandidates = changes.filter(c => c.houseChanged);
        const flipOnly = changes.filter(c => c.faceFlipped && !c.houseChanged);

        if (swapCandidates.length === 2) {
          const [a, b] = swapCandidates;
          if (a.prevHouse === b.currHouse && a.currHouse === b.prevHouse) {
            // a received tile that was at b → start animation from b's direction
            const aFlipToo = a.faceFlipped;
            const bFlipToo = b.faceFlipped;
            newAnims.set(a.key, { dx: b.c - a.c, dy: b.r - a.r, flipToo: aFlipToo });
            newAnims.set(b.key, { dx: a.c - b.c, dy: a.r - b.r, flipToo: bFlipToo });
          }
        } else {
          // Pure flips (no house change)
          flipOnly.forEach(c => newAnims.set(c.key, 'flipping'));
        }

        if (newAnims.size > 0) {
          // Clear any pending timer
          if (animTimerRef.current) clearTimeout(animTimerRef.current);
          setAnimCells(newAnims);

          // Duration: max of swap (440ms), flight (600ms) and
          // flip (520ms + 450ms delay = 970ms)
          const hasSwapFlip = [...newAnims.values()].some(
            v => typeof v === 'object' && 'flipToo' in v && v.flipToo
          );
          const hasFly = [...newAnims.values()].some(
            v => typeof v === 'object' && 'fly' in v
          );
          const clearDelay = hasSwapFlip ? 1050 : hasFly ? 700 : 550;

          animTimerRef.current = setTimeout(() => {
            setAnimCells(new Map());
          }, clearDelay);
        }
      }
    }

    prevBoardRef.current = snapshotBoard(curr);
  }, [gameState.board]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
    };
  }, []);

  const handleCellClick = (row: number, col: number) => {
    console.log(`[cell click] row=${row} col=${col} isMyTurn=${isMyTurn} phase=${gameState.phase} selectedPile=${selectedPile}`);
    if (!isMyTurn) return;

    if (gameState.phase === 'EXPANSION') {
      if (selectedPile === null) return;
      console.log(`[emit play_expansion] pile=${selectedPile} pos=${row},${col}`);
      socket.emit('play_expansion', {
        roomId: gameState.roomId,
        pileIndex: selectedPile,
        boardRow: row,
        boardCol: col,
      });
      onPileUsed();
    }

    if (gameState.phase === 'INTRIGUE') {
      const tile = gameState.board[row][col] as AllyTile | null;

      if (intrigueStep === 'select_a') {
        if (!tile || tile.darkSideUsed) return;
        setPosA([row, col]);
        setIntrigueStep('select_b');

      } else if (intrigueStep === 'select_b') {
        // Undo: clicking posA again deselects
        if (posA && row === posA[0] && col === posA[1]) {
          setPosA(null);
          setIntrigueStep('select_a');
          return;
        }
        if (!tile || tile.darkSideUsed) return;
        if (!posA || !isOrthAdjacent(posA, [row, col])) return;
        setPosB([row, col]);
        setIntrigueStep('select_flip');

      } else if (intrigueStep === 'select_flip') {
        if (!posA || !posB) return;
        const isA = row === posA[0] && col === posA[1];
        const isB = row === posB[0] && col === posB[1];
        if (!isA && !isB) return;

        // The click picks the TILE to flip, but the server flips whatever sits
        // at flipPos AFTER the swap — so the clicked tile's final position is
        // the opposite cell. Translate tile-choice → post-swap position here.
        const flipPos = (isA ? posB : posA) as [number, number];

        socket.emit('play_intrigue', {
          roomId: gameState.roomId,
          action: { posA, posB, flipPos },
        });
        setIntrigueStep('select_a');
        setPosA(null);
        setPosB(null);
      }
    }
  };

  const getHighlightedCells = (): Set<string> => {
    const s = new Set<string>();
    if (!isMyTurn) return s;

    if (gameState.phase === 'EXPANSION' && selectedPile !== null) {
      // Same rule as the server: adjacency + the 6×6 bounding-box cap
      getLegalPlacementCells(gameState.board).forEach(([r, c]) => s.add(`${r},${c}`));
    }

    if (gameState.phase === 'INTRIGUE') {
      const board = gameState.board;
      if (intrigueStep === 'select_a') {
        for (let r = 0; r < board.length; r++) {
          for (let c = 0; c < board[r].length; c++) {
            const t = board[r][c] as AllyTile | null;
            if (t && !t.darkSideUsed) s.add(`${r},${c}`);
          }
        }
      } else if (intrigueStep === 'select_b' && posA) {
        const dirs: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        dirs.forEach(([dr, dc]) => {
          const r = posA[0] + dr;
          const c = posA[1] + dc;
          if (r >= 0 && r < board.length && c >= 0 && c < board[r].length) {
            const t = board[r][c] as AllyTile | null;
            if (t && !t.darkSideUsed) s.add(`${r},${c}`);
          }
        });
      } else if (intrigueStep === 'select_flip' && posA && posB) {
        s.add(`${posA[0]},${posA[1]}`);
        s.add(`${posB[0]},${posB[1]}`);
      }
    }

    return s;
  };

  const highlighted = getHighlightedCells();
  const isSelectedForIntrigue = (r: number, c: number) =>
    (posA && posA[0] === r && posA[1] === c) ||
    (posB && posB[0] === r && posB[1] === c)
      ? true
      : false;

  const boardBg = gameState.objective
    ? `/assets/board/${gameState.objective}.jpg`
    : undefined;

  // Visible window: grows with the tiles during expansion, settles to the
  // final 6×6 bounding box afterwards.
  const canGrow = gameState.phase === 'EXPANSION' || isBoardEmpty(gameState.board);
  const viewport = computeViewport(gameState.board, canGrow);
  const viewCols = viewport.maxCol - viewport.minCol + 1;
  const viewRows = viewport.maxRow - viewport.minRow + 1;

  const viewportRows: number[] = [];
  for (let r = viewport.minRow; r <= viewport.maxRow; r++) viewportRows.push(r);
  const viewportCols: number[] = [];
  for (let c = viewport.minCol; c <= viewport.maxCol; c++) viewportCols.push(c);

  return (
    <div className="board-container">
      {/* Intrigue prompt bar */}
      {gameState.phase === 'INTRIGUE' && isMyTurn && (
        <div className="intrigue-prompt">
          <span className="intrigue-round-badge">Rodada {gameState.intrigueRound}/3</span>
          <span className="intrigue-step-text">
            {intrigueStep === 'select_a' && '① Escolha uma peça para trocar'}
            {intrigueStep === 'select_b' && '② Escolha uma peça adjacente'}
            {intrigueStep === 'select_flip' && '③ Clique na ficha que deve virar ao lado escuro'}
          </span>
          {intrigueStep !== 'select_a' && (
            <button
              className="intrigue-undo-btn"
              onClick={() => {
                if (intrigueStep === 'select_flip') {
                  setPosB(null);
                  setIntrigueStep('select_b');
                } else {
                  setPosA(null);
                  setIntrigueStep('select_a');
                }
              }}
            >
              ↩ Voltar
            </button>
          )}
        </div>
      )}
      {gameState.phase === 'INTRIGUE' && !isMyTurn && (
        <div className="intrigue-prompt intrigue-prompt-wait">
          <span className="intrigue-round-badge">Rodada {gameState.intrigueRound}/3</span>
          <span className="intrigue-step-text">Aguardando outro jogador...</span>
        </div>
      )}
      <div className="board-with-track">
        <div
          className="board-grid"
          style={{
            '--board-cols': viewCols,
            '--board-rows': viewRows,
            ...(boardBg ? { '--board-bg': `url(${boardBg})` } : {}),
          } as React.CSSProperties}
        >
          {viewportRows.map(r =>
            viewportCols.map(c => {
              const key = `${r},${c}`;
              const tile = gameState.board[r][c] as AllyTile | null;
              return (
                <Cell
                  key={key}
                  tile={tile}
                  row={r}
                  col={c}
                  isHighlighted={highlighted.has(key)}
                  isSelected={isSelectedForIntrigue(r, c)}
                  onClick={() => handleCellClick(r, c)}
                  interactive={isMyTurn}
                  animData={animCells.get(key)}
                />
              );
            })
          )}
        </div>
        {gameState.successionLine.length > 0 && (
          <ScoreTrack
            successionLine={gameState.successionLine}
            coronationResult={gameState.coronationResult}
            phase={gameState.phase}
          />
        )}
      </div>
    </div>
  );
}
