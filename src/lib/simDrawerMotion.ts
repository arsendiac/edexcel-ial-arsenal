// Shared physical snap math. Offsets are pixels down from the fully expanded stop.
export function slideOffset(from: number, delta: number, height: number): number {
  return Math.max(0, Math.min(height, from + delta));
}
export function slideStop(from: number, pos: number, compact: number, height: number,
  velocity: number, millisecondsSinceMove: number): 'compact' | 'expanded' | 'closed' {
  const v = millisecondsSinceMove < 70 ? Math.max(-1.5, Math.min(1.5, velocity)) : 0;
  const projected = pos + (Math.abs(pos - from) > 18 ? v * 100 : 0);
  if (projected > (compact + height) / 2) return 'closed';
  return projected > compact / 2 ? 'compact' : 'expanded';
}
