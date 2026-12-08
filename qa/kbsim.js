// A pretend on-screen keyboard that follows iPhone Safari's rules:
// - it opens only when a text box gets focus during a tap (or while it's already open,
//   when focus moves from one text box to another),
// - it closes when no enabled text box has focus,
// - while open, the visible area (visualViewport) is the top `frac` of the screen.
// window.__kb records what happened; __kb.refused lists focus() calls that would NOT
// have opened a real iPhone keyboard.
module.exports = `(() => {
  const S = window.__kb = { frac: 0.55, open: false, refused: [], opened: [], log: [] };
  let kb = 0;
  // portrait: the keyboard covers (1 - frac) of the visible height; on its side, 55% of it
  S.height = () => Math.round(innerWidth > innerHeight ? innerHeight * 0.55 : innerHeight * (1 - S.frac));
  const fake = new EventTarget();
  Object.defineProperties(fake, {
    width: { get: () => innerWidth }, height: { get: () => innerHeight - kb },
    offsetTop: { get: () => S.offsetTop || 0 }, offsetLeft: { get: () => 0 },
    pageTop: { get: () => scrollY + (S.offsetTop || 0) }, pageLeft: { get: () => scrollX }, scale: { get: () => 1 },
  });
  Object.defineProperty(window, 'visualViewport', { get: () => fake, configurable: true });
  let gesture = false;
  for (const t of ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'keydown']) {
    window.addEventListener(t, () => { gesture = true; setTimeout(() => { gesture = false; }, 0); }, true);
  }
  const typing = (el) => el && el.tagName === 'INPUT' && el.type === 'text' && !el.disabled;
  S.set = (open) => {
    if (open === S.open) return;
    S.open = open;
    kb = open ? S.height() : 0;
    S.log.push((open ? 'open ' : 'close ') + Math.round(performance.now()));
    fake.dispatchEvent(new Event('resize'));
  };
  document.addEventListener('focusin', (e) => {
    if (!typing(e.target)) return;
    if (gesture || S.open) { if (!S.open) S.opened.push(e.target.id || e.target.className); S.set(true); }
    else S.refused.push(e.target.id);
  }, true);
  // tapping a text box that already has focus (with no keyboard) brings the keyboard up
  document.addEventListener('click', (e) => { if (typing(e.target) && document.activeElement === e.target && !S.open) { S.opened.push(e.target.id + ' (tapped)'); S.set(true); } }, true);
  // like iPhone, the keyboard takes a moment to slide away: the visible area grows back 250 ms later
  let closing = null;
  setInterval(() => {
    if (S.open && !typing(document.activeElement)) { if (!closing) closing = setTimeout(() => { closing = null; if (!typing(document.activeElement)) S.set(false); }, 250); }
  }, 40);
  window.addEventListener('resize', () => { if (S.open) { kb = S.height(); fake.dispatchEvent(new Event('resize')); } });
})();`;
