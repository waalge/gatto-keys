import baseus from '../registry/custom/baseus-desktop.v1.json' with { type: 'json' };

/** Built-in custom sources are separate from Bluetooth SIG assigned numbers. */
export const customRegistrySources = [baseus];

function modelSuggestions(matches) {
  return customRegistrySources.flatMap(source => source.models
    .filter(matches)
    .map(model => ({
      id: model.id,
      name: model.name,
      source: `${source.source.name} (${source.source.revision})`,
      sourceUrl: source.source.url,
      services: [...model.serviceUuids],
    })));
}

/** Exact model-name aliases are suggestions only, never evidence of compatibility. */
export function suggestionsForName(name) {
  if (typeof name !== 'string') return [];
  const normalized = name.trim().toLowerCase();
  if (!normalized) return [];
  return modelSuggestions(model => model.nameAliases.some(alias => alias.toLowerCase() === normalized));
}

/** Suggest every associated model for any observed service; this does not identify a device. */
export function suggestionsForServices(serviceUuids) {
  if (!Array.isArray(serviceUuids)) return [];
  const services = new Set(serviceUuids.map(normalizeUuid).filter(Boolean));
  if (!services.size) return [];
  return modelSuggestions(model => model.serviceUuids.some(uuid => services.has(normalizeUuid(uuid))));
}

const fullUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function normalizeUuid(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.toLowerCase();
  return fullUuid.test(normalized) ? normalized : null;
}

/** Match a full UUID and kind; characteristic matches also require the parent service UUID. */
export function matchCustomRegistry(kind, uuid, serviceUuid) {
  const key = normalizeUuid(uuid);
  if (!key || (kind !== 'service' && kind !== 'characteristic')) return [];
  const parent = normalizeUuid(serviceUuid);
  if (kind === 'characteristic' && !parent) return [];
  return customRegistrySources.flatMap(source => source.entries
    .filter(entry => entry.kind === kind && entry.uuid === key &&
      (kind !== 'characteristic' || entry.serviceUuid === parent))
    .map(entry => ({ source, entry })));
}
