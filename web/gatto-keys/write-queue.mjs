// The limit includes the active write. Closing discards waiting taps; an
// already submitted GATT operation cannot be taken back.
export function createWriteQueue(write, onFailure, limit = 16) {
  const pending = [];
  let active = false;
  let closed = false;

  function close() {
    closed = true;
    pending.length = 0;
  }

  async function drain() {
    active = true;
    try {
      while (!closed && pending.length) await write(pending.shift());
    } catch (error) {
      if (!closed) {
        close();
        onFailure(error);
      }
    } finally {
      active = false;
    }
  }

  return {
    enqueue(bytes) {
      if (closed || pending.length + Number(active) >= limit) return false;
      pending.push(bytes);
      if (!active) void drain();
      return true;
    },
    close,
  };
}
