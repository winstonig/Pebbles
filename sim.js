export const W = 800, H = 500, R = 16;
// All physics tuning lives here. Units: pixels and seconds.
export const P = {
  gravity: 1150, maxFall: 720, runAccel: 2600, airAccel: 1500, maxRun: 330, groundDrag: 9, airDrag: 0.9,
  jump: 500, jumpCut: 0.55, buffer: 0.12, coyote: 0.11, bounce: 0.7, heavyMass: 3, heavyMove: 0.5, heavyJump: 0.65,
  drain: 0.5, refill: 0.3, lives: 3, safe: 1.8, dash: 560, dashWait: 1.4, jumps: 1,
};
export let Q = P;
export const use = rules => { Q = rules || P; };
export const RULES = [{}, {gravity:650}, {groundDrag:1.5, runAccel:1200}, {bounce:1.5}, {maxRun:480, runAccel:3800}, {jump:680}, {lives:1}, {lives:7}, {dashWait:.35}, {heavyMass:8, drain:.2}, {jumps:4}];
const bump = (p, k) => { if (p.st) p.st[k] = (p.st[k] || 0) + 1; };
// platform: [x, y, width, height, swing distance, swing seconds, deadly]
export const ARENAS = [
  [[150,360,500,24]],
  [[90,340,220,24],[490,340,220,24],[330,240,140,18]],
  [[60,380,160,24],[580,380,160,24],[330,330,140,18,150,4]],
  [[100,400,600,24],[140,280,150,16],[510,280,150,16],[325,180,150,16]],
  [[40,300,200,20],[560,300,200,20],[300,420,200,20],[340,200,120,16]],
  [[120,400,180,20],[500,400,180,20],[330,280,140,18,220,6],[375,455,50,14,0,1,1]],
  [[60,420,140,20],[240,350,140,20],[420,280,140,20],[600,210,140,20]],
  [[200,380,400,24],[40,260,120,16,30,3],[640,260,120,16,-30,3]],
  [[50,390,250,22],[500,390,250,22],[390,250,20,140],[250,180,300,16]],
];
// these list one half; anything off centre is mirrored
ARENAS.push(...[
  [[100,390,200,20],[340,290,120,16]], [[40,420,180,20],[220,320,120,16],[330,220,140,16]], [[150,400,250,22],[60,260,110,16]],
  [[80,360,120,20],[260,430,140,20],[350,250,100,14]], [[60,300,150,18,60,5],[300,420,200,22]], [[120,420,560,22],[385,300,30,120],[150,260,130,14]],
  [[200,300,400,20],[50,420,130,20],[360,180,80,14]], [[70,380,300,20],[240,230,90,14,50,3]], [[170,450,60,14,0,1,1],[60,370,180,20],[320,300,160,18]],
  [[90,200,130,14],[90,400,130,14],[300,300,200,16]], [[20,440,100,18],[160,370,100,18],[300,300,200,18]], [[100,350,140,18],[360,420,80,18],[330,220,140,14,200,7]],
].map(half => half.flatMap(q => { const [x,y,w,h,...r] = q; return 2*x+w === W ? [q] : [q, [W-x-w,y,w,h,...(r.length ? [-r[0], r[1], r[2] || 0] : [])]]; })));
export const platsAt = (map, t) => map.map(([x,y,w,h,s=0,T=1,kill=0]) => [x + s*Math.sin(t*2*Math.PI/T), y, w, h, kill]);

export function spawn(players, map) {
  const still = map.filter(q => !q[4] && !q[6]), per = Math.ceil(players.length / still.length);
  players.forEach((p, k) => {
    const q = still[k % still.length];
    Object.assign(p, { x: q[0] + q[2]*(Math.floor(k/still.length)+.5)/per, y: q[1]-R-2, vx: 0, vy: 0,
      alive: true, lives: Q.lives, safe: Q.safe, dash: 0, jumps: Q.jumps, byT: 0, face: k%2 ? -1 : 1, grit: 1, spent: false, heavy: false, ground: false, held: true, cut: true, air: 1, want: 0, input: 0 });
  });
}

function out(p, map, ev) {
  ev.push('out'); bump(p, 'f');
  if (p.byT > 0) { bump(p.by, 'k'); ev.push(`ko:${p.by.name} knocked out ${p.name}`); p.byT = 0; }
  if (--p.lives <= 0) return void (p.alive = false);
  const still = map.filter(q => !q[4] && !q[6]), q = still[Math.random()*still.length|0];
  Object.assign(p, { x: q[0]+q[2]/2, y: q[1]-130, vx: 0, vy: 0, safe: Q.safe, grit: 1, jumps: Q.jumps });
}

export function step(players, map, t, dt, ev) {
  const now = platsAt(map, t), before = platsAt(map, t - dt);
  const live = players.filter(p => p.alive);
  for (const p of live) {
    const jump = !!(p.input & 4), dir = !!(p.input & 2) - !!(p.input & 1), brace = !!(p.input & 8);
    p.safe -= dt; p.byT -= dt; p.dash -= dt; p.face = dir || p.face;
    if (p.input & 16 && !p.dashed && p.dash <= 0) { p.vx = p.face*Q.dash; p.vy = Math.min(p.vy, -80); p.dash = Q.dashWait; ev.push('jump'); bump(p, 'd'); }
    p.dashed = !!(p.input & 16);
    if (p.ground) p.jumps = Q.jumps;
    // an emptied meter stays off until the key is released
    if (!brace) p.spent = false; else if (p.grit <= 0) p.spent = true;
    p.heavy = brace && !p.spent;
    p.grit = Math.max(0, Math.min(1, p.grit + (p.heavy ? -Q.drain : Q.refill)*dt));
    const a = (p.ground ? Q.runAccel : Q.airAccel) * (p.heavy ? Q.heavyMove : 1);
    if (dir && p.vx*dir < Q.maxRun) p.vx = dir * Math.min(Q.maxRun, p.vx*dir + a*dt);
    p.vx *= 1 - (p.ground ? (!dir || Math.abs(p.vx) > Q.maxRun ? Q.groundDrag : 0) : Q.airDrag)*dt;
    p.air = p.ground ? 0 : p.air + dt;
    p.want = jump && !p.held ? Q.buffer : p.want - dt;
    if (p.want > 0 && (p.air <= Q.coyote || p.jumps > 0)) {
      if (p.air > Q.coyote) p.jumps--;
      p.vy = -Q.jump * (p.heavy ? Q.heavyJump : 1); p.want = 0; p.air = 1; p.cut = false; ev.push('jump'); bump(p, 'j');
    }
    if (!jump && !p.cut && p.vy < 0) { p.vy *= Q.jumpCut; p.cut = true; }
    p.held = jump;
    p.vy = Math.min(Q.maxFall, p.vy + Q.gravity*(jump && Math.abs(p.vy) < 90 ? .55 : 1)*dt);
    p.x += p.vx*dt; p.y += p.vy*dt; p.ground = false;
    now.forEach(([x,y,w,h,kill], n) => {
      const dx = p.x - Math.max(x, Math.min(p.x, x+w)), dy = p.y - Math.max(y, Math.min(p.y, y+h));
      const d = Math.hypot(dx, dy);
      if (!p.alive || d >= R) return;
      if (kill) { if (p.safe <= 0) out(p, map, ev); return; }
      const nx = d ? dx/d : 0, ny = d ? dy/d : -1, push = d ? R-d : p.y-y+R;
      p.x += nx*push; p.y += ny*push;
      const vn = p.vx*nx + p.vy*ny;
      if (vn < 0) { p.vx -= vn*nx; p.vy -= vn*ny; }
      if (ny < -.6) { p.ground = p.cut = true; p.x += x - before[n][0]; }
    });
  }
  const left = live.filter(p => p.alive);
  for (let k = 0; k < 3; k++) for (let i = 0; i < left.length; i++) for (let j = i+1; j < left.length; j++) {
    const p = left[i], q = left[j], dx = q.x-p.x, dy = q.y-p.y, d = Math.hypot(dx, dy);
    if (d >= 2*R || p.safe > 0 || q.safe > 0) continue;
    const nx = d ? dx/d : 1, ny = d ? dy/d : 0, ip = p.heavy ? 1/Q.heavyMass : 1, iq = q.heavy ? 1/Q.heavyMass : 1;
    const fix = (2*R-d)/(ip+iq);
    p.x -= nx*fix*ip; p.y -= ny*fix*ip; q.x += nx*fix*iq; q.y += ny*fix*iq;
    const rel = (q.vx-p.vx)*nx + (q.vy-p.vy)*ny;
    if (rel >= 0) continue;
    const J = -(1+Q.bounce)*rel/(ip+iq);
    p.by = q; q.by = p; p.byT = q.byT = 3;
    p.vx -= J*ip*nx; p.vy -= J*ip*ny; q.vx += J*iq*nx; q.vy += J*iq*ny;
    if (rel < -150) ev.push('hit');
  }
  for (const p of left) if (p.y > H+40 || p.x < -40 || p.x > W+40) out(p, map, ev);
}
