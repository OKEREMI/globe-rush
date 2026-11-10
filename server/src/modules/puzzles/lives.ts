/**
 * Lives in Quick Rounds (decisions G23, G24). Shared rule: the app's Dart copy
 * must give the same answers for /shared/puzzle-vectors/lives-v1/cases.json.
 */

export interface LivesRules {
  /** Lives at the start; null for seeds issued before lives existed. */
  lives: number | null;
  continueLives: number;
  /** True when the server holds a completed continue for this seed. */
  continued: boolean;
}

export type LivesVerdict =
  | { problem: 'moves_after_game_over' | 'continue_without_game_over' }
  | {
      problem: null;
      /** Index of the move that reached 0 lives, or null. */
      gameOverMove: number | null;
      /** Index of the first move after a continue, or null. */
      resumeAt: number | null;
    };

/** Counts lives from which answers were right. The app never reports lives. */
export function judgeLives(correct: boolean[], rules: LivesRules): LivesVerdict {
  if (rules.lives === null) {
    return rules.continued
      ? { problem: 'continue_without_game_over' }
      : { problem: null, gameOverMove: null, resumeAt: null };
  }
  let lives = rules.lives;
  let gameOverMove: number | null = null;
  let resumeAt: number | null = null;
  for (const [index, right] of correct.entries()) {
    if (right) continue;
    lives -= 1;
    if (lives > 0) continue;
    const isLast = index === correct.length - 1;
    if (gameOverMove === null) {
      gameOverMove = index;
      if (isLast) break;
      if (!rules.continued) return { problem: 'moves_after_game_over' };
      lives += rules.continueLives;
      resumeAt = index + 1;
    } else if (!isLast) {
      return { problem: 'moves_after_game_over' };
    } else {
      break;
    }
  }
  if (rules.continued && gameOverMove === null) return { problem: 'continue_without_game_over' };
  return { problem: null, gameOverMove, resumeAt };
}
