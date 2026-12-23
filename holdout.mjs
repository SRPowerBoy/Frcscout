// An honest accuracy test: hide a week, rate every driver on what came before, then predict the hidden matches.
// Done for each of the last 2 weeks and pooled, so one easy week can't set the number. Returns, per mode, the share of winners called and how sharply a strength gap turns into a win chance (k).
// (Lifetime totals behind Experience can't be rewound, so they include the hidden weeks; that's 10% of the score.)
import vm from "vm";
const load = (code, data, get) => {
  const ctx = { window: { SCOUT_DATA: data }, localStorage: { getItem: () => null, setItem() {} }, document: { querySelector: () => null }, performance: { mark() {} }, console };
  vm.createContext(ctx); vm.runInContext(`${code}\n;globalThis.__o = ${get};`, ctx); return ctx.__o;
};
export function holdout(code, json, days = 7, weeks = 2) {
  const DAY = 864e5, all = JSON.parse(json);
  // the hidden matches, merged and cleaned the same way the site does it
  const test = load(code.slice(0, code.indexOf("// Each driver's own bad games")), all, "ALLM").filter((m) => m.rs !== m.bs && m.kind !== "casual" && m.red.length === m.blue.length);
  const rows = []; let o = null;
  for (let w = 1; w <= weeks; w++) { const r = week(all.fetchedAt - w * days * DAY); rows.push(...r.rows); o ||= r.o; }
  function week(cut) {
  const past = JSON.parse(json);
  delete past.holdout; past.fetchedAt = cut;
  for (const p of Object.values(past.profiles)) p.recent = (p.recent || []).filter((m) => m[0] < cut);
  past.history = past.history.filter((h) => h.date < cut - 2 * DAY); past.events = past.events.filter((e) => e.startsAt < cut - 2 * DAY); // events can run into the next day
  const o = load(code.slice(0, code.indexOf("/* ───────────────── Robots: every robot model")), past, "{ byName, allyScore, allyPts, Phi, ALL, ALLM, SCO }");
  const rows = test.filter((m) => m.t >= cut && m.t < cut + days * DAY && [...m.red, ...m.blue].every((n) => o.byName[n])).map((m) => ({ m, k: m.red.length, d: o.allyScore(m.red) - o.allyScore(m.blue), win: m.rs > m.bs ? 1 : 0 })).filter((r) => r.d);
  return { rows, o };
  }
  const fit = (rs) => {
    if (rs.length < 100) return null;
    let k = 1, best = -Infinity;
    for (let kk = 0.1; kk <= 5; kk += 0.05) { let ll = 0; for (const r of rs) { const p = Math.min(0.99, Math.max(0.01, o.Phi(r.d / kk))); ll += Math.log(r.win ? p : 1 - p); } if (ll > best) { best = ll; k = kk; } }
    const say = rs.map((r) => o.Phi(r.d / k));
    return { n: rs.length, acc: rs.filter((r) => (r.d > 0) === (r.win === 1)).length / rs.length, k: +k.toFixed(2), said: say.reduce((s, p) => s + Math.max(p, 1 - p), 0) / rs.length, brier: say.reduce((s, p, i) => s + (p - rs[i].win) ** 2, 0) / rs.length };
  };
  const out = { weeks }; for (const k of [1, 2, 3]) out[k] = fit(rows.filter((r) => r.k === k));
  out.ev = fit(rows.filter((r) => r.k === 3 && r.m.kind === "event"));
  Object.defineProperty(out, "raw", { value: { o, rows }, enumerable: false });
  return out;
}
