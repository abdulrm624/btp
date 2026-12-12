/** Product defaults, not clinical age or readiness thresholds. */
export const EXPERIENCE = { youngerThan: 10, indicatorMs: 350, colorMs: 920, gapMs: 430, rotationMs: 650, rotationPauseMs: 700, cueMs: 120, feedbackMs: 2500, sessionMs: 240000 } as const;
export const isYounger = (age: string | number) => Number(age) > 0 && Number(age) < EXPERIENCE.youngerThan;