export const OBJECT_COUNTS = [3, 4, 5, 6, 7, 8, 9, 9, 9] as const;
export const OBJECT_LAYOUT = 'moving-objects-v2';

export const objectCount = (level: number) => OBJECT_COUNTS[Math.max(0, Math.min(8, level - 1))];

export function objectArea(level: number, width: number, height: number) {
  const step = Math.min(5, Math.max(0, level - 2));
  return { width: width * (0.94 + 0.012 * step), height: height * (0.76 + 0.048 * step) };
}

/** Every shape moves within its own region, keeping hit targets separated. */
export function objectPositions(level: number, width: number, height: number, elapsedMs: number) {
  if (width <= 0 || height <= 0) return [];
  const count = objectCount(level);
  const columns = count <= 4 ? 2 : 3;
  const rows = Math.ceil(count / columns);
  const laneWidth = width / columns, laneHeight = height / rows;
  const size = Math.min(80, Math.min(laneWidth, laneHeight) * .72);
  return Array.from({ length: count }, (_, i) => {
    const angle = elapsedMs / (1150 + (i % 3) * 135) * (i % 2 ? -1 : 1) + i * 2.39996;
    return { id: i + 1, size,
      x: (i % columns + .5) * laneWidth - size / 2 + (laneWidth - size) * .45 * Math.cos(angle),
      y: (Math.floor(i / columns) + .5) * laneHeight - size / 2 + (laneHeight - size) * .45 * Math.sin(angle) };
  });
}

