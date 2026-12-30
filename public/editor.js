import { MAPS, MODES, W, H, RANGE, platsAt, spawn, spawnable, nearest } from './sim.js';
import { drawPlats } from './extras.js';
const $ = id => document.getElementById(id), c = $('ed'), g = c.getContext('2d');
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
const full = ([x, y, w, h, s = 0, T = 4, kind = 0, tilt = 0]) => [x, y, w, h, s, T, kind, tilt];
let map = read('map', []).map(full), sel = -1, drag = null, hover = null, past = [], future = [];
const slots = read('maps', {});
export const myMap = () => map;
export const customMap = () => $('usemap').checked && map.length ? map : null;
const snap = v => { const s = +$('grid').value || 1; return Math.round(v/s)*s; };
const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX-r.left)*W/r.width, (e.clientY-r.top)*H/r.height]; };
const FIELDS = { px: 0, py: 1, pw: 2, ph: 3, tilt: 7, swing: 4, period: 5 };
const mirrored = ([x, y, w, h, s, T, kind, tilt]) => [W-x-w, y, w, h, -s, T, kind, -tilt];
const add = q => map.length < 60 ? map.push(q) - 1 : -1;
function changed() {
  write('map', map);
  const q = map[sel];
  for (const [id, i] of Object.entries(FIELDS)) { $(id).disabled = !q; $(id).value = q ? Math.round(q[i]*10)/10 : ''; }
  if (q) $('kind').value = q[6];
  $('info').textContent = `${map.length} of 60 pieces.` + (map.some(spawnable) ? '' : ' Add a flat, still, safe platform to play it.');
}
function remember(before) { if (JSON.stringify(map) !== before) { past.push(before); future = []; } changed(); }
function edit(fn) { const before = JSON.stringify(map); fn(); remember(before); }
const travel = (from, to) => { if (from.length) { to.push(JSON.stringify(map)); map = JSON.parse(from.pop()); sel = -1; changed(); } };
const remove = () => edit(() => { if (map[sel]) map.splice(sel, 1); sel = -1; });
const copy = () => edit(() => { const q = map[sel]; if (q) sel = add([q[0]+20, q[1]+20, ...q.slice(2)]); });
// [resize handle, tilt handle]
function handles([x, y, w, h, , , , tilt]) {
  const r = tilt*Math.PI/180, co = Math.cos(r), si = Math.sin(r), p = (u, v) => [x+w/2 + u*co - v*si, y+h/2 + u*si + v*co];
  return [p(w/2, h/2), p(0, -h/2 - 24)];
}
const on = ([x, y], [a, b]) => Math.hypot(x-a, y-b) < 12;
c.onpointerdown = e => {
  const pt = at(e), [x, y] = pt, h = map[sel] && handles(map[sel]);
  c.setPointerCapture(e.pointerId); c.focus();
  drag = { before: JSON.stringify(map) };
  if (h && on(pt, h[0])) drag.type = 'size';
  else if (h && on(pt, h[1])) drag.type = 'tilt';
  else {
    sel = platsAt(map, 0).findLastIndex(pl => on(pt, nearest(pl, x, y)));
    Object.assign(drag, sel >= 0 ? { type: 'move', dx: x-map[sel][0], dy: y-map[sel][1] } : { type: 'draw', x: snap(x), y: snap(y) });
  }
  changed();
};
c.onpointermove = e => {
  const [x, y] = hover = at(e), q = map[sel];
  if (!drag) return;
  if (drag.type === 'draw') drag.box = [Math.min(drag.x, snap(x)), Math.min(drag.y, snap(y)), Math.abs(snap(x)-drag.x), Math.max(10, Math.abs(snap(y)-drag.y))];
  else if (drag.type === 'move') { q[0] = snap(x-drag.dx); q[1] = snap(y-drag.dy); }
  else if (drag.type === 'tilt') { const d = Math.round((Math.atan2(y-q[1]-q[3]/2, x-q[0]-q[2]/2)*180/Math.PI + 90)/5)*5; q[7] = d > 180 ? d-360 : d; }
  else if (!q[7]) { q[2] = Math.max(10, snap(x-q[0])); q[3] = Math.max(10, snap(y-q[1])); }
  else {
    const r = q[7]*Math.PI/180, cx = q[0]+q[2]/2, cy = q[1]+q[3]/2;
    const w = Math.max(10, snap(2*Math.abs((x-cx)*Math.cos(r) + (y-cy)*Math.sin(r)))), h = Math.max(10, snap(2*Math.abs((y-cy)*Math.cos(r) - (x-cx)*Math.sin(r))));
    q.splice(0, 4, cx-w/2, cy-h/2, w, h);
  }
  changed();
};
c.onpointerup = c.onpointercancel = () => {
  if (!drag) return;
  const { box, before } = drag; drag = null;
  if (box && box[2] >= 10) {
    sel = add([...box, 0, 4, +$('kind').value, 0]);
    if (sel >= 0 && $('sym').checked && 2*box[0]+box[2] !== W) add(mirrored(map[sel]));
  }
  remember(before);
};
c.onpointerleave = () => hover = null;
addEventListener('keydown', e => {
  if ($('maps').hidden || $('menu').hidden || e.target.matches('input,select')) return;
  const mod = e.ctrlKey || e.metaKey, n = e.shiftKey ? 10 : 1;
  const move = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.code];
  if (mod && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) travel(future, past);
  else if (mod && e.code === 'KeyZ') travel(past, future);
  else if (mod && e.code === 'KeyD') copy();
  else if (e.code === 'Delete' || e.code === 'Backspace') remove();
  else if (move && map[sel]) edit(() => { map[sel][0] += move[0]; map[sel][1] += move[1]; });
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
    if (!Array.isArray(next) || next.length > 60 || !next.every(q => Array.isArray(q) && (q.length === 7 || q.length === 8) && q.every(Number.isFinite))) throw 0;
    edit(() => { map = next.map(full); sel = -1; });
  } catch { $('error').textContent = 'That map code is not valid.'; }
};
function ring(x, y, r, color) { g.beginPath(); g.arc(x, y, r, 0, 7); g.strokeStyle = color; g.lineWidth = 2; g.stroke(); }
function frame(now) {
  requestAnimationFrame(frame);
  if ($('maps').hidden || $('menu').hidden) return;
  g.clearRect(0, 0, W, H);
  const s = +$('grid').value;
  g.fillStyle = '#ffffff10';
  if (s) for (let v = s; v < W; v += s) { g.fillRect(v, 0, 1, H); g.fillRect(0, v, W, 1); }
  g.fillStyle = '#ffb21e40'; g.fillRect(W/2, 0, 1, H);
  drawPlats(g, platsAt(map, $('motion').checked ? now*.0008 : 0));
  if (drag?.box) drawPlats(g, [[...drag.box, +$('kind').value]]);
  if (map.some(spawnable)) { const ps = [{}, {}, {}, {}]; spawn(ps, map); for (const p of ps) ring(p.x, p.y, 16, '#ffb21e99'); }
  const q = map[sel];
  if (q) {
    g.save(); g.translate(q[0]+q[2]/2, q[1]+q[3]/2); g.rotate(q[7]*Math.PI/180);
    g.strokeStyle = '#ffb21e'; g.lineWidth = 2; g.strokeRect(-q[2]/2-3, -q[3]/2-3, q[2]+6, q[3]+6);
    if (q[4]) { g.setLineDash([6, 6]); g.strokeRect(-q[2]/2 - Math.abs(q[4]), -q[3]/2, q[2] + 2*Math.abs(q[4]), q[3]); g.setLineDash([]); }
    g.restore();
    g.fillStyle = '#ffb21e'; for (const [x, y] of handles(q)) g.fillRect(x-6, y-6, 12, 12);
  }
  if (hover && $('testmode').value === 'grapple') ring(hover[0], hover[1], RANGE, '#ffffff55');
}
changed();
listSlots();
requestAnimationFrame(frame);
