/* Run with node tribute-server.mjs. Room names are invitations, not passwords.
   A room lives in memory until the server restarts or the last pilot has been
   away for an hour. No game simulation state is transmitted. */
import {createServer} from 'node:http';
import {createHash, randomBytes} from 'node:crypto';
import {realpath, stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {fileURLToPath} from 'node:url';
import protocol from './tribute-room.js';

const root = fileURLToPath(new URL('./', import.meta.url));
const rooms = new Map(), sessions = new Map();
const random = () => randomBytes(16).toString('hex');
const reply = (res, status) => res.writeHead(status).end();
const types = {html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp',
  png: 'image/png', mp3: 'audio/mpeg', mp4: 'video/mp4', json: 'application/json'};

async function serve(req, res, path) {
  const name = path === '/' ? 'armada-war-tribute-blixt.html' : path.slice(1);
  if (!/^(?:(?:index|armada[a-z0-9-]*|tribute-[a-z0-9-]+|share-[a-z0-9-]+)|(?:assets\/(?:tribute|total-war|three)\/|audio\/)[a-zA-Z0-9_/-]+)\.[a-z0-9]+$/.test(name) ||
      (name.startsWith('audio/') && !name.endsWith('.mp3') && name !== 'audio/manifest.json')) {
    return reply(res, 404);
  }
  const ext = name.split('.').pop();
  if (!Object.hasOwn(types, ext) || await realpath(root + name).catch(() => '') !== root + name) return reply(res, 404);
  const file = await stat(root + name);
  if (!file.isFile()) return reply(res, 404);
  res.writeHead(200, {'Content-Type': types[ext], 'Content-Length': file.size,
    'Cache-Control': 'no-cache', 'X-Tribute-Room': '1'});
  if (req.method === 'HEAD') return res.end();
  createReadStream(root + name).on('error', () => res.destroy()).pipe(res);
}

function send(client, message) {
  const {res} = client;
  if (res.writableLength > 256 * 1024) return res.destroy();
  res.write('data: ' + JSON.stringify(message) + '\n\n');
}
function tell(room, message, except) {
  for (const peer of room.pilots) if (peer !== except) send(peer, message);
}
function join(res, query) {
  const name = query.get('room') || '', scene = query.get('scene') || '';
  if (!protocol.label.test(name) || !protocol.label.test(scene)) return reply(res, 400);
  const group = scene + ':' + name.toLowerCase();
  const room = rooms.get(group) || {group, pilots: new Set(), items: []};
  if ((!rooms.has(group) && rooms.size >= 128) || room.pilots.size >= 16 ||
      sessions.size >= 128) return reply(res, 503);
  const token = random(), id = random();
  const client = {res, room, id, reset: 0};
  rooms.set(group, room);
  room.pilots.add(client);
  sessions.set(token, client);
  res.on('close', () => {
    room.pilots.delete(client);
    sessions.delete(token);
    if (!room.pilots.size) {
      room.idle = Date.now();
      if (!room.items.length) rooms.delete(group);
    } else tell(room, {type: 'bye', id});
  });
  res.writeHead(200, {'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no'});
  send(client, {type: 'hello', id, token, items: room.items});
  for (const peer of room.pilots) if (peer.pose && Date.now() - peer.seen < 5000) send(client, peer.pose);
}
setInterval(() => {
  for (const client of sessions.values()) send(client, {type: 'ping'});
  for (const [name, room] of rooms) {
    if (!room.pilots.size && Date.now() - room.idle > 3600000) rooms.delete(name);
  }
}, 15000).unref();

async function submit(req, res) {
  const token = /^Bearer ([a-f0-9]{32})$/.exec(req.headers.authorization)?.[1];
  const client = sessions.get(token);
  if (!client) return reply(res, 401);
  const now = Date.now();
  if (now >= client.reset) {
    client.reset = now + 1000;
    client.calls = 0;
    client.edits = 0;
  }
  if (++client.calls > 24) return reply(res, 429);
  if (req.headers['content-type'] !== 'application/json') return reply(res, 415);
  if (Number(req.headers['content-length']) > 1024) return reply(res, 413);
  let body = '';
  for await (const chunk of req) {
    if (body.length + chunk.length > 1024) return reply(res, 413);
    body += chunk;
  }
  let msg;
  try { msg = JSON.parse(body); } catch { return reply(res, 400); }
  if (sessions.get(token) !== client) return reply(res, 401);
  const {room, id} = client;
  if (msg?.type === 'pose') {
    const data = protocol.pose(msg);
    if (!data) return reply(res, 400);
    client.pose = {type: 'pose', id, ...data};
    client.seen = now;
    tell(room, client.pose, client);
  } else {
    if (typeof msg?.key !== 'string' || !protocol.identifier.test(msg.key)) return reply(res, 400);
    if (++client.edits > 8) return reply(res, 429);
    // Only the sender knows the edit key. Other pilots see a per-room owner ID.
    const owner = createHash('sha256').update(room.group + ':' + msg.key).digest('hex').slice(0, 32);
    const data = msg.data && protocol.edit(msg.data);
    if (!['add', 'undo', 'clear'].includes(msg.type) || (msg.type === 'add' && !data)) return reply(res, 400);
    const items = protocol.apply(room.items, owner, msg.type, data, random());
    if (!items) return reply(res, 409);
    room.items = items;
    tell(room, {type: 'edits', items});
  }
  reply(res, 204);
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/tribute-room') {
      res.setHeader('Cache-Control', 'no-store');
      if (req.headers['sec-fetch-site'] === 'cross-site') return reply(res, 403);
      if (req.method === 'GET') return join(res, url.searchParams);
      if (req.method === 'POST') return await submit(req, res);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      return await serve(req, res, url.pathname);
    }
    reply(res, 405);
  } catch {
    if (res.headersSent) res.destroy();
    else reply(res, 400);
  }
});
server.requestTimeout = 10000;
const port = Number(process.env.PORT || 3000);
server.listen(port, process.env.HOST || '0.0.0.0', () => {
  console.log('Orbital Yard listening on http://localhost:' + server.address().port);
});
