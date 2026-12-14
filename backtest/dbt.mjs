// Score-weight backtest: stats from data before T, accuracy picking winners of team matches after T.
import { loadData, runSite, truncate, allMatches } from "./site.mjs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const DAY = 864e5, END = CUR.fetchedAt;
const keys = ["exp", "rating", "opr", "sco", "elo", "results", "def"];
const variants = {
  def0:  { exp: 0.15, rating: 0, opr: 0.29, sco: 0.29, elo: 0.17, results: 0.10, def: 0 },
  def05: { exp: 0.15, rating: 0, opr: 0.27, sco: 0.27, elo: 0.16, results: 0.10, def: 0.05 },
  def10: { exp: 0.15, rating: 0, opr: 0.25, sco: 0.25, elo: 0.15, results: 0.10, def: 0.10 },
  def15: { exp: 0.14, rating: 0, opr: 0.24, sco: 0.23, elo: 0.14, results: 0.10, def: 0.15 },
  def22: { exp: 0.13, rating: 0, opr: 0.22, sco: 0.20, elo: 0.13, results: 0.10, def: 0.22 },
};
const tot = Object.fromEntries(Object.keys(variants).map((k) => [k, [0, 0]]));
for (const back of [4, 3, 2, 1]) {
  const T = END - back * DAY;
  const o = runSite(truncate(CUR, T));
  const st = {}; for (const k of keys) { const v = o.ALL.map((f) => f.m[k]).filter((x) => x != null && isFinite(x)); const m = v.reduce((a, b) => a + b, 0) / v.length; const s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1; st[k] = [m, s]; }
  const z = new Map(o.ALL.map((f) => [f.name, Object.fromEntries(keys.map((k) => [k, f.m[k] == null ? 0 : (f.m[k] - st[k][0]) / st[k][1]]))]));
  const ms = allMatches(CUR).filter((m) => m.t >= T && m.t < T + DAY && m.rs !== m.bs && Math.max(m.red.length, m.blue.length) >= 2 && [...m.red, ...m.blue].every((n) => z.has(n)));
  for (const [name, W] of Object.entries(variants)) {
    const sc = (n) => keys.reduce((s, k) => s + W[k] * z.get(n)[k], 0);
    let ok = 0, n = 0; for (const m of ms) { const a = m.red.reduce((s, x) => s + sc(x), 0) / m.red.length, b = m.blue.reduce((s, x) => s + sc(x), 0) / m.blue.length; if (a === b) continue; n++; if ((a > b) === (m.rs > m.bs)) ok++; }
    tot[name][0] += ok; tot[name][1] += n;
  }
  console.error("window", back, "matches", ms.length);
}
for (const [k, [ok, n]] of Object.entries(tot)) console.log(k.padEnd(12), (100 * ok / n).toFixed(2) + "%", "n" + n);
