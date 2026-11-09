import { bandFor, type WhatComesNextBand, type PuzzleRules } from '../../rules.types.js';
import type { Rng } from './rng.js';

export interface Tile {
  shape: number;
  rotation: number;
  size: number;
  count: number;
  color: number;
}

export interface WhatComesNextItem {
  type: 'what_comes_next';
  level: number;
  tiles: Tile[];
  options: Tile[];
  answer: number;
}

type Axis = 'shape' | 'rotation' | 'size' | 'count';

export const ARROW_SHAPE = 8;
const BASIC_SHAPES = [0, 1, 2, 3, 4, 5, 6, 7];
const COLOR_COUNT = 6;
const SHAPE_RULES: Record<string, number> = { repeat: 2, cycle3: 3, skip5: 5 };

function axisOf(rule: string): Axis {
  if (rule in SHAPE_RULES) return 'shape';
  if (rule === 'rotation') return 'rotation';
  if (rule === 'size') return 'size';
  return 'count';
}

/** Colour only ever repeats another feature, so no puzzle depends on it. */
interface Plan {
  rules: string[];
  shapes: number[];
  fixedShape: number;
  startRotation: number;
  direction: number;
  palette: number[];
}

function makePlan(band: WhatComesNextBand, rng: Rng): Plan {
  const rules = rng.pick(band.rule_sets);
  const shapes = rng.shuffled(BASIC_SHAPES);
  return {
    rules,
    shapes,
    fixedShape: rules.includes('rotation') ? ARROW_SHAPE : shapes[0]!,
    startRotation: rng.below(4),
    direction: rng.pick([1, 3]),
    palette: rng.shuffled([0, 1, 2, 3, 4, 5]),
  };
}

function shapeAt(rule: string, shapes: number[], position: number): number {
  const period = SHAPE_RULES[rule]!;
  const step = rule === 'skip5' ? 2 : 1;
  return shapes[(position * step) % period]!;
}

function colorOf(tile: Omit<Tile, 'color'>, plan: Plan): number {
  const primary = axisOf(plan.rules[0]!);
  const value = {
    shape: plan.shapes.indexOf(tile.shape),
    rotation: tile.rotation,
    size: tile.size,
    count: tile.count - 1,
  }[primary];
  return plan.palette[value % COLOR_COUNT]!;
}

function tileAt(plan: Plan, position: number): Tile {
  const tile = { shape: plan.fixedShape, rotation: 0, size: 1, count: 1 };
  for (const rule of plan.rules) {
    if (rule in SHAPE_RULES) tile.shape = shapeAt(rule, plan.shapes, position);
    if (rule === 'rotation') {
      tile.rotation = (plan.startRotation + plan.direction * position) % 4;
    }
    if (rule === 'size') tile.size = position % 3;
    if (rule === 'count') tile.count = 1 + position;
    if (rule === 'count_cycle') tile.count = 1 + (position % 3);
  }
  return { ...tile, color: colorOf(tile, plan) };
}

function alternatives(axis: Axis, correct: Tile, shapes: number[]): Omit<Tile, 'color'>[] {
  const { color: _unused, ...base } = correct;
  if (axis === 'shape') {
    return shapes.filter((s) => s !== correct.shape).map((shape) => ({ ...base, shape }));
  }
  if (axis === 'rotation') {
    return [1, 2, 3].map((d) => ({ ...base, rotation: (correct.rotation + d) % 4 }));
  }
  if (axis === 'size') {
    return [0, 1, 2].filter((s) => s !== correct.size).map((size) => ({ ...base, size }));
  }
  return [correct.count + 1, correct.count + 2, correct.count - 1]
    .filter((c) => c > 0)
    .map((count) => ({ ...base, count }));
}

function tileKey(tile: Omit<Tile, 'color'>): string {
  return `${tile.shape}/${tile.rotation}/${tile.size}/${tile.count}`;
}

/** Each wrong answer differs from the right one in shape, direction, size or count. */
function distractors(plan: Plan, correct: Tile, needed: number, rng: Rng): Tile[] {
  const ruleCandidates = rng.shuffled(
    [...new Set(plan.rules.map(axisOf))].flatMap((axis) =>
      alternatives(axis, correct, plan.shapes.slice(0, 5)),
    ),
  );
  const fallback = rng.shuffled(alternatives('shape', correct, BASIC_SHAPES));
  const seen = new Set([tileKey(correct)]);
  const chosen: Tile[] = [];
  for (const candidate of [...ruleCandidates, ...fallback]) {
    if (chosen.length === needed) break;
    if (seen.has(tileKey(candidate))) continue;
    seen.add(tileKey(candidate));
    chosen.push({ ...candidate, color: colorOf(candidate, plan) });
  }
  return chosen;
}

export function generateWhatComesNext(
  rng: Rng,
  level: number,
  rules: PuzzleRules,
): WhatComesNextItem {
  const band = bandFor(rules.what_comes_next, level);
  const plan = makePlan(band, rng);
  const tiles = Array.from({ length: band.tiles }, (_, position) => tileAt(plan, position));
  const correct = tileAt(plan, band.tiles);
  const order = rng.shuffled([correct, ...distractors(plan, correct, band.options - 1, rng)]);
  return { type: 'what_comes_next', level, tiles, options: order, answer: order.indexOf(correct) };
}
