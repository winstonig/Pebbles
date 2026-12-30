export const W = 800, H = 500, R = 16;
// All physics tuning lives here. Units: pixels and seconds. Movement is momentum based.
export const P = {
  gravity: 900, maxFall: 700, runAccel: 850, airAccel: 520, maxRun: 240, friction: 2, drag: 0.35,
  jump: 480, coyote: 0.06, dive: 900, rebound: 0.25, bounce: 0.95, kick: 170,
  pace: 0.8, heavyMass: 3, heavyMove: 0.5, heavyJump: 0.65, drain: 0.5, refill: 0.25,
};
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
  [[100,390,200,20],[340,290,120,16]], [[40,420,180,20],[220,320,120,16],[330,220,140,16]], [[150,400,250,22],[60,290,110,16]],
  [[80,360,120,20],[260,430,140,20],[350,250,100,14]], [[60,300,150,18,60,5],[300,420,200,22]], [[120,420,560,22],[385,300,30,120],[150,260,130,14]],
  [[200,300,400,20],[50,420,130,20],[360,180,80,14]], [[70,380,300,20],[240,260,90,14,50,3]], [[170,450,60,14,0,1,1],[60,370,180,20],[320,300,160,18]],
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
      alive: true, grit: 1, spent: false, heavy: false, ground: false, air: 1, input: 0, charge: 0, hook: null, cool: 0 });
  });
}

export function step(players, map, t, dt, ev) {
  const now = platsAt(map, t), before = platsAt(map, t - dt);
  const live = players.filter(p => p.alive);
  for (const p of live) {
    const up = !!(p.input & 4), down = !!(p.input & 16), dir = p.charge ? 0 : !!(p.input & 2) - !!(p.input & 1), brace = !!(p.input & 8);
    // an emptied meter stays off until the key is released
    if (!brace) p.spent = false; else if (p.grit <= 0) p.spent = true;
    p.heavy = brace && !p.spent;
    p.grit = Math.max(0, Math.min(1, p.grit + (p.heavy ? -P.drain : P.refill)*dt));
    if (dir && p.vx*dir < P.maxRun) p.vx += dir * (p.ground ? P.runAccel : P.airAccel) * (p.heavy ? P.heavyMove : 1) * dt;
    p.vx *= 1 - (p.ground && !dir ? P.friction : P.drag)*dt;
    p.air = p.ground ? 0 : p.air + dt;
    if (up && p.air <= P.coyote) { p.vy = -P.jump * (p.heavy ? P.heavyJump : 1); p.air = 1; ev.push('jump'); }
    p.vy = Math.min(P.maxFall, p.vy + (P.gravity + (down ? P.dive : 0))*dt);
    p.x += p.vx*dt; p.y += p.vy*dt; p.ground = false;
    now.forEach(([x,y,w,h,kill], n) => {
      const dx = p.x - Math.max(x, Math.min(p.x, x+w)), dy = p.y - Math.max(y, Math.min(p.y, y+h));
      const d = Math.hypot(dx, dy);
      if (!p.alive || d >= R) return;
      if (kill) { p.alive = false; ev.push('out'); return; }
      const nx = d ? dx/d : 0, ny = d ? dy/d : -1, push = d ? R-d : p.y-y+R;
      p.x += nx*push; p.y += ny*push;
      const vn = p.vx*nx + p.vy*ny;
      if (vn < 0) { const k = vn < -220 ? 1 + P.rebound : 1; p.vx -= k*vn*nx; p.vy -= k*vn*ny; }
      if (ny < -.6) { p.ground = true; p.x += x - before[n][0]; }
    });
  }
  const left = live.filter(p => p.alive);
  for (let k = 0; k < 3; k++) for (let i = 0; i < left.length; i++) for (let j = i+1; j < left.length; j++) {
    const p = left[i], q = left[j], dx = q.x-p.x, dy = q.y-p.y, d = Math.hypot(dx, dy);
    if (d >= 2*R) continue;
    const nx = d ? dx/d : 1, ny = d ? dy/d : 0, ip = p.heavy ? 1/P.heavyMass : 1, iq = q.heavy ? 1/P.heavyMass : 1;
    const fix = (2*R-d)/(ip+iq);
    p.x -= nx*fix*ip; p.y -= ny*fix*ip; q.x += nx*fix*iq; q.y += ny*fix*iq;
    if (ny > .6) p.ground = true; else if (ny < -.6) q.ground = true;
    const rel = (q.vx-p.vx)*nx + (q.vy-p.vy)*ny;
    if (rel >= 0) continue;
    // real impacts always kick apart; soft ones stay calm so you can stand on heads
    let J = -(rel < -40 ? 1+P.bounce : 1)*rel;
    if (rel < -40 && Math.abs(ny) < .7) J = Math.max(J, P.kick-rel);
    J /= ip+iq;
    p.vx -= J*ip*nx; p.vy -= J*ip*ny; q.vx += J*iq*nx; q.vy += J*iq*ny;
    if (rel < -90) ev.push('hit');
  }
  for (const p of left) if (p.y > H+40 || p.x < -40 || p.x > W+40) { p.alive = false; ev.push('out'); }
}

export const levelOf = xp => 1 + Math.floor(Math.sqrt((xp || 0) / 20));
export const xpFor = level => 20 * (level - 1) ** 2;

export const MODES = { classic: 'Classic', arrows: 'Arrows', death: 'Death arrows', grapple: 'Grapple' };
// high beams so grapplers always have something to swing from
export const withBeams = map => [...map, [150,110,90,12,0,1,0], [W-240,110,90,12,0,1,0]];
export function abilities(players, arrows, map, mode, t, dt, ev) {
  const live = players.filter(p => p.alive), plats = platsAt(map, t), bow = mode === 'arrows' || mode === 'death';
  for (const p of live) {
    const held = !!(p.input & 32);
    p.cool = Math.max(0, (p.cool || 0) - dt);
    if (bow && held && !p.cool) {
      if (!p.charge) p.aim = p.vx < 0 ? Math.PI + .3 : -.3;
      p.aim += (!!(p.input & 2) - !!(p.input & 1))*3.5*dt;
      p.charge = Math.min(1, (p.charge || 0) + dt*1.4);
    } else if (bow && p.charge) {
      const v = 300 + 600*p.charge, c = Math.cos(p.aim), s = Math.sin(p.aim);
      arrows.push({ x: p.x + c*20, y: p.y + s*20, vx: c*v, vy: s*v, by: p, life: 3 });
      p.charge = 0; p.cool = .5; ev.push('jump');
    }
    if (p.y < R) { p.y = R; p.vy = Math.max(0, p.vy); } // ceiling: nobody leaves the top of the screen
    if (mode !== 'grapple') continue;
    if (!held) p.hook = null;
    else if (!p.hook && !p.cool) {
      let best = 300;
      plats.forEach(([x,y,w,h,kill], n) => {
        const hx = Math.max(x, Math.min(p.x, x+w)), hy = Math.max(y, Math.min(p.y, y+h)), d = Math.hypot(hx-p.x, hy-p.y);
        if (!kill && hy < p.y-20 && d < best) { best = d; p.hook = { n, ox: hx-x, oy: hy-y, len: d }; }
      });
    }
    const k = p.hook;
    if (!k) continue;
    k.x = plats[k.n][0] + k.ox; k.y = plats[k.n][1] + k.oy;
    k.len = Math.max(40, Math.min(300, k.len + (!!(p.input & 16) - !!(p.input & 4))*120*dt));
    const dx = p.x-k.x, dy = p.y-k.y, d = Math.hypot(dx, dy);
    if (d > k.len) {
      const nx = dx/d, ny = dy/d, out = Math.max(0, p.vx*nx + p.vy*ny);
      p.x = k.x + nx*k.len; p.y = k.y + ny*k.len; p.vx -= out*nx; p.vy -= out*ny;
    }
    // a rival's touch cuts you loose
    if (live.some(o => o !== p && (!p.team || o.team !== p.team) && Math.hypot(o.x-p.x, o.y-p.y) < 2*R+2)) { p.hook = null; p.cool = .8; }
  }
  for (let i = arrows.length-1; i >= 0; i--) {
    const a = arrows[i];
    a.vy += P.gravity*.5*dt; a.x += a.vx*dt; a.y += a.vy*dt; a.life -= dt;
    const hit = live.find(p => p.alive && (p !== a.by || a.life < 2.7) && Math.hypot(p.x-a.x, p.y-a.y) < R+3);
    if (hit && mode === 'death') { hit.alive = false; ev.push('out'); }
    else if (hit) { const m = hit.heavy ? P.heavyMass : 1; hit.vx += a.vx*.45/m; hit.vy += (a.vy*.45 - 120)/m; ev.push('hit'); }
    if (hit || a.life <= 0 || a.y > H+60 || plats.some(([x,y,w,h]) => a.x >= x && a.x <= x+w && a.y >= y && a.y <= y+h)) arrows.splice(i, 1);
  }
}
