// Opponent-strength variants of Elo: does accounting better for who you played predict winners better?
//   node opp.mjs
import { loadData, runSite, truncate, allMatches } from "./site.mjs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const PRE = loadData(new URL("./data_pre.js", import.meta.url));
const DAY = 864e5;
const A0 = "const ELO = (() => {", A1 = "\n/* ───────────────── 3. Every known driver";
const swapElo = (body) => (s) => s.slice(0, s.indexOf(A0)) + body + s.slice(s.indexOf(A1));

// opts: passes (re-run with ratings seeded from the last pass), mov (weight of margin in the outcome), sc (margin scale per robot)
const eloSrc = ({ passes = 1, mov = 0, sc = 60, seed = 0.5 } = {}) => `const ELO = (() => {
  let prev = null, R, N;
  for (let pass = 0; pass < ${passes}; pass++) {
    R = new Map(); N = new Map();
    const start = (n) => (prev && prev.has(n) ? 1000 + ${seed} * (prev.get(n) - 1000) : 1000);
    for (const m of ALLM) {
      if (m.rs === m.bs) continue;
      const g = (n) => (R.has(n) ? R.get(n) : start(n));
      const ra = mean(m.red.map(g)), rb = mean(m.blue.map(g));
      const per = (m.rs - m.bs) / ((m.red.length + m.blue.length) / 2);
      const out = (1 - ${mov}) * (m.rs > m.bs ? 1 : 0) + ${mov} * (0.5 + 0.5 * Math.tanh(per / ${sc}));
      const d = 24 * (out - 1 / (1 + 10 ** ((rb - ra) / 400))) * (Math.max(m.red.length, m.blue.length) === 1 ? 0.5 : 1) * (m.kind === "event" || m.kind === "comm" ? 1.5 : 1);
      for (const [ns, sg] of [[m.red, 1], [m.blue, -1]]) for (const n of ns) { const k = N.get(n) || 0; R.set(n, g(n) + sg * d * (1 + (prev ? 0.5 : 2) / (1 + k / 5))); N.set(n, k + 1); }
    }
    prev = R;
  }
  return { R, N };
})();
`;
const variants = {
  current: null,
  twoPass: eloSrc({ passes: 2 }),
  threePass: eloSrc({ passes: 3 }),
  mov30: eloSrc({ mov: 0.3 }),
  twoPass_mov30: eloSrc({ passes: 2, mov: 0.3 }),
  twoPass_mov50: eloSrc({ passes: 2, mov: 0.5 }),
};
const preds = { comp2: (f) => (f ? f.comp + 2 : 0), elo: (f) => f?.elo ?? 1000 };
const acc = (out, ms, g) => { let ok = 0, n = 0; for (const m of ms) { if (m.rs === m.bs) continue; const a = m.red.reduce((s, x) => s + g(out.byName[x]), 0) / m.red.length, b = m.blue.reduce((s, x) => s + g(out.byName[x]), 0) / m.blue.length; if (m.red.length !== m.blue.length && g === preds.comp2) { /* totals for comp2 */ } if (a === b) continue; n++; if ((a > b) === (m.rs > m.bs)) ok++; } return [ok, n]; };
const accT = (out, ms, g) => { let ok = 0, n = 0; for (const m of ms) { if (m.rs === m.bs) continue; const a = m.red.reduce((s, x) => s + g(out.byName[x]), 0), b = m.blue.reduce((s, x) => s + g(out.byName[x]), 0); if (a === b) continue; n++; if ((a > b) === (m.rs > m.bs)) ok++; } return [ok, n]; };

const all = allMatches(CUR);
const corgi = all.filter((m) => m.ev === "lZrkCOI");
const t0 = Date.parse("2026-10-26"), tEnd = CUR.fetchedAt;
for (const [name, body] of Object.entries(variants)) {
  const patch = body ? swapElo(body) : undefined;
  const o = runSite(PRE, patch);
  const c = accT(o, corgi, preds.comp2), ce = acc(o, corgi, preds.elo);
  const agg = { comp2: [0, 0], elo: [0, 0], po: [0, 0], ev: [0, 0] };
  for (let T = t0; T < tEnd; T += 2 * DAY) {
    const out = runSite(truncate(CUR, T), patch);
    const win = all.filter((m) => m.t >= T && m.t < T + 2 * DAY && !m.ev);
    const add = (k, [a, b]) => { agg[k][0] += a; agg[k][1] += b; };
    add("comp2", accT(out, win, preds.comp2)); add("elo", acc(out, win, preds.elo));
    add("po", accT(out, win.filter((m) => m.kind === "playoff"), preds.comp2)); add("ev", accT(out, win.filter((m) => m.kind === "qual" || m.kind === "playoff"), preds.comp2));
  }
  const p = ([a, b]) => ((100 * a) / (b || 1)).toFixed(2) + "%";
  console.log(name.padEnd(15), "Corgi score", p(c), "elo", p(ce), "| rolling score", p(agg.comp2), "elo", p(agg.elo), "events", p(agg.ev), "playoffs", p(agg.po), "n", agg.comp2[1]);
}
