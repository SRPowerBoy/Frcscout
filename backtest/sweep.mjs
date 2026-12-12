// Sweep plus-minus settings (ridge strength, recency half-life, casual weight) by single-stat accuracy.
import { loadData, allMatches } from "./site.mjs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const PRE_T = loadData(new URL("./data_pre.js", import.meta.url)).fetchedAt;
const DAY = 864e5, all = allMatches(CUR);
const isEv = (m) => m.kind === "qual" || m.kind === "playoff" || m.kind === "comm";
function pm(T, { lam, half, evW, floor }) {
  const rows = [];
  for (const m of all) { if (m.t >= T) break; const age = (T - m.t) / DAY;
    const w = Math.max(floor, 1 - (1 - floor) * Math.min(1, age / half)) * (Math.max(m.red.length, m.blue.length) === 1 ? 0.4 : 1) * (isEv(m) ? evW : 1);
    rows.push([m.red, m.blue, (m.rs - m.bs) / ((m.red.length + m.blue.length) / 2), w]); }
  const x = new Map(), byP = new Map();
  rows.forEach((r, i) => { r[0].forEach((p) => { if (!byP.has(p)) byP.set(p, []); byP.get(p).push([i, 1 / r[0].length]); x.set(p, 0); }); r[1].forEach((p) => { if (!byP.has(p)) byP.set(p, []); byP.get(p).push([i, -1 / r[1].length]); x.set(p, 0); }); });
  const pred = rows.map(() => 0);
  for (let it = 0; it < 25; it++) for (const [p, ri] of byP) { let num = 0, den = lam; const xp = x.get(p);
    for (const [i, c] of ri) { const w = rows[i][3]; num += w * c * (rows[i][2] - (pred[i] - c * xp)); den += w * c * c; }
    const d = num / den - xp; if (d) { for (const [i, c] of ri) pred[i] += d * c; x.set(p, xp + d); } }
  return x;
}
const cps = []; for (let T = Date.parse("2026-11-10"); T < CUR.fetchedAt; T += 3 * DAY) cps.push(T);
const acc = (ms, X) => { let ok = 0, n = 0; for (const m of ms) { if (m.rs === m.bs) continue; const s = (a) => a.reduce((t, p) => t + (X.get(p) ?? 0), 0); const z = s(m.red) - s(m.blue); if (!z) continue; n++; if ((z > 0) === (m.rs > m.bs)) ok++; } return [ok, n]; };
const corgi = all.filter((m) => m.ev === "lZrkCOI");
for (const lam of [1, 3, 8]) for (const half of [14, 30, 60]) for (const evW of [2, 5]) for (const floor of [0.1, 0.3]) {
  const p = { lam, half, evW, floor }; let E = [0, 0], C = [0, 0];
  for (const T of cps) { const X = pm(T, p); const r = acc(all.filter((m) => m.t >= T && m.t < T + 3 * DAY && isEv(m) && !m.ev), X); E[0] += r[0]; E[1] += r[1]; }
  C = acc(corgi, pm(PRE_T, p));
  console.log(JSON.stringify(p), "events", (100 * E[0] / E[1]).toFixed(1), "n" + E[1], "corgi", (100 * C[0] / C[1]).toFixed(1), "avg", ((100 * E[0] / E[1] + 100 * C[0] / C[1]) / 2).toFixed(1));
}
