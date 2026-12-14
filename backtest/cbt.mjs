// Carry test: event results built mostly on your own qual play (playoff runs/titles are alliance results),
// plus frsim's per-driver event points ("own"). Accuracy picking winners of later team matches.
import { loadData, runSite, truncate, allMatches } from "./site.mjs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const DAY = 864e5, END = CUR.fetchedAt;
const keys = ["exp", "opr", "sco", "elo", "results", "def", "own"];
const base = { exp: 0.15, opr: 0.25, sco: 0.25, elo: 0.15, results: 0.10, def: 0.10, own: 0 };
const variants = { cur: base, own05: { ...base, results: 0.05, own: 0.05 }, own10: { ...base, results: 0.05, own: 0.10, exp: 0.10 }, own10b: { ...base, results: 0.0, own: 0.10 } };
const carry = (s) => s.replace("rS += w * (0.65 * qp + 0.35 * pd)", "rS += w * (0.9 * qp + 0.1 * pd)").replace("Math.min(0.4, 0.15 * wins + 0.07 * fins + finBonus)", "Math.min(0.15, 0.05 * wins + 0.02 * fins + finBonus / 3)");
const tot = {};
for (const back of [4, 3, 2, 1]) {
  const T = END - back * DAY;
  for (const [pn, patch] of [["now", null], ["carryFix", carry]]) {
    const o = runSite(truncate(CUR, T), patch || undefined);
    const st = {}; for (const k of keys) { const v = o.ALL.map((f) => f.m[k]).filter((x) => x != null && isFinite(x)); const m = v.reduce((a, b) => a + b, 0) / v.length; const s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1; st[k] = [m, s]; }
    const z = new Map(o.ALL.map((f) => [f.name, Object.fromEntries(keys.map((k) => [k, f.m[k] == null ? 0 : (f.m[k] - st[k][0]) / st[k][1]]))]));
    const ms = allMatches(CUR).filter((m) => m.t >= T && m.t < T + DAY && m.rs !== m.bs && Math.max(m.red.length, m.blue.length) >= 2 && [...m.red, ...m.blue].every((n) => z.has(n)));
    for (const [vn, W] of Object.entries(variants)) {
      const sc = (n) => keys.reduce((s, k) => s + W[k] * z.get(n)[k], 0);
      let ok = 0, n = 0; for (const m of ms) { const a = m.red.reduce((s, x) => s + sc(x), 0) / m.red.length, b = m.blue.reduce((s, x) => s + sc(x), 0) / m.blue.length; if (a === b) continue; n++; if ((a > b) === (m.rs > m.bs)) ok++; }
      const k = pn + " " + vn; (tot[k] ||= [0, 0]); tot[k][0] += ok; tot[k][1] += n;
    }
    console.error("window", back, pn);
  }
}
for (const [k, [ok, n]] of Object.entries(tot)) console.log(k.padEnd(18), (100 * ok / n).toFixed(2) + "%", "n" + n);
