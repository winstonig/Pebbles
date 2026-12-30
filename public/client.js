import { customMap, myMap } from './editor.js';
import { prefs, bitFor, drawPebble, drawPlats, connect, account, burst, drawBits, drawRing } from './extras.js';
import { MAPS, levelOf, xpFor, MODES, RANGE, hookTarget } from './sim.js';
const $ = id => document.getElementById(id), g = $('c').getContext('2d');
const ws = new WebSocket(location.origin.replace('http', 'ws'));
const send = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
let me, state, bits = 0, muted = false, audio, then = 0;
const shown = new Map(), skins = new Map();
ws.onopen = () => connect(send);
try { $('color').value = localStorage.getItem('color') || $('color').value; } catch {}
$('color').onchange = () => { try { localStorage.setItem('color', $('color').value); } catch {} };
$('color').dispatchEvent(new Event('input'));
function showXp(xp) {
  const level = levelOf(xp), base = xpFor(level), next = xpFor(level + 1);
  $('level').textContent = `Level ${level}`; $('xpbar').max = next - base; $('xpbar').value = xp - base;
  $('xptext').textContent = `${next - xp} XP to level ${level + 1}`;
}
function note(text) {
  $('log').append(Object.assign(document.createElement('div'), { textContent: text }));
  while ($('log').children.length > 50) $('log').firstChild.remove();
  $('log').scrollTop = 1e6;
}
showXp(0);
for (const id of ['qmode', 'mode', 'rmode', 'testmode']) $(id).append(...Object.entries(MODES).map(([v, n]) => new Option(n, v)));
$('rmode').onchange = () => { send({ t: 'mode', mode: $('rmode').value }); $('rmode').blur(); };
($('mode').onchange = () => $('pick').replaceChildren(new Option('Rotate all', -1), ...MAPS[$('mode').value].map((_, i) => new Option(`Map ${i+1}`, i))))();
const clips = {}, music = new Audio('/sounds/music.mp3');
music.loop = true; music.volume = .35;
async function loadSounds() {
  for (const k of ['jump', 'hit', 'out', 'win']) try {
    const r = await fetch(`/sounds/${k}.mp3`);
    if (r.ok) clips[k] = await audio.decodeAudioData(await r.arrayBuffer());
  } catch {}
}
function beep(kind) {
  if (muted || !audio) return;
  if (clips[kind]) { const s = audio.createBufferSource(); s.buffer = clips[kind]; s.connect(audio.destination); return s.start(); }
  const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
  o.frequency.value = { jump: 330, hit: 130, out: 80, win: 660 }[kind];
  v.gain.setValueAtTime(.08, t); v.gain.exponentialRampToValueAtTime(.001, t + .15);
  o.connect(v).connect(audio.destination); o.start(); o.stop(t + .15);
}
const profile = () => { if (!audio) { audio = new AudioContext(); loadSounds(); } music.play().catch(() => {}); $('error').textContent = ''; return { color: $('color').value, pass: $('pass').value, skin: prefs.skin, pick: +$('pick').value }; };
$('create').onclick = () => send({ t: 'create', mode: $('mode').value, open: $('open').checked, map: customMap(), max: +$('max').value, title: $('title').value, ...profile(), pass: $('cpass').value });
$('test').onclick = () => send({ t: 'create', test: true, mode: $('testmode').value, map: myMap(), ...profile() });
const join = code => send({ t: 'join', code, ...profile() });
$('join').onclick = () => join($('code').value);
$('refresh').onclick = () => send({ t: 'list' });
$('quick').onclick = () => send({ t: 'quick', mode: $('qmode').value, ...profile() });
$('rmap').onchange = () => { send({ t: 'map', n: +$('rmap').value }); $('rmap').blur(); };
$('replay').onclick = () => { clip = tape.slice(); shown.clear(); };
$('start').onclick = () => send({ t: 'start' });
$('stop').onclick = () => send({ t: 'stop' });
$('bot').onclick = () => send({ t: 'bot' });
for (const [id, on] of [['vadd', true], ['vdel', false]]) $(id).onclick = () => send({ t: 'verify', user: $('vname').value, on });
$('invite').onclick = () => navigator.clipboard?.writeText(`${location.origin}/?room=${state.code}`).then(() => { $('invite').textContent = 'Link copied'; });
$('code').value = new URLSearchParams(location.search).get('room') || '';
for (const k of ['team', 'goal']) $(k).onchange = () => { send({ t: k, n: +$(k).value }); $(k).blur(); };
$('say').onfocus = () => { bits = 0; send({ t: 'input', i: 0 }); };
$('say').onkeydown = e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.stopPropagation(); send({ t: 'chat', text: $('say').value }); $('say').value = ''; $('say').blur();
};
$('mute').onclick = () => { muted = music.muted = !muted; $('mute').textContent = muted ? 'Unmute sound' : 'Mute sound'; };
$('full').onclick = () => $('c').requestFullscreen?.();

const tabs = document.querySelectorAll('[data-tab]');
const tab = name => {
  if (name === 'controls') $('menu').append($('controls'));
  tabs.forEach(b => { b.classList.toggle('on', b.dataset.tab === name); $(b.dataset.tab).hidden = b.dataset.tab !== name; });
};
tabs.forEach(b => b.onclick = () => { tab(b.dataset.tab); if (b.dataset.tab === 'browser') send({ t: 'list' }); });
if ($('code').value) tab('browser');
$('gear').onclick = () => {
  const panel = $('controls'), away = panel.parentNode !== $('game');
  (away ? $('game') : $('menu')).append(panel); panel.hidden = !away;
};
const show = playing => {
  $('menu').hidden = playing; $('game').hidden = !playing;
  if (!playing) { music.pause(); state = null; bits = 0; shown.clear(); tab('play'); }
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
  if (m.t === 'joined') { skins.clear(); shown.clear(); tape = []; clip = null; me = m.id; state = null; show(true); $('log').replaceChildren(); $('team').value = 0; }
  if (m.t === 'account' || m.t === 'xp') showXp(m.xp);
  if (m.t === 'chat') note(m.from ? `${m.from}${m.v ? ' ✔️' : ''}: ${m.text}` : m.text);
  if (m.gain) note(levelOf(m.xp) > levelOf(m.xp - m.gain) ? `+${m.gain} XP. You reached level ${levelOf(m.xp)}!` : `+${m.gain} XP`);
  if (m.t === 'rooms') {
    $('rooms').replaceChildren(...m.rooms.map(([code, n, max, locked, title, mode]) => {
      const row = document.createElement('tr');
      for (const text of [title, mode, code, `${n}/${max}`, locked ? 'Yes' : 'No']) row.insertCell().textContent = text;
      row.insertCell().append(Object.assign(document.createElement('button'), { textContent: 'Join', onclick: () => { if (locked) { const p = prompt('Room password'); if (p === null) return; $('pass').value = p; } join(code); } }));
      return row;
    }));
    if (!m.rooms.length) $('rooms').innerHTML = '<tr><td colspan="6">No public rooms right now. Create one below.</td></tr>';
  }
  if (m.t === 'state' && !$('game').hidden) {
    state = clip?.length ? clip.shift() : m; got = performance.now(); tape.push(m); if (tape.length > 480) tape.shift(); new Set(m.ev).forEach(beep);
    $('start').hidden = $('bot').hidden = !(m.phase === 'lobby' && m.host === me);
    $('goal').disabled = $('start').hidden; $('team').disabled = m.phase !== 'lobby' || !!m.quick; $('invite').hidden = !!m.quick;
    $('stop').hidden = m.phase === 'lobby' || m.host !== me;
    $('goal').parentNode.hidden = !m.ps.some(p => p[9] > 0); $('rmode').disabled = $('start').hidden;
    if (document.activeElement !== $('rmode')) $('rmode').value = m.mode;
    if ($('rmap').dataset.mode !== m.mode) { $('rmap').dataset.mode = m.mode; $('rmap').replaceChildren(new Option('Rotate all', -1), ...MAPS[m.mode].map((_, i) => new Option(`Map ${i+1}`, i))); }
    $('rmap').disabled = $('start').hidden;
    if (document.activeElement !== $('rmap')) $('rmap').value = m.pick ?? -1;
    if (document.activeElement !== $('goal')) $('goal').value = m.goal;
  }
};
const parts = [];
let pressAt = -1e9, got = 0, tape = [], clip;
function press(k, down) { if (k === 32 && down && !(bits & 32)) pressAt = performance.now(); const i = down ? bits | k : bits & ~k; if (i !== bits) send({ t: 'input', i: bits = i }); }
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
function box(c, x, y, w, h, fill) { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, 1); c.fill(); }
function draw(now) {
  requestAnimationFrame(draw);
  const dt = Math.min(50, now - then)/1000;
  const ease = 1 - Math.exp(-Math.min(50, now - then) * .05); then = now;
  const age = Math.min(.1, (performance.now() - got)/1000);
  if (!state) return;
  g.clearRect(0, 0, 800, 500);
  drawPlats(g, state.plats);
  if (state.ball) { g.beginPath(); g.arc(state.ball[0], state.ball[1], 20, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#ffb21e'; g.stroke(); }
  for (const [x,y,vx,vy] of state.arrows) { const l = Math.hypot(vx, vy) || 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x - vx/l*18, y - vy/l*18); g.lineWidth = 3; g.strokeStyle = g.fillStyle = state.mode === 'death' ? '#ff6b64' : '#eef3ff'; g.stroke(); g.beginPath(); g.moveTo(x + vx/l*7, y + vy/l*7); g.lineTo(x - vy/l*5, y + vx/l*5); g.lineTo(x + vy/l*5, y - vx/l*5); g.fill(); }
  g.textAlign = 'center'; g.font = '14px Nunito, sans-serif';
  for (const [id, name, color, x, y, alive, heavy, grit, , team, verified, , bow, hook, , vx, vy] of state.ps) {
    if (!alive) { const last = shown.get(id); if (last && state.phase !== 'lobby') burst(parts, last.x, last.y, TEAM[team-1] || color); shown.delete(id); continue; }
    const s = shown.get(id) || { x, y };
    // aim where the ball is now, not where the last message left it
    const tx = x + vx*age*.8, ty = y + vy*age*.8, far = Math.hypot(tx-s.x, ty-s.y) > 80;
    s.x += (tx - s.x)*(far ? 1 : ease); s.y += (ty - s.y)*(far ? 1 : ease); shown.set(id, s);
    if (hook) { g.beginPath(); g.moveTo(hook[0], hook[1]); g.lineTo(s.x, s.y); g.lineWidth = 3; g.strokeStyle = '#ffb21e'; g.stroke(); }
    if (bow) { const c = Math.cos(bow[0]), n = Math.sin(bow[0]), far = 24 + 22*bow[1]; g.beginPath(); g.moveTo(s.x + c*19, s.y + n*19); g.lineTo(s.x + c*far, s.y + n*far); g.lineWidth = 3; g.strokeStyle = '#ffb21e'; g.stroke(); }
    drawPebble(g, s.x, s.y, TEAM[team-1] || color, skins.get(id));
    g.beginPath(); g.arc(s.x, s.y, heavy ? 14 : 16, 0, 7); g.lineWidth = heavy ? 5 : 2; g.strokeStyle = heavy ? '#fff' : '#0007'; g.stroke();
    g.fillStyle = id === me ? '#ffb21e' : '#eef3ff';
    g.fillText(name, s.x, s.y - 26);
    if (verified) {
      const bx = s.x + g.measureText(name).width/2 + 10;
      g.beginPath(); g.arc(bx, s.y - 31, 7, 0, 7); g.fillStyle = '#1d9bf0'; g.fill(); g.fillStyle = '#fff'; g.fillText('✓', bx, s.y - 26);
    }
    if (grit < 1) box(g, s.x - 16, s.y + 22, Math.max(1, 32*grit), 4, '#eef3ff');
  }
  drawBits(g, parts, dt);
  const mine = state.ps.find(p => p[0] === me), at = shown.get(me);
  if (state.mode === 'grapple' && mine?.[5] && at) { // your grapple ring: solid when something is in reach
    const lock = mine[14], aim = !lock && hookTarget(state.plats, at.x, at.y);
    drawRing(g, at.x, at.y, RANGE, bits & 32, now - pressAt, mine[13], lock, aim);
    if (aim && !mine[13]) { g.beginPath(); g.arc(aim[1], aim[2], 5, 0, 7); g.fillStyle = '#ffb21e'; g.fill(); }
    if (lock) { g.textAlign = 'center'; g.fillStyle = '#ff6b64'; g.fillText(`Grapple locked ${lock}s`, at.x, at.y + 40); }
  }
  g.textAlign = 'left';
  [...state.ps].sort((a, b) => b[8] - a[8]).forEach(([, name, color, , , alive, , , score, team, , lv], n) => {
    g.globalAlpha = alive ? 1 : .45; g.fillStyle = TEAM[team-1] || color; g.fillText('●', 14, 24 + n*19); g.fillStyle = '#eef3ff'; g.fillText(`${name}  ${score}${lv ? `   Lv ${lv}` : ''}`, 30, 24 + n*19);
  });
  g.globalAlpha = 1; g.textAlign = 'right'; g.fillStyle = '#eef3ff';
  g.fillText(state.quick ? `Quick play, map ${state.no || 1}` : 'Room ' + state.code, 786, 24);
  g.fillText(MODES[state.mode] + (state.ps.some(p => p[9] > 0) ? `, first to ${state.goal}` : ''), 786, 43);
  g.textAlign = 'center'; g.font = `600 ${state.count ? 72 : 30}px Nunito, sans-serif`;
  if (clip?.length) g.fillText('Replay', 400, 40);
  const won = state.won && state.ps.find(p => p[0] === state.won);
  if (won) {
    g.fillStyle = '#080e1bcc'; g.fillRect(230, 140, 340, 210);
    drawPebble(g, 400, 205, TEAM[won[9]-1] || won[2], skins.get(won[0]), 2.8);
    g.fillStyle = '#eef3ff'; g.fillText(won[1], 400, 290);
    g.fillStyle = '#ffb21e'; g.fillText(state.msg.endsWith('match') ? 'wins the match!' : 'scores!', 400, 328);
  } else g.fillText(state.count || state.msg || (state.phase !== 'lobby' ? '' : state.quick ? 'Match starting' : state.ps.length < 2 ? 'Add a bot or share the room code' : 'Waiting for the host to start'), 400, 110);
}
requestAnimationFrame(draw);

