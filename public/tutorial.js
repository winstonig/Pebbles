import { step, abilities, hookTarget, RANGE, P } from './sim.js';
import { drawPlats, drawPebble, bitFor, keyName as k, prefs, burst, drawBits, drawRing } from './extras.js';
const $ = id => document.getElementById(id), g = $('tut').getContext('2d');
const stages = [
  { text: () => `Move with ${k(1)} and ${k(2)}. Reach the flag.`, map: [[60,380,680,20]], me: 120, flag: [680,380] },
  { text: () => `Jump with ${k(4)}. Climb to the flag.`, map: [[40,420,270,20],[310,355,180,20],[510,290,250,20]], me: 90, flag: [690,290] },
  { text: () => `Hold ${k(8)} to go heavy, then shove the ball off.`, map: [[150,380,500,20]], me: 220, foe: 540 },
  { text: () => `Jump, then hold ${k(32)} near a block to grapple across.`, mode: 'grapple', map: [[40,400,200,20],[310,270,30,14],[420,270,30,14],[520,400,240,20]], me: 80, flag: [700,400] },
  { text: () => `Hold ${k(32)} to aim, turn with ${k(1)}/${k(2)}, let go to fire.`, mode: 'arrows', map: [[60,400,260,20],[520,400,90,20]], me: 150, foe: 565 },
];
let n = 0, run = null, last = 0, acc = 0;
function load() {
  const s = stages[n], at = (x, color, skin) => { const q = s.map.find(([px,,w]) => x >= px && x <= px+w); return { x, y: q[1]-18, vx: 0, vy: 0, alive: true, grit: 1, air: 1, input: 0, color, skin }; };
  const held = run?.ps[0].input || 0;
  run = { s, ps: [at(s.me, $('color').value, prefs.skin)], t: 0, arrows: [], parts: run?.parts || [], press: -1e9, wait: 0 };
  run.ps[0].input = held;
  if (s.foe) run.ps.push(at(s.foe, '#8b96a8'));
}
function key(e) {
  const b = bitFor(e.code);
  if (!run || !b) return;
  e.preventDefault();
  const p = run.ps[0];
  if (e.type === 'keyup') p.input &= ~b; else { if (b === 32 && !(p.input & 32)) run.press = performance.now(); p.input |= b; }
}
addEventListener('keydown', key); addEventListener('keyup', key);
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now-last)/1000); last = now;
  if ($('tutorial').hidden || $('menu').hidden) { run = null; n = 0; return; }
  if (!run) load();
  const { s, ps } = run, me = ps[0];
  for (acc += dt; acc >= 1/120; acc -= 1/120) { const d = P.pace/120; run.t += d; step(ps, s.map, run.t, d, []); abilities(ps, run.arrows, s.map, s.mode || 'classic', run.t, d, []); }
  const won = s.foe ? !ps[1].alive : Math.abs(me.x-s.flag[0]) < 25 && me.y < s.flag[1] && me.y > s.flag[1]-60;
  if (!run.wait && (won || !me.alive)) { run.wait = now+900; run.won = won && me.alive; const dead = ps.find(p => !p.alive); if (dead) burst(run.parts, dead.x, dead.y, dead.color); }
  else if (run.wait && now > run.wait) { if (run.won) n++; if (n === stages.length) n = 0; load(); }
  g.clearRect(0, 0, 800, 500); drawPlats(g, s.map);
  g.lineWidth = 3; g.strokeStyle = '#ffb21e';
  const line = (a, b, x, y) => { g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); };
  if (s.flag) { const [x, y] = s.flag; line(x, y, x, y-44); g.fillStyle = '#ffb21e'; g.fillRect(x, y-44, 24, 15); }
  for (const a of run.arrows) line(a.x, a.y, a.x-a.vx*.03, a.y-a.vy*.03);
  if (me.hook) line(me.hook.x, me.hook.y, me.x, me.y);
  if (me.charge) line(me.x, me.y, me.x + Math.cos(me.aim)*44, me.y + Math.sin(me.aim)*44);
  for (const p of ps) if (p.alive) { drawPebble(g, p.x, p.y, p.color, p.skin); g.fillStyle = '#ffb21e'; if (p.grip < 1) g.fillRect(p.x-16, p.y+22, 32*p.grip, 4); if (p.heavy) { g.beginPath(); g.arc(p.x, p.y, 14, 0, 7); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); } }
  if (s.mode === 'grapple' && me.alive) drawRing(g, me.x, me.y, RANGE, me.input & 32, now-run.press, me.hook, false, hookTarget(s.map, me.x, me.y));
  drawBits(g, run.parts, dt);
  g.fillStyle = '#eef3ff'; g.textAlign = 'center'; g.font = '700 20px Nunito, sans-serif';
  g.fillText(run.won ? (n === stages.length-1 ? 'Tutorial complete!' : 'Nice!') : s.text(), 400, 60);
  g.font = '14px Nunito, sans-serif'; g.fillText(`Step ${n+1} of ${stages.length}`, 400, 86);
}
requestAnimationFrame(frame);
