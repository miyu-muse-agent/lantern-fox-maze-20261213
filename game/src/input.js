// input.js — keyboard and mouse, translated into simple game intents.

const KEY_DIRS = {
  ArrowUp: 'north', KeyW: 'north',
  ArrowRight: 'east', KeyD: 'east',
  ArrowDown: 'south', KeyS: 'south',
  ArrowLeft: 'west', KeyA: 'west',
};

/**
 * Wire up input. Callbacks:
 *   onDirection(name|null) — held direction changed
 *   onAction(name)         — 'pause' | 'restart' | 'mute' | 'confirm'
 *   onClick(x, y)          — canvas click in game coordinates (1280x800)
 */
export function attachInput(canvas, { onDirection, onAction, onClick }) {
  const held = [];
  const current = () => (held.length ? held[held.length - 1] : null);

  window.addEventListener('keydown', (event) => {
    const dir = KEY_DIRS[event.code];
    if (dir) {
      event.preventDefault();
      if (!held.includes(dir)) held.push(dir);
      onDirection(current());
      return;
    }
    if (event.code === 'KeyP' || event.code === 'Escape') onAction('pause');
    else if (event.code === 'KeyR') onAction('restart');
    else if (event.code === 'KeyM') onAction('mute');
    else if (event.code === 'Enter' || event.code === 'Space') {
      event.preventDefault();
      onAction('confirm');
    }
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_DIRS[event.code];
    if (!dir) return;
    const i = held.indexOf(dir);
    if (i >= 0) held.splice(i, 1);
    onDirection(current());
  });

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    onClick(x, y);
  });
}
