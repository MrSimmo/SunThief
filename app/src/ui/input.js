// Keys and swipes become five actions: left, right, up, down, burst.
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down', ShiftLeft: 'burst', ShiftRight: 'burst', KeyE: 'burst', Enter: 'burst' };

export function listen(surface, act, isLive) {
  const fingers = new Map(); let lastTap = 0;
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !isLive()) return;
    const a = KEYS[e.code]; if (!a) return; e.preventDefault(); act(a);
  });
  surface.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, used: false, t: performance.now() }); });
  // Act as soon as the swipe is clear, not when the finger lifts: it feels about 100 ms quicker.
  addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId); if (!f || !isLive()) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y, need = Math.max(18, Math.min(innerWidth, innerHeight) * 0.045);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < need) return;
    const a = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
    // One finger can chain moves without lifting, but only by changing direction or resting first.
    if (!f.used || f.last !== a || performance.now() - f.t > 340) { act(a); f.used = true; f.last = a; f.t = performance.now(); }
    f.x = e.clientX; f.y = e.clientY;
  }, { passive: true });
  const up = (e) => {
    const f = fingers.get(e.pointerId); fingers.delete(e.pointerId); if (!f || f.used || e.type === 'pointercancel' || !isLive()) return;
    const now = performance.now(); if (now - lastTap < 320) { act('burst'); lastTap = 0; } else lastTap = now;
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  surface.addEventListener('contextmenu', (e) => e.preventDefault());
}
export const touchFirst = () => matchMedia('(pointer: coarse)').matches;
