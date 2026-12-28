import { customMap, myMap } from './editor.js';
import { prefs, bitFor, drawPebble, connect, account } from './extras.js';
import { init, looks, trail, dress, track, tick, shadow } from './more.js';
const $ = id => document.getElementById(id), g = $('c').getContext('2d');
const ws = new WebSocket(location.origin.replace('http', 'ws'));
const send = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
let me, state, bits = 0, muted = false, audio;
const shown = new Map(), skins = new Map();
ws.onopen = () => connect(send);
for (const k of ['color']) {
  try { $(k).value = localStorage.getItem(k) || $(k).value; } catch {}
  $(k).onchange = () => { try { localStorage.setItem(k, $(k).value); } catch {} };
}
function beep(kind) {
  if (muted || !audio) return;
  const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
  o.frequency.value = { jump: 420, hit: 140, out: 80, win: 660 }[kind];
  v.gain.setValueAtTime(.0012 * $('vol').value + .0001, t); v.gain.exponentialRampToValueAtTime(.001, t + .2);
  o.connect(v).connect(audio.destination); o.start(); o.stop(t + .2);
}
const profile = () => { audio ||= new AudioContext(); $('error').textContent = ''; return { color: $('color').value, pass: $('pass').value, skin: prefs.skin, ...looks() }; };
$('create').onclick = () => send({ t: 'create', open: $('open').checked, map: customMap(), max: +$('max').value, title: $('title').value, ...profile() });
const join = code => send({ t: 'join', code, ...profile() });
$('join').onclick = () => join($('code').value);
$('refresh').onclick = () => send({ t: 'list' });
$('start').onclick = () => send({ t: 'start' });
$('quick').onclick = () => send({ t: 'quick', ...profile() });
$('test').onclick = () => send({ t: 'create', test: true, map: myMap(), max: 8, ...profile() });
for (const [id, on] of [['vadd', true], ['vdel', false]]) $(id).onclick = () => send({ t: 'verify', user: $('vname').value, on });
$('invite').onclick = () => navigator.clipboard?.writeText(`${location.origin}/?room=${state.code}`).then(() => { $('invite').textContent = 'Link copied'; });
$('code').value = new URLSearchParams(location.search).get('room') || '';
$('custom').open = !!$('code').value;
$('bot').onclick = () => send({ t: 'bot' });
for (const k of ['team', 'goal']) $(k).onchange = () => { send({ t: k, n: +$(k).value }); $(k).blur(); };
$('say').onfocus = () => { bits = 0; send({ t: 'input', i: 0 }); };
$('say').onkeydown = e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.stopPropagation(); send({ t: 'chat', text: $('say').value }); $('say').value = ''; $('say').blur();
};
$('mute').onclick = () => { muted = !muted; $('mute').textContent = muted ? 'Unmute sound' : 'Mute sound'; };
const show = playing => { $('menu').hidden = playing; $('game').hidden = !playing; };
$('leave').onclick = () => { send({ t: 'leave' }); state = null; bits = 0; shown.clear(); show(false); };
ws.onclose = () => { show(false); $('error').textContent = 'Connection lost. Reload the page.'; };
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.t === 'account') account(m);
  if (m.t === 'skin') skins.set(m.id, m.skin || []);
  if (m.t === 'kicked') { state = null; show(false); $('error').textContent = 'The host removed you from the room.'; }
  if (m.t === 'joined') { skins.clear(); me = m.id; state = null; shown.clear(); show(true); $('log').replaceChildren(); $('team').value = 0; }
  if (m.t === 'chat') {
    $('log').append(Object.assign(document.createElement('div'), { textContent: m.from ? `${m.from}${m.v ? ' ✔️' : ''}: ${m.text}` : m.text }));
    while ($('log').children.length > 50) $('log').firstChild.remove();
    $('log').scrollTop = 1e6;
  }
  if (m.t === 'online') $('count').textContent = `${m.quick} in quick play, ${m.total} online`;
  if (m.t === 'error') $('error').textContent = m.text;
  if (m.t === 'rooms') {
    $('rooms').replaceChildren(...m.rooms.map(([code, n, max, locked, title]) => Object.assign(document.createElement('button'), { textContent: `Join ${title} (${n}/${max}${locked ? ', password' : ''}), code ${code}`, onclick: () => join(code) })));
    if (!m.rooms.length) $('rooms').textContent = 'No public rooms yet. Create one.';
  }
  if (m.t === 'state' && !$('game').hidden) {
    state = m; new Set(m.ev).forEach(beep);
    $('start').hidden = !(m.phase === 'lobby' && m.host === me);
    $('bot').hidden = $('start').hidden; $('goal').disabled = $('start').hidden; $('team').disabled = m.phase !== 'lobby' || !!m.quick; $('invite').hidden = !!m.quick;
    if (document.activeElement !== $('goal')) $('goal').value = m.goal;
  }
};
function key(e, down) {
  const k = bitFor(e.code);
  if ($('game').hidden || document.activeElement.matches('input,select')) return;
  if (down && e.code === 'Enter' && e.target === document.body) { e.preventDefault(); return $('say').focus(); }
  if (!k) return;
  e.preventDefault();
  bits = down ? bits | k : bits & ~k;
  send({ t: 'input', i: bits });
}
onkeydown = e => key(e, true); onkeyup = e => key(e, false);
onblur = () => { bits = 0; send({ t: 'input', i: 0 }); };
let then = 0;
function draw(now = 0) {
  requestAnimationFrame(draw);
  const ease = 1 - Math.exp(-Math.min(50, now - then) * .03); then = now;
  if (!state) return;
  g.clearRect(0, 0, 800, 500);
  for (const [x,y,w,h,kill] of state.plats) { g.fillStyle = kill ? '#ff3b3b' : '#f2f7f5'; g.fillRect(x,y,w,h); }
  g.textAlign = 'center'; g.font = '14px Fredoka, sans-serif';
  state.ps.forEach(([id, name, color, x, y, alive, heavy, grit, score, team, verified, lives, safe, hat, tail, emote], n) => {
    g.textAlign = 'left'; g.fillStyle = ['#ff3b3b', '#3b82ff', '#3ddc84', '#ffd93d'][team-1] || color; g.fillText(`${name}${verified ? ' ✔️' : ''}: ${score}  ${'♥'.repeat(alive ? lives : 0)}`, 12, 22 + n*18); g.textAlign = 'center';
    track(id, alive ? lives : 0, shown.get(id), color);
    if (!alive) return shown.delete(id);
    const s = shown.get(id) || { x, y };
    const k = Math.hypot(x-s.x, y-s.y) > 90 ? 1 : ease; s.x += (x - s.x)*k; s.y += (y - s.y)*k; shown.set(id, s);
    g.globalAlpha = safe ? .5 : 1; const tint = g.fillStyle; shadow(g, state.plats, s.x, s.y); trail(g, id, s.x, s.y, tail); g.globalAlpha = safe ? .5 : 1;
    drawPebble(g, s.x, s.y, tint, skins.get(id)); dress(g, s.x, s.y, hat, emote);
    if (id === me) { g.fillStyle = '#ffb000'; g.fillText('▼', s.x, s.y - 44); }
    if (heavy) { g.beginPath(); g.arc(s.x, s.y, 16, 0, 7); g.strokeStyle = '#ffb000'; g.lineWidth = 5; g.stroke(); }
    g.fillStyle = '#f2f7f5';
    if ($('names').checked) g.fillText(id === me ? `${name} (you)` : name, s.x, s.y - 26);
    g.fillRect(s.x - 16, s.y + 21, 32*grit, 3);
    if (verified && $('names').checked) {
      const bx = s.x + g.measureText(id === me ? `${name} (you)` : name).width/2 + 10;
      g.beginPath(); g.arc(bx, s.y - 31, 7, 0, 7); g.fillStyle = '#1d9bf0'; g.fill();
      g.fillStyle = '#fff'; g.fillText('✓', bx, s.y - 26);
    }
    g.globalAlpha = 1;
  });
  tick(g);
  g.fillStyle = '#f2f7f5'; g.textAlign = 'right'; g.fillText(state.quick ? `Quick play, map ${state.no || 1} of 100` : 'Room ' + state.code, 788, 22);
  g.textAlign = 'center'; g.font = '600 28px Fredoka, sans-serif';
  g.fillText(state.count || state.msg || (state.phase === 'lobby' ? (state.quick ? 'Match starting' : state.ps.length < 2 ? 'Start solo to test, or share the room code' : 'Waiting for the host to start') : ''), 400, 90);
}
draw();
function press(k, down) { const i = down ? bits | k : bits & ~k; if (i !== bits) send({ t: 'input', i: bits = i }); }
init(send, press);
