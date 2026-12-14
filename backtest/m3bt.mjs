// 3v3-only vs all-mode match models: accuracy picking winners of later 3v3 matches (and 2v2, for reference).
import { loadData, runSite, truncate, allMatches } from "./site.mjs";
const CUR = loadData(new URL("../data.js", import.meta.url));
const DAY = 864e5, END = CUR.fetchedAt;
const tot = {};
for (const back of [4, 3, 2, 1]) {
  const T = END - back * DAY;
  for (const only3 of [true, false]) {
    const o = runSite(truncate(CUR, T), (s) => s.replace("ONLY3 = true", `ONLY3 = ${only3}`));
    const sc = new Map(o.ALL.map((f) => [f.name, f.comp]));
    for (const size of [3, 2]) {
      const ms = allMatches(CUR).filter((m) => m.t >= T && m.t < T + DAY && m.rs !== m.bs && m.red.length === size && m.blue.length === size && [...m.red, ...m.blue].every((n) => sc.has(n)));
      let ok = 0, n = 0; for (const m of ms) { const a = m.red.reduce((s, x) => s + sc.get(x), 0), b = m.blue.reduce((s, x) => s + sc.get(x), 0); if (a === b) continue; n++; if ((a > b) === (m.rs > m.bs)) ok++; }
      const k = (only3 ? "only3" : "allModes") + " on " + size + "v" + size; (tot[k] ||= [0, 0]); tot[k][0] += ok; tot[k][1] += n;
    }
    console.error("window", back, only3);
  }
}
for (const [k, [ok, n]] of Object.entries(tot)) console.log(k.padEnd(18), (100 * ok / n).toFixed(2) + "%", "n" + n);
