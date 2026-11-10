import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { judgeLives } from './lives.js';

const dir = '../shared/puzzle-vectors/lives-v1';
const text = readFileSync(`${dir}/cases.json`, 'utf8');

interface Case {
  name: string;
  correct: boolean[];
  lives: number | null;
  continue_lives: number;
  continued: boolean;
  expect: { problem: string | null; game_over_move?: number | null; resume_at?: number | null };
}

describe('lives (shared cases)', () => {
  it('the frozen file is unchanged', () => {
    const sum = readFileSync(`${dir}/SHA256SUMS`, 'utf8').split(' ')[0];
    expect(createHash('sha256').update(text).digest('hex')).toBe(sum);
  });

  for (const c of (JSON.parse(text) as { cases: Case[] }).cases) {
    it(c.name, () => {
      const verdict = judgeLives(c.correct, {
        lives: c.lives,
        continueLives: c.continue_lives,
        continued: c.continued,
      });
      if (c.expect.problem) {
        expect(verdict.problem).toBe(c.expect.problem);
      } else {
        expect(verdict).toEqual({
          problem: null,
          gameOverMove: c.expect.game_over_move,
          resumeAt: c.expect.resume_at,
        });
      }
    });
  }
});
