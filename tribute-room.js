/* Scenery and visiting pilots only. Coordinates stay in galaxy metres as doubles.
   An empty room is a private drawing. Static hosts can share between local tabs. */
(function (root) {
  'use strict';
  const perPilot = 64, capacity = 256;
  const label = /^[a-zA-Z0-9_-]{1,32}$/, identifier = /^[a-f0-9]{32}$/;
  const vector = a => Array.isArray(a) && a.length === 3 &&
    a.every(n => Number.isFinite(n) && Math.abs(n) <= 1e13);

  function edit({p, kind, r, seed} = {}) {
    if (!vector(p) || !Number.isInteger(kind) || kind < 0 || kind > 7 ||
        !Number.isFinite(r) || r < .1 || r > 1e5 ||
        !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return null;
    return {p: p.slice(), kind, r, seed};
  }
  function pose({p, f} = {}) {
    if (!vector(p) || !vector(f)) return null;
    const len = Math.hypot(...f);
    if (len < .001) return null;
    return {p: p.slice(), f: f.map(n => n / len)};
  }
  // An add at the limit can evict only this pilot's own oldest mark.
  function apply(items, owner, type, data, id) {
    const mine = items.filter(x => x.owner === owner);
    if (type === 'clear') return items.filter(x => x.owner !== owner);
    if (type === 'undo') return items.filter(x => x !== mine.at(-1));
    if (type !== 'add' || !data) return null;
    if (mine.length >= perPilot) items = items.filter(x => x !== mine[0]);
    if (items.length >= capacity) return null;
    return items.concat({...data, owner, id});
  }
  if (typeof module === 'object' && module.exports) {
    module.exports = {label, identifier, edit, pose, apply};
    return;
  }

  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    b => b.toString(16).padStart(2, '0')).join('');
  function savedId(name) {
    try {
      const value = sessionStorage.getItem(name);
      if (identifier.test(value)) return value;
      const id = random();
      sessionStorage.setItem(name, id);
      return id;
    } catch { return random(); }
  }
  function validated(items) {
    const out = [];
    if (Array.isArray(items)) for (const x of items.slice(0, capacity)) {
      const e = x && edit(x);
      if (e && identifier.test(x.owner) && identifier.test(x.id)) {
        out.push({...e, owner: x.owner, id: x.id, order: Number.isFinite(x.order) ? x.order : 0});
      }
    }
    return out;
  }

  function create({onEdits = () => {}, onStatus = () => {}} = {}) {
    let current, items = [], mode = 'private';
    const pilots = new Map();
    const setMode = value => { mode = value; onStatus(mode); };
    const replace = value => { items = value; onEdits(items); };

    function receive(msg) {
      if (!msg || !identifier.test(msg.id) || msg.id === current.id) return;
      if (msg.type === 'bye') pilots.delete(msg.id);
      if (msg.type === 'pose' && (pilots.has(msg.id) || pilots.size < 32)) {
        const value = pose(msg);
        if (value) pilots.set(msg.id, {...value, id: msg.id, seen: Date.now()});
      }
    }
    function peers() {
      const now = Date.now(), out = [];
      for (const [id, pilot] of pilots) {
        if (now - pilot.seen > 5000) pilots.delete(id);
        else out.push(pilot);
      }
      return out;
    }
    function load(key) {
      try { return validated(JSON.parse(localStorage.getItem(key))); }
      catch { return []; }
    }
    function ordered(list) {
      return list.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)).slice(0, capacity);
    }
    function local(c) {
      // Keep each tab's strokes in a separate record. Two simultaneous brush
      // strokes never replace one another during asynchronous storage updates.
      const prefix = 'tribute:scenery:1:' + c.scene + ':' + c.room + ':';
      c.owner = c.room ? savedId('tribute:localPilot') : '0'.repeat(32);
      c.storage = prefix + c.owner;
      const initial = load(c.storage);
      if (c.room) try {
        for (let i = 0; i < localStorage.length && initial.length < capacity; i++) {
          const key = localStorage.key(i);
          if (key?.startsWith(prefix) && key !== c.storage) {
            initial.push(...load(key).filter(x => key === prefix + x.owner).slice(0, perPilot));
          }
        }
      } catch {}
      replace(ordered(initial));
      if (!c.room) return setMode('private');
      try {
        c.channel = new BroadcastChannel(prefix);
        c.channel.onmessage = ({data}) => {
          if (current !== c) return;
          if (data?.type === 'edits' && identifier.test(data.owner)) {
            const theirs = validated(data.items).filter(x => x.owner === data.owner).slice(0, perPilot);
            replace(ordered(items.filter(x => x.owner !== data.owner).concat(theirs)));
          } else receive(data);
        };
        setMode('local');
      } catch { setMode('offline'); }
    }
    async function connect(c) {
      // A regular static host needs no API route, including on GitHub Pages.
      if (!/^https?:$/.test(location.protocol) || !root.EventSource) return local(c);
      const response = await fetch(location.pathname, {method: 'HEAD', cache: 'no-store',
        signal: c.controller.signal}).catch(() => null);
      if (current !== c) return;
      if (response?.headers.get('X-Tribute-Room') !== '1') return local(c);

      const source = c.source = new EventSource('/tribute-room?' +
        new URLSearchParams({room: c.room, scene: c.scene}));
      source.onmessage = ({data}) => {
        if (current !== c) return;
        const msg = JSON.parse(data);
        if (msg.type === 'hello') {
          c.id = msg.id;
          c.token = msg.token;
          c.key = savedId('tribute:sharedPilot');
          replace(validated(msg.items));
          setMode('online');
        } else if (msg.type === 'edits') replace(validated(msg.items));
        else receive(msg);
      };
      source.onerror = () => {
        if (current !== c) return;
        pilots.clear();
        c.token = null;
        setMode(source.readyState === EventSource.CLOSED ? 'offline' : 'connecting');
      };
    }
    function close() {
      const c = current;
      if (!c) return;
      current = null;
      // Let the final stroke (or undo) finish on the old connection.
      const finish = () => {
        c.controller.abort();
        c.source?.close();
        c.channel?.postMessage({type: 'bye', id: c.id});
        c.channel?.close();
      };
      if (c.pending) c.edits.finally(finish);
      else finish();
      pilots.clear();
    }
    function join(room = '', scene = 'galaxy-1') {
      room = String(room).trim().toLowerCase();
      scene = String(scene);
      if ((room && !label.test(room)) || !label.test(scene)) return false;
      close();
      const c = current = {room, scene, id: random(), last: -Infinity,
        controller: new AbortController(), pending: 0, edits: Promise.resolve()};
      if (!room) local(c);
      else { replace([]); setMode('connecting'); connect(c); }
      return true;
    }
    async function post(c, message) {
      if (!c.token) return;
      const result = await fetch('/tribute-room', {method: 'POST', signal: c.controller.signal,
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + c.token},
        body: JSON.stringify(message)}).catch(() => null);
      if (c === current && c.token && !result?.ok && message.type !== 'pose') {
        onStatus(mode, result?.status === 409 ? 'Room full' : 'Edit failed');
      }
    }
    function publish(p, f) {
      const c = current, now = performance.now();
      if (!c || !(c.channel || c.token) || c.sending || now - c.last < 100) return;
      const value = pose({p, f});
      if (!value) return;
      c.last = now;
      const msg = {type: 'pose', ...value};
      if (c.channel) c.channel.postMessage({...msg, id: c.id});
      else c.sending = post(c, msg).finally(() => { c.sending = null; });
    }
    function change(type, value) {
      const c = current, data = type === 'add' && value ? edit(value) : null;
      if (!c || (type === 'add' && !data)) return false;
      if (c.storage) {
        const next = apply(items, c.owner, type, data, random());
        if (!next) return false;
        if (type === 'add') next.at(-1).order = Math.max(Date.now(), (items.at(-1)?.order || 0) + 1);
        const mine = next.filter(x => x.owner === c.owner);
        try {
          if (mine.length) localStorage.setItem(c.storage, JSON.stringify(mine));
          else localStorage.removeItem(c.storage);
        } catch {}
        c.channel?.postMessage({type: 'edits', items: mine, owner: c.owner});
        replace(next);
        return true;
      }
      if (!c.token || c.pending >= 8) return false;
      // Preserve add/undo order on high-latency links.
      c.pending++;
      c.edits = c.edits.then(() => post(c, {type, data, key: c.key}))
        .finally(() => c.pending--);
      return true;
    }
    return {join, leave: () => join('', current?.scene), pose: publish, peers,
      add: item => change('add', item), undo: () => change('undo'), clear: () => change('clear'),
      get mode() { return mode; }, get edits() { return items; }};
  }
  root.TributeRoom = {create};
})(globalThis);
