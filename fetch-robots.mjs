// Pulls each driver's favourite robots (their top 5 by 3v3 score) from the First Pick site and writes robots.js.
//   node fetch-robots.mjs
// The "Alliance robots" screen in index.html reads robots.js. Re-run it whenever you want fresher robot numbers.
import fs from "node:fs";
import vm from "node:vm";

const SITE = "https://firstpickranking.vercel.app";
const res = await fetch(`${SITE}/js/data.js`, { headers: { "user-agent": "frs-scout" } });
if (!res.ok) throw new Error(`First Pick data.js: HTTP ${res.status}`);
const src = await res.text();

// The file is a script that sets window.FP_COMBINED (and only runs on First Pick's own host), so run it in a sandbox.
const win = {};
vm.runInNewContext(src, { window: win, location: { hostname: "firstpickranking.vercel.app" }, URL, console: { log() {}, warn() {}, error() {} } }, { timeout: 20000 });
const data = win.FP_COMBINED?.data;
if (!data?.robots) throw new Error("First Pick data has no robots table; its format may have changed.");

// robots: one row per driver per robot, pick 1 = their best. Row = [robot, games, score3v3, score2v2, score1v1, overall score, personal best vs field %]
const robots = {};
for (const r of data.robots) {
  (robots[r.player] ||= []).push({ pick: r.pick, row: [r.robot, r.timesPlayed, r.score3v3, r.score2v2, r.score1v1, r.score, r.pbVsField] });
}
for (const p of Object.keys(robots)) robots[p] = robots[p].sort((a, b) => a.pick - b.pick).map((x) => x.row);

const was = {};
for (const p of data.players || []) for (const old of p.was || []) was[old] = p.player;

const out = { fetchedAt: Date.now(), source: SITE, robots, was };
fs.writeFileSync(new URL("./robots.js", import.meta.url), "window.FP_ROBOTS=" + JSON.stringify(out) + ";\n");
const n = Object.keys(robots).length;
console.log(`Wrote robots.js: ${n} drivers, ${Object.keys(was).length} old names, ${(fs.statSync(new URL("./robots.js", import.meta.url)).size / 1024).toFixed(0)} KB`);
