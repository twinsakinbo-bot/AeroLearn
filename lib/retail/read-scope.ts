/** In-flight private reads belong to one identity and one latest request.
 * Token refresh for the same identity must not reset an active practice UI.
 */
export function identityReadScope() {
  let generation = 0;
  let identity: string | null = null;
  return {
    begin(next: string | null) {
      const changed = next !== identity;
      identity = next;
      const ticket = ++generation;
      return { changed, current: () => generation === ticket };
    },
    cancel() {
      generation++;
    },
  };
}
