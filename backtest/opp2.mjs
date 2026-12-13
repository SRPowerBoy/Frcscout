// Opponent-adjusted tournament results: credit a tough qual schedule, and soften playoff exits to much stronger alliances.
//   node opp2.mjs
import { loadData, runSite, truncate, allMatches } from "./site.mjs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const PRE = loadData(new URL("./data_pre.js", import.meta.url));
const DAY = 864e5;
const LINE = "  for (const e of H.events) { const w = rw(e.h.date); rS += w * (0.65 * (e.of > 1 ? (e.of - e.rank) / (e.of - 1) : 0.5) + 0.35 * (e.place ? Math.max(0, 1 - (e.place - 1) / 8) : 0)); rWt += w; }";
export const resSrc = (SOSK, PLK) => `  const eR = (ns) => mean(ns.map((x) => ELO.R.get(x) ?? 1000));
  for (const e of H.events) {
    const w = rw(e.h.date);
    let qp = e.of > 1 ? (e.of - e.rank) / (e.of - 1) : 0.5;
    const qs = H.quals.filter((q) => q.h === e.h);
    if (qs.length) { const sos = mean(qs.map((q) => eR(q.opps) - eR(q.partners.length ? q.partners : [n]))); qp = Math.min(1, Math.max(0, qp + ${SOSK} * Math.tanh(sos / 200))); }
    let pd = e.place ? Math.max(0, 1 - (e.place - 1) / 8) : 0;
    if (e.place > 1) { const lost = H.playoffs.filter((g) => g.h === e.h && g.res === "L").pop(); if (lost) { const mine = e.h.teams.find((t) => t.members.includes(n))?.members || [n]; const pBeat = 1 / (1 + 10 ** ((eR(lost.oppM) - eR(mine)) / 400)); pd += ${PLK} * (1 - pBeat) / 8; } }
    rS += w * (0.65 * qp + 0.35 * pd); rWt += w;
  }`;
const variants = { current: null, sos10: resSrc(0.1, 0), sos20: resSrc(0.2, 0), pl1: resSrc(0, 1), pl2: resSrc(0, 2), sos10_pl1: resSrc(0.1, 1), sos20_pl2: resSrc(0.2, 2) };
const accT = (out, ms) => { let ok = 0, n = 0; for (const m of ms) { if (m.rs === m.bs) continue; const g = (x) => (out.byName[x] ? out.byName[x].comp + 2 : 0); const a = m.red.reduce((s, x) => s + g(x), 0), b = m.blue.reduce((s, x) => s + g(x), 0); if (a === b) continue; n++; if ((a > b) === (m.rs > m.bs)) ok++; } return [ok, n]; };
const all = allMatches(CUR), corgi = all.filter((m) => m.ev === "lZrkCOI");
const t0 = Date.parse("2026-10-26"), tEnd = CUR.fetchedAt;
for (const [name, body] of Object.entries(variants)) {
  const patch = body ? (s) => { if (!s.includes(LINE)) throw new Error("line not found"); return s.replace(LINE, body); } : undefined;
  const c = accT(runSite(PRE, patch), corgi);
  const agg = { all: [0, 0], ev: [0, 0] };
  for (let T = t0; T < tEnd; T += 2 * DAY) {
    const out = runSite(truncate(CUR, T), patch);
    const win = all.filter((m) => m.t >= T && m.t < T + 2 * DAY && !m.ev);
    for (const [k, ms] of [["all", win], ["ev", win.filter((m) => m.kind === "qual" || m.kind === "playoff")]]) { const [a, b] = accT(out, ms); agg[k][0] += a; agg[k][1] += b; }
  }
  const p = ([a, b]) => ((100 * a) / (b || 1)).toFixed(2) + "%";
  console.log(name.padEnd(11), "Corgi", p(c), "| rolling", p(agg.all), "events", p(agg.ev), "n", agg.all[1]);
}
