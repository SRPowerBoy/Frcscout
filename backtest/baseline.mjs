// Baseline: how often does the current site pick the winner?
//  A) Corgi Cup forward test: model from this morning's data (before the event) vs every Corgi qual played since.
//  B) Rolling backtest: every 2 days, rebuild the model from only earlier data, predict the next 2 days.
import { loadData, runSite, truncate, allMatches } from "./site.mjs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const PRE = loadData(new URL("./data_pre.js", import.meta.url));
const DAY = 864e5;

const preds = {
  xpts: (f) => f?.xpts,
  score: (f) => f?.score, comp2: (f) => (f ? f.comp + 2 : 0), comp1: (f) => (f ? f.comp + 1 : 0), comp4: (f) => (f ? f.comp + 4 : 0),
  opr: (f) => f?.opr ?? f?.xpts,
  rating: (f) => f?.rating ?? 1000,
};
function evalSet(out, ms) {
  const r = {};
  for (const [k, g] of Object.entries(preds)) {
    let ok = 0, n = 0;
    for (const m of ms) {
      if (m.rs === m.bs) continue;
      const a = m.red.reduce((s, x) => s + (g(out.byName[x]) ?? 0), 0), b = m.blue.reduce((s, x) => s + (g(out.byName[x]) ?? 0), 0);
      if (a === b) continue;
      n++; if ((a > b) === (m.rs > m.bs)) ok++;
    }
    r[k] = n ? ((100 * ok) / n).toFixed(1) + "%" : "-";
    r.n = n;
  }
  return r;
}

const all = allMatches(CUR);
console.log("matches:", all.length, Object.entries(all.reduce((o, m) => ((o[m.kind] = (o[m.kind] || 0) + 1), o), {})).map((x) => x.join(" ")).join(", "));

// A
const corgi = all.filter((m) => m.ev === "lZrkCOI");
const preOut = runSite(PRE);
console.log("A) Corgi forward test", evalSet(preOut, corgi));

// B
const t0 = Date.parse("2026-10-26"), tEnd = CUR.fetchedAt;
const agg = {};
for (let T = t0; T < tEnd; T += 2 * DAY) {
  const out = runSite(truncate(CUR, T));
  const win = all.filter((m) => m.t >= T && m.t < T + 2 * DAY && !m.ev);
  for (const kind of ["qual", "playoff", "comm", "casual", "ranked"]) {
    const ms = win.filter((m) => m.kind === kind);
    for (const [k, g] of Object.entries(preds)) for (const m of ms) {
      if (m.rs === m.bs) continue;
      const a = m.red.reduce((s, x) => s + (g(out.byName[x]) ?? 0), 0), b = m.blue.reduce((s, x) => s + (g(out.byName[x]) ?? 0), 0);
      if (a === b) continue;
      const key = kind + ":" + k; agg[key] ||= [0, 0]; agg[key][1]++; if ((a > b) === (m.rs > m.bs)) agg[key][0]++;
    }
  }
  process.stdout.write(".");
}
console.log("\nB) rolling backtest");
for (const [k, [ok, n]] of Object.entries(agg)) console.log(k.padEnd(18), ((100 * ok) / n).toFixed(1) + "%", "n=" + n);
