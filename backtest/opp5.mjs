// Partner-aware Elo (more credit for winning with weaker partners against stronger opponents, less blame for losing
// with weak partners) and lower ranked-ladder weight vs game-outcome weight.
//   node opp3.mjs
import { loadData, runSite, truncate, allMatches } from "./site.mjs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const DAY = 864e5;
const E0 = "const out = 0.5 * (m.rs > m.bs ? 1 : 0)", UPD = "for (const [ns, sg] of [[m.red, 1], [m.blue, -1]]) for (const n of ns) { const k = N.get(n) || 0; R.set(n, g(n) + sg * d * (1 + (prev ? 0.5 : 2) / (1 + k / 5))); N.set(n, k + 1); }";
const eloC = (c) => (s) => {
  if (!s.includes(UPD)) throw new Error("elo update not found");
  return c ? s.replace(UPD, `for (const [ns, sg] of [[m.red, 1], [m.blue, -1]]) { const snap = ns.map(g); ns.forEach((n, i) => { const k = N.get(n) || 0; const mates = snap.filter((_, j) => j !== i); const carry = mates.length ? (snap[i] - mean(mates)) / 400 : 0; const mult = Math.max(0.5, Math.min(1.5, 1 + Math.sign(sg * d) * ${c} * carry)); R.set(n, snap[i] + sg * d * mult * (1 + (prev ? 0.5 : 2) / (1 + k / 5))); N.set(n, k + 1); }); }`) : s;
};
const W0 = "const W = { exp: 0.32, rating: 0.25, opr: 0.20, elo: 0.10, results: 0.08, own: 0.05, sco: 0, win: 0, form: 0 };";
const wts = (w) => (s) => { if (w && !s.includes(W0)) throw new Error("W not found"); return w ? s.replace(W0, `const W = ${w};`) : s; };
// 1v1 weight everywhere (match rating, points, Elo, adjusted scoring, ranked-ladder blend)
const one = (k) => (src) => { let t = src;
  t = t.split("(mine.length === 1 && m.foes.length === 1 ? 0.4 : 1)").join(`(mine.length === 1 && m.foes.length === 1 ? ${0.4 * k} : 1)`);
  t = t.split("(Math.max(m.red.length, m.blue.length) === 1 ? 0.4 : 1)").join(`(Math.max(m.red.length, m.blue.length) === 1 ? ${0.4 * k} : 1)`);
  t = t.split("(Math.max(m.red.length, m.blue.length) === 1 ? 0.5 : 1)").join(`(Math.max(m.red.length, m.blue.length) === 1 ? ${0.5 * k} : 1)`);
  t = t.split('[r1, 0.3, 0.9, "1v1"]').join(`[r1, ${0.3 * k}, 0.9, "1v1"]`);
  return t; };
const variants = [["current", 0, null, 1], ["1v1_half", 0, null, 0.5], ["no_1v1", 0, null, 0]];
const only = process.argv[2] ? new Set(process.argv[2].split(",")) : null;
const accT = (out, ms) => { let ok = 0, n = 0; for (const m of ms) { if (m.rs === m.bs) continue; const g = (x) => (out.byName[x] ? out.byName[x].comp + 2 : 0); const a = m.red.reduce((s, x) => s + g(x), 0), b = m.blue.reduce((s, x) => s + g(x), 0); if (a === b) continue; n++; if ((a > b) === (m.rs > m.bs)) ok++; } return [ok, n]; };
const accE = (out, ms) => { let ok = 0, n = 0; for (const m of ms) { if (m.rs === m.bs) continue; const g = (x) => out.byName[x]?.elo ?? 1000; const a = m.red.reduce((s, x) => s + g(x), 0) / m.red.length, b = m.blue.reduce((s, x) => s + g(x), 0) / m.blue.length; if (a === b) continue; n++; if ((a > b) === (m.rs > m.bs)) ok++; } return [ok, n]; };
const all = allMatches(CUR);
const EVC = CUR.events.find((e) => e.id === "lZrkCOI");
const corgi = EVC.divisions.flatMap((d) => d.quals.filter((q) => q.score).map((q) => ({ red: q.red.filter((n) => !(q.absent || []).includes(n)), blue: q.blue.filter((n) => !(q.absent || []).includes(n)), rs: q.score[0], bs: q.score[1] })));
const D0 = truncate(CUR, EVC.startsAt - 3600e3);
const t0 = Date.parse("2026-10-26"), tEnd = EVC.startsAt;
const p = ([a, b]) => ((100 * a) / (b || 1)).toFixed(2) + "%";
for (const [name, c, w, k1] of variants) {
  if (only && !only.has(name)) continue;
  const patch = (s) => one(k1)(wts(w)(eloC(c)(s)));
  const o = runSite(D0, patch);
  const agg = { all: [0, 0], ev: [0, 0], elo: [0, 0], team: [0, 0] };
  for (let T = t0; T < tEnd; T += 2 * DAY) {
    const out = runSite(truncate(CUR, T), patch);
    const win = all.filter((m) => m.t >= T && m.t < T + 2 * DAY && m.t < tEnd);
    const add = (k, [a, b]) => { agg[k][0] += a; agg[k][1] += b; };
    add("all", accT(out, win)); add("ev", accT(out, win.filter((m) => m.kind === "qual" || m.kind === "playoff"))); add("elo", accE(out, win)); add("team", accT(out, win.filter((m) => Math.max(m.red.length, m.blue.length) > 1)));
  }
  console.log(name.padEnd(13), "Corgi", p(accT(o, corgi)), "| rolling", p(agg.all), "events", p(agg.ev), "team games", p(agg.team), "elo-only", p(agg.elo), "n", agg.all[1]);
}
