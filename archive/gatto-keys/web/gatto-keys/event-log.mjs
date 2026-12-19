export const logLimit = 1000;

export function createEventLog(limit = logLimit, now = () => new Date()) {
  const entries = [];
  return {
    record(event, details = {}) {
      const entry = { timestamp: now().toISOString(), event, details };
      entries.push(entry);
      if (entries.length > limit) entries.shift();
      return entry;
    },
    toJSONL() {
      return entries.map(entry => `${JSON.stringify(entry)}\n`).join('');
    },
  };
}

export function formatClock(timestamp) {
  const date = new Date(timestamp);
  const clock = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map(part => String(part).padStart(2, '0')).join(':');
  return `${clock}.${String(date.getMilliseconds()).padStart(3, '0')}`;
}
