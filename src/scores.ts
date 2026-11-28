const TOTAL_SCORE_KEY = 'sneak-snack.total-score';
const SCORE_PER_SNACK = 10;

type ScoreStorage = Pick<Storage, 'getItem' | 'setItem'>;

export class ScoreLedger {
  roundScore = 0;
  totalScore = 0;
  persistenceError = false;
  private settled = false;

  constructor(private readonly getStorage: () => ScoreStorage) {
    try {
      const savedScore = this.getStorage().getItem(TOTAL_SCORE_KEY);
      if (savedScore === null) return;
      if (!/^(0|[1-9]\d*)$/.test(savedScore)) {
        throw new Error('Saved score is not a non-negative integer.');
      }

      const totalScore = Number(savedScore);
      if (!Number.isSafeInteger(totalScore)) {
        throw new Error('Saved score exceeds the safe integer range.');
      }
      this.totalScore = totalScore;
    } catch (error) {
      this.persistenceError = true;
      console.error('Unable to read the saved total score.', error);
    }
  }

  startRound(): void {
    this.roundScore = 0;
    this.settled = false;
  }

  awardSnack(): void {
    if (!this.settled) this.roundScore += SCORE_PER_SNACK;
  }

  finishRound(): void {
    if (this.settled) return;
    this.settled = true;
    this.totalScore += this.roundScore;

    try {
      this.getStorage().setItem(TOTAL_SCORE_KEY, String(this.totalScore));
      this.persistenceError = false;
    } catch (error) {
      this.persistenceError = true;
      console.error('Unable to save the total score.', error);
    }
  }
}
