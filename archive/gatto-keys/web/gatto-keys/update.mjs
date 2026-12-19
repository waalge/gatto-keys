export async function checkForUpdate(registration) {
  if (registration.waiting) return true;

  const replacing = Boolean(registration.active);
  await registration.update();
  if (registration.waiting) return true;

  const installing = registration.installing;
  if (!installing) return false;

  await new Promise((resolve, reject) => {
    function onStateChange() {
      if (installing.state === 'parsed' || installing.state === 'installing') return;
      installing.removeEventListener('statechange', onStateChange);
      if (installing.state === 'redundant') reject(new Error('Service worker installation failed.'));
      else resolve();
    }
    installing.addEventListener('statechange', onStateChange);
    onStateChange();
  });
  return replacing;
}
