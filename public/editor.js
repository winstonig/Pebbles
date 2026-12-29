const $ = id => document.getElementById(id), g = $('ed').getContext('2d');
let map = [], history = [], drag = null, future = [];
export const myMap = () => map;
try { map = JSON.parse(localStorage.getItem('map')) || []; } catch {}
export const customMap = () => $('usemap').checked && map.length ? map : null;
const snap = v => Math.round(v/10)*10;
const at = e => { const r = $('ed').getBoundingClientRect(); return [snap((e.clientX-r.left)*800/r.width), snap((e.clientY-r.top)*500/r.height)]; };
function draw(extra) {
  g.clearRect(0, 0, 800, 500);
  g.fillStyle = '#14233b18';
  for (let x = 50; x < 800; x += 50) g.fillRect(x, 0, 1, 500);
  for (let y = 50; y < 500; y += 50) g.fillRect(0, y, 800, 1);
  for (const [x,y,w,h,,,kill] of extra ? [...map, extra] : map) { g.fillStyle = kill ? '#ff3b3b' : '#14233b'; g.fillRect(x,y,w,h); }
}
const save = () => { try { localStorage.setItem('map', JSON.stringify(map)); } catch {} draw(); };
const remember = () => { history.push(JSON.stringify(map)); future = []; };
const box = ([x,y]) => [Math.min(x,drag.x), Math.min(y,drag.y), Math.max(10,Math.abs(x-drag.x)), Math.max(10,Math.abs(y-drag.y)), drag.swing, drag.swing ? 4 : 1, drag.kill];
$('ed').onpointerdown = e => {
  const [x,y] = at(e), tool = $('tool').value;
  const i = map.findLastIndex(q => x >= q[0] && x <= q[0]+q[2] && y >= q[1] && y <= q[1]+q[3]);
  if ((tool === 'erase' || tool === 'move') && i < 0) return;
  remember();
  if (tool === 'erase') { map.splice(i, 1); return save(); }
  $('ed').setPointerCapture(e.pointerId);
  drag = tool === 'move' ? { i, dx: x-map[i][0], dy: y-map[i][1] } : { x, y, kill: tool === 'hazard' ? 1 : 0, swing: tool === 'mover' ? 100 : 0 };
};
$('ed').onpointermove = e => {
  if (!drag) return;
  const [x,y] = at(e);
  if ('i' in drag) { map[drag.i][0] = x-drag.dx; map[drag.i][1] = y-drag.dy; draw(); } else draw(box([x,y]));
};
$('ed').onpointerup = e => {
  if (!drag) return;
  if (!('i' in drag) && map.length < 40) map.push(box(at(e)));
  drag = null; save();
};
$('ed').onpointercancel = () => { drag = null; save(); };
$('undo').onclick = () => { if (history.length) { future.push(JSON.stringify(map)); map = JSON.parse(history.pop()); save(); } };
$('redo').onclick = () => { if (future.length) { history.push(JSON.stringify(map)); map = JSON.parse(future.pop()); save(); } };
$('mirror').onclick = () => { remember(); const has = new Set(map.map(String)); map = [...map, ...map.map(([x,y,w,h,...r]) => [800-x-w,y,w,h,...r]).filter(q => !has.has(String(q)))].slice(0, 40); save(); };
$('export').onclick = () => { $('mapcode').value = JSON.stringify(map); navigator.clipboard?.writeText($('mapcode').value); };
$('import').onclick = () => {
  try {
    const next = JSON.parse($('mapcode').value);
    if (!Array.isArray(next) || next.length > 40 || !next.every(q => Array.isArray(q) && q.length === 7 && q.every(Number.isFinite))) throw 0;
    remember(); map = next; save();
  } catch { $('error').textContent = 'That map code is not valid.'; }
};
$('clear').onclick = () => { remember(); map = []; save(); };
draw();
