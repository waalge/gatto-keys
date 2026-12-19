// The limit counts jobs, including the active one. A batch is one job so
// key taps never interrupt its chunks. An in-flight write cannot be undone.
export function createWriteQueue(write, onFailure, limit = 16) {
  const pending = [];
  let active;
  let closed = false;

  function close(reason = 'disconnect') {
    if (closed) return;
    closed = true;
    active?.onDiscard?.(reason, active.acknowledged);
    for (const job of pending.splice(0)) job.onDiscard?.(reason, 0);
  }

  async function drain() {
    try {
      while (!closed && pending.length) {
        active = pending.shift();
        for (const bytes of active.chunks) {
          await write(bytes, active.tag, active.acknowledged + 1);
          if (closed) return;
          active.acknowledged++;
        }
        active.onComplete?.();
        active = undefined;
      }
    } catch (error) {
      if (!closed) {
        close('write-failure');
        onFailure(error);
      }
    } finally {
      active = undefined;
    }
  }

  function enqueueBatch(chunks, options = {}) {
    if (!chunks.length || closed || pending.length + Number(Boolean(active)) >= limit) return false;
    pending.push({ ...options, chunks, acknowledged: 0 });
    if (!active) void drain();
    return true;
  }

  return {
    enqueue: (bytes, options) => enqueueBatch([bytes], options),
    enqueueBatch,
    close,
  };
}
