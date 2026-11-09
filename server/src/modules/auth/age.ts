export const ADULT_AGE = 18;

/**
 * We store only birth month and year, so a person counts as a given age from
 * the first day of the month after that birthday. Nobody qualifies early.
 * Returns YYYY-MM-DD.
 */
export function ageReachedOn(birthYear: number, birthMonth: number, age: number): string {
  const first = new Date(Date.UTC(birthYear + age, birthMonth, 1));
  return first.toISOString().slice(0, 10);
}

export function hasReachedAge(
  birthYear: number,
  birthMonth: number,
  age: number,
  today: Date,
): boolean {
  return ageReachedOn(birthYear, birthMonth, age) <= today.toISOString().slice(0, 10);
}

export function isValidBirthDate(birthYear: number, birthMonth: number, today: Date): boolean {
  const thisYear = today.getUTCFullYear();
  const thisMonth = today.getUTCMonth() + 1;
  const isPast = birthYear < thisYear || (birthYear === thisYear && birthMonth <= thisMonth);
  return birthYear >= 1900 && isPast;
}
