import { MAPS, MODES, W, H, RANGE, platsAt, spawn, spawnable, nearest, step, abilities, withBeams, hookTarget, P, QUICK, drive } from './sim.js';
import { drawPlats, drawPebble, bitFor, prefs, burst, drawBits, drawRing } from './extras.js';
const $ = id => document.getElementById(id), c = $('ed'), g = c.getContext('2d');
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
const full = ([x, y, w, h, s = 0, T = 4, kind = 0, tilt = 0, rise = 0, spin = 0]) => [x, y, w, h, s, T, kind, tilt, rise, spin];
let map = read('map', []).map(full), sel = -1, drag = null, hover = null, past = [], future = [];
let many = new Set(), clip = [], guides = [], run = null;
const picked = () => map.filter((q, i) => i === sel || many.has(q));
const unpick = () => { sel = -1; many.clear(); };
const slots = read('maps', {});
export const myMap = () => map;
export const customMap = () => $('usemap').checked && map.length ? map : null;
const snap = v => { const s = +$('grid').value || 1; return Math.round(v/s)*s; };
const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX-r.left)*W/r.width, (e.clientY-r.top)*H/r.height]; };
const FIELDS = { px: 0, py: 1, pw: 2, ph: 3, tilt: 7, swing: 4, period: 5, rise: 8, spin: 9 };
const mirrored = ([x, y, w, h, s, T, kind, tilt, rise = 0, spin = 0]) => [W-x-w, y, w, h, -s, T, kind, -tilt, rise, -spin];
const add = q => map.length < 60 ? map.push(q) - 1 : -1;
function changed() {
  write('map', map);
  const q = map[sel];
  for (const [id, i] of Object.entries(FIELDS)) { $(id).disabled = !q; $(id).value = q ? Math.round(q[i]*10)/10 : ''; }
  if (q) $('kind').value = q[6];
  $('info').textContent = `${map.length} of 60 pieces.` + (picked().length > 1 ? ` ${picked().length} selected.` : '') + (map.some(spawnable) ? '' : ' Add a flat, still, safe platform to play it.');
}
function remember(before) { if (JSON.stringify(map) !== before) { past.push(before); future = []; } changed(); }
function edit(fn) { const before = JSON.stringify(map); fn(); remember(before); }
const travel = (from, to) => { if (from.length) { to.push(JSON.stringify(map)); map = JSON.parse(from.pop()); unpick(); changed(); } };
const remove = () => edit(() => { const gone = new Set(picked()); map = map.filter(q => !gone.has(q)); unpick(); });
const paste = list => edit(() => { const made = list.map(q => [q[0]+20, q[1]+20, ...q.slice(2)]).filter(q => add(q) >= 0); unpick(); many = new Set(made); if (made.length === 1) sel = map.indexOf(made[0]); });
const copy = () => paste(picked());
const SIGNS = [[-1,-1],[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0]];
// line up edges and centres with other pieces and the middle of the screen
function align(pos, size, i, others) {
  const lines = [i ? H/2 : W/2, ...others.flatMap(o => [o[i], o[i]+o[i+2]/2, o[i]+o[i+2]])];
  for (const k of [0, .5, 1]) { const l = lines.find(l => Math.abs(pos+size*k-l) < 6); if (l !== undefined) { guides.push([i, l]); return l - size*k; } }
  return pos;
}
// [resize handle, tilt handle]
function handles([x, y, w, h, , , , tilt]) {
  const r = tilt*Math.PI/180, co = Math.cos(r), si = Math.sin(r), p = (u, v) => [x+w/2 + u*co - v*si, y+h/2 + u*si + v*co];
  return [...SIGNS.map(([a, b]) => p(a*w/2, b*h/2)), p(0, -h/2 - 24)];
}
const on = ([x, y], [a, b]) => Math.hypot(x-a, y-b) < 12;
c.onpointerdown = e => {
  if (run || e.button) return;
  const [x, y] = at(e), q = map[sel];
  c.setPointerCapture(e.pointerId); c.focus();
  drag = { before: JSON.stringify(map), x0: x, y0: y };
  const far = q ? handles(q).map(([a, b]) => Math.hypot(x-a, y-b)) : [], best = Math.min(...far);
  if (best < 10) { const i = far.indexOf(best); Object.assign(drag, { type: i === 8 ? 'tilt' : 'size', sign: SIGNS[i], from: [...q] }); }
  else {
    const hit = platsAt(map, 0).findLastIndex(pl => on([x, y], nearest(pl, x, y))), o = map[hit];
    if (e.shiftKey && o) { const s = new Set(picked()); s.has(o) ? s.delete(o) : s.add(o); unpick(); many = s; drag = null; }
    else if (e.shiftKey) drag.type = 'box';
    else if (o) { if (picked().includes(o)) many = new Set(picked()); else many.clear(); sel = hit; drag.type = 'move'; drag.items = picked().map(p => [p, p[0], p[1]]); }
    else { unpick(); Object.assign(drag, { type: 'draw', x: snap(x), y: snap(y) }); }
  }
  changed();
};
c.onpointermove = e => {
  const [x, y] = hover = at(e), q = map[sel];
  if (!drag) return;
  const { type, x0, y0 } = drag; guides = [];
  if (type === 'draw') drag.box = [Math.min(drag.x, snap(x)), Math.min(drag.y, snap(y)), Math.abs(snap(x)-drag.x), Math.max(10, Math.abs(snap(y)-drag.y))];
  else if (type === 'box') drag.box = [Math.min(x0, x), Math.min(y0, y), Math.abs(x-x0), Math.abs(y-y0)];
  else if (type === 'move') {
    const [, px, py] = drag.items.find(i => i[0] === q), others = map.filter(o => !drag.items.some(i => i[0] === o));
    let nx = snap(px+x-x0), ny = snap(py+y-y0);
    if (!e.altKey) { nx = align(nx, q[2], 0, others); ny = align(ny, q[3], 1, others); }
    for (const [o, ox, oy] of drag.items) { o[0] = ox+nx-px; o[1] = oy+ny-py; }
  }
  else if (type === 'tilt') { const d = Math.round((Math.atan2(y-q[1]-q[3]/2, x-q[0]-q[2]/2)*180/Math.PI + 90)/5)*5; q[7] = d > 180 ? d-360 : d; }
  else {
    const [fx, fy, fw, fh] = drag.from, r = q[7]*Math.PI/180, co = Math.cos(r), si = Math.sin(r), cx = fx+fw/2, cy = fy+fh/2;
    const side = (p, s, len) => { if (!s) return [len, 0]; const n = Math.max(10, snap(s*p + len/2)); return [n, s*(n-len)/2]; };
    const [w, du] = side((x-cx)*co + (y-cy)*si, drag.sign[0], fw), [h, dv] = side((y-cy)*co - (x-cx)*si, drag.sign[1], fh);
    q.splice(0, 4, cx + du*co - dv*si - w/2, cy + du*si + dv*co - h/2, w, h);
  }
  changed();
};
c.onpointerup = c.onpointercancel = () => {
  if (!drag) return;
  const { type, box, before } = drag; drag = null; guides = [];
  if (type === 'box' && box) { const [bx, by, bw, bh] = box; many = new Set(map.filter(([x, y, w, h]) => x+w/2 >= bx && x+w/2 <= bx+bw && y+h/2 >= by && y+h/2 <= by+bh)); }
  if (type === 'draw' && box && box[2] >= 10) {
    sel = add([...box, 0, 4, +$('kind').value, 0, 0, 0]);
    if (sel >= 0 && $('sym').checked && 2*box[0]+box[2] !== W) add(mirrored(map[sel]));
  }
  remember(before);
};
c.onpointerleave = () => hover = null;
addEventListener('keydown', e => {
  if (run || $('maps').hidden || $('menu').hidden || e.target.matches('input,select')) return;
  const mod = e.ctrlKey || e.metaKey, n = e.shiftKey ? 10 : 1;
  const move = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.code];
  if (mod && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) travel(future, past);
  else if (mod && e.code === 'KeyZ') travel(past, future);
  else if (mod && e.code === 'KeyD') copy();
  else if (mod && e.code === 'KeyC') clip = picked().map(q => [...q]);
  else if (mod && e.code === 'KeyV') paste(clip);
  else if (mod && e.code === 'KeyA') { unpick(); many = new Set(map); changed(); }
  else if (e.code === 'Escape') { unpick(); changed(); }
  else if (e.code === 'Delete' || e.code === 'Backspace') remove();
  else if (move && picked().length) edit(() => picked().forEach(q => { q[0] += move[0]; q[1] += move[1]; }));
  else return;
  e.preventDefault();
});
$('undo').onclick = () => travel(past, future);
$('redo').onclick = () => travel(future, past);
$('dup').onclick = copy; $('del').onclick = remove;
$('mirror').onclick = () => edit(() => { const has = new Set(map.map(String)); for (const q of map.map(mirrored)) if (!has.has(String(q))) add(q); });
$('clear').onclick = () => edit(() => { map = []; sel = -1; });
for (const [id, i] of Object.entries(FIELDS)) $(id).onchange = () => edit(() => {
  const v = +$(id).value || 0;
  if (map[sel]) map[sel][i] = i === 2 || i === 3 ? Math.max(10, v) : i === 5 ? Math.max(1, v) : v;
});
$('kind').onchange = () => edit(() => { if (map[sel]) map[sel][6] = +$('kind').value; });
$('template').append(new Option('Start from a map…', ''), ...Object.entries(MAPS).flatMap(([m, list]) => list.map((_, i) => new Option(`${MODES[m]} ${i+1}`, `${m}:${i}`))));
$('template').onchange = () => { const [m, i] = $('template').value.split(':'); if (i) edit(() => { map = MAPS[m][i].map(full); sel = -1; }); $('template').value = ''; };
const listSlots = () => $('slots').replaceChildren(new Option('Saved maps…', ''), ...Object.keys(slots).map(n => new Option(n, n)));
$('save').onclick = () => { const name = $('mapname').value.trim() || `Map ${Object.keys(slots).length + 1}`; slots[name] = map.map(q => [...q]); $('mapname').value = name; write('maps', slots); listSlots(); };
$('slots').onchange = () => { const name = $('slots').value; if (slots[name]) { $('mapname').value = name; edit(() => { map = slots[name].map(full); sel = -1; }); } };
$('drop').onclick = () => { delete slots[$('mapname').value.trim()]; write('maps', slots); listSlots(); };
$('export').onclick = () => { $('mapcode').value = JSON.stringify(map); navigator.clipboard?.writeText($('mapcode').value); };
$('import').onclick = () => {
  try {
    const next = JSON.parse($('mapcode').value);
    if (!Array.isArray(next) || next.length > 60 || !next.every(q => Array.isArray(q) && q.length >= 7 && q.length <= 10 && q.every(Number.isFinite))) throw 0;
    edit(() => { map = next.map(full); sel = -1; });
  } catch { $('error').textContent = 'That map code is not valid.'; }
};
function ring(x, y, r, color) { g.beginPath(); g.arc(x, y, r, 0, 7); g.strokeStyle = color; g.lineWidth = 2; g.stroke(); }
const stop = () => { run = null; $('try').textContent = '▶ Play here'; };
$('try').onclick = () => {
  $('try').blur();
  if (run) return stop();
  if (!map.some(spawnable)) return;
  const ps = [{ color: $('color').value, skin: prefs.skin }, { color: '#b8b0d0' }];
  spawn(ps, map); unpick(); changed();
  run = { ps, t: 0, last: performance.now(), acc: 0, arrows: [], parts: [], pressAt: -1e9 };
  $('try').textContent = '■ Stop (Esc)';
};
function keys(e) {
  if (!run) return;
  if (e.code === 'Escape') return stop();
  const k = bitFor(e.code), p = run.ps[0];
  if (!k) return;
  e.preventDefault();
  if (e.type === 'keyup') p.input &= ~k;
  else { if (k === 32 && !(p.input & 32)) run.pressAt = performance.now(); p.input |= k; }
}
addEventListener('keydown', keys); addEventListener('keyup', keys);
function play(now) {
  const mode = $('testmode').value, m = mode === 'grapple' ? withBeams(map) : map, dt = Math.min(.1, Math.max(0, now-run.last)/1000), d = P.pace/120;
  run.last = now;
  for (run.acc += dt; run.acc >= 1/120; run.acc -= 1/120) { run.t += d; drive(run.ps[1], run.ps, m); step(run.ps, m, run.t, d, []); abilities(run.ps, run.arrows, m, mode, run.t, d, []); }
  const plats = platsAt(m, run.t), me = run.ps[0];
  g.clearRect(0, 0, W, H); drawPlats(g, plats);
  g.lineWidth = 3; g.strokeStyle = '#ffb21e';
  const line = (a, b, x, y) => { g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); };
  for (const a of run.arrows) line(a.x, a.y, a.x-a.vx*.03, a.y-a.vy*.03);
  run.ps.forEach((p, i) => {
    if (!p.alive) {
      if (!p.gone) { p.gone = now; burst(run.parts, p.x, p.y, p.color); }
      else if (now-p.gone > 1000) { const s = [{}, {}]; spawn(s, map); Object.assign(p, s[i], { input: p.input || 0, gone: 0 }); }
      return;
    }
    g.lineWidth = 3; g.strokeStyle = '#ffb21e';
    if (p.hook) line(p.hook.x, p.hook.y, p.x, p.y);
    if (p.charge) line(p.x, p.y, p.x + Math.cos(p.aim)*40, p.y + Math.sin(p.aim)*40);
    drawPebble(g, p.x, p.y, p.color, p.skin);
    g.fillStyle = '#ffb21e'; if (p.grip < 1) g.fillRect(p.x-16, p.y+22, 32*p.grip, 4);
    if (p.heavy) { g.beginPath(); g.arc(p.x, p.y, 14, 0, 7); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke(); }
  });
  if (mode === 'grapple' && me.alive) drawRing(g, me.x, me.y, RANGE, me.input & 32, now-run.pressAt, me.hook, me.slam && me.cool, hookTarget(plats, me.x, me.y));
  drawBits(g, run.parts, dt);
}
function frame(now) {
  requestAnimationFrame(frame);
  if ($('maps').hidden || $('menu').hidden) { if (run) stop(); return; }
  if (run) return play(now);
  g.clearRect(0, 0, W, H);
  const s = +$('grid').value;
  g.fillStyle = '#ffffff10';
  if (s) for (let v = s; v < W; v += s) { g.fillRect(v, 0, 1, H); g.fillRect(0, v, W, 1); }
  g.fillStyle = '#ffb21e40'; g.fillRect(W/2, 0, 1, H);
  drawPlats(g, platsAt(map, $('motion').checked ? now*.0008 : 0));
  if (drag?.box) drawPlats(g, [[...drag.box, +$('kind').value]]);
  if (map.some(spawnable)) { const ps = [{}, {}, {}, {}]; spawn(ps, map); for (const p of ps) ring(p.x, p.y, 16, '#ffb21e99'); }
  g.fillStyle = '#4de1ff'; for (const [i, l] of guides) i ? g.fillRect(0, l, W, 1) : g.fillRect(l, 0, 1, H);
  if (drag?.type === 'box' && drag.box) { g.strokeStyle = '#4de1ff'; g.strokeRect(...drag.box); }
  g.strokeStyle = '#4de1ff'; g.lineWidth = 2; for (const p of many) g.strokeRect(p[0]-3, p[1]-3, p[2]+6, p[3]+6);
  const q = map[sel];
  if (q) {
    g.save(); g.translate(q[0]+q[2]/2, q[1]+q[3]/2); g.rotate(q[7]*Math.PI/180);
    g.strokeStyle = '#ffb21e'; g.lineWidth = 2; g.strokeRect(-q[2]/2-3, -q[3]/2-3, q[2]+6, q[3]+6);
    if (q[4]) { g.setLineDash([6, 6]); g.strokeRect(-q[2]/2 - Math.abs(q[4]), -q[3]/2, q[2] + 2*Math.abs(q[4]), q[3]); g.setLineDash([]); }
    g.restore();
    g.fillStyle = '#ffb21e'; for (const [x, y] of handles(q)) g.fillRect(x-4, y-4, 8, 8);
  }
  if (hover && $('testmode').value === 'grapple') ring(hover[0], hover[1], RANGE, '#ffffff55');
}
const STAMPS = { Platform: [0,0,200,20], Wall: [0,0,24,140], Ramp: [0,0,180,18,0,4,0,25], Bouncer: [0,0,90,16,0,4,2], Spikes: [0,0,120,14,0,4,1], Slider: [0,0,130,18,120,5], Lift: [0,0,120,18,0,5,0,0,90], Spinner: [0,0,170,14,0,4,0,0,0,60] };
$('stamps').append(...Object.entries(STAMPS).map(([name, s]) => Object.assign(document.createElement('button'), { textContent: `+ ${name}`, onclick: () => edit(() => { const q = full(s); q[0] = snap(W/2 - q[2]/2); q[1] = snap(H/2 - q[3]/2); unpick(); sel = add(q); }) })));
$('flip').onclick = () => edit(() => { const s = picked(), mid = (Math.min(...s.map(q => q[0])) + Math.max(...s.map(q => q[0]+q[2])))/2; for (const q of s) { q[0] = 2*mid - q[0] - q[2]; q[4] *= -1; q[7] *= -1; q[9] *= -1; } });
$('lineup').onclick = () => edit(() => { const s = picked(), y = Math.min(...s.map(q => q[1])); for (const q of s) q[1] = y; });
$('dice').onclick = () => edit(() => { map = QUICK[Math.random()*QUICK.length | 0].map(full); unpick(); });
$('big').onclick = () => $('frame').classList.toggle('wide');
c.oncontextmenu = e => { e.preventDefault(); const [x, y] = at(e), hit = platsAt(map, 0).findLastIndex(pl => on([x, y], nearest(pl, x, y))); if (hit >= 0) edit(() => { map.splice(hit, 1); unpick(); }); };
changed();
listSlots();
requestAnimationFrame(frame);

// power tools: act on the selection, or on every piece when nothing is selected
const box4 = s => [Math.min(...s.map(q => q[0])), Math.min(...s.map(q => q[1])), Math.max(...s.map(q => q[0]+q[2])), Math.max(...s.map(q => q[1]+q[3]))];
const each = fn => s => { const b = box4(s); s.forEach((q, i) => fn(q, b, i)); };
const spread = a => s => { const o = [...s].sort((p, q) => p[a]-q[a]), lo = o[0][a], gap = (o.at(-1)[a]-lo)/(o.length-1 || 1); o.forEach((q, i) => q[a] = lo+gap*i); };
const repeat = (dx, dy) => s => { const b = box4(s); for (let n = 1; n < 4; n++) for (const q of [...s]) add([q[0]+n*dx*(b[2]-b[0]+30), q[1]+n*dy*(b[3]-b[1]+40), ...q.slice(2)]); };
const TOOLS = {
  'Align left': each((q, b) => q[0] = b[0]), 'Align right': each((q, b) => q[0] = b[2]-q[2]), 'Align bottom': each((q, b) => q[1] = b[3]-q[3]),
  'Centre on screen': each((q, b) => { q[0] += W/2-(b[0]+b[2])/2; q[1] += H/2-(b[1]+b[3])/2; }),
  'Space across': spread(0), 'Space down': spread(1), 'Repeat →': repeat(1, 0), 'Repeat ↓': repeat(0, 1),
  'Stairs': each((q, b, i) => q[1] = b[1]+i*40), 'Wider': each(q => q[2] += 20), 'Narrower': each(q => q[2] = Math.max(10, q[2]-20)),
  'Turn ⟲': each(q => q[7] -= 15), 'Turn ⟳': each(q => q[7] += 15), 'Same size': each((q, b, i) => { q[2] = map[sel]?.[2] ?? 120; q[3] = map[sel]?.[3] ?? 18; }),
  'Flip upside down': each((q, b) => { q[1] = b[1]+b[3]-q[1]-q[3]; q[7] *= -1; }), 'Stop motion': each(q => { q[4] = q[8] = q[9] = 0; }),
  'Shake up': each(q => { q[0] += Math.round(Math.random()*6-3)*10; q[1] += Math.round(Math.random()*4-2)*10; }),
};
const bar = Object.assign(document.createElement('div'), { className: 'row' });
bar.append(...Object.entries(TOOLS).map(([name, fn]) => Object.assign(document.createElement('button'), { textContent: name, onclick: () => edit(() => { const s = picked().length ? picked() : map; if (s.length) fn(s); }) })));
$('stamps').after(bar);
