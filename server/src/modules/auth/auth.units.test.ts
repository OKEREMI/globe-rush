import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { DevSmsProvider } from '../../providers/sms/sms.provider.js';
import { ageReachedOn, hasReachedAge, isValidBirthDate } from './age.js';
import { decryptPhone, encryptPhone, normalizeNigerianPhone } from './phone.js';

describe('normalizeNigerianPhone', () => {
  it.each(['+2348031234567', '2348031234567', '08031234567', '8031234567', '0803 123-4567'])(
    'accepts %s',
    (input) => {
      expect(normalizeNigerianPhone(input)).toBe('+2348031234567');
    },
  );

  it.each(['', '123', '+14155550100', '+2341031234567', '080312345678', 'abcdefghijk'])(
    'rejects %s',
    (input) => {
      expect(normalizeNigerianPhone(input)).toBeNull();
    },
  );
});

describe('phone encryption', () => {
  const key = randomBytes(32);

  it('round-trips and differs each time', () => {
    const first = encryptPhone(key, '+2348031234567');
    expect(first).not.toContain('8031234567');
    expect(first).not.toBe(encryptPhone(key, '+2348031234567'));
    expect(decryptPhone(key, first)).toBe('+2348031234567');
  });

  it('fails with the wrong key', () => {
    const stored = encryptPhone(key, '+2348031234567');
    expect(() => decryptPhone(randomBytes(32), stored)).toThrow();
  });
});

describe('age rules', () => {
  const date = (text: string) => new Date(`${text}T12:00:00Z`);

  it('starts adulthood on the first of the month after the 18th birthday', () => {
    expect(ageReachedOn(2008, 11, 18)).toBe('2026-12-01');
  });

  it('rolls December into January', () => {
    expect(ageReachedOn(2008, 12, 18)).toBe('2027-01-01');
  });

  it('is not adult during the birthday month, and is from the next month', () => {
    expect(hasReachedAge(2008, 11, 18, date('2026-11-30'))).toBe(false);
    expect(hasReachedAge(2008, 11, 18, date('2026-12-01'))).toBe(true);
  });

  it('rejects future dates and impossible years', () => {
    const today = date('2026-11-09');
    expect(isValidBirthDate(2026, 12, today)).toBe(false);
    expect(isValidBirthDate(2027, 1, today)).toBe(false);
    expect(isValidBirthDate(1899, 1, today)).toBe(false);
    expect(isValidBirthDate(2026, 11, today)).toBe(true);
  });
});

describe('DevSmsProvider', () => {
  it('prints the code and only the last digits of the number', async () => {
    const lines: string[] = [];
    await new DevSmsProvider((line) => lines.push(line)).sendOtp('+2348031234567', '123456');
    expect(lines).toEqual(['[DEV SMS] code for ...4567: 123456']);
  });
});
