import http from 'node:http';
import { auth, save, grant, isVerified, isOwner } from './accounts.js';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { P, MAPS, QUICK, step, spawn, platsAt, levelOf, MODES, withBeams, abilities, spawnable, football } from './sim.js';

const server = http.createServer(async (req, res) => {
  const sound = req.url.match(/^\/sounds\/(jump|hit|out|win|music)\.mp3$/);
  if (sound) return readFile(new URL(`public/sounds/${sound[1]}.mp3`, import.meta.url))
    .then(b => res.writeHead(200, { 'content-type': 'audio/mpeg' }).end(b), () => res.writeHead(404).end());
  const file = { '/': 'index.html', '/client.js': 'client.js', '/editor.js': 'editor.js', '/extras.js': 'extras.js', '/sim.js': '../sim.js', '/tutorial.js': 'tutorial.js' }[req.url.split('?')[0]];
  if (!file) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': (file.endsWith('js') ? 'text/javascript' : 'text/html') + ';charset=utf-8' });
  res.end(await readFile(new URL('public/' + file, import.meta.url)));
});
const wss = new WebSocketServer({ server, maxPayload: 4096 });
const clean = m => Array.isArray(m) && m.length <= 60 && m.every(q => Array.isArray(q) && q.length >= 7 && q.length <= 10 && q.every(Number.isFinite) && q[2] >= 10 && q[3] >= 10 && q[5] > 0) && m.some(spawnable) ? m : null;
const rooms = new Map();
const cleanSkin = s => Array.isArray(s) ? s.filter(l => Array.isArray(l) && (l.length === 5 || (l.length === 6 && Number.isFinite(l[5]) && Math.abs(l[5]) <= 180)) && [0,1,2,3,4,5].includes(l[0]) && l.slice(1,4).every(n => Number.isFinite(n) && Math.abs(n) <= 32) && /^#[0-9a-f]{6}$/i.test(l[4])).slice(0, 16) : [];
let nextId = 1;
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const list = r => [...r.players.values()];
const TEAMS = ['', 'Red', 'Blue', 'Green', 'Yellow'];
const side = p => p.team || -p.id;
const playing = r => list(r).filter(p => p.team >= 0);
const sides = r => new Set(playing(r).map(side)).size;
const host = r => r.quick ? null : list(r).find(p => p.id === r.boss) || list(r).find(p => !p.bot);
const tell = (r, from, text, v) => { for (const ws of r.players.keys()) send(ws, { t: 'chat', from, text, v }); };
const humans = r => list(r).filter(p => !p.bot);
const bot = n => ({ id: nextId++, bot: true, team: 0, score: 0, alive: false, input: 0, name: `Bot ${n}`, color: '#b8b0d0' });
// quick play keeps at least four pebbles, swapping bots out as people arrive
function fill(r) {
  const bots = [...r.players].filter(([, p]) => p.bot);
  for (let n = r.players.size; n < 4; n++) r.players.set({}, bot(n));
  for (let n = r.players.size; n > 4 && bots.length; n--) r.players.delete(bots.pop()[0]);
}
// bots: chase, but steer back early because momentum carries them
const modeOf = m => Object.hasOwn(MODES, m) ? m : 'classic';
function think(p, ps, plats, mode, t, ball) {
  if (ball) {
    const goal = ball.x + (p.team === 2 ? 25 : -25);
    p.input = (goal < p.x-8 ? 1 : goal > p.x+8 ? 2 : 0) | (ball.y < p.y-30 && Math.abs(ball.x-p.x) < 60 ? 4 : 0);
    return;
  }
  if (mode === 'vtol') {
    const foe = ps.find(o => o.alive && side(o) !== side(p)), a = p.ang || 0;
    const want = Math.max(-.6, Math.min(.6, ((foe?.x ?? 400) - p.x - p.vx*.5)/200));
    p.input = (a < want-.1 ? 2 : a > want+.1 ? 1 : 0) | (p.vy > (foe && foe.y < p.y ? -80 : 60) ? 4 : 0);
    return;
  }
  const gap = o => Math.hypot(o.x-p.x, o.y-p.y);
  const foe = ps.filter(o => o.alive && side(o) !== side(p)).sort((a, b) => gap(a)-gap(b))[0];
  const solid = plats.filter(q => q[4] !== 1);
  const floor = x => solid.some(([px,y,w]) => x > px+10 && x < px+w-10 && y >= p.y);
  let goal = foe ? foe.x : 400, jump = foe && foe.y < p.y-30, heavy = false;
  if (!floor(p.x) || !floor(p.x + p.vx*.5)) {
    goal = solid.map(([x,,w]) => x + w/2).sort((a, b) => Math.abs(a-p.x)-Math.abs(b-p.x))[0] ?? 400;
    jump = true;
  } else if (foe) heavy = gap(foe) < 60 && (p.vx-foe.vx)*Math.sign(foe.x-p.x) < -100;
  p.input = (goal < p.x-8 ? 1 : goal > p.x+8 ? 2 : 0) | (jump ? 4 : 0) | (heavy ? 8 : 0);
  // archers stop to aim now and then; swingers save themselves
  if (foe && (mode === 'arrows' || mode === 'death') && floor(p.x) && (t + p.id*.7) % 2.4 < .6) {
    p.aim = Math.atan2(foe.y - p.y - gap(foe)*.1, foe.x - p.x) + Math.sin(p.id*9 + t)*.12; p.input = 32;
  } else if (mode === 'grapple' && p.vy > 200) p.input |= 32;
}

function newRound(r) {
  const pool = r.quick && r.mode === 'classic' ? QUICK : MAPS[r.mode], n = r.pick >= 0 ? r.pick : r.round++; r.no = n % pool.length + 1; const base = r.custom || pool[n % pool.length]; r.map = r.custom && r.mode === 'grapple' ? withBeams(base) : base; r.arrows = []; r.t = -1.5; r.phase = 'play'; r.msg = '';
  list(r).forEach(p => p.alive = false); r.sides = sides(r); spawn(playing(r), base);
  r.goalBy = 0; r.ball = r.mode === 'football' ? { x: 400, y: 200, vx: 0, vy: 0 } : null;
  const seat = [0,0,0,0,0];
  if (r.ball) playing(r).forEach((p, i) => { p.team ||= 1 + i % 2; if (r.custom) return; p.x = p.team % 2 ? 250 - 40*seat[p.team]++ : 550 + 40*seat[p.team]++; p.y = 420; });
}
function leave(ws) {
  const r = ws.room;
  if (!r) return;
  r.players.delete(ws); ws.room = null;
  if (!humans(r).length) rooms.delete(r.code); else if (r.quick) fill(r);
}
function join(ws, r, m) {
  leave(ws);
  const p = { id: nextId++, team: 0, score: 0, alive: false, input: 0,
    name: ws.account ? ws.account.name : (ws.guest ||= 'Guest' + (1000 + Math.random()*9000|0)), acc: ws.account,
    skin: cleanSkin(m.skin),
    color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#ffb000' };
  r.players.set(ws, p); ws.room = r; ws.player = p;
  send(ws, { t: 'joined', id: p.id });
  p.xp = (ws.account ? ws.account.xp : ws.xp) || 0; send(ws, { t: 'xp', xp: p.xp });
  for (const [other, q] of r.players) {
    send(ws, { t: 'skin', id: q.id, skin: q.skin });
    if (other !== ws) send(other, { t: 'skin', id: p.id, skin: p.skin });
  }
}

const safely = f => x => { try { f(x); } catch (e) { console.warn('Ignored a bad message:', e.message); } };
wss.on('connection', ws => {
  ws.on('error', () => {});
  ws.on('close', () => leave(ws));
  ws.on('message', safely(data => {
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m) return;
    const r = ws.room;
    if (m.t === 'auth') {
      if (!m.token && Date.now() - (ws.tried || 0) < 1000) return send(ws, { t: 'error', text: 'Wait a second and try again.' });
      if (!m.token) ws.tried = Date.now();
      auth(m).then(({ user, token, error }) => {
        if (error) return send(ws, { t: 'error', text: error });
        ws.account = user;
        send(ws, { t: 'account', verified: isVerified(user), owner: isOwner(user), user: user.name, wins: user.wins, xp: user.xp || 0, prefs: user.prefs, token });
      }).catch(e => console.warn('Login failed:', e.message));
      return;
    }
    if (m.t === 'logout' && ws.account) { ws.account.token = null; ws.account = null; send(ws, { t: 'xp', xp: ws.xp || 0 }); return save(); }
    if (m.t === 'prefs' && ws.account) {
      const keys = {};
      for (const b of [1, 2, 4, 8, 16, 32]) if (typeof m.prefs.keys?.[b] === 'string') keys[b] = m.prefs.keys[b].slice(0, 20);
      ws.account.prefs = { keys, skin: cleanSkin(m.prefs.skin) };
      return save();
    }
    if (m.t === 'verify') return send(ws, { t: 'error', text: grant(ws.account, m.user, !!m.on) });
    if (m.t === 'quick') {
      const kind = modeOf(m.mode);
      if (r?.quick && r.mode === kind) return;
      let q = [...rooms.values()].find(x => x.quick && x.mode === kind && humans(x).length < 8);
      if (!q) rooms.set((q = { code: 'QP' + nextId++, quick: true, mode: kind, arrows: [], open: false, pass: '', max: 8, goal: 3, players: new Map(), phase: 'lobby', wait: 2, map: MAPS[kind][0], t: 0, round: Math.random()*100|0, msg: '', ev: [] }).code, q);
      join(ws, q, m); fill(q);
      return;
    }
    if (m.t === 'create') {
      let code; do code = Math.random().toString(36).slice(2, 6).toUpperCase(); while (code.length < 4 || rooms.has(code));
      const custom = m.map ? clean(m.map) : null, kind = modeOf(m.mode), pick = !m.map && Number.isInteger(m.pick) && MAPS[kind][m.pick] ? m.pick : -1;
      if (m.map && !custom) return send(ws, { t: 'error', text: 'Your map needs at least one flat, still, safe platform.' });
      const room = { code, mode: modeOf(m.mode), arrows: [], open: !!m.open, title: String(m.title || '').trim().slice(0, 24) || 'Open ledge', pass: String(m.pass || ''), max: Math.min(8, Math.max(2, m.max|0 || 8)), goal: 5, players: new Map(), phase: 'lobby', custom, pick, map: custom || MAPS[kind][Math.max(0, pick)], t: 0, round: 0, msg: '', ev: [] };
      rooms.set(code, room); join(ws, room, m);
      if (m.test) { room.players.set({}, bot(1)); newRound(room); }
    } else if (m.t === 'join') {
      const room = rooms.get(String(m.code).toUpperCase());
      if (!room || room.quick) send(ws, { t: 'error', text: 'No room has that code.' });
      else if (room.pass && room.pass !== String(m.pass || '')) send(ws, { t: 'error', text: 'Wrong password for that room.' });
      else if (room.banned?.has(ws.account?.name || ws.guest)) send(ws, { t: 'error', text: 'You are banned from that room.' });
      else if (room.players.size >= room.max) send(ws, { t: 'error', text: 'That room is full.' });
      else if (room !== r) join(ws, room, m);
    } else if (m.t === 'list') {
      send(ws, { t: 'rooms', rooms: [...rooms.values()].filter(x => x.open).map(x => [x.code, x.players.size, x.max, !!x.pass, x.title, MODES[x.mode]]) });
    } else if (m.t === 'leave') leave(ws);
    else if (r && m.t === 'input') ws.player.input = m.i & 63;
    else if (r && m.t === 'chat') {
      const text = String(m.text || '').trim().slice(0, 120);
      const [, cmd, who = ''] = text.match(/^\/(kick|ban|host|lock)\b\s*(.*)$/) || [];
      if (cmd && ws.player === host(r)) {
        const hit = [...r.players].find(([, q]) => q !== ws.player && q.name.toLowerCase() === who.toLowerCase());
        if (cmd === 'lock') { r.locked = !r.locked; tell(r, '', r.locked ? 'Teams are locked.' : 'Teams are unlocked.'); }
        else if (hit && cmd === 'host') { if (!hit[1].bot) { r.boss = hit[1].id; tell(r, '', `${hit[1].name} is now the host.`); } }
        else if (hit) {
          if (cmd === 'ban') (r.banned ||= new Set()).add(hit[1].name);
          r.players.delete(hit[0]); hit[0].room = null; send(hit[0], { t: 'kicked' }); tell(r, '', `${hit[1].name} was removed.`);
        }
      } else if (text && Date.now() - (ws.said || 0) > 500) { ws.said = Date.now(); tell(r, ws.player.name, text, isVerified(ws.player.acc)); }
    } else if (r && !r.quick && m.t === 'stop' && ws.player === host(r)) {
      r.phase = 'lobby'; r.msg = ''; r.arrows = []; list(r).forEach(p => p.alive = false);
    } else if (r && !r.quick && r.phase === 'lobby') {
      if (m.t === 'team' && (!r.locked || ws.player === host(r))) { ws.player.team = Math.max(-1, Math.min(4, m.n|0)); ws.player.alive = false; }
      if (ws.player !== host(r)) return;
      if (m.t === 'map') { r.pick = Number.isInteger(m.n) && MAPS[r.mode][m.n] ? m.n : -1; r.custom = null; r.map = MAPS[r.mode][Math.max(0, r.pick)]; }
      if (m.t === 'mode') { if (r.ball) { list(r).forEach(p => p.team > 0 && (p.team = 0)); r.ball = null; } r.mode = modeOf(m.mode); r.pick = -1; r.round = 0; r.map = r.custom || MAPS[r.mode][0]; }
      if (m.t === 'goal') r.goal = Math.max(1, Math.min(10, m.n|0));
      if (m.t === 'bot' && r.players.size < r.max) r.players.set({}, bot(r.players.size));
      if (m.t === 'start') {
        if (!playing(r).length || (playing(r).length > 1 && sides(r) < 2)) return tell(r, '', 'Pick at least two sides to start.');
        list(r).forEach(p => p.score = 0); r.round = 0; newRound(r);
      }
    }
  }));
});

const DT = 1/120;
let last = performance.now(), acc = 0, ticks = 0;
setInterval(() => {
  const now = performance.now();
  acc = Math.min(acc + (now-last)/1000, .25); last = now;
  for (; acc >= DT; acc -= DT) {
    ticks++;
    for (const r of rooms.values()) {
      if (r.quick && r.phase === 'lobby' && (r.wait -= DT) <= 0) {
        newRound(r);
      }
      if (r.phase !== 'lobby') {
        const ps = list(r), teams = playing(r).some(p => p.team > 0); // free for all never ends
        const plats = platsAt(r.map, r.t);
        ps.forEach(p => p.bot && p.alive && think(p, ps, plats, r.mode, r.t, r.ball));
        r.t += DT*P.pace; if (r.t > 0) { step(ps, r.map, r.t, DT*P.pace, r.ev); abilities(ps, r.arrows, r.map, r.mode, r.t, DT*P.pace, r.ev); if (r.ball && r.phase === 'play') r.goalBy = football(r.ball, ps, r.map, DT*P.pace, r.ev); }
        const alive = ps.filter(p => p.alive);
        if (r.phase === 'play' && (r.ball ? r.goalBy || !alive.length : new Set(alive.map(side)).size <= (r.sides > 1 ? 1 : 0))) {
          r.phase = 'over'; r.wait = 2.5; r.ev.push('win');
          const scorers = playing(r).filter(p => p.team === r.goalBy);
          const w = r.ball ? scorers.find(p => p.id === r.ball.by) || scorers[0] : alive[0];
          r.won = w?.id;
          if (w) playing(r).filter(p => side(p) === side(w)).forEach(p => p.score++);
          if (w) {
            const real = playing(r).filter(p => !p.bot).length > 1, done = teams && w.score >= r.goal;
            // real opponents pay full XP, practice against bots pays a little
            for (const [sock, p] of r.players) if (!p.bot && p.team >= 0 && side(p) === side(w)) {
              const gain = (real ? 10 : 3) + (done ? (real ? 40 : 10) : 0), who = sock.account || sock;
              if ((done || !teams) && real && sock.account) sock.account.wins++;
              who.xp = p.xp = (who.xp || 0) + gain;
              send(sock, { t: 'xp', xp: p.xp, gain });
            }
            save();
          }
          r.msg = w ? `${w.team ? TEAMS[w.team] + ' team' : w.name} takes the ${teams && w.score >= r.goal ? 'match' : 'round'}` : r.goalBy ? 'Goal!' : 'Everyone fell';
        } else if (r.phase === 'over' && (r.wait -= DT) <= 0) {
          if (playing(r).length < 2 || sides(r) < 2 || (teams && ps.some(p => p.score >= r.goal))) { r.phase = 'lobby'; r.wait = 4; } else newRound(r);
        }
      }
      if (ticks % 2) continue;
      const msg = { t: 'state', pick: r.pick, ball: r.ball && [r.ball.x|0, r.ball.y|0], mode: r.mode, arrows: r.arrows.map(a => [a.x|0, a.y|0, a.vx|0, a.vy|0]), code: r.code, phase: r.phase, host: host(r)?.id, quick: r.quick, no: r.no, goal: r.goal, msg: r.msg, won: r.phase === 'over' && r.won, count: r.t < 0 ? Math.ceil(-r.t*2) : 0, ev: r.ev.splice(0),
        plats: platsAt(r.map, r.t),
        ps: list(r).map(p => [p.id, p.name, p.color, p.x, p.y, p.alive, p.heavy, p.grit, p.score, p.team, isVerified(p.acc), p.bot ? 0 : levelOf(p.xp), r.mode === 'vtol' ? [(p.ang || 0) - Math.PI/2, .4] : p.charge ? [p.aim, p.charge] : 0, p.hook ? [p.hook.x, p.hook.y] : 0, p.slam ? Math.ceil(p.cool/P.pace) : 0, p.vx|0, p.vy|0, p.grip]) };
      const data = JSON.stringify(msg);
      // a slow connection skips frames instead of falling further behind
      for (const ws of r.players.keys()) if (ws.readyState === 1 && ws.bufferedAmount < 32768) ws.send(data);
    }
  }
}, 8);
setInterval(() => {
  const quick = [...rooms.values()].filter(r => r.quick).reduce((n, r) => n + humans(r).length, 0);
  for (const c of wss.clients) send(c, { t: 'online', quick, total: wss.clients.size });
}, 1000);
const PORT = Number(process.env.PORT) || 3000;
wss.on('error', e => {
  console.log(e.code === 'EADDRINUSE' ? `Ledgefall is already running on port ${PORT}.` : e.message);
  process.exit(1);
});
// In a GitHub codespace, make the port public and print the link to share.
function publish(name, tries) {
  const url = `https://${name}-${PORT}.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`;
  execFile('gh', ['codespace', 'ports', 'visibility', `${PORT}:public`, '-c', name], () =>
    execFile('gh', ['codespace', 'ports', '-c', name, '--json', 'sourcePort,visibility'], (err, out) => {
      let open = false;
      try { open = JSON.parse(out).some(p => p.sourcePort === PORT && p.visibility === 'public'); } catch {}
      if (open) return console.log('Anyone with this link can play: ' + url);
      if (tries > 1) return setTimeout(publish, 4000, name, tries - 1);
      console.log(`Port ${PORT} is not public yet. In the Ports tab, right-click it, choose Port Visibility > Public, then share ${url}`);
    }));
}
server.listen(PORT, () => {
  console.log('Ledgefall on port ' + PORT);
  if (process.env.CODESPACE_NAME) setTimeout(publish, 4000, process.env.CODESPACE_NAME, 5);
});
