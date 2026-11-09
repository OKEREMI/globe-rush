import { bandFor, type RotateFitBand, type PuzzleRules } from '../../rules.types.js';
import type { Rng } from './rng.js';

export type Cell = [number, number];

export interface RotateOption {
  cells: Cell[];
  rotation: number;
}

export interface RotateFitItem {
  type: 'rotate_fit';
  level: number;
  grid: number;
  gap: Cell[];
  options: RotateOption[];
  answer: number[];
  player_rotates: boolean;
}

const MAX_ATTEMPTS = 300;
const NEIGHBOURS: Cell[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export function normalize(cells: readonly Cell[]): Cell[] {
  const minX = Math.min(...cells.map((c) => c[0]));
  const minY = Math.min(...cells.map((c) => c[1]));
  return cells
    .map((c): Cell => [c[0] - minX, c[1] - minY])
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

export function rotate(cells: readonly Cell[], quarters: number): Cell[] {
  let result = cells.slice() as Cell[];
  for (let i = 0; i < ((quarters % 4) + 4) % 4; i += 1) {
    result = result.map((c): Cell => [-c[1], c[0]]);
  }
  return normalize(result);
}

function key(cells: readonly Cell[]): string {
  return cells.map((c) => `${c[0]},${c[1]}`).join(';');
}

/** The same value for a piece in any of its four rotations. */
export function canonical(cells: readonly Cell[]): string {
  return [0, 1, 2, 3].map((q) => key(rotate(cells, q))).sort()[0]!;
}

function mirror(cells: readonly Cell[]): Cell[] {
  return normalize(cells.map((c): Cell => [-c[0], c[1]]));
}

function has(cells: readonly Cell[], x: number, y: number): boolean {
  return cells.some((c) => c[0] === x && c[1] === y);
}

function frontier(cells: readonly Cell[]): Cell[] {
  const found: Cell[] = [];
  for (const c of cells) {
    for (const n of NEIGHBOURS) {
      const x = c[0] + n[0];
      const y = c[1] + n[1];
      if (!has(cells, x, y) && !has(found, x, y)) found.push([x, y]);
    }
  }
  return found.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

function isConnected(cells: readonly Cell[]): boolean {
  const seen: Cell[] = [cells[0]!];
  for (let i = 0; i < seen.length; i += 1) {
    for (const n of NEIGHBOURS) {
      const x = seen[i]![0] + n[0];
      const y = seen[i]![1] + n[1];
      if (has(cells, x, y) && !has(seen, x, y)) seen.push([x, y]);
    }
  }
  return seen.length === cells.length;
}

function grow(from: Cell[], size: number, rng: Rng): Cell[] {
  const cells = from.slice();
  while (cells.length < size) {
    cells.push(rng.pick(frontier(cells)));
  }
  return normalize(cells);
}

function extent(cells: readonly Cell[]): number {
  return Math.max(...cells.flatMap((c) => [c[0] + 1, c[1] + 1]));
}

function isChiral(cells: readonly Cell[]): boolean {
  return canonical(cells) !== canonical(mirror(cells));
}

function makePiece(band: RotateFitBand, rng: Rng): Cell[] | null {
  const piece = grow([[0, 0]], rng.between(band.piece_min, band.piece_max), rng);
  if (extent(piece) > band.grid) return null;
  return band.distractors.includes('mirror') && !isChiral(piece) ? null : piece;
}

function oneOff(piece: Cell[], rng: Rng): Cell[] | null {
  const without = rng.below(piece.length);
  const rest = piece.filter((_, index) => index !== without);
  if (!isConnected(rest)) return null;
  return normalize([...rest, rng.pick(frontier(rest))]);
}

function distractor(kind: string, piece: Cell[], band: RotateFitBand, rng: Rng): Cell[] | null {
  if (kind === 'mirror') return mirror(piece);
  if (kind === 'one_off') return oneOff(piece, rng);
  if (kind === 'wrong_size') return grow(piece, piece.length + 1, rng);
  return grow([[0, 0]], rng.between(Math.max(2, band.piece_min - 1), band.piece_max + 1), rng);
}

function displayRotation(band: RotateFitBand, rng: Rng): number {
  if (band.rotation === 'none') return 0;
  if (band.rotation === 'quarter_half') return rng.between(1, 2);
  if (band.rotation === 'player') return rng.between(1, 3);
  return rng.below(4);
}

function place(piece: Cell[], band: RotateFitBand, rng: Rng): Cell[] {
  const size = extent(piece);
  const dx = rng.below(band.grid - Math.max(...piece.map((c) => c[0])));
  const dy = rng.below(band.grid - Math.max(...piece.map((c) => c[1])));
  return size > band.grid ? [] : piece.map((c): Cell => [c[0] + dx, c[1] + dy]);
}

function touches(a: readonly Cell[], b: readonly Cell[]): boolean {
  return a.some(
    (c) => has(b, c[0], c[1]) || NEIGHBOURS.some((n) => has(b, c[0] + n[0], c[1] + n[1])),
  );
}

interface Layout {
  pieces: Cell[][];
  gap: Cell[];
}

/** Two pieces never touch, so the gap can only be filled one way. */
function layout(band: RotateFitBand, rng: Rng): Layout | null {
  const first = makePiece(band, rng);
  if (!first) return null;
  const firstPlaced = place(first, band, rng);
  if (band.pieces === 1) return { pieces: [first], gap: normalizeGap(firstPlaced) };
  const second = makePiece(band, rng);
  if (!second || canonical(second) === canonical(first)) return null;
  const secondPlaced = place(second, band, rng);
  if (touches(firstPlaced, secondPlaced)) return null;
  return { pieces: [first, second], gap: normalizeGap([...firstPlaced, ...secondPlaced]) };
}

function normalizeGap(cells: Cell[]): Cell[] {
  return cells.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

function chooseDistractors(pieces: Cell[][], band: RotateFitBand, rng: Rng): Cell[][] | null {
  const needed = band.options - pieces.length;
  const used = new Set(pieces.map(canonical));
  const chosen: Cell[][] = [];
  for (const kind of band.distractors) {
    if (chosen.length === needed) break;
    const candidate = distractor(kind, pieces[0]!, band, rng);
    if (candidate && !used.has(canonical(candidate))) {
      used.add(canonical(candidate));
      chosen.push(candidate);
    }
  }
  for (let guard = 0; chosen.length < needed && guard < 40; guard += 1) {
    const candidate = distractor('different', pieces[0]!, band, rng)!;
    if (!used.has(canonical(candidate))) {
      used.add(canonical(candidate));
      chosen.push(candidate);
    }
  }
  return chosen.length === needed ? chosen : null;
}

function attempt(band: RotateFitBand, level: number, rng: Rng): RotateFitItem | null {
  const built = layout(band, rng);
  if (!built) return null;
  const others = chooseDistractors(built.pieces, band, rng);
  if (!others) return null;
  const all = rng.shuffled([...built.pieces, ...others]);
  return {
    type: 'rotate_fit',
    level,
    grid: band.grid,
    gap: built.gap,
    options: all.map((cells) => ({ cells, rotation: displayRotation(band, rng) })),
    answer: built.pieces.map((piece) => all.indexOf(piece)),
    player_rotates: band.rotation === 'player',
  };
}

export function generateRotateFit(rng: Rng, level: number, rules: PuzzleRules): RotateFitItem {
  const band = bandFor(rules.rotate_fit, level);
  for (let tries = 0; tries < MAX_ATTEMPTS; tries += 1) {
    const item = attempt(band, level, rng);
    if (item) return item;
  }
  throw new Error(`Could not build a Rotate & Fit item at level ${level}`);
}

export function piecesCorrect(
  item: RotateFitItem,
  pieces: { option: number; rotations: number }[],
): boolean {
  if (pieces.length !== item.answer.length) return false;
  const chosen = pieces.map((piece) => piece.option).sort((a, b) => a - b);
  const expected = item.answer.slice().sort((a, b) => a - b);
  if (chosen.some((option, index) => option !== expected[index])) return false;
  return pieces.every((piece) => {
    const option = item.options[piece.option]!;
    if (!item.player_rotates) return piece.rotations === 0;
    return key(rotate(option.cells, option.rotation + piece.rotations)) === key(option.cells);
  });
}
