type Box = { left: number; top: number; width: number; height: number };

/** How far outside a card the pointer can be and still light up the card's nearest edge. */
const REACH = 220;

/** Where the hover glow sits on a card, in the card's own pixels. */
export function spotFor(r: Box, px: number, py: number) {
  const x = px - r.left, y = py - r.top;
  const near = x > -REACH && y > -REACH && x < r.width + REACH && y < r.height + REACH;
  return { x, y, near };
}

const SEL = '.card, .row';

function paint(el: HTMLElement, px: number, py: number) {
  const s = spotFor(el.getBoundingClientRect(), px, py);
  if (!s.near) return el.style.removeProperty('--spot');
  el.style.setProperty('--mx', `${s.x}px`);
  el.style.setProperty('--my', `${s.y}px`);
  el.style.setProperty('--spot', '1');
}

/**
 * The blue glow that follows the pointer across cards (and lights the edges of
 * neighbouring cards). On a phone, a card glows where you touch it.
 */
export function installSpotlight() {
  let frame = 0;
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      document.querySelectorAll<HTMLElement>(SEL).forEach((el) => paint(el, e.clientX, e.clientY));
    });
  }, { passive: true });
  document.addEventListener('pointerleave', () => {
    document.querySelectorAll<HTMLElement>(SEL).forEach((el) => el.style.removeProperty('--spot'));
  });
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    const el = (e.target as Element | null)?.closest<HTMLElement>(SEL);
    if (!el) return;
    paint(el, e.clientX, e.clientY);
    el.classList.add('lit');
    const off = () => { setTimeout(() => el.classList.remove('lit'), 350); removeEventListener('pointerup', off); removeEventListener('pointercancel', off); };
    addEventListener('pointerup', off);
    addEventListener('pointercancel', off);
  }, { passive: true });
}
