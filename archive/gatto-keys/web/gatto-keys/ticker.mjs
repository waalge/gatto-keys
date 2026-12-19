const stateLabels = {
  pending: 'Waiting for Bluetooth confirmation',
  unsent: 'Not sent',
  unconfirmed: 'Send not confirmed',
  sent: 'Sent',
};

export function createTicker(viewport, track) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let motion;

  function dropOverflow() {
    const width = viewport.clientWidth;
    while (track.childElementCount > 1 && width && track.offsetWidth > width) {
      track.firstElementChild.remove();
    }
  }

  new ResizeObserver(dropOverflow).observe(viewport);

  return {
    append(tokens, state) {
      if (viewport.hidden) return;
      motion?.cancel();
      const oldWidth = track.offsetWidth;
      const items = document.createDocumentFragment();
      const entries = tokens.map(token => {
        const item = document.createElement('span');
        item.textContent = token;
        items.append(item);
        return item;
      });
      function setState(next) {
        for (const item of entries) {
          item.dataset.state = next;
          item.title = stateLabels[next];
        }
      }
      setState(state);
      track.append(items);
      const distance = Math.min(track.offsetWidth - oldWidth, viewport.clientWidth);
      while (track.childElementCount > 64) track.firstElementChild.remove();
      dropOverflow();
      if (distance > 0 && !reducedMotion.matches) {
        motion = track.animate([{ transform: `translateX(${distance}px)` }, { transform: 'translateX(0)' }], {
          duration: 140,
          easing: 'ease-out',
        });
      }
      return setState;
    },
    clear() {
      motion?.cancel();
      track.replaceChildren();
    },
  };
}
