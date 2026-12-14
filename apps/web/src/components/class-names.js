/** Joins the truthy class names: `classNames('a', cond && 'b')`. */
export function classNames(...names) {
  return names.filter(Boolean).join(' ');
}
