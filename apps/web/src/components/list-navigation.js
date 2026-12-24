/**
 * The option after an arrow key: `step` 1 (down) or -1 (up), wrapping around.
 * From no option (-1), down goes to the first and up to the last.
 */
export function nextActiveIndex(current, step, count) {
  if (count === 0) return -1;
  if (current < 0 || current >= count) return step > 0 ? 0 : count - 1;
  return (current + step + count) % count;
}
