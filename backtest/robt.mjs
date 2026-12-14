// Does the robot model help? Fit it on matches before T, then predict later 3v3 matches whose robots are known.
// Variants change the robot shrinkage (lambda); "none" turns robots off (drivers only).
import { loadData, runSite, truncate } from "./site.mjs";
const D = loadData(new URL("../data.js", import.meta.url));
const exp = (s) => s + "\n;globalThis.__x = { ROBM, LINEUP, ALLM };";
const full = runSite(loadData(new URL("../data.js", import.meta.url)), exp);
const { LINEUP, ALLM } = full.__x;
const VAR = { lam4: 4, lam8: 8, lam15: 15 };
const DAYS = [2, 1.5, 1, 0.5];
const res = {};
for (const d of DAYS) {
  const T = D.fetchedAt - d * 864e5, T2 = T + 864e5 / 2;
  const test = ALLM.filter((m) => m.t >= T && m.t < T2 && m.red.length === 3 && m.blue.length === 3 && m.rs !== m.bs).map((m) => ({ m, rb: LINEUP(m) })).filter((x) => x.rb.size >= 4);
  for (const [k, lam] of Object.entries(VAR)) {
    const { ROBM } = runSite(truncate(D, T), (s) => exp(s.replace("solve(byR, rob, 6)", `solve(byR, rob, ${lam})`))).__x;
    let hit = 0, n = 0, se = 0;
    for (const { m, rb } of test) {
      const side = (ns) => ns.reduce((s, n) => s + (ROBM.drv.get(n) || 0) + (ROBM.rob.get(rb.get(n)) || 0), 0) / 3;
      const p = side(m.red) - side(m.blue), y = (m.rs - m.bs) / 3;
      hit += (p > 0) === (y > 0); n++; se += (p - y) ** 2;
    }
    (res[k] ||= { hit: 0, n: 0, se: 0 }); res[k].hit += hit; res[k].n += n; res[k].se += se;
  }
}
for (const [k, r] of Object.entries(res)) console.log(k.padEnd(8), "winner", (100 * r.hit / r.n).toFixed(2) + "%", "rmse", Math.sqrt(r.se / r.n).toFixed(1), "n", r.n);
