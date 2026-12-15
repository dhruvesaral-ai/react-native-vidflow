export class MilestoneTracker {
  private readonly milestones: number[];
  private readonly fired = new Set<number>();

  constructor(milestones = [10, 25, 50, 75, 90, 100]) {
    this.milestones = [...new Set(milestones.filter((m) => Number.isFinite(m) && m > 0 && m <= 100))].sort(
      (a, b) => a - b
    );
  }

  reset() {
    this.fired.clear();
  }

  evaluate(completionPercentage: number, isLive = false): number[] {
    if (isLive || !Number.isFinite(completionPercentage) || completionPercentage <= 0) return [];
    const triggered: number[] = [];
    for (const m of this.milestones) {
      if (!this.fired.has(m) && completionPercentage >= m) {
        this.fired.add(m);
        triggered.push(m);
      }
    }
    return triggered;
  }
}
