export const W = 800, H = 500, R = 16;
// All physics tuning lives here. Units: pixels and seconds. Movement is momentum based.
export const P = {
  gravity: 900, maxFall: 700, runAccel: 850, airAccel: 520, maxRun: 240, friction: 2, drag: 0.35,
  jump: 400, coyote: 0.06, dive: 900, rebound: 0.25, bounce: 0.95, kick: 170,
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
].map(both));
// 100 quick play maps built from seeds in five mirrored layouts
export const QUICK = Array.from({ length: 100 }, (_, i) => {
  let s = (i + 1) * 7919;
  const r = (a, b) => a + (s = s * 48271 % 2147483647) % (b - a + 1);
  r(0, 1); r(0, 1);
  const mid = (y, w) => [400 - w/2, y, w, 18], pair = (x, y, w) => [[x, y, w, 18], [800-x-w, y, w, 18]];
  const low = r(390, 430), up = low - r(58, 68), top = up - r(58, 66);
  return [
    () => [mid(low, r(360, 540)), ...pair(r(60, 150), up, r(110, 170)), mid(top, r(90, 180))],
    () => [...pair(r(50, 130), low, r(210, 260)), mid(up, r(150, 260))],
    () => [mid(low, r(300, 420)), ...pair(r(40, 110), up, r(120, 170)), ...pair(r(180, 250), top, r(80, 130))],
    () => [mid(low, r(380, 500)), [...mid(up, r(120, 180)), r(100, 200), r(5, 8)], ...pair(r(90, 180), top, r(80, 130))],
    () => [...pair(r(40, 90), low, r(180, 220)), mid(low - r(55, 70), r(200, 280)), ...pair(r(130, 220), top, r(90, 130))],
  ][i % 5]();
});
export const platsAt = (map, t) => map.map(([x,y,w,h,s=0,T=1,kill=0,a=0,v=0,r=0]) => { const m = Math.sin(t*2*Math.PI/T); return [x + s*m, y + v*m, w, h, kill, a + r*t]; });

export function spawn(players, map) {
  const still = map.filter(spawnable), roomy = still.filter(q => q[2] >= 60), spots = roomy.length ? roomy : still, per = Math.ceil(players.length / spots.length);
  players.forEach((p, k) => {
    const q = spots[k % spots.length];
    Object.assign(p, { x: q[0] + q[2]*(Math.floor(k/spots.length)+.5)/per, y: q[1]-R-2, vx: 0, vy: 0,
      alive: true, grit: 1, spent: false, heavy: false, ground: false, air: 1, input: 0, charge: 0, hook: null, cool: 0, ang: 0, grip: 1, tired: false });
  });
}

export function step(players, map, t, dt, ev) {
  const now = platsAt(map, t), before = platsAt(map, t - dt);
  const live = players.filter(p => p.alive);
  for (const p of live) {
    const up = !p.vtol && !!(p.input & 4), down = !!(p.input & 16), dir = p.vtol || p.charge || (p.hook && !p.ground) ? 0 : !!(p.input & 2) - !!(p.input & 1), brace = !!(p.input & 8);
    // an emptied meter stays off until the key is released
    if (!brace) p.spent = false; else if (p.grit <= 0) p.spent = true;
    p.heavy = brace && !p.spent;
    p.grit = Math.max(0, Math.min(1, p.grit + (p.heavy ? -P.drain : P.refill)*dt));
    if (dir && p.vx*dir < P.maxRun) p.vx += dir * (p.ground ? (p.ice ? 200 : P.runAccel) : P.airAccel) * (p.heavy ? P.heavyMove : 1) * dt;
    p.vx *= 1 - (p.hook && !p.ground ? 0 : p.ground && !dir && !p.ice ? P.friction : P.drag)*dt;
    p.air = p.ground ? 0 : p.air + dt;
    if (up && p.air <= P.coyote) { p.vy = -P.jump * (p.heavy ? P.heavyJump : 1); p.air = 1; ev.push('jump'); }
    const vy0 = p.vy; p.vy = Math.min(P.maxFall, p.vy + (P.gravity + (down && !p.hook ? P.dive : 0))*dt);
    p.x += p.vx*dt; p.y += (vy0+p.vy)/2*dt; p.ground = false; p.ice = false;
    now.forEach((pl, n) => {
      const [x,yy,,,kill] = pl, [qx, qy, depth, ux, uy] = nearest(pl, p.x, p.y);
      const dx = p.x-qx, dy = p.y-qy, d = Math.hypot(dx, dy);
      if (!p.alive || d >= R) return;
      if (kill === 1) { p.alive = false; ev.push('out'); return; }
      const inside = d < 1e-6, nx = inside ? ux : dx/d, ny = inside ? uy : dy/d, push = inside ? depth+R : R-d;
      p.x += nx*push; p.y += ny*push;
      const vn = p.vx*nx + p.vy*ny;
      if (vn < 0) {
        // bouncy pieces throw you back out, never gently
        const out = kill === 2 ? Math.max(420, -.9*vn) : vn < -220 ? -P.rebound*vn : 0;
        p.vx += (out-vn)*nx; p.vy += (out-vn)*ny;
        if (kill === 2) ev.push('jump');
      }
      if (ny < -.6 && kill !== 2) { p.ground = true; p.ice = kill === 3; p.x += x - before[n][0]; p.y += Math.max(0, yy - before[n][1]); }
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
    J *= 1 + Math.min(.45, .5*rel*rel/(700*700)); // harder hits carry kinetic energy (speed squared) // fast hits carry more energy
    p.vx -= J*ip*nx; p.vy -= J*ip*ny; q.vx += J*iq*nx; q.vy += J*iq*ny;
    if (rel < -90) ev.push('hit');
  }
  for (const p of left) if (p.y > H+40 || p.x < -40 || p.x > W+40) { p.alive = false; ev.push('out'); }
}

export const levelOf = xp => 1 + Math.floor(Math.sqrt((xp || 0) / 20));
export const xpFor = level => 20 * (level - 1) ** 2;

export const MODES = { classic: 'Classic', arrows: 'Arrows', death: 'Death arrows', grapple: 'Grapple', vtol: 'VTOL', football: 'Football' };
// high beams so grapplers always have something to swing from
export const withBeams = map => [...map, [150,110,90,12,0,1,0], [W-240,110,90,12,0,1,0]];
export function abilities(players, arrows, map, mode, t, dt, ev) {
  const live = players.filter(p => p.alive), plats = platsAt(map, t), bow = mode === 'arrows' || mode === 'death';
  for (const p of live) {
    const held = !!(p.input & 32);
    p.cool = Math.max(0, (p.cool || 0) - dt);
    if (bow && held && !p.cool) {
      if (!p.charge) { p.aim = p.vx < 0 ? Math.PI + .3 : -.3; p.turn = 0; }
      p.turn += ((!!(p.input & 2) - !!(p.input & 1))*3.5 - p.turn)*Math.min(1, 12*dt); p.aim += p.turn*dt;
      p.charge = Math.min(1, (p.charge || 0) + dt*1.4);
    } else if (bow && p.charge) {
      const v = 300 + 600*p.charge, c = Math.cos(p.aim), s = Math.sin(p.aim);
      arrows.push({ x: p.x + c*20, y: p.y + s*20, vx: c*v, vy: s*v, by: p, life: 3 });
      p.charge = 0; p.cool = .5; ev.push('jump');
    }
    if (p.y < R) { p.y = R; p.vy = Math.max(0, p.vy); } // ceiling: nobody leaves the top of the screen
    p.vtol = mode === 'vtol';
    if (p.vtol) {
      p.ang = (p.ang || 0) + (!!(p.input & 2) - !!(p.input & 1))*3.5*dt;
      if (p.input & 4) { p.vx += Math.sin(p.ang)*1500*dt; p.vy = Math.max(-450, p.vy - Math.cos(p.ang)*1500*dt); }
    }
    if (mode !== 'grapple') continue;
    if (!held) { if (p.hook && !p.ground) { p.vx *= 1.16; p.vy *= 1.16; } p.hook = null; p.tired = false; }
    else if (!p.hook && !p.cool && !p.tired) {
      const found = hookTarget(plats, p.x, p.y);
      if (found) { const [n, hx, hy, len] = found; p.hook = { n, ox: hx - plats[n][0], oy: hy - plats[n][1], len }; }
    }
    if (!p.cool) p.slam = false;
    const near = live.filter(o => o !== p && (!p.team || o.team !== p.team) && Math.hypot(o.x-p.x, o.y-p.y) < 2*R+2), slam = near.some(o => o.heavy);
    // a touch cuts you loose; a heavy one (even just after) locks the grapple for 6 seconds
    if (near.length && (p.hook || (slam && held && p.cool && !p.slam))) { p.slam = slam; p.hook = null; p.cool = slam ? 6*P.pace : .8; }
    // the grapple has its own meter, with the same timing as heavy
    p.grip = Math.max(0, Math.min(1, (p.grip ?? 1) + (p.hook ? -P.drain : P.refill)*dt));
    if (p.hook && !p.grip) { p.hook = null; p.tired = true; }
    const k = p.hook;
    if (!k) continue;
    const ox = k.x, oy = k.y;
    k.x = plats[k.n][0] + k.ox; k.y = plats[k.n][1] + k.oy;
    const ax = ox === undefined ? 0 : (k.x-ox)/dt, ay = oy === undefined ? 0 : (k.y-oy)/dt;
    const L = k.len;
    k.len = Math.max(24, Math.min(RANGE, k.len + (!!(p.input & 16) - !!(p.input & 4))*130*dt));
    const dx = p.x-k.x, dy = p.y-k.y, d = Math.hypot(dx, dy) || 1, nx = dx/d, ny = dy/d;
    // reeling in keeps angular momentum, so a shorter rope swings faster
    if (k.len < L && !p.ground) { const w = ((p.vy-ay)*nx - (p.vx-ax)*ny)*(L/k.len - 1); p.vx -= ny*w; p.vy += nx*w; }
    // firm rope: only the outward speed is removed, so swings keep their momentum without bouncing
    if (d > k.len) {
      const fix = Math.min(d-k.len, 240*dt), out = (p.vx-ax)*nx + (p.vy-ay)*ny;
      p.x -= nx*fix; p.y -= ny*fix;
      if (out > 0) { const s0 = Math.hypot(p.vx, p.vy); p.vx -= out*nx; p.vy -= out*ny;
        const keep = Math.min(1.06, s0/(Math.hypot(p.vx, p.vy) || 1)); p.vx *= keep; p.vy *= keep; } // rope turns speed, keeps energy
    }
    const dir = !!(p.input & 2) - !!(p.input & 1);
    if (!p.ground && ny > 0) { p.vx += dir*ny*780*dt; p.vy -= dir*nx*780*dt; }
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 880) { p.vx *= 880/speed; p.vy *= 880/speed; }
  }
  for (let i = arrows.length-1; i >= 0; i--) {
    const a = arrows[i];
    a.vy += P.gravity*.5*dt; a.x += a.vx*dt; a.y += a.vy*dt; a.life -= dt;
    const hit = live.find(p => p.alive && (p !== a.by || a.life < 2.7) && Math.hypot(p.x-a.x, p.y-a.y) < R+3);
    if (hit && mode === 'death') { hit.alive = false; ev.push('out'); }
    else if (hit) { const m = hit.heavy ? P.heavyMass : 1; hit.vx += a.vx*.45/m; hit.vy += (a.vy*.45 - 120)/m; ev.push('hit'); }
    if (hit || a.life <= 0 || a.y > H+60 || plats.some(pl => { const [x, y] = nearest(pl, a.x, a.y); return Math.hypot(a.x-x, a.y-y) < 3; })) arrows.splice(i, 1);
  }
}

function both(half) {
  return half.flatMap(q => { const [x,y,w,h,...r] = q; return 2*x+w === W ? [q] : [q, [W-x-w,y,w,h,...(r.length ? [-r[0], r[1], r[2] || 0] : [])]]; });
}
// each mode has its own arenas (one half listed, then mirrored); narrow blocks are never spawn spots
export const MAPS = {
  classic: ARENAS,
  // arrows: open edges to knock people off, a little cover
  arrows: [
    [[60,400,240,22],[180,340,16,60],[340,280,120,16],[90,250,120,14]],
    [[50,430,190,20],[90,320,140,16],[50,200,110,16],[300,370,200,18],[340,230,120,14]],
    [[80,350,70,130],[220,400,70,80],[365,300,70,180]],
    [[80,420,640,22],[190,360,18,60],[110,300,130,14],[330,320,140,14],[340,200,120,14]],
    [[60,390,200,20],[330,310,140,16,170,7],[110,260,110,14],[340,160,120,14]],
    [[30,440,140,18],[170,370,110,16],[290,300,80,14],[340,440,120,18],[350,190,100,14]],
  ].map(both),
  // death arrows: one hit kills, so plenty to hide behind
  death: [
    [[40,430,720,20],[170,360,16,70],[392,360,16,70],[100,290,120,14],[300,300,80,14],[340,190,120,14]],
    [[60,430,240,18],[120,340,140,14],[60,250,140,14],[340,340,120,14],[340,190,120,14]],
    [[60,420,680,20],[240,290,14,80],[330,200,14,80],[393,290,14,80],[90,310,100,14],[150,210,100,14]],
    [[60,380,80,120],[250,300,16,100],[330,420,140,18],[180,210,110,14],[340,310,120,14]],
    [[60,420,220,20],[340,350,120,14],[392,210,16,100],[80,300,120,14],[200,200,100,14]],
    [[40,440,260,20],[150,370,16,70],[90,320,140,14],[290,220,16,90],[340,250,120,14],[340,150,120,14]],
  ].map(both),
  // grapple: wide gaps, with small high blocks to swing from
  grapple: [
    [[40,420,130,20],[190,240,40,12],[380,200,40,12],[345,430,110,18]],
    [[30,330,150,20],[220,190,40,12],[380,240,40,12],[345,440,110,16]],
    [[50,430,140,18],[140,240,30,30],[270,200,30,30],[360,260,80,14],[340,430,120,16]],
    [[40,400,150,20],[340,390,120,16,190,8],[190,230,40,12],[375,180,50,12]],
    [[40,300,150,18],[200,470,400,16,0,1,1],[220,160,40,12],[380,240,40,12]],
    [[70,440,110,16],[130,280,50,12],[260,250,50,12],[375,200,50,12],[340,350,120,14]],
  ].map(both),
};

export const RANGE = 70;
export const spawnable = q => !q[4] && !q[8] && !q[9] && q[6] !== 1 && q[6] !== 2 && !q[7];
// closest point on a (possibly tilted) piece, plus how deep and which way out if the point is inside
export function nearest([x,y,w,h,,a=0], px, py) {
  const r = a*Math.PI/180, c = Math.cos(r), s = Math.sin(r), cx = x+w/2, cy = y+h/2;
  const u = (px-cx)*c + (py-cy)*s, v = (py-cy)*c - (px-cx)*s;
  const qu = Math.max(-w/2, Math.min(u, w/2)), qv = Math.max(-h/2, Math.min(v, h/2));
  return [cx + qu*c - qv*s, cy + qu*s + qv*c, v + h/2, s, -c];
}
// what the grapple would grab from here: [piece, x, y, distance]; anything overhead wins
export function hookTarget(plats, px, py) {
  let best = null, score = Infinity;
  plats.forEach((pl, n) => {
    if (pl[4] === 1) return;
    const [x, y] = nearest(pl, px, py), d = Math.hypot(x-px, y-py), rank = d + (y < py-20 ? 0 : RANGE);
    if (d > R+2 && d <= RANGE && rank < score) { score = rank; best = [n, x, y, d]; }
  });
  return best;
}
// ledges sit closer together to suit the jump height
for (const list of Object.values(MAPS)) for (const m of list) {
  const base = Math.max(...m.map(q => q[1]));
  for (const q of m) { q[1] = Math.round(base - (base-q[1])*.72); if (q[3] > 30) q[3] = Math.round(q[3]*.72); }
}
MAPS.vtol = MAPS.classic;
MAPS.football = [[[0,440,800,20], [0,330,80,12], [720,330,80,12]]];
// moves the ball; returns the team that scored (1 attacks right, 2 attacks left)
export function football(b, players, map, dt, ev) {
  b.vy += P.gravity*.6*dt; b.x += b.vx*dt; b.y += b.vy*dt; b.vx *= 1 - .3*dt;
  for (const pl of map) {
    const [x, y] = nearest(pl, b.x, b.y), d = Math.hypot(b.x-x, b.y-y);
    if (!d || d >= 20) continue;
    const nx = (b.x-x)/d, ny = (b.y-y)/d, vn = b.vx*nx + b.vy*ny;
    b.x += nx*(20-d); b.y += ny*(20-d);
    if (vn < 0) { b.vx -= 1.7*vn*nx; b.vy -= 1.7*vn*ny; }
  }
  for (const p of players) {
    if (!p.alive) continue;
    p.x = Math.max(R, Math.min(W-R, p.x));
    const d = Math.hypot(b.x-p.x, b.y-p.y);
    if (!d || d >= R+20) continue;
    const nx = (b.x-p.x)/d, ny = (b.y-p.y)/d, rel = (b.vx-p.vx)*nx + (b.vy-p.vy)*ny, j = rel*(p.heavy ? 2.2 : 1.7);
    b.x += nx*(R+20-d); b.y += ny*(R+20-d); b.by = p.id;
    if (rel < 0) { b.vx -= j*nx; b.vy -= j*ny; if (rel < -90) ev.push('hit'); }
  }
  if (b.y > 342 && (b.x < 40 || b.x > W-40)) return b.x < 40 ? 2 : 1;
  if (b.x < 20 || b.x > W-20) { b.vx = (b.x < 20 ? 1 : -1)*Math.abs(b.vx); b.x = Math.max(20, Math.min(W-20, b.x)); }
  if (b.y > 540) Object.assign(b, { x: 400, y: 200, vx: 0, vy: 0 });
  if (b.y < 20) { b.y = 20; b.vy = Math.abs(b.vy); }
  return 0;
}
// simple brawler for the menu backdrop and the editor's sparring ball
export function drive(p, ps, map) {
  const foe = ps.filter(o => o !== p && o.alive).sort((a, b) => Math.abs(a.x-p.x) - Math.abs(b.x-p.x))[0];
  if (!foe || !p.alive) return;
  const floor = x => map.some(([px, py, w]) => x > px && x < px+w && py > p.y);
  let d = foe.x < p.x ? -1 : 1;
  if (!floor(p.x + d*45)) d = floor(p.x) ? 0 : p.x < W/2 ? 1 : -1;
  p.input = (d < 0 ? 1 : d > 0 ? 2 : 0) | (foe.y < p.y-30 || !floor(p.x) ? 4 : 0) | (Math.abs(foe.x-p.x) < 50 ? 8 : 0);
}
