// Third-party protocol examples, not device identification or a packet encoder.
const service = '53527aa4-29f7-ae11-4e74-997334782568';
const characteristics = {
  write: 'ee684b1a-1e9b-ed3e-ee55-f894667e92ac',
  watch: '654b749c-e37f-ae1f-ebab-40ca133e3690',
};

export function baseusHint(action, serviceUuid, characteristicUuid, descriptor = false) {
  if (descriptor || !Object.hasOwn(characteristics, action)) return false;
  return typeof serviceUuid === 'string' && typeof characteristicUuid === 'string'
    && serviceUuid.toLowerCase() === service
    && characteristicUuid.toLowerCase() === characteristics[action];
}
