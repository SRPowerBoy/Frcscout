// Corgi Cup forward test (model from data before the event) for current vs opponent-adjusted scoring.
import { loadData, runSite, truncate } from "./site.mjs";
import fs from "fs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const src = fs.readFileSync(new URL("./opp.mjs", import.meta.url), "utf8"), src2 = fs.readFileSync(new URL("./opp2.mjs", import.meta.url), "utf8");
const eloSrc = eval("(" + src.slice(src.indexOf("({ passes"), src.indexOf("const variants")).trim().replace(/;$/, "") + ")");
const resSrc = eval("(" + src2.slice(src2.indexOf("(SOSK, PLK)"), src2.indexOf("const variants")).trim().replace(/;$/, "") + ")");
const LINE = src2.match(/const LINE = "(.*)";/)[1].replace(/\\"/g, '"');
const A0 = "const ELO = (() => {", A1 = "\n/* ───────────────── 3. Every known driver";
const patch = (s) => (s.slice(0, s.indexOf(A0)) + eloSrc({ passes: 2, mov: 0.5 }) + s.slice(s.indexOf(A1))).replace(LINE, resSrc(0.2, 2));
const EVC = CUR.events.find((e) => e.id === "lZrkCOI");
const start = EVC.startsAt;
const ms = EVC.divisions.flatMap((d) => d.quals.filter((q) => q.score && q.score[0] !== q.score[1]).map((q) => ({ ...q, red: q.red.filter((n) => !(q.absent || []).includes(n)), blue: q.blue.filter((n) => !(q.absent || []).includes(n)) })));
const D0 = truncate(CUR, start - 3600e3);
for (const [name, p] of [["current", undefined], ["opponent-adjusted", patch]]) {
  const o = runSite(D0, p); let ok = 0, n = 0;
  for (const q of ms) { const g = (x) => (o.byName[x] ? o.byName[x].comp + 2 : 0); const a = q.red.reduce((s, x) => s + g(x), 0), b = q.blue.reduce((s, x) => s + g(x), 0); if (a === b) continue; n++; if ((a > b) === (q.score[0] > q.score[1])) ok++; }
  console.log(name.padEnd(18), "Corgi quals", ((100 * ok) / n).toFixed(2) + "%", "of", n);
}
