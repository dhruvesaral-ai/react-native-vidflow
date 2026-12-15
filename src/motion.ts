const clock = (globalThis as {performance?: {now: () => number}}).performance;
export const motionNow = () => clock?.now() ?? Date.now();

// All times here are media seconds except for the native sampling interval.
export function timelineMotion(position: number, duration: number, speed: number, intervalMs: number) {
  const from = duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0;
  if (!(speed > 0 && duration > 0)) return {from, to: from, ms: 0};
  const horizon = Math.max(250, Math.min(10000, intervalMs)) + 350;
  const ms = Math.min(horizon, (1 - from) * duration * 1000 / speed);
  return {from, to: Math.min(1, from + ms * speed / (1000 * duration)), ms};
}

export function verticalLevel(initial: number, dy: number, height: number) {
  // Subtract the activation threshold so crossing it never jumps the level.
  const travel = Math.sign(dy) * Math.max(0, Math.abs(dy) - 8);
  return Math.min(1, Math.max(0, initial + travel / Math.max(1, height * 0.72)));
}
