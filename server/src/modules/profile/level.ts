export interface LevelProgress {
  level: number;
  /** XP earned inside the current level, and the XP that level needs. */
  into_level: number;
  for_next: number | null;
}

/** The curve holds the total XP needed to reach level 2, 3, 4 and so on. */
export function levelFor(totalXp: number, curve: readonly number[]): LevelProgress {
  const reached = curve.filter((threshold) => totalXp >= threshold).length;
  const floor = reached === 0 ? 0 : curve[reached - 1]!;
  const next = curve[reached];
  return {
    level: reached + 1,
    into_level: totalXp - floor,
    for_next: next === undefined ? null : next - floor,
  };
}
