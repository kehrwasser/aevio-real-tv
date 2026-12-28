export const CLIP_COLUMNS = 3;
export type Direction = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
export function moveClip(index: number, direction: Direction, count: number, columns = CLIP_COLUMNS): number {
  if (count === 0) return -1;
  const current = Math.max(0, Math.min(index, count - 1));
  switch (direction) {
    case 'ArrowUp': return current < columns ? -1 : current - columns;
    case 'ArrowDown': return (Math.floor(current / columns) + 1) * columns < count ? Math.min(current + columns, count - 1) : current;
    case 'ArrowLeft': return current % columns === 0 ? current : current - 1;
    case 'ArrowRight': return current % columns === columns - 1 ? current : Math.min(current + 1, count - 1);
  }
}
