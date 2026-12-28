export const W = 800, H = 500, R = 16;
// All physics tuning lives here. Units: pixels and seconds.
export const P = {
  gravity: 1100, maxFall: 620, runAccel: 1600, airAccel: 1100, maxRun: 230, groundDrag: 13, airDrag: 1.2,
  jump: 490, jumpCut: 0.55, buffer: 0.12, coyote: 0.11, bounce: 0.5, heavyMass: 3, heavyMove: 0.5, heavyJump: 0.65,
  drain: 0.5, refill: 0.3, lives: 3, safe: 1.8, dash: 420, dashWait: 1.4, jumps: 1,
};
export let Q = P;
export const use = rules => { Q = rules || P; };
export const RULES = [{}, {gravity:650}, {groundDrag:2, runAccel:900}, {bounce:1.2}, {lives:1}, {lives:7}];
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
// 100 quick play maps built from seeds in five mirrored layouts
export const QUICK = Array.from({ length: 100 }, (_, i) => {
  let s = (i + 1) * 7919;
  const r = (a, b) => a + (s = s * 48271 % 2147483647) % (b - a + 1);
  r(0, 1); r(0, 1);
  const mid = (y, w) => [400 - w/2, y, w, 18], pair = (x, y, w) => [[x, y, w, 18], [800-x-w, y, w, 18]];
  const low = r(390, 430), up = low - r(80, 92), top = up - r(80, 88);
  return [
    () => [mid(low, r(360, 540)), ...pair(r(60, 150), up, r(110, 170)), mid(top, r(90, 180))],
    () => [...pair(r(50, 130), low, r(210, 260)), mid(up, r(150, 260))],
    () => [mid(low, r(300, 420)), ...pair(r(40, 110), up, r(120, 170)), ...pair(r(180, 250), top, r(80, 130))],
    () => [mid(low, r(380, 500)), [...mid(up, r(120, 180)), r(100, 200), r(5, 8)], ...pair(r(90, 180), top, r(80, 130))],
    () => [...pair(r(40, 90), low, r(180, 220)), mid(low - r(55, 70), r(200, 280)), ...pair(r(130, 220), top, r(90, 130))],
  ][i % 5]();
});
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
  ev.push('out');
  if (p.byT > 0) { ev.push(`ko:${p.by.name} knocked out ${p.name}`); p.byT = 0; }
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
    if (p.input & 16 && !p.dashed && p.dash <= 0) { p.vx = p.face*Q.dash; p.vy = Math.min(p.vy, -80); p.dash = Q.dashWait; ev.push('jump'); }
    p.dashed = !!(p.input & 16);
    if (p.ground) p.jumps = Q.jumps;
    // an emptied meter stays off until the key is released
    if (!brace) p.spent = false; else if (p.grit <= 0) p.spent = true;
    p.heavy = brace && !p.spent;
    p.grit = Math.max(0, Math.min(1, p.grit + (p.heavy ? -Q.drain : Q.refill)*dt));
    const a = (p.ground ? Q.runAccel : Q.airAccel) * (p.heavy ? Q.heavyMove : 1);
    if (dir && p.vx*dir < Q.maxRun) p.vx = dir * Math.min(Q.maxRun, p.vx*dir + a*dt);
    p.vx = Math.max(-420, Math.min(420, p.vx));
    p.vx *= 1 - (p.ground ? (!dir || Math.abs(p.vx) > Q.maxRun ? Q.groundDrag : 0) : Q.airDrag)*dt;
    p.air = p.ground ? 0 : p.air + dt;
    p.want = jump && !p.held ? Q.buffer : p.want - dt;
    if (p.want > 0 && (p.air <= Q.coyote || p.jumps > 0)) {
      if (p.air > Q.coyote) p.jumps--;
      p.vy = -Q.jump * (p.heavy ? Q.heavyJump : 1); p.want = 0; p.air = 1; p.cut = false; ev.push('jump');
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
      // ledge hop: clipping an edge while steering into it pops you back up
      else if (nx*dir < 0 && p.y < y+10 && p.vy > -60) { p.vy = -280; p.cut = true; p.jumps = Q.jumps; }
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
