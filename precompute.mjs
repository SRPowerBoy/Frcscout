// Builds boot.js for the published site: everything the first screen needs, already computed, so the page shows in
// about a second instead of parsing 16 MB and running every rating model in the browser. Runs the site's own model
// code (sections 1-3 of index.html) in Node on data.js, then writes <out>/boot.js and points <out>/index.html at it
// (stamped with a hash of that code, so a page only trusts a snapshot made by its own code).
// Usage: node precompute.mjs _site
import fs from "fs";
import vm from "vm";
import crypto from "crypto";
const out = process.argv[2] || ".";
const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const code = html.slice(html.indexOf('"use strict";'), html.indexOf("/* ───────────────── 4. Event context"));
const v = crypto.createHash("sha1").update(code).digest("hex").slice(0, 12);
const raw = fs.readFileSync(new URL("./data.js", import.meta.url), "utf8");
const json = raw.slice(raw.indexOf("=") + 1, raw.lastIndexOf(";"));
const ctx = { window: { SCOUT_DATA: JSON.parse(json) }, localStorage: { getItem: () => null, setItem() {} }, document: { querySelector: () => null }, performance: { mark() {} }, console, Math, Date, JSON, Set, Map, Object, Array, Number, String, Float64Array, isNaN, Infinity };
vm.createContext(ctx);
const t0 = Date.now();
vm.runInContext(code + "\n;globalThis.__o = { ALL, SC, XM, JUNK, ROBOT_NAMES, ROBOTS, ROBM, ALLM_ALL, NOW, DAY };", ctx);
const o = ctx.__o;
const rnd = (x) => (typeof x === "number" && !Number.isInteger(x) ? +x.toPrecision(5) : x);
const ser = (x) => (x instanceof Map ? { __m: [...x].map(([k, y]) => [k, ser(y)]) } : Array.isArray(x) ? x.map(ser) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, ser(y)])) : rnd(x));
// Ranked ladders: only what tables show; the full record (with rating history) comes with data.js.
const strip = (r) => (r ? { rank: r.rank, rating: r.rating, placed: r.placed, games: r.games, wins: r.wins, losses: r.losses, peakRating: r.peakRating, place: r.place } : r);
const r3dp = (obj) => Object.fromEntries(Object.entries(obj).map(([k, x]) => [k, typeof x === "number" ? Math.round(x * 1000) / 1000 : x]));
const rows = o.ALL.map((f) => {
  const { p, H, bestRank, live, entTeam, division, checkedIn, fieldRank, ...rest } = f;
  return ser({ ...rest, pc: r3dp(f.pc), r1: strip(f.r1), r2: strip(f.r2), r3: strip(f.r3), bestRankI: bestRank ? H.events.indexOf(bestRank) : null });
});
// Columnar: one array per field (field names once, not once per driver).
// Plain sub-objects (m, pc, r1-r3) are split into their own columns too, as "m.own" etc.
const flat = rows.map((f) => { const o2 = {}; for (const [k, x] of Object.entries(f)) { if (x && typeof x === "object" && !Array.isArray(x)) for (const [k2, y] of Object.entries(x)) o2[k + "." + k2] = y; else o2[k] = x; if (x && typeof x === "object" && !Array.isArray(x)) o2[k + "."] = 1; } return o2; });
const keys = [...new Set(flat.flatMap((f) => Object.keys(f)))];
const ALL = { keys, cols: keys.map((k) => flat.map((f) => (f[k] === undefined ? null : f[k]))) };
// heatmap: ranked + casual matches of the last 30 days, bucketed by half hour (stamp = middle of the bucket)
const since = o.NOW - 30 * o.DAY, B = 1800e3, hb = new Map();
for (const x of o.ALLM_ALL) if (x.t >= since && x.kind !== "event") { const k = Math.floor(x.t / B) * B + B / 2; hb.set(k, (hb.get(k) || 0) + 1); }
const ROBOTS = o.ROBOTS.map((r) => ({ team: r.team, use7: rnd(r.use7), trend: rnd(r.trend), rscore: r.rscore, rank: r.rank, isNew: r.isNew }));
const D = JSON.parse(json);
const keep = ["was"]; // old names, for name lookups; the rest of each profile comes with data.js
D.profiles = Object.fromEntries(Object.entries(D.profiles).map(([n, p]) => [n, Object.fromEntries(keep.filter((k) => p[k] !== undefined).map((k) => [k, p[k]]))]));
const boot = { v, at: D.fetchedAt, D, pre: { ROBM: ser(o.ROBM) }, S: { ALL, SC: { cmed: o.SC.cmed, cmax: o.SC.cmax, cmin: o.SC.cmin, st: Object.fromEntries(Object.entries(o.SC.st).map(([k, x]) => [k, { m: x.m, s: x.s }])) }, XM: ser(o.XM), JUNK: o.JUNK, ROBOT_NAMES: o.ROBOT_NAMES, ROBOTS, heat: [...hb] } };
// JSON.parse of a string is much faster for the browser than parsing the same data as a JS literal
const body = "window.SCOUT_BOOT=JSON.parse(" + JSON.stringify(JSON.stringify(boot)) + ");";
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/boot.js`, body);
const idx = `${out}/index.html`;
if (fs.existsSync(idx)) {
  const h = fs.readFileSync(idx, "utf8");
  if (!h.includes('<script src="data.js"></script>')) throw new Error("index.html: data.js script tag not found");
  fs.writeFileSync(idx, h.replace('<meta name="pre-v" content="dev">', `<meta name="pre-v" content="${v}">`).replace('<script src="data.js"></script>', '<script src="boot.js"></script>'));
}
console.log(`boot.js ${(body.length / 1e6).toFixed(2)} MB, v ${v}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
