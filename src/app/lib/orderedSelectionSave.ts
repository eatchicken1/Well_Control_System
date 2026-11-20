/** Serialize whole-list writes so a slower earlier request cannot undo a later choice. */
export function createOrderedSelectionSave(save: (selection: string[]) => Promise<unknown>, onError: (error: unknown) => void) {
  let pending: Promise<void> = Promise.resolve();
  return (selection: string[]) => {
    const snapshot = [...selection];
    pending = pending.then(async () => { await save(snapshot); }).catch((error) => { onError(error); });
    return pending;
  };
}
