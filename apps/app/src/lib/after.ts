/**
 * What to open once a person decided about the open item (CR-237): the one
 * after it, or from the last the first; none when it was the only one. An
 * item that has already left the list is followed by the first.
 */
export function after<Item>(
  items: readonly Item[],
  isOpen: (item: Item) => boolean,
  waits: (item: Item) => boolean = () => true,
): Item | undefined {
  const at = items.findIndex(isOpen);
  const turned = [...items.slice(at + 1), ...items.slice(0, Math.max(at, 0))];
  return turned.find(waits);
}
