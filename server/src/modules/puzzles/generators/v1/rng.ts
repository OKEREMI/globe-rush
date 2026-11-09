/**
 * The shared random generator: 32-bit arithmetic only, so Dart and TypeScript
 * produce the same numbers. Mirrored in app/lib/features/rounds/engine/rng.dart.
 */
const TWO_32 = 4294967296;

function fmix32(input: number): number {
  let h = input >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

export class Rng {
  private readonly s: number[];

  constructor(state: number[]) {
    this.s = state.slice();
    if (Math.max(...this.s) === 0) {
      this.s[0] = 1;
    }
    for (let i = 0; i < 4; i += 1) {
      this.nextUint32();
    }
  }

  /** xoshiro128** */
  nextUint32(): number {
    const s = this.s as [number, number, number, number];
    const result = Math.imul(rotl(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0;
    const t = (s[1] << 9) >>> 0;
    s[2] = (s[2] ^ s[0]) >>> 0;
    s[3] = (s[3] ^ s[1]) >>> 0;
    s[1] = (s[1] ^ s[2]) >>> 0;
    s[0] = (s[0] ^ s[3]) >>> 0;
    s[2] = (s[2] ^ t) >>> 0;
    s[3] = rotl(s[3], 11);
    return result;
  }

  /** A whole number from 0 to n-1, with no bias. */
  below(n: number): number {
    const limit = Math.floor(TWO_32 / n) * n;
    let value = this.nextUint32();
    while (value >= limit) {
      value = this.nextUint32();
    }
    return value % n;
  }

  /** A whole number from min to max, both included. */
  between(min: number, max: number): number {
    return min + this.below(max - min + 1);
  }

  pick<T>(items: readonly T[]): T {
    return items[this.below(items.length)]!;
  }

  shuffled<T>(items: readonly T[]): T[] {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = this.below(i + 1);
      const held = result[i]!;
      result[i] = result[j]!;
      result[j] = held;
    }
    return result;
  }
}

/** item_seed = hash(round_seed, index). The seed is 16 hex characters. */
export function itemRng(seed: string, index: number): Rng {
  const hi = Number.parseInt(seed.slice(0, 8), 16);
  const lo = Number.parseInt(seed.slice(8, 16), 16);
  const state: number[] = [];
  for (let j = 0; j < 4; j += 1) {
    const a = fmix32((hi + Math.imul(0x9e3779b9, j + 1)) >>> 0);
    const b = fmix32((lo ^ a) >>> 0);
    state.push(fmix32((b + index + Math.imul(0x61c88647, j)) >>> 0));
  }
  return new Rng(state);
}
