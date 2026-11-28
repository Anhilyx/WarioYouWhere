const controls = 'button, a[href], [role="button"], summary';

export function installTooltips(root = document.body) {
  const bubble = document.createElement('div');
  bubble.id = 'control-tooltip'; bubble.className = 'control-tooltip';
  bubble.setAttribute('role', 'tooltip'); bubble.hidden = true;
  document.body.append(bubble);
  let active;
  const label = element => element.dataset.tooltipOriginal || element.getAttribute('aria-label') || (element.matches('summary') ? 'Show or hide route details' : element.textContent.trim().replace(/\s+/g, ' '));
  const update = () => {
    for (const element of root.querySelectorAll(controls)) {
      if (element.title) { element.dataset.tooltipOriginal = element.title; element.removeAttribute('title'); }
      const text = label(element);
      if (text && element.dataset.tooltip !== text) element.dataset.tooltip = text;
    }
  };
  const hide = () => {
    if (active) {
      const ids = (active.getAttribute('aria-describedby') || '').split(' ').filter(id => id && id !== bubble.id);
      if (ids.length) active.setAttribute('aria-describedby', ids.join(' ')); else active.removeAttribute('aria-describedby');
    }
    active = null; bubble.hidden = true;
  };
  const show = event => {
    const element = event.target.closest?.(controls);
    const isMapControl = element?.closest('.leaflet-control, .leaflet-popup');
    if (element?.closest('.map-cluster') || (element?.closest('.map-canvas') && !isMapControl)) {
      hide();
      return;
    }
    if (!element || !root.contains(element)) return;
    const text = label(element);
    if (!text) return;
    hide(); active = element;
    bubble.textContent = text; bubble.hidden = false;
    const ids = new Set((element.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
    ids.add(bubble.id); element.setAttribute('aria-describedby', [...ids].join(' '));
    const rect = element.getBoundingClientRect(), bounds = bubble.getBoundingClientRect();
    bubble.style.left = `${Math.max(8, Math.min(window.innerWidth - bounds.width - 8, rect.left + (rect.width - bounds.width) / 2))}px`;
    bubble.style.top = `${rect.bottom + bounds.height + 12 < window.innerHeight ? rect.bottom + 8 : Math.max(8, rect.top - bounds.height - 8)}px`;
  };
  const leave = event => { if (active && !active.contains(event.relatedTarget)) hide(); };
  const observer = new MutationObserver(update);
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  root.addEventListener('pointerover', show); root.addEventListener('pointerout', leave);
  root.addEventListener('focusin', show); root.addEventListener('focusout', hide);
  root.addEventListener('click', hide); window.addEventListener('scroll', hide, true);
  update();
  return () => {
    observer.disconnect(); hide(); bubble.remove();
    root.removeEventListener('pointerover', show); root.removeEventListener('pointerout', leave);
    root.removeEventListener('focusin', show); root.removeEventListener('focusout', hide);
    root.removeEventListener('click', hide); window.removeEventListener('scroll', hide, true);
  };
}
