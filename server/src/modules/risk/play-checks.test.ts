import { describe, expect, it } from 'vitest';
import { reactionTimes, variationBp } from './play-checks.js';

describe('answer-time spread', () => {
  it('is 0 for a fixed-delay script and large for people', () => {
    expect(variationBp([600, 600, 600, 600])).toBe(0);
    expect(variationBp([600, 610, 590, 605, 595])).toBeLessThan(800);
    expect(variationBp([450, 1300, 700, 2100, 900, 620])).toBeGreaterThan(3000);
  });

  it('uses answer minus shown time, and ignores broken moves', () => {
    expect(reactionTimes([{ shown_ms: 100, answered_ms: 700 }, { shown_ms: 900, answered_ms: 800 }])).toEqual([600]);
    expect(variationBp([500])).toBe(10000);
  });
});
