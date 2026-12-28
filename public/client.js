import { customMap, myMap } from './editor.js';
import { prefs, bitFor, drawPebble, connect, account } from './extras.js';
import { ARENAS } from './sim.js';
const $ = id => document.getElementById(id), g = $('c').getContext('2d');
const ws = new WebSocket(location.origin.replace('http', 'ws'));
const send = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
let me, state, bits = 0, muted = false, audio, then = 0;
const shown = new Map(), skins = new Map();
ws.onopen = () => connect(send);
try { $('color').value = localStorage.getItem('color') || $('color').value; } catch {}
$('color').onchange = () => { try { localStorage.setItem('color', $('color').value); } catch {} };
$('pick').append(new Option('Rotate all', -1), ...ARENAS.map((_, i) => new Option(`Map ${i+1}`, i)));
function beep(kind) {
  if (muted || !audio) return;
  const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
  o.frequency.value = { jump: 330, hit: 130, out: 80, win: 660 }[kind];
  v.gain.setValueAtTime(.08, t); v.gain.exponentialRampToValueAtTime(.001, t + .15);
  o.connect(v).connect(audio.destination); o.start(); o.stop(t + .15);
}
const profile = () => { audio ||= new AudioContext(); $('error').textContent = ''; return { color: $('color').value, pass: $('pass').value, skin: prefs.skin, pick: +$('pick').value }; };
$('create').onclick = () => send({ t: 'create', open: $('open').checked, map: customMap(), max: +$('max').value, title: $('title').value, ...profile() });
$('test').onclick = () => send({ t: 'create', test: true, map: myMap(), ...profile() });
const join = code => send({ t: 'join', code, ...profile() });
$('join').onclick = () => join($('code').value);
$('refresh').onclick = () => send({ t: 'list' });
$('quick').onclick = () => send({ t: 'quick', ...profile() });
$('start').onclick = () => send({ t: 'start' });
$('bot').onclick = () => send({ t: 'bot' });
for (const [id, on] of [['vadd', true], ['vdel', false]]) $(id).onclick = () => send({ t: 'verify', user: $('vname').value, on });
$('invite').onclick = () => navigator.clipboard?.writeText(`${location.origin}/?room=${state.code}`).then(() => { $('invite').textContent = 'Link copied'; });
$('code').value = new URLSearchParams(location.search).get('room') || '';
$('custom').open = !!$('code').value;
for (const k of ['team', 'goal']) $(k).onchange = () => { send({ t: k, n: +$(k).value }); $(k).blur(); };
$('say').onfocus = () => { bits = 0; send({ t: 'input', i: 0 }); };
$('say').onkeydown = e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.stopPropagation(); send({ t: 'chat', text: $('say').value }); $('say').value = ''; $('say').blur();
};
$('mute').onclick = () => { muted = !muted; $('mute').textContent = muted ? 'Unmute sound' : 'Mute sound'; };
$('full').onclick = () => $('c').requestFullscreen?.();

const tabs = document.querySelectorAll('[data-tab]');
const tab = name => {
  if (name === 'controls') $('menu').append($('controls'));
  tabs.forEach(b => { b.classList.toggle('on', b.dataset.tab === name); $(b.dataset.tab).hidden = b.dataset.tab !== name; });
};
tabs.forEach(b => b.onclick = () => tab(b.dataset.tab));
$('gear').onclick = () => {
  const panel = $('controls'), away = panel.parentNode !== $('game');
  (away ? $('game') : $('menu')).append(panel); panel.hidden = !away;
};
const show = playing => {
  $('menu').hidden = playing; $('game').hidden = !playing;
  if (!playing) { state = null; bits = 0; shown.clear(); tab('play'); }
};
$('leave').onclick = () => { send({ t: 'leave' }); show(false); };
ws.onclose = () => { show(false); $('error').textContent = 'Connection lost. Reload the page.'; };
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.t === 'account') account(m);
  if (m.t === 'skin') skins.set(m.id, m.skin || []);
  if (m.t === 'online') $('count').textContent = `${m.quick} in quick play, ${m.total} online`;
  if (m.t === 'error') $('error').textContent = m.text;
  if (m.t === 'kicked') { show(false); $('error').textContent = 'The host removed you from the room.'; }
  if (m.t === 'joined') { skins.clear(); shown.clear(); me = m.id; state = null; show(true); $('log').replaceChildren(); $('team').value = 0; }
  if (m.t === 'chat') {
    $('log').append(Object.assign(document.createElement('div'), { textContent: m.from ? `${m.from}${m.v ? ' ✔️' : ''}: ${m.text}` : m.text }));
    while ($('log').children.length > 50) $('log').firstChild.remove();
    $('log').scrollTop = 1e6;
  }
  if (m.t === 'rooms') {
    $('rooms').replaceChildren(...m.rooms.map(([code, n, max, locked, title]) => Object.assign(document.createElement('button'), { textContent: `Join ${title} (${n}/${max}${locked ? ', password' : ''}), code ${code}`, onclick: () => join(code) })));
    if (!m.rooms.length) $('rooms').textContent = 'No public rooms yet. Create one.';
  }
  if (m.t === 'state' && !$('game').hidden) {
    state = m; new Set(m.ev).forEach(beep);
    $('start').hidden = $('bot').hidden = !(m.phase === 'lobby' && m.host === me);
    $('goal').disabled = $('start').hidden; $('team').disabled = m.phase !== 'lobby' || !!m.quick; $('invite').hidden = !!m.quick;
    if (document.activeElement !== $('goal')) $('goal').value = m.goal;
  }
};
function press(k, down) { const i = down ? bits | k : bits & ~k; if (i !== bits) send({ t: 'input', i: bits = i }); }
function key(e, down) {
  const k = bitFor(e.code);
  if ($('game').hidden || document.activeElement.matches('input,select')) return;
  if (down && e.code === 'Enter' && e.target === document.body) { e.preventDefault(); return $('say').focus(); }
  if (!k) return;
  e.preventDefault(); press(k, down);
}
onkeydown = e => key(e, true); onkeyup = e => key(e, false);
onblur = () => { bits = 0; send({ t: 'input', i: 0 }); };
for (const b of $('touch').children) {
  b.onpointerdown = () => press(+b.dataset.k, true);
  b.onpointerup = b.onpointerleave = b.onpointercancel = () => press(+b.dataset.k, false);
}

const TEAM = ['#e5484d', '#3b82f6', '#30a46c', '#f5b700'];
function box(c, x, y, w, h, fill) { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, 4); c.fill(); }
function draw(now) {
  requestAnimationFrame(draw);
  const ease = 1 - Math.exp(-Math.min(50, now - then) * .03); then = now;
  if (!state) return;
  g.clearRect(0, 0, 800, 500);
  for (const [x,y,w,h,kill] of state.plats) { box(g, x, y+6, w, h, '#0004'); box(g, x, y, w, h, kill ? '#ff5d73' : '#f6f3ff'); }
  g.textAlign = 'center'; g.font = '14px Fredoka, sans-serif';
  for (const [id, name, color, x, y, alive, heavy, grit, , team, verified] of state.ps) {
    if (!alive) { shown.delete(id); continue; }
    const s = shown.get(id) || { x, y };
    s.x += (x - s.x)*ease; s.y += (y - s.y)*ease; shown.set(id, s);
    drawPebble(g, s.x, s.y, TEAM[team-1] || color, skins.get(id));
    g.beginPath(); g.arc(s.x, s.y, heavy ? 14 : 16, 0, 7); g.lineWidth = heavy ? 5 : 2; g.strokeStyle = heavy ? '#fff' : '#0007'; g.stroke();
    g.fillStyle = id === me ? '#ffd166' : '#f6f3ff';
    g.fillText(name, s.x, s.y - 26);
    if (verified) {
      const bx = s.x + g.measureText(name).width/2 + 10;
      g.beginPath(); g.arc(bx, s.y - 31, 7, 0, 7); g.fillStyle = '#1d9bf0'; g.fill(); g.fillStyle = '#fff'; g.fillText('✓', bx, s.y - 26);
    }
    if (grit < 1) box(g, s.x - 16, s.y + 22, Math.max(1, 32*grit), 4, '#f6f3ff');
  }
  g.textAlign = 'left';
  [...state.ps].sort((a, b) => b[8] - a[8]).forEach(([, name, color, , , alive, , , score, team], n) => {
    g.globalAlpha = alive ? 1 : .45; g.fillStyle = TEAM[team-1] || color; g.fillText(`● ${name}  ${score}`, 14, 24 + n*19);
  });
  g.globalAlpha = 1; g.textAlign = 'right'; g.fillStyle = '#f6f3ff';
  g.fillText(state.quick ? `Quick play, map ${state.no || 1}` : 'Room ' + state.code, 786, 24);
  g.fillText(`First to ${state.goal}`, 786, 43);
  g.textAlign = 'center'; g.font = `600 ${state.count ? 72 : 30}px Fredoka, sans-serif`;
  g.fillText(state.count || state.msg || (state.phase !== 'lobby' ? '' : state.quick ? 'Match starting' : state.ps.length < 2 ? 'Add a bot or share the room code' : 'Waiting for the host to start'), 400, 110);
}
requestAnimationFrame(draw);

const hero = $('hero').getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
(function idle(now = 0) {
  requestAnimationFrame(idle);
  if ($('menu').hidden) return;
  hero.clearRect(0, 0, 320, 120); box(hero, 70, 96, 180, 14, '#4de1c1');
  drawPebble(hero, 160, calm ? 80 : 80 - Math.abs(Math.sin(now/420))*34, $('color').value, prefs.skin);
})();
