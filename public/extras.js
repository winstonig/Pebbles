const $ = id => document.getElementById(id);
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
export const prefs = { keys: {}, skin: [], ...read('prefs') };
const DEF = { 1: ['ArrowLeft','KeyA'], 2: ['ArrowRight','KeyD'], 4: ['ArrowUp','KeyW'], 8: ['KeyX','Space'], 16: ['ArrowDown','KeyS'], 32: ['KeyZ','ShiftLeft'] };
const NAMES = { 1: 'Left', 2: 'Right', 4: 'Up', 8: 'Heavy', 16: 'Down', 32: 'Special' };
const codes = b => prefs.keys[b] ? [prefs.keys[b]] : DEF[b];
export const bitFor = code => +Object.keys(DEF).find(b => codes(b).includes(code)) || 0;

const SHAPES = ['Dot', 'Square', 'Triangle', 'Ring', 'Star', 'Stripe'];
export function drawPebble(g, x, y, color, layers = [], k = 1) {
  g.save(); g.translate(x, y); g.scale(k, k);
  g.beginPath(); g.arc(0, 0, 16, 0, 7); g.fillStyle = color; g.fill(); g.clip();
  for (const [shape, dx, dy, s, c, angle = 0] of layers) {
    g.save(); g.translate(dx, dy); g.rotate(angle*Math.PI/180); g.fillStyle = g.strokeStyle = c; g.beginPath();
    if (shape === 0 || shape === 3) g.arc(0, 0, s/2, 0, 7);
    else if (shape === 1) g.rect(-s/2, -s/2, s, s);
    else if (shape === 2) { g.moveTo(0, -s/2); g.lineTo(s/2, s/2); g.lineTo(-s/2, s/2); }
    else if (shape === 4) for (let i = 0; i < 10; i++) { const d = i % 2 ? s/4 : s/2, t = i*Math.PI/5; g.lineTo(d*Math.sin(t), -d*Math.cos(t)); }
    else g.rect(-s, -s/8, s*2, s/4);
    if (shape === 3) { g.lineWidth = s/6; g.stroke(); } else g.fill();
    g.restore();
  }
  g.restore();
}

let send = () => {};
let sel = -1;
const CTRL = ['shape', 'lx', 'ly', 'size', 'paint', 'angle'];
const pick = () => CTRL.map(id => id === 'paint' ? $(id).value : +$(id).value);
function choose(i) { sel = i; $('angle').value = 0; prefs.skin[i].forEach((v, n) => $(CTRL[n]).value = v); }
function swap(i, j) { const a = prefs.skin; if (a[j]) { [a[i], a[j]] = [a[j], a[i]]; choose(j); } }
function list() {
  $('layers').replaceChildren(...prefs.skin.map((l, i) => {
    const row = Object.assign(document.createElement('div'), { className: i === sel ? 'layer on' : 'layer' });
    for (const [textContent, title, run] of [[`${i+1}. ${SHAPES[l[0]]}`, 'Edit layer', () => choose(i)], ['▲', 'Move up', () => swap(i, i+1)], ['▼', 'Move down', () => swap(i, i-1)], ['✕', 'Delete layer', () => { prefs.skin.splice(i, 1); sel = -1; }]])
      row.append(Object.assign(document.createElement('button'), { textContent, title, onclick: () => { run(); title === 'Edit layer' ? render() : store(); } }));
    return row;
  }).reverse());
}
function render() {
  const g = $('skin').getContext('2d');
  g.clearRect(0, 0, 160, 160);
  drawPebble(g, 80, 80, $('color').value, prefs.skin, 4);
  list();
  const keys = b => codes(b).map(c => c.replace(/Key|Arrow/, '')).join(' or ');
  for (const b of document.querySelectorAll('[data-bit]')) b.textContent = `${NAMES[b.dataset.bit]}: ${keys(b.dataset.bit)}`;
  for (const k of document.querySelectorAll('[data-key]')) k.textContent = keys(k.dataset.key);
}
export function store() { write('prefs', prefs); send({ t: 'prefs', prefs }); render(); }
$('skin').onclick = e => {
  if (prefs.skin.length >= 16) return;
  const r = $('skin').getBoundingClientRect(), at = v => Math.round((v*160/r.width - 80)/4);
  $('lx').value = at(e.clientX-r.left); $('ly').value = at(e.clientY-r.top);
  sel = prefs.skin.push(pick()) - 1;
  store();
};
$('bare').onclick = () => { prefs.skin = []; sel = -1; store(); };
for (const id of CTRL) {
  $(id).oninput = () => { if (prefs.skin[sel]) { prefs.skin[sel] = pick(); render(); } };
  $(id).onchange = () => { if (prefs.skin[sel]) store(); };
}
$('color').addEventListener('input', render);
let waiting;
for (const b of document.querySelectorAll('[data-bit]')) b.onclick = () => {
  waiting?.abort(); render(); b.blur(); b.textContent = 'Press a key (Esc cancels)';
  const mine = waiting = new AbortController();
  addEventListener('keydown', e => {
    e.preventDefault(); e.stopImmediatePropagation(); mine.abort();
    const bit = b.dataset.bit, other = bitFor(e.code);
    if (!['Escape', 'Enter'].includes(e.code)) {
      if (other && other !== +bit) prefs.keys[other] = codes(bit)[0];
      prefs.keys[bit] = e.code;
    }
    store();
  }, { capture: true, signal: mine.signal });
};
$('resetkeys').onclick = () => { prefs.keys = {}; store(); };
const sign = register => send({ t: 'auth', register, user: $('user').value, pw: $('pw').value });
$('login').onclick = () => sign(false);
$('register').onclick = () => sign(true);
const signedIn = text => { $('account').hidden = !!text; $('who').hidden = !text; $('whoami').textContent = text; };
$('logout').onclick = () => { send({ t: 'logout' }); write('session', null); $('admin').hidden = true; signedIn(''); };
export function connect(s) { send = s; const saved = read('session'); if (saved) send({ t: 'auth', ...saved }); }
export function account(m) {
  if (m.token) write('session', { user: m.user, token: m.token });
  sel = -1;
  if (m.prefs) { Object.assign(prefs, m.prefs); write('prefs', prefs); } else send({ t: 'prefs', prefs });
  $('admin').hidden = !m.owner;
  signedIn(`Signed in as ${m.user}${m.verified ? ' ✔️' : ''}. Wins: ${m.wins}`);
  $('pw').value = ''; $('error').textContent = ''; render();
}
render();

// solid, deadly, bouncy, ice
export function drawPlats(g, plats) {
  for (const [x,y,w,h,kind=0,a=0] of plats) {
    g.save(); g.translate(x+w/2, y+h/2); g.rotate(a*Math.PI/180);
    g.fillStyle = '#03060c'; g.fillRect(-w/2, -h/2+5, w, h);
    g.fillStyle = ['#c8d3ea', '#e0413a', '#b86bff', '#9fe3ff'][kind]; g.fillRect(-w/2, -h/2, w, h);
    g.fillStyle = ['#3f9c6d', '#ff9a8f', '#efd4ff', '#ffffff'][kind]; g.fillRect(-w/2, -h/2, w, Math.min(5, h));
    g.restore();
  }
}

export function burst(list, x, y, color) {
  x = Math.max(8, Math.min(792, x)); y = Math.max(8, Math.min(492, y));
  for (let i = 0; i < 36; i++) { const a = Math.random()*7, v = 80 + Math.random()*300; list.push({ x, y, vx: Math.cos(a)*v, vy: Math.sin(a)*v - 140, life: .5 + Math.random()*.5, size: 3 + Math.random()*5, color: i % 4 ? color : '#fff' }); }
}
export function drawBits(g, list, dt) {
  for (let i = list.length; i--;) {
    const b = list[i];
    if ((b.life -= dt) <= 0) { list.splice(i, 1); continue; }
    b.vy += 700*dt; b.x += b.vx*dt; b.y += b.vy*dt;
    g.globalAlpha = Math.min(1, b.life*2); g.fillStyle = b.color; g.fillRect(b.x, b.y, b.size, b.size);
  }
  g.globalAlpha = 1;
}
// shows when you press grapple, and while you can't grapple
export function drawRing(g, x, y, r, pressed, since, hooked, locked, reach) {
  const cant = locked || (pressed && !hooked && !reach);
  if (!cant && !(since < 500)) return;
  g.beginPath(); g.arc(x, y, r, 0, 7); g.lineWidth = 2; g.setLineDash(cant ? [6, 7] : []);
  g.strokeStyle = cant ? '#ff6b64' : '#ffb21e'; g.stroke(); g.setLineDash([]);
}
