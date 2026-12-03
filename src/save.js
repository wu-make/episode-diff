// Same-origin tabs can share a destination. Reserve the next unused name
// while writing so two exports from this workbench cannot replace each other.
export async function saveInDirectory(directory, { name, blob }) {
  async function write() {
    const dot = name.lastIndexOf(".");
    let next = name;
    for (let index = 2; ; index++) {
      try {
        await directory.getFileHandle(next);
      } catch (error) {
        if (error.name === "NotFoundError") break;
        if (error.name !== "TypeMismatchError") throw error;
      }
      next = name.slice(0, dot) + " (" + index + ")" + name.slice(dot);
    }
    const file = await directory.getFileHandle(next, { create: true });
    let stream;
    try {
      stream = await file.createWritable();
      await stream.write(blob);
      await stream.close();
    } catch (error) {
      if (stream) await stream.abort().catch(() => {});
      // Only clean up the newly created, still-empty entry.
      try {
        const current = await directory.getFileHandle(next);
        if (
          (await current.isSameEntry(file)) &&
          (await current.getFile()).size === 0
        )
          await directory.removeEntry(next);
      } catch {
        /* The volume or its permission may already be gone. */
      }
      throw error;
    }
    return next;
  }
  return navigator.locks
    ? navigator.locks.request("episode-diff-save-" + name, write)
    : write();
}
