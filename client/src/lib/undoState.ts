export function restoreAtIndex<T, K>(
  items: T[],
  item: T,
  index: number,
  getKey: (value: T) => K
): T[] {
  const key = getKey(item);
  if (items.some((current) => getKey(current) === key)) return items;

  const next = [...items];
  next.splice(Math.max(0, Math.min(index, next.length)), 0, item);
  return next;
}
