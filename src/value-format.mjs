// Only treat the entire value as text when the registry describes one
// variable-length UTF-8 field, not a composite or fixed-width structure.
export function isUtf8Value(definition) {
  return definition?.structure?.length === 1 && definition.structure[0].type === 'utf8s' && definition.structure[0].size === 'variable';
}

export function decodeUtf8(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return null; }
}
