// Fits stat weights with logistic regression on earlier matches and tests on later ones + the Corgi Cup.
import fs from "fs";
const { STATS, data, corgi } = JSON.parse(fs.readFileSync(new URL("./ds.json", import.meta.url), "utf8"));
const split = Date.parse("2026-11-28");
const isEv = (r) => r.kind === "qual" || r.kind === "playoff" || r.kind === "comm";
const train = data.filter((r) => r.t < split && r.kind !== "ranked"), test = data.filter((r) => r.t >= split);
const idx = (names) => names.map((n) => STATS.indexOf(n));

function fit(rows, cols, l2 = 1, evW = 3) {
  const w = new Float64Array(cols.length);
  for (let it = 0; it < 300; it++) {
    const g = new Float64Array(cols.length); let W = 0;
    for (const r of rows) {
      const ww = isEv(r) ? evW : r.size === 1 ? 0.5 : 1;
      let z = 0; cols.forEach((c, j) => (z += w[j] * r.x[c]));
      const p = 1 / (1 + Math.exp(-z)), e = (p - r.y) * ww;
      cols.forEach((c, j) => (g[j] += e * r.x[c])); W += ww;
    }
    cols.forEach((_, j) => (w[j] -= 0.5 * (g[j] / W + (l2 * w[j]) / W)));
  }
  return w;
}
const acc = (rows, f) => { let ok = 0, n = 0; for (const r of rows) { const z = f(r); if (!z) continue; n++; if ((z > 0) === (r.y === 1)) ok++; } return n ? ((100 * ok) / n).toFixed(1) : "-"; };
const lin = (cols, w) => (r) => cols.reduce((s, c, j) => s + w[j] * r.x[c], 0);
function report(label, f) {
  const by = (k) => test.filter((r) => r.kind === k);
  console.log(label.padEnd(34), "Corgi", acc(corgi, f).padStart(5), "| quals", acc(by("qual"), f).padStart(5), "playoff", acc(by("playoff"), f).padStart(5), "comm", acc(by("comm"), f).padStart(5), "casual", acc(by("casual"), f).padStart(5), "ranked", acc(by("ranked"), f).padStart(5), "| events", acc(test.filter(isEv), f).padStart(5));
}
console.log(`train ${train.length} rows (before Nov 28, no ranked) · test ${test.length} rows · corgi ${corgi.length}`);
report("site scout score (now)", (r) => r.sc);
for (const s of STATS) report("only " + s, lin(idx([s]), [1]));
const cur = { opr: 0.32, rating: 0.2, results: 0.18, win: 0.12, exp: 0.07, own: 0.06, form: 0.05 };
report("current W on z-stats", lin(idx(Object.keys(cur)), Object.values(cur)));
const sets = {
  "fit: current 7 + size": ["own", "rating", "opr", "results", "win", "form", "exp", "nd"],
  "fit: pm instead of opr": ["own", "rating", "pm", "results", "win", "form", "exp", "nd"],
  "fit: pm + elo": ["own", "rating", "pm", "results", "win", "form", "exp", "elo", "nd"],
  "fit: pm + elo + games": ["own", "rating", "pm", "results", "win", "form", "exp", "elo", "games", "nd"],
  "fit: pm + elo + r1 split": ["own", "rating", "pm", "results", "win", "form", "exp", "elo", "r1", "nd"],
  "fit: all": STATS,
};
const fitted = {};
for (const [name, cols] of Object.entries(sets)) {
  const w = fit(train, idx(cols));
  fitted[name] = Object.fromEntries(cols.map((c, j) => [c, +w[j].toFixed(3)]));
  report(name, lin(idx(cols), w));
}
for (const [k, v] of Object.entries(fitted)) console.log(k, JSON.stringify(v));
const hand = {
  "A data (exp .42 rat .25 pm .19 elo .08)": { exp: 0.42, rating: 0.25, pm: 0.19, elo: 0.08, own: 0.03, results: 0.03 },
  "B (exp .32 rat .25 pm .2 elo .1 res .08 own .05)": { exp: 0.32, rating: 0.25, pm: 0.2, elo: 0.1, results: 0.08, own: 0.05 },
  "C (exp .28 rat .24 pm .22 elo .1 res .1 own .03 win .03)": { exp: 0.28, rating: 0.24, pm: 0.22, elo: 0.1, results: 0.1, own: 0.03, win: 0.03 },
};
for (const [name, W] of Object.entries(hand)) {
  const cols = [...Object.keys(W), "nd"], s = Object.values(W).reduce((a, b) => a + b, 0) / 1.19;
  report(name, lin(idx(cols), [...Object.values(W).map((v) => v / s), 1.5]));
}
