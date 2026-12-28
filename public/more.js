import { ARENAS } from './sim.js';
import { prefs, store, bitFor, drawPebble } from './extras.js';
const $ = id => document.getElementById(id);
const HATS = ['None', '👑', '🎩', '🧢', '🎓', '⛑️', '🎀', '🌸', '⭐', '🔥', '🍀', '🐸', '👻', '🦄', '🍩', '🐱', '🐶', '🦊', '🐼', '🐵', '🐧', '🍓', '🍕', '🎈', '💎', '🌙', '🌈'];
const TRAILS = { None: '', Gold: '#ffd93d', Rose: '#ff5d73', Ice: '#7ee8fa', Violet: '#b388ff', Ghost: '#ffffff', Rainbow: '', Lime: '#a3e635', Orange: '#fb923c', Pink: '#f9a8d4', Sky: '#38bdf8', Red: '#ef4444', Mint: '#6ee7b7' };
const EMOTES = ['👋', '😂', '😎', '😡', '😭', '👍', '💀', '❤️', '🤡', '🥶'];
const THEMES = { Lagoon: '#1f6f78', Night: '#1b1b2f', Grape: '#5b2a86', Forest: '#14532d', Ember: '#7c2d12', Space: '#020617', Berry: '#831843', Slate: '#334155', Sunset: '#9d3c72', Ocean: '#0c4a6e', Cocoa: '#3f2a1d', Neon: '#2e1065', Moss: '#365314', Void: '#000000' };
const MODES = ['Classic', 'Moon', 'Ice', 'Bouncy', 'One life', 'Marathon'];
for (const [id, names] of [['hat', HATS], ['trail', Object.keys(TRAILS)], ['theme', Object.keys(THEMES)], ['rule', MODES]]) $(id).append(...names.map((n, i) => new Option(n, i)));
$('pick').append(new Option('Rotate all', -1), ...ARENAS.map((_, i) => new Option(`Map ${i+1}`, i)));
const paint = () => { $('c').style.background = Object.values(THEMES)[+$('theme').value]; };
for (const id of ['hat', 'trail', 'theme', 'vol', 'shake', 'fx', 'names']) {
  const el = $(id), key = el.type === 'checkbox' ? 'checked' : 'value';
  if (prefs[id] !== undefined) el[key] = prefs[id];
  el.onchange = () => { prefs[id] = el[key]; store(); paint(); el.blur(); };
}
paint();
export const looks = () => ({ hat: +$('hat').value, trail: +$('trail').value, rule: +$('rule').value, pick: +$('pick').value });
const paths = new Map(), had = new Map(), bits = [];
let shake = 0;
export function trail(g, id, x, y, kind) {
  const p = paths.get(id) || []; paths.set(id, p);
  p.push([x, y]); if (p.length > 14) p.shift();
  if (!kind) return;
  p.forEach(([a, b], i) => { g.fillStyle = kind === 6 ? `hsl(${i*26},90%,60%)` : Object.values(TRAILS)[kind]; g.globalAlpha = i/30; g.beginPath(); g.arc(a, b, 4+i/2, 0, 7); g.fill(); });
  g.globalAlpha = 1;
}
export function dress(g, x, y, hat, emote) {
  g.fillStyle = '#fff'; g.font = '20px sans-serif';
  if (hat) g.fillText(HATS[hat], x, y - 8);
  g.font = '30px sans-serif';
  if (emote >= 0) g.fillText(EMOTES[emote], x + 30, y - 36);
  g.font = '14px Fredoka, sans-serif';
}
export function track(id, lives, at, color) {
  if (at && had.get(id) > lives) {
    if ($('fx').checked) for (let i = 0; i < 24; i++) bits.push([at.x, at.y, Math.random()*10-5, Math.random()*10-7, 40, color]);
    if ($('shake').checked) shake = 14;
  }
  had.set(id, lives);
}
export function tick(g) {
  shake *= .85;
  $('c').style.transform = shake > .5 ? `translate(${(Math.random()-.5)*shake}px,${(Math.random()-.5)*shake}px)` : '';
  for (let i = bits.length; i--;) {
    const b = bits[i]; b[0] += b[2]; b[1] += b[3] += .3;
    if (--b[4] < 0) bits.splice(i, 1); else { g.fillStyle = b[5]; g.fillRect(b[0], b[1], 4, 4); }
  }
}
const tabs = document.querySelectorAll('[data-tab]');
const open = name => { if (name === 'controls') $('menu').append($('controls')); tabs.forEach(b => { b.classList.toggle('on', b.dataset.tab === name); $(b.dataset.tab).hidden = b.dataset.tab !== name; }); };
tabs.forEach(b => b.onclick = () => open(b.dataset.tab));
$('gear').onclick = () => {
  const panel = $('controls'), away = panel.parentNode !== $('game');
  (away ? $('game') : $('menu')).append(panel); panel.hidden = !away;
};
$('leave').addEventListener('click', () => { $('menu').append($('controls')); open('play'); });
$('full').onclick = () => $('c').requestFullscreen?.();
$('random').onclick = () => {
  const n = max => Math.random()*max | 0;
  prefs.skin = Array.from({ length: 4 }, () => [n(3), n(16)-8, n(16)-8, 6+n(12), '#' + n(0xffffff).toString(16).padStart(6, '0')]);
  store();
};
export function init(send, press) {
  addEventListener('keydown', e => {
    const n = (+e.code.slice(5) + 9) % 10;
    if (e.code.startsWith('Digit') && !e.repeat && !bitFor(e.code) && !$('game').hidden && !document.activeElement.matches('input,select')) send({ t: 'emote', n });
  });
  for (const b of $('touch').children) {
    b.onpointerdown = () => press(+b.dataset.k, true);
    b.onpointerup = b.onpointerleave = b.onpointercancel = () => press(+b.dataset.k, false);
  }
  let prev = 0;
  setInterval(() => {
    const p = navigator.getGamepads?.()[0];
    if (!p || $('game').hidden) return;
    const on = i => p.buttons[i]?.pressed;
    const now = (p.axes[0] < -.4 || on(14) ? 1 : 0) | (p.axes[0] > .4 || on(15) ? 2 : 0) | (on(0) ? 4 : 0) | (on(2) ? 8 : 0) | (on(1) ? 16 : 0);
    for (const k of [1, 2, 4, 8, 16]) if ((now ^ prev) & k) press(k, !!(now & k));
    prev = now;
  }, 16);
}
export function shadow(g, plats, x, y) {
  const under = plats.filter(([px, py, w, , kill]) => !kill && x > px && x < px + w && py > y).sort((a, b) => a[1] - b[1])[0];
  if (under) { g.fillStyle = '#0006'; g.beginPath(); g.ellipse(x, under[1] + 2, 14, 3, 0, 0, 7); g.fill(); }
}
// menu preview: your pebble hopping on a ledge
const hero = $('hero').getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
(function idle(now = 0) {
  requestAnimationFrame(idle);
  if ($('menu').hidden) return;
  const x = calm ? 160 : 160 + Math.sin(now/900)*60, y = calm ? 80 : 80 - Math.abs(Math.sin(now/380))*34;
  hero.clearRect(0, 0, 320, 120); hero.textAlign = 'center';
  hero.fillStyle = '#4de1c1'; hero.fillRect(60, 96, 200, 16);
  trail(hero, 'hero', x, y, +$('trail').value); drawPebble(hero, x, y, $('color').value, prefs.skin); dress(hero, x, y, +$('hat').value, -1);
})();
