const $ = id => document.getElementById(id);
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
export const prefs = { keys: {}, skin: [], ...read('prefs') };
const DEF = { 1: ['ArrowLeft','KeyA'], 2: ['ArrowRight','KeyD'], 4: ['ArrowUp','KeyW'], 8: ['Space','KeyX'], 16: ['ShiftLeft','KeyC'] };
const NAMES = { 1: 'Left', 2: 'Right', 4: 'Jump', 8: 'Heavy', 16: 'Dash' };
const codes = b => prefs.keys[b] ? [prefs.keys[b]] : DEF[b];
export const bitFor = code => +Object.keys(DEF).find(b => codes(b).includes(code)) || 0;

export function drawPebble(g, x, y, color, layers = [], k = 1) {
  g.save(); g.translate(x, y); g.scale(k, k);
  g.beginPath(); g.arc(0, 0, 16, 0, 7); g.fillStyle = color; g.fill(); g.clip();
  for (const [shape, dx, dy, s, c] of layers) {
    g.fillStyle = c; g.beginPath();
    if (shape === 0) g.arc(dx, dy, s/2, 0, 7);
    else if (shape === 1) g.rect(dx-s/2, dy-s/2, s, s);
    else { g.moveTo(dx, dy-s/2); g.lineTo(dx+s/2, dy+s/2); g.lineTo(dx-s/2, dy+s/2); }
    g.fill();
  }
  g.restore();
}

let send = () => {};
function render() {
  const g = $('skin').getContext('2d');
  g.clearRect(0, 0, 160, 160);
  drawPebble(g, 80, 80, $('color').value, prefs.skin, 4);
  for (const b of document.querySelectorAll('[data-bit]'))
    b.textContent = `${NAMES[b.dataset.bit]}: ${codes(b.dataset.bit).map(c => c.replace(/Key|Arrow/, '')).join(' or ')}`;
}
export function store() { write('prefs', prefs); send({ t: 'prefs', prefs }); render(); }
$('skin').onclick = e => {
  if (prefs.skin.length >= 8) return;
  const r = $('skin').getBoundingClientRect(), at = v => Math.round((v*160/r.width - 80)/4);
  prefs.skin.push([+$('shape').value, at(e.clientX-r.left), at(e.clientY-r.top), +$('size').value, $('paint').value]);
  store();
};
$('unlayer').onclick = () => { prefs.skin.pop(); store(); };
$('bare').onclick = () => { prefs.skin = []; store(); };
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
  if (m.prefs) { Object.assign(prefs, m.prefs); write('prefs', prefs); } else send({ t: 'prefs', prefs });
  $('admin').hidden = !m.owner;
  signedIn(`Signed in as ${m.user}${m.verified ? ' ✔️' : ''}. Match wins: ${m.wins}`);
  $('pw').value = ''; $('error').textContent = ''; render();
}
render();
