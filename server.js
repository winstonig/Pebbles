import http from 'node:http';
import { auth, save } from './accounts.js';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { ARENAS, step, spawn, platsAt } from './sim.js';

const server = http.createServer(async (req, res) => {
  const file = { '/': 'index.html', '/client.js': 'client.js', '/editor.js': 'editor.js', '/extras.js': 'extras.js' }[req.url.split('?')[0]];
  if (!file) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': (file.endsWith('js') ? 'text/javascript' : 'text/html') + ';charset=utf-8' });
  res.end(await readFile(new URL('public/' + file, import.meta.url)));
});
const wss = new WebSocketServer({ server, maxPayload: 4096 });
const clean = m => Array.isArray(m) && m.length <= 40 && m.every(q => Array.isArray(q) && q.length === 7 && q.every(Number.isFinite) && q[2] >= 10 && q[3] >= 10 && q[5] > 0) && m.some(q => !q[4] && !q[6]) ? m : null;
const rooms = new Map();
const cleanSkin = s => Array.isArray(s) ? s.filter(l => Array.isArray(l) && l.length === 5 && [0,1,2].includes(l[0]) && l.slice(1,4).every(n => Number.isFinite(n) && Math.abs(n) <= 32) && /^#[0-9a-f]{6}$/i.test(l[4])).slice(0, 8) : [];
let nextId = 1;
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const list = r => [...r.players.values()];
const TEAMS = ['', 'Red', 'Blue', 'Green', 'Yellow'];
const side = p => p.team || -p.id;
const playing = r => list(r).filter(p => p.team >= 0);
const sides = r => new Set(playing(r).map(side)).size;
const host = r => list(r).find(p => !p.bot);
const tell = (r, from, text) => { for (const ws of r.players.keys()) send(ws, { t: 'chat', from, text }); };
// practice bot: chase the nearest rival, turn back to footing when over a drop
function think(p, ps, plats) {
  const gap = o => Math.hypot(o.x-p.x, o.y-p.y);
  const foe = ps.filter(o => o.alive && side(o) !== side(p)).sort((a, b) => gap(a)-gap(b))[0];
  const under = plats.some(([x,y,w,,kill]) => !kill && p.x > x+20 && p.x < x+w-20 && y >= p.y);
  let goal = foe ? foe.x : p.x, jump = foe && foe.y < p.y-30;
  if (!under) {
    goal = plats.filter(q => !q[4]).map(([x,,w]) => Math.max(x+30, Math.min(p.x, x+w-30))).sort((a, b) => Math.abs(a-p.x)-Math.abs(b-p.x))[0] ?? 400;
    jump = true;
  }
  p.input = (goal < p.x-8 ? 1 : goal > p.x+8 ? 2 : 0) | (jump && (p.vy < 0 || !p.held) ? 4 : 0) | (foe && under && gap(foe) < 50 ? 8 : 0);
}

function newRound(r) {
  r.map = r.custom || ARENAS[r.round++ % ARENAS.length]; r.t = 0; r.phase = 'play'; r.msg = '';
  list(r).forEach(p => p.alive = false); r.sides = sides(r); spawn(playing(r), r.map);
}
function leave(ws) {
  const r = ws.room;
  if (!r) return;
  r.players.delete(ws); ws.room = null;
  if (!host(r)) rooms.delete(r.code);
}
function join(ws, r, m) {
  leave(ws);
  const p = { id: nextId++, team: 0, score: 0, alive: false, input: 0,
    name: ws.account ? ws.account.name + ' ✓' : String(m.name || '').replace(/✓/g, '').trim().slice(0, 14) || 'Pebble',
    skin: cleanSkin(m.skin),
    color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#ffb000' };
  r.players.set(ws, p); ws.room = r; ws.player = p;
  send(ws, { t: 'joined', id: p.id });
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
        send(ws, { t: 'account', user: user.name, wins: user.wins, prefs: user.prefs, token });
      }).catch(e => console.warn('Login failed:', e.message));
      return;
    }
    if (m.t === 'logout' && ws.account) { ws.account.token = null; ws.account = null; return save(); }
    if (m.t === 'prefs' && ws.account) {
      const keys = {};
      for (const b of [1, 2, 4, 8]) if (typeof m.prefs.keys?.[b] === 'string') keys[b] = m.prefs.keys[b].slice(0, 20);
      ws.account.prefs = { keys, skin: cleanSkin(m.prefs.skin) };
      return save();
    }
    if (m.t === 'quick') {
      const best = [...rooms.values()].filter(x => x !== r && x.open && !x.pass && x.players.size < x.max).sort((a, b) => b.players.size - a.players.size)[0];
      m = best ? { ...m, t: 'join', code: best.code, pass: '' } : { ...m, t: 'create', open: true, map: null, pass: '', title: '' };
    }
    if (m.t === 'create') {
      let code; do code = Math.random().toString(36).slice(2, 6).toUpperCase(); while (code.length < 4 || rooms.has(code));
      const custom = m.map ? clean(m.map) : null;
      if (m.map && !custom) return send(ws, { t: 'error', text: 'Your map needs at least one solid platform.' });
      const room = { code, open: !!m.open, title: String(m.title || '').trim().slice(0, 24) || 'Open ledge', pass: String(m.pass || ''), max: Math.min(8, Math.max(2, m.max|0 || 8)), goal: 5, players: new Map(), phase: 'lobby', custom, map: custom || ARENAS[0], t: 0, round: 0, msg: '', ev: [] };
      rooms.set(code, room); join(ws, room, m);
    } else if (m.t === 'join') {
      const room = rooms.get(String(m.code).toUpperCase());
      if (!room) send(ws, { t: 'error', text: 'No room has that code.' });
      else if (room.pass && room.pass !== String(m.pass || '')) send(ws, { t: 'error', text: 'Wrong password for that room.' });
      else if (room.players.size >= room.max) send(ws, { t: 'error', text: 'That room is full.' });
      else if (room !== r) join(ws, room, m);
    } else if (m.t === 'list') {
      send(ws, { t: 'rooms', rooms: [...rooms.values()].filter(x => x.open).map(x => [x.code, x.players.size, x.max, !!x.pass, x.title]) });
    } else if (m.t === 'leave') leave(ws);
    else if (r && m.t === 'input') ws.player.input = m.i & 15;
    else if (r && m.t === 'chat') {
      const text = String(m.text || '').trim().slice(0, 120);
      if (text.startsWith('/kick ') && ws.player === host(r)) {
        const who = text.slice(6).trim().toLowerCase();
        const hit = [...r.players].find(([, q]) => q !== ws.player && q.name.replace(' ✓', '').toLowerCase() === who);
        if (hit) { r.players.delete(hit[0]); hit[0].room = null; send(hit[0], { t: 'kicked' }); tell(r, '', `${hit[1].name} was removed.`); }
      } else if (text && Date.now() - (ws.said || 0) > 500) { ws.said = Date.now(); tell(r, ws.player.name, text); }
    } else if (r && r.phase === 'lobby') {
      if (m.t === 'team') { ws.player.team = Math.max(-1, Math.min(4, m.n|0)); ws.player.alive = false; }
      if (ws.player !== host(r)) return;
      if (m.t === 'goal') r.goal = Math.max(1, Math.min(10, m.n|0));
      if (m.t === 'bot' && r.players.size < r.max) r.players.set({}, { id: nextId++, bot: true, team: 0, score: 0, alive: false, input: 0, name: `Bot ${r.players.size}`, color: '#b8b0d0' });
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
      if (r.phase !== 'lobby') {
        const ps = list(r);
        const plats = platsAt(r.map, r.t);
        ps.forEach(p => p.bot && p.alive && think(p, ps, plats));
        r.t += DT; step(ps, r.map, r.t, DT, r.ev);
        const alive = ps.filter(p => p.alive);
        if (r.phase === 'play' && new Set(alive.map(side)).size <= (r.sides > 1 ? 1 : 0)) {
          r.phase = 'over'; r.wait = 2.5; r.ev.push('win');
          const w = alive[0];
          if (w) playing(r).filter(p => side(p) === side(w)).forEach(p => p.score++);
          if (w && w.score >= r.goal && playing(r).filter(p => !p.bot).length > 1) {
            for (const [sock, p] of r.players) if (side(p) === side(w) && sock.account) sock.account.wins++;
            save();
          }
          r.msg = w ? `${w.team ? TEAMS[w.team] + ' team' : w.name} takes the ${w.score >= r.goal ? 'match' : 'round'}` : 'Everyone fell';
        } else if (r.phase === 'over' && (r.wait -= DT) <= 0) {
          if (playing(r).length < 2 || sides(r) < 2 || ps.some(p => p.score >= r.goal)) r.phase = 'lobby'; else newRound(r);
        }
      }
      if (ticks % 4) continue;
      const msg = { t: 'state', code: r.code, phase: r.phase, host: host(r).id, goal: r.goal, msg: r.msg, ev: r.ev.splice(0),
        plats: platsAt(r.map, r.t),
        ps: list(r).map(p => [p.id, p.name, p.color, p.x, p.y, p.alive, p.heavy, p.grit, p.score, p.team]) };
      for (const ws of r.players.keys()) send(ws, msg);
    }
  }
}, 8);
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
