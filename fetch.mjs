// FRS Scout data pull. Reads frsim.com's public API and writes data.js next to this file.
//
//   node fetch.mjs                    refresh everything
//   node fetch.mjs <id> [<id>...]     also scout these event ids (saved to events.txt so they stay tracked)
//   node fetch.mjs --me "Name"        make sure this driver is included (saved to drivers.txt)
//   node fetch.mjs list               print every event on frsim with its id
//   node fetch.mjs --fresh            ignore the cache and re-download every profile
//   node fetch.mjs --max=8000         how many driver profiles to crawl at most (default 6000)
//   node fetch.mjs --hot-age=0        re-download everyone in a current event now (default: after 6 hours)
//   node fetch.mjs --live             quick update: only events and the drivers in live/upcoming events
//                                     (their newest games); everyone else is kept from the last pull
//
// Every driver is found by starting from everyone in an event and following the teammates and
// opponents in each profile's latest matches, until no new names turn up.
// Profiles are cached in cache/: drivers in current events refresh after 6 hours, everyone else
// after 3 days, so re-runs are quick.
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://reefscape-ws.frsim.com";
const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, "cache");
const EXTRA_FILE = join(HERE, "events.txt");
const DRIVERS_FILE = join(HERE, "drivers.txt");
const args = process.argv.slice(2);
const FRESH = args.includes("--fresh");
const MAX = +(args.find((a) => a.startsWith("--max="))?.slice(6) || 6000);
const LIVE = args.includes("--live");
const HOT_AGE = LIVE ? 0.05 : +(args.find((a) => a.startsWith("--hot-age="))?.slice(10) ?? 6);
const now = Date.now(), DAY = 864e5, HOUR = 36e5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(CACHE, { recursive: true });
const readJSON = (f, d) => { try { return JSON.parse(readFileSync(join(CACHE, f), "utf8")); } catch { return d; } };
const writeJSON = (f, v) => writeFileSync(join(CACHE, f), JSON.stringify(v));
const PREV = (() => { try { const t = readFileSync(join(HERE, "data.js"), "utf8"); return JSON.parse(t.slice(t.indexOf("=") + 1, t.lastIndexOf(";"))); } catch { return null; } })();
if (PREV && !existsSync(join(CACHE, "profiles.json"))) {
  const pc = {}; for (const [n, p] of Object.entries(PREV.profiles || {})) pc[n] = { ...p, _t: PREV.fetchedAt, v: p.rb ? 3 : 2 };
  writeFileSync(join(CACHE, "profiles.json"), JSON.stringify(pc));
}
if (PREV && !existsSync(join(CACHE, "history.json"))) {
  const hc = { _v: 2 }; for (const h of PREV.history || []) (hc[h.parentId] ||= []).push(h);
  writeFileSync(join(CACHE, "history.json"), JSON.stringify(hc));
}
const readList = (f) => (existsSync(f) ? readFileSync(f, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : []);

// Returns the JSON, null if frsim says it doesn't exist, or undefined if it couldn't be fetched.
// Backs off when frsim rate-limits us (HTTP 429).
async function get(path, tries = 8) {
  for (let i = 0; i < tries; i++) {
    let wait = 800 * (i + 1);
    try {
      const res = await fetch(API + path, { headers: { "User-Agent": "Mozilla/5.0 (frs-scout)" } });
      if (res.ok) return await res.json();
      if (res.status === 404 || res.status === 400) return null;
      if (res.status === 429) { wait = Math.max(+(res.headers.get("retry-after") || 0) * 1000, 4000 * (i + 1)); rateLimited++; }
    } catch {}
    await sleep(wait);
  }
  return undefined;
}
let rateLimited = 0;

const catalog = (await get("/events"))?.events;
if (!catalog) { console.error("Could not reach frsim.com"); process.exit(1); }

if (args[0] === "list") {
  for (const e of catalog.sort((a, b) => b.startsAt - a.startsAt))
    console.log(`${e.id.padEnd(9)} ${e.game.padEnd(10)} ${(e.style + (e.official ? "*" : "")).padEnd(8)} ${e.status.padEnd(9)} ${String(e.teams).padStart(4)} teams  ${e.startsAt ? new Date(e.startsAt).toLocaleString() : "unscheduled"}  ${e.name}`);
  process.exit(0);
}

// ── Which events to scout, which drivers to always include ──
const extra = new Set(readList(EXTRA_FILE));
const meIdx = args.indexOf("--me");
const pinned = new Set(readList(DRIVERS_FILE));
if (meIdx >= 0 && args[meIdx + 1]) pinned.add(args[meIdx + 1]);
args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--me").forEach((a) => extra.add(a));
writeFileSync(EXTRA_FILE, [...extra].join("\n") + "\n");
writeFileSync(DRIVERS_FILE, [...pinned].join("\n") + "\n");
const reb = catalog.filter((e) => e.game === "rebuilt");
const activeSt = ["open", "live", "running", "playoffs", "quals", "selection"];
const tracked = catalog.filter((e) => extra.has(e.id) || (e.game === "rebuilt" && (
  (e.official && e.style === "frc") ||
  (activeSt.includes(e.status) && e.startsAt > now - 2 * DAY && e.teams >= 2) ||
  (e.status === "done" && e.startsAt > now - 21 * DAY && e.teams >= 4)
)));

const lightQual = (q) => ({
  id: q.id, n: q.n, red: q.red.map((x) => x.name), blue: q.blue.map((x) => x.name),
  score: q.score, result: q.result, rp: q.rp, bonuses: q.bonuses, absent: q.absent || [], at: q.at,
});
const lightRank = (r) => ({
  rank: r.rank, name: r.name, rp: r.rp, avgRp: r.avgRp, w: r.wins, l: r.losses, t: r.ties,
  played: r.played, avgScore: r.avgScore, avgAuto: r.avgAuto, avgOwn: r.avgOwn, peak: r.peak, bot: r.bot,
});
const lightBracket = (b) => (b?.series || []).map((s) => ({
  id: s.id, label: s.label || s.name, a: s.teamA, b: s.teamB, result: s.result,
  games: (s.games || []).map((g) => ({ score: g.score, winner: g.winner, at: g.at || null })),
}));
const lightTeams = (ts) => (ts || []).map((t) => ({
  id: t.id, name: t.name, captain: t.captain, members: t.members.filter((m) => !m.bot).map((m) => m.name),
  bench: t.bench, checkedIn: t.checkedIn, division: t.division, seed: t.seed, out: t.out,
}));
const histEntry = (ev, pe, divName, community) => ({
  id: ev.id, parentId: pe.id, parent: pe.name, division: divName, date: pe.startsAt || ev.started || ev.created, community,
  style: ev.config?.style, quals: (ev.quals || []).map(lightQual), rankings: (ev.rankings || []).map(lightRank),
  alliances: ev.selection?.alliances || [], teams: lightTeams(ev.teams),
  placings: ev.placings || [], champion: ev.champion, bracket: lightBracket(ev.bracket),
});

// ── History: every finished REBUILT event, official and community (finished events never change, so cached) ──
const histCache = readJSON("history.json", {});
if (histCache._v !== 2) { for (const k of Object.keys(histCache)) if (histCache[k]?.length > 1) delete histCache[k]; histCache._v = 2; } // re-pull events with divisions to pick up their finals
const history = [];
const finished = reb.filter((e) => e.status === "done");
let newHist = 0;
for (const pe of finished) {
  if (pe.id === "_v") continue;
  const community = !(pe.official && pe.style === "frc");
  if (!histCache[pe.id]) {
    const parent = (await get(`/events/${pe.id}`))?.event;
    if (!parent) continue;
    const subs = (parent.divisions || []).length ? parent.divisions.map((d) => ({ id: d.id, name: d.name })) : [{ id: parent.id, name: null }];
    const out = [];
    for (const d of subs) {
      const ev = d.id === parent.id ? parent : (await get(`/events/${d.id}`))?.event;
      if (ev) out.push(histEntry(ev, pe, d.name, community));
    }
    // Events with divisions end with a finals bracket between the division winners, held on the parent event.
    if (subs[0].id !== parent.id && parent.bracket?.series?.length) out.push({ ...histEntry(parent, pe, "Finals", community), quals: [], rankings: [], finals: true });
    histCache[pe.id] = out;
    newHist++;
    await sleep(80);
  }
  history.push(...histCache[pe.id]);
}
writeJSON("history.json", histCache);
console.log(`History: ${finished.length} finished events (${newHist} new) · ${history.filter((h) => !h.community).length} official divisions`);

// ── Tracked events, with their divisions ──
// Alliance selection state: whose turn it is and who has declined (frsim's own list).
const lightSel = (e) => e?.selection ? { done: !!e.selection.done, turn: e.selection.turn ?? null, declined: e.selection.declined || [], pending: e.selection.pending ?? null } : null;
const events = [];
for (const c of tracked) {
  const ev = (await get(`/events/${c.id}`))?.event;
  if (!ev) continue;
  const divisions = [];
  for (const d of ev.divisions || []) {
    const de = (await get(`/events/${d.id}`))?.event;
    divisions.push({
      id: d.id, name: d.name, status: de?.status || d.status,
      drivers: (d.drivers || []).map((x) => x.name || x),
      rankings: (de?.rankings || []).map(lightRank), quals: (de?.quals || []).map(lightQual),
      alliances: de?.selection?.alliances || [], sel: lightSel(de), phase: de?.phase || null, teams: lightTeams(de?.teams),
      placings: de?.placings || [], champion: de?.champion || null, bracket: lightBracket(de?.bracket),
    });
  }
  events.push({
    id: ev.id, name: ev.config.name || c.name, style: ev.config.style, official: !!ev.official,
    status: ev.status, phase: ev.phase, startsAt: ev.config.startsAt || c.startsAt, size: c.size, format: c.format,
    maxTeams: ev.config.maxTeams, quals: ev.config.quals, alliancesN: ev.config.alliances,
    divisionNames: ev.config.divisions || [], entrants: lightTeams(ev.teams), robotsRule: ev.config.robots || null,
    divisions, rankings: (ev.rankings || []).map(lightRank), qualMatches: (ev.quals || []).map(lightQual),
    alliances: ev.selection?.alliances || [], sel: lightSel(ev), placings: ev.placings || [], champion: ev.champion || null,
    bracket: lightBracket(ev.bracket),
  });
}
console.log(`Scouting ${events.length} events (${events.filter((e) => e.official).length} official)`);

// ── Profiles: start from every known driver, then follow teammates/opponents until nobody new turns up ──
const hot = new Set(pinned);
events.filter((e) => e.status !== "done").forEach((e) => e.entrants.forEach((t) => t.members.forEach((m) => hot.add(m))));
const seeds = new Set(hot);
history.forEach((h) => { h.rankings.forEach((r) => !r.bot && seeds.add(r.name)); h.teams.forEach((t) => t.members.forEach((m) => seeds.add(m))); });
events.forEach((e) => { e.entrants.forEach((t) => t.members.forEach((m) => seeds.add(m))); e.divisions.forEach((d) => d.drivers.forEach((n) => seeds.add(n))); });

const profCache = readJSON("profiles.json", {});
// A profile saved under a name the player has since dropped becomes a link to their current profile;
// its matches move over. Runs again before writing data.js, once fresh profiles have told us about more renames.
function migrateRenames() {
  const moveTo = (k, to) => {
    const c = profCache[k];
    if (!profCache[to]) profCache[to] = { ...c };
    else profCache[to] = { ...profCache[to], recent: [...(profCache[to].recent || []), ...(c.recent || []).filter((m) => !(profCache[to].recent || []).some((x) => x[0] === m[0]))] };
    profCache[k] = { _t: c._t, v: 5, alias: to };
  };
  for (const [k, c] of Object.entries(profCache)) if (c && !c.missing && !c.alias && c.name && c.name !== k) moveTo(k, c.name);
  for (const [k, c] of Object.entries(profCache)) for (const [o, u] of c?.was || []) { const oc = profCache[o]; if (oc && !oc.missing && !oc.alias && o !== k && (oc._t || 0) < u) moveTo(o, k); }
}
migrateRenames();
// frsim only shows a player's last 20 matches (30 ranked), so anyone playing regularly is pulled again every day, or
// games scroll off before we see them. "Playing" = in any match we have from 2 days before their last pull onwards.
const lastPlayed = new Map();
for (const [n, c] of Object.entries(profCache)) for (const m of c?.recent || []) for (const x of [n, ...(m[4] || []), ...(m[5] || [])]) if (m[0] > (lastPlayed.get(x) || 0)) lastPlayed.set(x, m[0]);
const coldAge = (n) => ((lastPlayed.get(n) || 0) > profCache[n]._t - 2 * DAY ? 18 * HOUR : 3 * DAY);
const stale = (n) => (LIVE && !hot.has(n) ? false : FRESH) || !profCache[n] || profCache[n].v !== 5 || now - profCache[n]._t > (hot.has(n) ? HOT_AGE * HOUR : coldAge(n));
const neighbours = (p) => (p?.v >= 2 ? p.recent || [] : []).flatMap((m) => [...(m[4] || []), ...(m[5] || [])]);
const seen = new Set(), queue = [];
const enqueue = (n) => { if (n && !seen.has(n) && seen.size < MAX) { seen.add(n); queue.push(n); } };
if (LIVE) Object.keys(profCache).forEach((n) => !profCache[n].missing && seen.add(n));
(LIVE ? hot : seeds).forEach((n) => { if (LIVE) { if (!queue.includes(n)) { seen.add(n); queue.push(n); } } else enqueue(n); });
let downloaded = 0, saveAt = 200, failed = 0;
const stat = (o) => (o ? [o.games || 0, o.wins || 0, o.losses || 0, o.draws || 0] : [0, 0, 0, 0]);
async function load(n) {
  if (!stale(n)) return;
  const r = await get(`/account/profile?name=${encodeURIComponent(n)}`);
  downloaded++;
  if (r === undefined) { failed++; return; } // couldn't reach it: try again next run, don't cache
  const p = r?.profile;
  if (!p) { profCache[n] = { _t: now, v: 5, missing: true }; return; }
  // Looking up an old name returns the renamed player's profile: remember the link, keep their data under the new name.
  if (p.name && p.name !== n) {
    const old = profCache[n]?.recent || [];
    profCache[n] = { _t: now, v: 5, alias: p.name };
    n = p.name;
    if (old.length) profCache[n] = { ...(profCache[n] || {}), recent: [...(profCache[n]?.recent || []), ...old] };
  }
  const rr = p.rebuiltRanked?.modes || {};
  // Only the current ranked season counts: after a reset a player is unplaced until they place again,
  // and last season's rating and rating history are dropped.
  const mode = (m, k) => {
    if (!m) return m;
    const o = { rank: m.rank, rating: m.rating, peakRank: m.peakRank, peakRating: m.peakRating,
      games: m.games, wins: m.wins, losses: m.losses, draws: m.draws, place: m.place,
      placed: m.placed, bestStreak: m.bestStreak, elo: m.placed ? (m.elo || []).slice(-40) : [] };
    return o;
  };
  const st = p.stats?.rebuilt;
  // frsim only shows the latest 20 matches, so keep every match we've seen across pulls (newest 150).
  const fresh = (p.matches?.rebuilt || []).map((m) => [m.at, m.team, m.scored, m.against, m.mates, m.foes, m.ranked ? 1 : 0, m.event ? 1 : 0, null, m.replay || null]);
  // Ranked games also list every player's robot (index 8: [teammates' robots, opponents' robots]), and go back
  // further (30 games), so they fill in robot lineups and add matches the 20-game list has already dropped.
  for (const g of p.rebuiltRanked?.recent || []) {
    if (!g?.at || !Array.isArray(g.score) || !g.mates || !g.opponents) continue;
    const bots = [g.mates.map((x) => x.team ?? null), g.opponents.map((x) => x.team ?? null)];
    const hit = fresh.find((m) => Math.abs(m[0] - g.at) < 10e3 && m[2] === g.score[0] && m[3] === g.score[1]);
    if (hit) hit[8] = bots;
    else fresh.push([g.at, g.team, g.score[0], g.score[1], g.mates.map((x) => x.name), g.opponents.map((x) => x.name), 1, 0, bots]);
  }
  const keep = new Map((profCache[n]?.recent || []).map((m) => [m[0], m]));
  // a replay id the older copy of a match already had stays when the new copy has none
  // the same ranked game from the other list (a few ms apart) shouldn't be stored twice
  fresh.forEach((m) => { for (const [k, o] of keep) if (k !== m[0] && Math.abs(k - m[0]) < 10e3 && o[2] === m[2] && o[3] === m[3]) keep.delete(k); const old = keep.get(m[0]); if (!m[9] && old?.[9]) m[9] = old[9]; keep.set(m[0], m); });
  profCache[n] = {
    _t: now, v: 5, name: p.name, was: (p.was || []).filter((w) => w?.name).map((w) => [w.name, w.until || now]), region: p.region, frcTeam: p.frcTeam, created: p.created, lastOnline: p.lastOnline,
    title: p.rebuiltTitle || null,
    ranked: { "1v1": mode(rr["1v1"], "1v1"), "2v2": mode(rr["2v2"], "2v2"), "3v3": mode(rr["3v3"], "3v3") },
    events: p.events || null,
    awards: (p.awards || []).filter((a) => a.game === "rebuilt").map((a) => ({ name: a.name, kind: a.kind, at: a.at })),
    // [at, robot, scored, against, mates, foes, ranked, event]
    // [.., 8: robots, 9: replay id]; replays only on the newest 60 (frsim lets old ones go, and the ids add up)
    recent: [...keep.values()].sort((a, b) => b[0] - a[0]).slice(0, 150).map((m, i) => (i < 60 || !m[9] ? m : m.slice(0, 9))),
    // lifetime games on each robot: [team, games]
    rb: (st?.robots || []).map((r) => [r.team, r.games]),
    rbn: Object.fromEntries((st?.robots || []).filter((r) => r.name).map((r) => [r.team, r.name])),
    // every REBUILT match ever: [games, wins, losses, draws] per type
    st: st ? { solo: stat(st.solo), multi: stat(st.multi), ranked: stat(st.ranked), games: st.games, hours: Math.round((st.seconds || 0) / 360) / 10, high: st.high, fav: st.favourite ? [st.favourite.team, st.favourite.name] : null } : null,
  };
  if (downloaded >= saveAt) { saveAt += 200; writeJSON("profiles.json", profCache); }
}
console.log(`Profiles: ${seeds.size} known drivers, crawling for more (cap ${MAX})…`);
let next = 0, lastLog = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (true) {
    if (next >= queue.length) { await sleep(300); if (next >= queue.length) break; continue; }
    const n = queue[next++];
    const before = downloaded;
    await load(n);
    if (!LIVE) neighbours(profCache[n]).forEach(enqueue);
    if (next - lastLog >= 250) { lastLog = next; console.log(`  ${next}/${queue.length} drivers checked, ${downloaded} downloaded, ${rateLimited} rate-limit waits`); }
    if (downloaded > before) await sleep(150);
  }
}));
writeJSON("profiles.json", profCache);
if (failed) console.log(`  ${failed} profiles couldn't be fetched this time; they'll be retried next run`);
// ── Renames: frsim lists each player's old names and when they stopped using them. Every name in the data is
// changed to the player's current name, using whoever had that name at the time (names can be reused later). ──
migrateRenames();
const ALIAS = new Map(); // old name -> [[until, current name]] oldest first
const addAlias = (old, until, to) => { if (!old || old === to) return; const l = ALIAS.get(old) || []; if (!l.some((x) => x[1] === to)) l.push([until, to]); else l.forEach((x) => x[1] === to && (x[0] = Math.max(x[0], until))); ALIAS.set(old, l.sort((a, b) => a[0] - b[0])); };
const current = (k) => { for (let i = 0; i < 10; i++) { const c = profCache[k]; const to = c?.alias || (c?.name && c.name !== k ? c.name : null); if (!to) return k; k = to; } return k; };
for (const [k, c] of Object.entries(profCache)) {
  if (!c || c.missing) continue;
  if (c.alias || (c.name && c.name !== k)) addAlias(k, c._t || now, current(k)); // looked up by an old name
  else (c.was || []).forEach(([o, u]) => addAlias(o, u, k));
}
const canon = (n, at) => { const l = typeof n === "string" && ALIAS.get(n); if (!l) return n; for (const [u, to] of l) if ((at ?? 0) < u) return to; return n; };
const latest = (n) => (ALIAS.has(n) && !(profCache[n]?.name === n) ? ALIAS.get(n).at(-1)[1] : n);
const cArr = (a, at) => (Array.isArray(a) ? a.map((x) => canon(x, at)) : a);
const canonQual = (q, at) => ({ ...q, red: cArr(q.red, q.at || at), blue: cArr(q.blue, q.at || at), absent: cArr(q.absent, q.at || at) });
const canonDiv = (d, at) => ({
  ...d, drivers: cArr(d.drivers, at), rankings: (d.rankings || []).map((r) => ({ ...r, name: canon(r.name, at) })), ...(Array.isArray(d.quals) ? { quals: d.quals.map((q) => canonQual(q, at)) } : {}), ...(d.qualMatches ? { qualMatches: d.qualMatches.map((q) => canonQual(q, at)) } : {}),
  alliances: (d.alliances || []).map((a) => ({ ...a, captain: canon(a.captain, at), picks: cArr(a.picks, at) })),
  teams: (d.teams || []).map((t) => ({ ...t, captain: canon(t.captain, at), members: cArr(t.members, at), bench: canon(t.bench, at) })),
  ...(d.entrants ? { entrants: d.entrants.map((t) => ({ ...t, captain: canon(t.captain, at), members: cArr(t.members, at), bench: canon(t.bench, at) })) } : {}),
  ...(d.sel ? { sel: { ...d.sel, declined: cArr(d.sel.declined, at), turn: canon(d.sel.turn, at), pending: canon(d.sel.pending, at) } } : {}),
});
const profiles = {}, robotNames = {};
// data.js keeps the newest 150 matches for every driver. (It used to keep only 60 for drivers outside live events, so a
// driver's score jumped when an event they were in ended and 90 of their games dropped out. Same cap for everyone
// costs only ~10% more data.)
// Every driver we have a profile for, not just the ones this crawl reached: a full pull stops at MAX names, and used
// to drop ~500 drivers until the next live run put them back.
const outNames = new Set([...seen, ...Object.keys(profCache)].map(current));
for (const n of outNames) {
  const c = profCache[n];
  if (!c || c.missing || c.alias || (c.name && c.name !== n)) continue;
  const { _t, v, ...rest } = c;
  // Matches cached under an old name (before we knew about the rename) belong to this player too.
  const keep = new Map((rest.recent || []).map((m) => [m[0], m]));
  for (const [k, o] of Object.entries(profCache)) if (k !== n && o && !o.missing && current(k) === n) (o.recent || []).forEach((m) => !keep.has(m[0]) && keep.set(m[0], m));
  const recent = [...keep.values()].sort((a, b) => b[0] - a[0]).slice(0, 150).map((m) => { const r = [...m]; r[4] = cArr(m[4], m[0]); r[5] = cArr(m[5], m[0]); return r; });
  const { rbn, ...keepRest } = rest;
  Object.assign(robotNames, rbn || {});
  profiles[n] = { ...keepRest, recent };
}
const aliases = {};
for (const old of ALIAS.keys()) if (!profiles[old]) aliases[old] = latest(old);
console.log(`Renames: ${ALIAS.size} old names linked to ${new Set(Object.values(aliases)).size} current players`);

const data = {
  fetchedAt: now, pinned: [...pinned].map(latest), aliases, robotNames,
  catalog: reb.map((e) => ({ id: e.id, name: e.name, style: e.style, official: e.official, status: e.status, startsAt: e.startsAt, teams: e.teams, size: e.size })),
  events: events.map((e) => ({ ...canonDiv(e, e.startsAt || now), divisions: e.divisions.map((d) => canonDiv(d, e.startsAt || now)) })),
  history: history.map((h) => canonDiv(h, h.date || now)),
  profiles,
};
writeFileSync(join(HERE, "data.js"), "window.SCOUT_DATA=" + JSON.stringify(data) + ";\n");
// The site polls this small file to know when new data is out.
writeFileSync(join(HERE, "version.json"), JSON.stringify({ fetchedAt: data.fetchedAt, live: events.some((e) => ["live", "running", "quals", "playoffs", "selection"].includes(e.status)) }));
console.log(`Wrote data.js: ${(JSON.stringify(data).length / 1048576).toFixed(1)} MB · ${events.length} events · ${history.length} past divisions/events · ${Object.keys(profiles).length} drivers`);
