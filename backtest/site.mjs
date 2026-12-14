// Runs the scoring part of index.html (sections 1-3) in Node on any SCOUT_DATA, and returns its results.
import fs from "fs";
import vm from "vm";
const SITE = new URL("../index.html", import.meta.url);

export function loadData(path) {
  const d = fs.readFileSync(path, "utf8");
  return JSON.parse(d.slice(d.indexOf("=") + 1, d.lastIndexOf(";")));
}

let CODE = null;
export function siteCode(patch = (s) => s) {
  const html = fs.readFileSync(SITE, "utf8");
  const s = html.slice(html.indexOf('"use strict";'), html.indexOf("/* ───────────────── 4. Event context"));
  return patch(s) + "\n;globalThis.__out = { byName, ALL, XM, MR, W, rw, NOW, HIST, PE };";
}

export function runSite(D, patch) {
  const code = siteCode(patch);
  const ctx = { window: { SCOUT_DATA: D }, localStorage: { getItem: () => null, setItem() {} }, document: {}, console, Math, Date, JSON, Set, Map, Object, Array, Number, String, Float64Array, isNaN, Infinity };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return Object.assign(ctx.__out, { __x: ctx.__x });
}

// Copy of the data as it would have looked at time T (no matches, events or profile games from after T).
export function truncate(D, T) {
  const h = D.history.filter((x) => x.date < T).map((x) => ({ ...x, quals: x.quals.filter((q) => (q.at || x.date) < T), bracket: x.date + 6 * 3600e3 < T ? x.bracket : [], rankings: x.date + 6 * 3600e3 < T ? x.rankings : [], placings: x.date + 6 * 3600e3 < T ? x.placings : [] }));
  const profiles = {};
  for (const [n, p] of Object.entries(D.profiles)) profiles[n] = { ...p, recent: p.recent.filter((m) => m[0] < T) };
  return { ...D, fetchedAt: T, history: h, events: [], profiles };
}

// Every match we can see, once, with its time and type.
export function allMatches(D) {
  const out = [], seen = new Set();
  for (const h of D.history) {
    for (const q of h.quals) if (q.score) out.push({ t: q.at || h.date, red: q.red.filter((n) => !q.absent.includes(n)), blue: q.blue.filter((n) => !q.absent.includes(n)), rs: q.score[0], bs: q.score[1], kind: h.community ? "comm" : "qual" });
    h.bracket.forEach((s, si) => {
      const A = h.teams.find((t) => t.id === s.a), B = h.teams.find((t) => t.id === s.b);
      if (A && B) s.games.forEach((g, gi) => g.score && out.push({ t: h.date + 3 * 3600e3 + si * 6e5 + gi * 1e5, red: A.members.filter((n) => n !== A.bench), blue: B.members.filter((n) => n !== B.bench), rs: g.score[0], bs: g.score[1], kind: h.community ? "comm" : "playoff" }));
    });
  }
  for (const e of D.events) for (const d of e.divisions.length ? e.divisions : [{ quals: e.qualMatches }]) for (const q of d.quals || []) if (q.score) out.push({ t: q.at, red: q.red.filter((n) => !(q.absent || []).includes(n)), blue: q.blue.filter((n) => !(q.absent || []).includes(n)), rs: q.score[0], bs: q.score[1], kind: e.official ? "qual" : "comm", ev: e.id });
  for (const [owner, p] of Object.entries(D.profiles)) for (const m of p.recent) {
    const [at, , s, a, mates, foes, ranked, event] = m;
    if (event || !foes.length) continue;
    const mine = [owner, ...mates], key = at + "|" + [...mine, ...foes].sort().join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ t: at, red: mine, blue: foes, rs: s, bs: a, kind: ranked ? "ranked" : "casual", size: Math.max(mine.length, foes.length) });
  }
  // event quals appear in both history and events while live: keep one
  const k2 = new Set();
  return out.filter((m) => { const k = Math.round(m.t / 1000) + [...m.red, "|", ...m.blue].join(","); if (k2.has(k)) return false; k2.add(k); return m.red.length && m.blue.length; }).sort((a, b) => a.t - b.t);
}
