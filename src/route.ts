// The hash is the source of truth for page navigation.
import { computed, ref } from 'vue';

export const hash = ref(location.hash);
function parameter(prefix: string) {
  const match = new RegExp(`^#/${prefix}/([^/]+)$`).exec(hash.value);
  if (!match) return null;
  try { return decodeURIComponent(match[1]!); } catch { return null; }
}
export const route = computed(() => parameter('device'));
export const actionRoute = computed(() => {
  const match = /^#\/action\/([^/]+)\/([^/]+)$/.exec(hash.value);
  if (!match) return null;
  try { return { deviceId: decodeURIComponent(match[1]!), token: decodeURIComponent(match[2]!) }; } catch { return null; }
});
export const wizardRoute = computed(() => parameter('wizard'));
export const registryRoute = computed(() => parameter('registry'));
export const faqTopic = computed(() => parameter('faq'));
export const page = computed<'device' | 'registry' | 'activity' | 'settings' | 'faq' | 'unknown'>(() => {
  if (route.value || actionRoute.value || wizardRoute.value || hash.value === '' || hash.value === '#' || hash.value === '#/' || hash.value === '#/devices' || hash.value === '#/scan') return 'device';
  if (registryRoute.value || hash.value === '#/registry') return 'registry';
  if (hash.value === '#/activity') return 'activity';
  if (hash.value === '#/settings') return 'settings';
  if (faqTopic.value || hash.value === '#/faq') return 'faq';
  return 'unknown';
});
export const scanRoute = computed(() => hash.value === '#/scan');
function sync() { hash.value = location.hash; }
export function startRouting() { sync(); addEventListener('hashchange', sync); }
export function stopRouting() { removeEventListener('hashchange', sync); }
