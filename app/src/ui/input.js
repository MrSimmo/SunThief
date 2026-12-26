// Keys and swipes become five actions: left, right, up, down, burst.
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down', ShiftLeft: 'burst', ShiftRight: 'burst', KeyE: 'burst', Enter: 'burst' };
const REST = 220; // ms a finger must stop before the same direction counts as a new swipe

export function listen(surfaces, act, isLive) {
  const fingers = new Map(); let lastTap = 0, notClick = -1e9;
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !isLive()) return;
    const a = KEYS[e.code]; if (!a) return;
    e.preventDefault(); if (!e.repeat) act(a); // a held key must not press a focused button either
  });
  for (const s of surfaces) {
    s.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return; const now = e.timeStamp;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, moved: now, last: null, used: false, button: !!e.target.closest?.('button') });
    });
    s.addEventListener('contextmenu', (e) => e.preventDefault());
    // A swipe may start on a button, where a thumb rests. Then it is a swipe, not a press.
    s.addEventListener('click', (e) => { if (performance.now() - notClick < 60 && e.detail) { e.preventDefault(); e.stopPropagation(); } e.target.closest?.('button')?.blur(); }, { capture: true });
  }
  // Act as soon as the swipe is clear, not when the finger lifts: it feels about 100 ms quicker.
  addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId); if (!f || !isLive()) return;
    // Event time, not the time this runs: a dropped frame mid-swipe must not look like a pause.
    if (Math.hypot(e.clientX - f.px, e.clientY - f.py) < 3) return; // a resting finger trembles
    const now = e.timeStamp; if (now - f.moved > REST) { f.last = null; f.x = f.px; f.y = f.py; }
    f.moved = now; f.px = e.clientX; f.py = e.clientY;
    const dx = e.clientX - f.x, dy = e.clientY - f.y, need = Math.max(18, Math.min(innerWidth, innerHeight) * 0.045);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < need) return;
    const a = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
    if (f.last !== a) act(a); // one long swipe is one move; turning a corner or stopping first makes another
    f.last = a; f.used = true; f.x = e.clientX; f.y = e.clientY;
  }, { passive: true });
  const up = (e) => {
    const f = fingers.get(e.pointerId); fingers.delete(e.pointerId); if (f?.used && f.button) notClick = performance.now(); if (!f || f.used || f.button || e.type === 'pointercancel' || !isLive()) return;
    const now = performance.now(); if (now - lastTap < 320) { act('burst'); lastTap = 0; } else lastTap = now;
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
export const touchFirst = () => matchMedia('(pointer: coarse)').matches;
