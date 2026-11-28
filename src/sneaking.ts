export type RoundOutcome = 'success' | 'caught';
export const BITE_DURATION_SECONDS = 0.7;

export interface BiteUpdate {
  progress: number;
  outcome?: RoundOutcome;
}

export function isTeacherFacingClass(elapsedSeconds: number): boolean {
  return elapsedSeconds % 6 >= 4;
}

export function updateBite(
  progress: number,
  delta: number,
  held: boolean,
  teacherFacing: boolean,
): BiteUpdate {
  if (!held) return { progress };
  if (teacherFacing) return { progress, outcome: 'caught' };

  const nextProgress = progress + delta;
  return nextProgress >= BITE_DURATION_SECONDS
    ? { progress: 0, outcome: 'success' }
    : { progress: nextProgress };
}
