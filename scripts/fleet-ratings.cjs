#!/usr/bin/env node
/* Fleet strength ratings for the picker's odds bar.
   Runs the real headless battle (tests/tribute-new/headless-battle.cjs) for
   every pairing of the 28 fleets (sides alternate by pairing), at a small fixed
   size and seed, then fits Bradley-Terry ratings on an Elo scale.
   A battle still undecided at the time limit counts as a partial win by
   remaining strength share.

   node scripts/fleet-ratings.cjs [--size 24] [--seconds 150] [--shard 0/3] > part.json
   node scripts/fleet-ratings.cjs --merge part0.json part1.json ... > ratings.json

   --extend runs the 53 pairings involving fleets 26–27 at the published
   benchmark settings (20 ships per side, 100 seconds). Keep the first 26
   ratings fixed when merging. The usual --shard option also works here.
   Use --extend-banks instead to reproduce the 23-to-26 fleet extension.

   node scripts/fleet-ratings.cjs --extend > new-pairs.json
   node scripts/fleet-ratings.cjs --extend --merge new-pairs.json > ratings.json

   The picker uses these results as an estimate at one small fleet size. */
const fs = require('node:fs');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const banks = process.argv.includes('--extend-banks');
const N = banks ? 26 : require('./motion-scenes.cjs').FLEETS.length;
const originalCount = banks ? 23 : 26;
const extend = banks || process.argv.includes('--extend');
const published = extend ? require('../bench/ratings/ratings.json') : null;
const fixed = extend ? published.elo.slice(0, originalCount) : [];
if (extend && (fixed.length !== originalCount || !fixed.every(Number.isFinite))) {
  throw Error('Expected ' + originalCount + ' published fleet ratings');
}
const pairs = [];
// One battle per pairing. Keep side assignment and seed independent of sharding.
for (let a = 0; a < N; a++) {
  for (let b = Math.max(a + 1, fixed.length); b < N; b++) {
    pairs.push((a + b) % 2 ? [a, b] : [b, a]);
  }
}

function merge(files) {
  const games = files.flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8')).games);
  if (!games.length) throw Error('No games to merge');
  if (extend) {
    const key = (a, b) => Math.min(a, b) + '/' + Math.max(a, b);
    const pending = new Set(pairs.map(([a, b]) => key(a, b)));
    for (const g of games) {
      if (!Number.isInteger(g.a) || !Number.isInteger(g.b) || !pending.delete(key(g.a, g.b))) {
        throw Error('Duplicate or unexpected pairing ' + key(g.a, g.b));
      }
      if (!Number.isFinite(g.score) || g.score < 0 || g.score > 1) throw Error('Invalid score');
      if (g.size !== games[0].size || g.seconds !== games[0].seconds) throw Error('Mixed benchmark settings');
    }
    if (pending.size) throw Error('Missing ' + pending.size + ' pairings');
  }
  // Archived shards may predate either extension. Never fit a rating for
  // a fleet that did not play, or publish an incomplete new extension.
  const n = extend ? N : 1 + Math.max(...games.flatMap(g => [g.a, g.b]));
  const played = new Set(games.flatMap(g => [g.a, g.b]));
  if (n > N || played.size !== n || Math.min(...played) !== 0) throw Error('Missing or invalid fleet indices');
  // Bradley-Terry by minorization-maximisation, then log-scale to Elo points.
  const w = Array(n).fill(0), strength = Array(n).fill(1);
  fixed.forEach((rating, i) => { strength[i] = 10 ** ((rating - 1500) / 400); });
  for (const g of games) { w[g.a] += g.score; w[g.b] += 1 - g.score; }
  for (let it = 0; it < 400; it++) {
    const next = strength.map((s, i) => {
      if (i < fixed.length) return s;
      let denom = 0;
      for (const g of games) if (g.a === i || g.b === i) { const j = g.a === i ? g.b : g.a; denom += 1 / (s + strength[j]); }
      return Math.max(1e-3, (w[i] + .5) / Math.max(1e-9, denom + 1 / (s + 1))); // weak prior toward average
    });
    // The published fleets already set the scale for an extension.
    const mean = extend ? 1 : Math.exp(next.reduce((a, s) => a + Math.log(s), 0) / n);
    for (let i = fixed.length; i < n; i++) strength[i] = next[i] / mean;
  }
  const elo = strength.map((s, i) => fixed[i] ?? Math.round(1500 + 400 * Math.log10(s)));
  return {size: games[0]?.size, seconds: games[0]?.seconds, games: games.length + fixed.length * (fixed.length - 1) / 2, elo};
}

if (process.argv.includes('--merge')) {
  const files = process.argv.slice(process.argv.indexOf('--merge') + 1).filter(f => f !== '--extend' && f !== '--extend-banks');
  console.log(JSON.stringify(merge(files)));
  process.exit(0);
}

const {loadBattle} = require('../tests/tribute-new/headless-battle.cjs');
const size = +arg('size', published?.size ?? 24), seconds = +arg('seconds', published?.seconds ?? 150);
const [shard, shards] = arg('shard', '0/1').split('/').map(Number);
if (!Number.isInteger(shards) || !Number.isInteger(shard) || shard < 0 || shard >= shards) {
  throw Error('Expected --shard index/count with index starting at 0');
}
const games = [];
pairs.forEach(([a, b], k) => {
  if (k % shards !== shard) return;
  const B = loadBattle();
  // Bind built-ins once in the context to avoid a VM global lookup on every call.
  B.run('const {Math,Array,Number,Object,Float32Array,Float64Array,Set,Map,Uint32Array,Int32Array}=globalThis;');
  const seed = (Math.imul(a + 1, 7919) ^ Math.imul(b + 1, 104729)) >>> 0;
  B.start(a, b, seed, size);
  for (let t = 0; t < seconds && B.run('winner') == null; t += 5) B.step(5);
  const r = JSON.parse(B.run(`(()=>{const v=[0,0];for(const s of ships)if(!s.dead&&s.vao)v[s.side]+=Math.pow(Math.max(1,s.hpMax),.8)*Math.max(0,s.hp)/Math.max(1,s.hpMax);return JSON.stringify({winner,v,t:battleTime-warT0});})()`));
  const score = r.winner != null ? (r.winner === 0 ? 1 : 0) : r.v[0] / Math.max(1e-9, r.v[0] + r.v[1]);
  games.push({a, b, score, decided: r.winner != null, t: Math.round(r.t), size, seconds});
  process.stderr.write(`${a} v ${b}: ${score.toFixed(2)}${r.winner != null ? '' : ' (time)'}\n`);
});
console.log(JSON.stringify({games}));
