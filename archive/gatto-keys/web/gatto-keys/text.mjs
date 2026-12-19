export const maxTextBytes = 4096;
export const maxWriteBytes = 20;
const encoder = new TextEncoder();
const hexAlphabet = '0123456789ABCDEF';
const base64Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const base32Alphabets = {
  standard: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
  hex: '0123456789ABCDEFGHIJKLMNOPQRSTUV',
  crockford: '0123456789ABCDEFGHJKMNPQRSTVWXYZ',
};

function asciiUpper(text) {
  return text.replace(/[a-z]/g, char => char.toUpperCase());
}

function decode(text, alphabet, bits, blockSize, name) {
  const digits = text.replace(/=+$/, '');
  const padding = text.length - digits.length;
  if (padding && (!blockSize || !digits.length || padding !== (blockSize - digits.length % blockSize) % blockSize)) {
    throw new Error(`Invalid ${name} padding.`);
  }
  const bitLength = digits.length * bits;
  const byteLength = Math.floor(bitLength / 8);
  if (bitLength % 8 >= bits) throw new Error(`Incomplete ${name} input.`);
  if (byteLength > maxTextBytes) throw new Error(`Use at most ${maxTextBytes} decoded bytes.`);

  const bytes = new Uint8Array(byteLength);
  let pending = 0, available = 0, offset = 0;
  for (const char of digits) {
    const value = alphabet.indexOf(char);
    if (value < 0) throw new Error(`Invalid character in ${name} input.`);
    pending = (pending << bits) | value;
    available += bits;
    if (available >= 8) {
      available -= 8;
      bytes[offset++] = pending >> available;
      pending &= (1 << available) - 1;
    }
  }
  if (pending) throw new Error(`Invalid trailing bits in ${name} input.`);
  return bytes;
}

function decodeInput(text, encoding, variant) {
  const input = text.replace(/\s/g, '');
  if (encoding === 'b16') return decode(asciiUpper(input), hexAlphabet, 4, 0, 'Base16');
  if (encoding === 'b32') {
    if (!Object.hasOwn(base32Alphabets, variant)) throw new Error('Unknown Base32 variant.');
    const crockford = variant === 'crockford';
    const upper = asciiUpper(input);
    const digits = crockford ? upper.replaceAll('-', '').replaceAll('O', '0').replace(/[IL]/g, '1') : upper;
    return decode(digits, base32Alphabets[variant], 5, crockford ? 0 : 8, 'Base32');
  }
  if (encoding === 'b64') {
    if (/[+/]/.test(input) && /[-_]/.test(input)) {
      throw new Error('Use one Base64 alphabet: standard (+/) or URL-safe (-_).');
    }
    return decode(input.replaceAll('-', '+').replaceAll('_', '/'), base64Alphabet, 6, 4, 'Base64');
  }
  throw new Error('Unknown input encoding.');
}

export function prepareText(text, encoding = 'text', variant = 'standard') {
  const utf8 = encoding === 'text';
  if (utf8 && text.length > maxTextBytes) throw new Error(`Use at most ${maxTextBytes} UTF-8 bytes.`);
  const bytes = utf8 ? encoder.encode(text) : decodeInput(text, encoding, variant);
  if (utf8 && bytes.length > maxTextBytes) throw new Error(`Use at most ${maxTextBytes} UTF-8 bytes.`);

  const chunks = [];
  for (let start = 0; start < bytes.length;) {
    let end = Math.min(start + maxWriteBytes, bytes.length);
    // Keep a multi-byte character together in one write.
    while (utf8 && end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
    chunks.push(bytes.subarray(start, end));
    start = end;
  }
  return { chunks, byteLength: bytes.length };
}
