import { describe, expect, it } from 'vitest';
import { passwordProblem, temporaryPassword } from './passwords.js';

describe('password rules', () => {
  it('need at least 12 characters and no common password', () => {
    expect(passwordProblem('Mango-Lagoon-Kettle-42')).toBeNull();
    expect(passwordProblem('eleven-char')).toBe('password_too_short');
    for (const common of ['password1234', 'Password123!', 'QWERTYUIOP12', '!!globerush!!', 'nigeria2026!!', 'aaaaaaaaaaaa', '012345678901', 'abcabcabcabc', '987654321098']) {
      expect(passwordProblem(common), common).toBe('password_too_common');
    }
  });

  it('refuse your email name, spaces at the ends and the old password', () => {
    expect(passwordProblem('okere-is-the-best', { email: 'okere@example.com' })).toBe('password_has_name');
    expect(passwordProblem(' Mango-Lagoon-Kettle')).toBe('password_spaces_at_ends');
    expect(passwordProblem('Mango-Lagoon-Kettle-42', { current: 'Mango-Lagoon-Kettle-42' })).toBe('password_same');
  });

  it('make temporary passwords that pass the rules', () => {
    for (let i = 0; i < 50; i += 1) expect(passwordProblem(temporaryPassword())).toBeNull();
  });
});
