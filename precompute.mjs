// Builds boot.js for the published site: everything the first screen needs, already computed, so the page shows in
// about a second instead of parsing 16 MB and running every rating model in the browser. Runs the site's own model
// code (sections 1-3 of index.html) in Node on data.js, then writes <out>/boot.js and points <out>/index.html at it
// (stamped with a hash of that code, so a page only trusts a snapshot made by its own code).
// Usage: node precompute.mjs _site
import fs from "fs";
import vm from "vm";
import crypto from "crypto";
import { holdout } from "./holdout.mjs";
const out = process.argv[2] || ".";
const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const code = html.slice(html.indexOf('"use strict";'), html.indexOf("/* ───────────────── 4. Event context"));
const v = crypto.createHash("sha1").update(code).digest("hex").slice(0, 12);
const raw = fs.readFileSync(new URL("./data.js", import.meta.url), "utf8");
const json = raw.slice(raw.indexOf("=") + 1, raw.lastIndexOf(";"));
const t0 = Date.now();
let HO = null; try { HO = holdout(code, json); } catch (e) { console.error("holdout test skipped:", e.message); }
const ctx = { window: { SCOUT_DATA: { ...JSON.parse(json), holdout: HO } }, localStorage: { getItem: () => null, setItem() {} }, document: { querySelector: () => null }, performance: { mark() {} }, console, Math, Date, JSON, Set, Map, Object, Array, Number, String, Float64Array, isNaN, Infinity };
vm.createContext(ctx);
vm.runInContext(code + "\n;globalThis.__o = { ALL, SC, XM, JUNK, ROBOT_NAMES, ROBOTS, ALLM_ALL, NOW, DAY, OFFICIAL_H };", ctx);
const o = ctx.__o;
const rnd = (x, p = 4) => (typeof x === "number" && !Number.isInteger(x) ? +x.toPrecision(p) : x);
const ser = (x) => (x instanceof Map ? { __m: [...x].map(([k, y]) => [k, ser(y)]) } : Array.isArray(x) ? x.map(ser) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, ser(y)])) : rnd(x));
// Ranked ladders: only what tables show; the full record (with rating history) comes with data.js.
const strip = (r) => (r ? { rank: r.rank, rating: r.rating, placed: r.placed, games: r.games, wins: r.wins, losses: r.losses, peakRating: r.peakRating, place: r.place } : r);
const r2dp = (obj) => Object.fromEntries(Object.entries(obj).map(([k, x]) => [k, typeof x === "number" ? Math.round(x * 100) / 100 : x]));
const rows = o.ALL.map((f) => {
  // fields only the score maths used (never shown) are left out
  const { p, H, bestRank, live, entTeam, division, checkedIn, fieldRank, ptsW, oprW, ptsN, rkGames, qualsN, evTotal, playoffsN, comp, ...rest } = f;
  return { ...ser({ ...rest, r1: strip(f.r1), r2: strip(f.r2), r3: strip(f.r3), bestRank: bestRank ? { rank: bestRank.rank, of: bestRank.of } : null }), pc: r2dp(f.pc), comp: +comp.toPrecision(7) }; // comp drives win chances: keep it precise
});
// Columnar: one array per field (field names once, not once per driver).
// Plain sub-objects (m, pc, r1-r3) are split into their own columns too, as "m.own" etc.
const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
const objKeys = new Set(rows.flatMap((f) => Object.keys(f).filter((k) => isObj(f[k]))));
const flat = rows.map((f) => { const o2 = {}; for (const [k, x] of Object.entries(f)) { if (objKeys.has(k)) { o2[k + "."] = isObj(x) ? 1 : 0; if (isObj(x)) for (const [k2, y] of Object.entries(x)) o2[k + "." + k2] = y; } else o2[k] = x; } return o2; });
const keys = [...new Set(flat.flatMap((f) => Object.keys(f)))];
const ALL = { keys, cols: keys.map((k) => flat.map((f) => (f[k] === undefined ? null : f[k]))) };
// heatmap: ranked + casual matches of the last 30 days, bucketed by half hour (stamp = middle of the bucket)
const since = o.NOW - 30 * o.DAY, B = 1800e3, hb = new Map();
for (const x of o.ALLM_ALL) if (x.t >= since && x.kind !== "event") { const k = Math.floor(x.t / B) * B + B / 2; hb.set(k, (hb.get(k) || 0) + 1); }
const ROBOTS = o.ROBOTS.map((r) => ({ team: r.team, use7: rnd(r.use7), trend: rnd(r.trend), rscore: r.rscore, rank: r.rank, isNew: r.isNew }));
// Average RP for a qual winner / loser (the alliance selection page's seeding), same as RPAVG in index.html
let rw_ = 0, rl_ = 0, rn_ = 0;
for (const h of o.OFFICIAL_H) for (const q of h.quals) if (q.score && q.rp && q.score[0] !== q.score[1]) { const a = q.score[0] > q.score[1]; rw_ += a ? q.rp[0] : q.rp[1]; rl_ += a ? q.rp[1] : q.rp[0]; rn_++; }
const RPAVG = rn_ ? { w: rw_ / rn_, l: rl_ / rn_ } : { w: 4, l: 1 };
const D = { ...JSON.parse(json), holdout: HO };
D.history = []; // event history comes with data.js
const keep = ["was"]; // old names, for name lookups; the rest of each profile comes with data.js
D.profiles = Object.fromEntries(Object.entries(D.profiles).map(([n, p]) => [n, Object.fromEntries(keep.filter((k) => p[k] !== undefined).map((k) => [k, p[k]]))]));
const boot = { v, at: D.fetchedAt, D, S: { ALL, SC: { cmed: o.SC.cmed, cmax: o.SC.cmax, cmin: o.SC.cmin, st: Object.fromEntries(Object.entries(o.SC.st).map(([k, x]) => [k, { m: x.m, s: x.s }])) }, XM: ser(o.XM), JUNK: o.JUNK, ROBOT_NAMES: o.ROBOT_NAMES, ROBOTS, heat: [...hb], RPAVG } };
// JSON.parse of a string is much faster for the browser than parsing the same data as a JS literal
const body = "window.SCOUT_BOOT=JSON.parse(" + JSON.stringify(JSON.stringify(boot)) + ");";
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/boot.js`, body);
const idx = `${out}/index.html`;
if (fs.existsSync(idx)) {
  const h = fs.readFileSync(idx, "utf8");
  if (!h.includes('<script src="data.js"></script>')) throw new Error("index.html: data.js script tag not found");
  fs.writeFileSync(idx, h.replace('<meta name="pre-v" content="dev">', `<meta name="pre-v" content="${v}">\n<link rel="preload" href="boot.js?v=${v}-${D.fetchedAt}" as="script">`).replace('<script src="data.js"></script>',
    // versioned URL so a cached boot.js from an older release is never used; if it still doesn't match (or fails
    // to load), fall back to data.js and compute in the browser
    `<script src="boot.js?v=${v}-${D.fetchedAt}"></script>\n<script>if (!window.SCOUT_BOOT || window.SCOUT_BOOT.v !== "${v}") document.write('<script src="data.js?' + Date.now() + '"><\\/script>');</script>`));
}
console.log(`boot.js ${(body.length / 1e6).toFixed(2)} MB, v ${v}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
