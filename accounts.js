import { scrypt, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const hashPw = promisify(scrypt), sha = t => createHash('sha256').update(t).digest('hex');
const FILE = new URL('data/users.json', import.meta.url);
let users = new Map();
try { users = new Map(Object.entries(JSON.parse(readFileSync(FILE)))); } catch (e) { if (e.code !== 'ENOENT') throw e; }
export function save() {
  mkdirSync(new URL('data/', import.meta.url), { recursive: true });
  writeFileSync(FILE, JSON.stringify(Object.fromEntries(users)));
}
const OWNER = 'winston';
export const isOwner = u => u?.name.toLowerCase() === OWNER;
export const isVerified = u => !!u && (isOwner(u) || !!u.verified);
export function grant(by, name, on) {
  if (!isOwner(by)) return 'Only Winston can do that.';
  const u = users.get(String(name).trim().toLowerCase());
  if (!u) return 'No account has that username.';
  u.verified = on; save();
  return `${u.name} is ${on ? 'now' : 'no longer'} verified.`;
}
export async function auth(m) {
  const name = String(m.user || ''), key = name.toLowerCase(), pass = String(m.pw || '');
  let u = users.get(key);
  if (m.token) return u && u.token === sha(String(m.token)) ? { user: u } : { error: 'Please log in again.' };
  if (!/^\w{3,14}$/.test(name)) return { error: 'Usernames are 3 to 14 letters, numbers or _.' };
  if (pass.length < 8 || pass.length > 64) return { error: 'Passwords are 8 to 64 characters.' };
  if (m.register) {
    if (/^guest\d*$/i.test(name)) return { error: 'That name is reserved.' };
    const salt = randomBytes(16).toString('hex'), hash = (await hashPw(pass, salt, 32)).toString('hex');
    if (users.has(key)) return { error: 'That username is taken.' };
    users.set(key, u = { name, salt, hash, wins: 0, prefs: null });
  } else if (!u || !timingSafeEqual(await hashPw(pass, u.salt, 32), Buffer.from(u.hash, 'hex'))) return { error: 'Wrong username or password.' };
  const token = randomBytes(24).toString('hex');
  u.token = sha(token); save();
  return { user: u, token };
}
