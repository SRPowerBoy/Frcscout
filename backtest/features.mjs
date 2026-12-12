// Builds a dataset: for each match, per-stat differences (red alliance mean minus blue) using only data from before it.
import fs from "fs";
import { loadData, runSite, truncate, allMatches } from "./site.mjs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const PRE = loadData(new URL("./data_pre.js", import.meta.url));
const DAY = 864e5;
const all = allMatches(CUR);

// Online Elo over every match in time order. Snapshots are taken at each checkpoint.
function eloRun(params, checkpoints) {
  const { K = 24, k1v1 = 0.5, kEvent = 1.5, margin = 0 } = params;
  const R = new Map(), N = new Map(), snaps = new Map();
  let ci = 0;
  const cps = [...checkpoints].sort((a, b) => a - b);
  const snap = () => snaps.set(cps[ci], { R: new Map(R), N: new Map(N) });
  for (const m of all) {
    while (ci < cps.length && m.t >= cps[ci]) { snap(); ci++; }
    if (m.rs === m.bs) continue;
    const ra = m.red.reduce((s, n) => s + (R.get(n) ?? 1000), 0) / m.red.length, rb = m.blue.reduce((s, n) => s + (R.get(n) ?? 1000), 0) / m.blue.length;
    const E = 1 / (1 + 10 ** ((rb - ra) / 400)), S = m.rs > m.bs ? 1 : 0;
    const big = Math.max(m.red.length, m.blue.length);
    let k = K * (big === 1 ? k1v1 : 1) * (m.kind === "qual" || m.kind === "playoff" || m.kind === "comm" ? kEvent : 1);
    if (margin) k *= 1 + margin * Math.min(2, Math.abs(m.rs - m.bs) / 300);
    for (const n of m.red) { const nn = N.get(n) || 0; R.set(n, (R.get(n) ?? 1000) + (k * (S - E) * (1 + 2 / (1 + nn / 5)))); N.set(n, nn + 1); }
    for (const n of m.blue) { const nn = N.get(n) || 0; R.set(n, (R.get(n) ?? 1000) - (k * (S - E) * (1 + 2 / (1 + nn / 5)))); N.set(n, nn + 1); }
  }
  while (ci < cps.length) { snap(); ci++; }
  return snaps;
}

export const STATS = ["own", "rating", "opr", "results", "win", "form", "exp", "xpts", "elo", "r3", "r2", "r1", "recentWin", "evExp", "pm", "pmEv", "pmFlat", "games", "nd"];
// Plus-minus: ridge regression on each match's margin (red total minus blue total) over earlier matches.
function plusMinus(T, { lam = 5, half = 30, evOnly = false, flat = false } = {}) {
  const rows = [];
  for (const m of all) {
    if (m.t >= T) break;
    if (evOnly && !(m.kind === "qual" || m.kind === "playoff" || m.kind === "comm")) continue;
    const age = (T - m.t) / DAY, w = (flat ? 1 : Math.max(0.1, 1 - 0.9 * Math.min(1, age / half))) * (Math.max(m.red.length, m.blue.length) === 1 ? 0.4 : 1) * (m.kind === "ranked" || m.kind === "casual" ? 1 : 2);
    rows.push([m.red, m.blue, (m.rs - m.bs) / ((m.red.length + m.blue.length) / 2), w]);
  }
  const x = new Map(), byP = new Map();
  rows.forEach((r, i) => [...r[0], ...r[1]].forEach((p) => { if (!byP.has(p)) byP.set(p, []); byP.get(p).push(i); x.set(p, 0); }));
  const pred = rows.map(() => 0);
  for (let it = 0; it < 25; it++) for (const [p, ri] of byP) {
    let num = 0, den = lam;
    for (const i of ri) { const r = rows[i], sgn = r[0].includes(p) ? 1 : -1, na = r[0].length, nb = r[1].length, c = sgn / (sgn > 0 ? na : nb); num += r[3] * c * (r[2] - (pred[i] - c * x.get(p))); den += r[3] * c * c; }
    const nv = num / den, d = nv - x.get(p);
    if (d) { for (const i of ri) { const r = rows[i], sgn = r[0].includes(p) ? 1 : -1; pred[i] += (d * sgn) / (sgn > 0 ? r[0].length : r[1].length); } x.set(p, nv); }
  }
  return x;
}
function driverFeatures(out, elo, T) {
  const PM = plusMinus(T, { lam: 3 }), PME = plusMinus(T, { evOnly: true }), PMF = plusMinus(T, { flat: true });
  const F = new Map();
  for (const f of out.ALL) {
    const r = f.p?.recent || [];
    const lastW = r.slice(0, 10).filter((m) => m.foes.length && m.s !== m.a);
    F.set(f.name, {
      ...f.m, xpts: f.xpts, elo: elo.R.get(f.name) ?? 1000,
      r3: f.r3?.placed ? f.r3.rating : null, r2: f.r2?.placed ? f.r2.rating : null, r1: f.r1?.placed ? f.r1.rating : null,
      recentWin: lastW.length ? (lastW.filter((m) => m.s > m.a).length + 1) / (lastW.length + 2) : 0.5,
      evExp: Math.log1p(f.eventsN * 2 + f.cEventsN), pm: PM.get(f.name) ?? null, pmEv: PME.get(f.name) ?? null, pmFlat: PMF.get(f.name) ?? null, games: Math.log1p(f.games),
    });
  }
  // z-score each stat over all drivers (missing -> 15th percentile, like an unproven driver)
  const z = {};
  for (const k of STATS) {
    const v = [...F.values()].map((x) => x[k]).filter((x) => x != null).sort((a, b) => a - b);
    const fill = v[Math.floor(v.length * 0.15)] ?? 0, mu = v.reduce((s, x) => s + x, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + (x - mu) ** 2, 0) / v.length) || 1;
    z[k] = { fill, mu, sd };
  }
  const get = (n) => {
    const x = F.get(n);
    return STATS.map((k) => ((x?.[k] ?? z[k].fill) - z[k].mu) / z[k].sd);
  };
  return { get, score: (n) => out.byName[n]?.score ?? 30 };
}

function rows(ms, df) {
  return ms.filter((m) => m.rs !== m.bs).map((m) => {
    const a = m.red.map(df.get), b = m.blue.map(df.get);
    const x = STATS.map((k, i) => k === "nd" ? m.red.length - m.blue.length : a.reduce((s, v) => s + v[i], 0) / a.length - b.reduce((s, v) => s + v[i], 0) / b.length);
    const sc = m.red.reduce((s, n) => s + df.score(n), 0) - m.blue.reduce((s, n) => s + df.score(n), 0);
    return { x, y: m.rs > m.bs ? 1 : 0, kind: m.kind, size: Math.max(m.red.length, m.blue.length), sc, t: m.t };
  });
}

const eloParams = JSON.parse(process.argv[2] || "{}");
const t0 = Date.parse("2026-10-26"), tEnd = CUR.fetchedAt, cps = [];
for (let T = t0; T < tEnd; T += 2 * DAY) cps.push(T);
const elo = eloRun(eloParams, [...cps, PRE.fetchedAt]);
const data = [];
for (const T of cps) {
  const out = runSite(truncate(CUR, T));
  const df = driverFeatures(out, elo.get(T), T);
  data.push(...rows(all.filter((m) => m.t >= T && m.t < T + 2 * DAY && !m.ev), df));
  process.stderr.write(".");
}
const corgi = rows(all.filter((m) => m.ev === "lZrkCOI"), driverFeatures(runSite(PRE), elo.get(PRE.fetchedAt), PRE.fetchedAt));
fs.writeFileSync(new URL("./ds.json", import.meta.url), JSON.stringify({ STATS, data, corgi }));
console.error("\nrows", data.length, "corgi", corgi.length);
