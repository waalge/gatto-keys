export const maxTextBytes = 4096;
const encoder = new TextEncoder();
const writeBytes = 20;

export function encodeText(text) {
  if (text.length > maxTextBytes) throw new Error(`Use at most ${maxTextBytes} UTF-8 bytes.`);
  const bytes = encoder.encode(text);
  if (bytes.length > maxTextBytes) throw new Error(`Use at most ${maxTextBytes} UTF-8 bytes.`);

  const chunks = [];
  for (let start = 0; start < bytes.length;) {
    let end = Math.min(start + writeBytes, bytes.length);
    // Keep a multi-byte character together in one write.
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
    chunks.push(bytes.subarray(start, end));
    start = end;
  }
  return { chunks, byteLength: bytes.length };
}
