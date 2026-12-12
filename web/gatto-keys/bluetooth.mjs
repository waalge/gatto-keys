export function chooserOptions(service, showAll) {
  return showAll
    ? { acceptAllDevices: true, optionalServices: [service] }
    : { filters: [{ services: [service] }] };
}

export async function findWriter(server, profile) {
  let service;
  try {
    service = await server.getPrimaryService(profile.service);
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error;
    throw new Error('Configured service not found on this device. Check Settings.');
  }
  let characteristic;
  try {
    characteristic = await service.getCharacteristic(profile.characteristic);
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error;
    throw new Error('Configured characteristic not found. Check Settings.');
  }
  if (!characteristic.properties.write ||
      typeof characteristic.writeValueWithResponse !== 'function') {
    throw new Error('The characteristic must support write with response.');
  }
  return bytes => characteristic.writeValueWithResponse(bytes);
}
