// Runs the site's heavy rating fits (match rating, outliers, Elo, adjusted scoring, robot model) once in Node and
// writes the results to <out>/pre.js, so browsers skip ~12 s of maths. Also stamps <out>/index.html with a hash of
// the model code, so a page only uses results built by its own code. Usage: node precompute.mjs _site
import fs from "fs";
import vm from "vm";
import crypto from "crypto";
const out = process.argv[2] || ".";
const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const code = html.slice(html.indexOf('"use strict";'), html.indexOf("/* ───────────────── 4. Event context"));
const v = crypto.createHash("sha1").update(code).digest("hex").slice(0, 12);
const raw = fs.readFileSync(new URL("./data.js", import.meta.url), "utf8");
const D = JSON.parse(raw.slice(raw.indexOf("=") + 1, raw.lastIndexOf(";")));
const ctx = { window: { SCOUT_DATA: D }, localStorage: { getItem: () => null, setItem() {} }, document: { querySelector: () => null }, console, Math, Date, JSON, Set, Map, Object, Array, Number, String, Float64Array, isNaN, Infinity };
vm.createContext(ctx);
const t0 = Date.now();
vm.runInContext(code + "\n;globalThis.__pre = { MR, OUTLn: OUTL.n, PM, ELO, SCO, ROBM };", ctx);
const ser = (o) => (o instanceof Map ? { __m: [...o].map(([k, x]) => [k, ser(x)]) } : Array.isArray(o) ? o.map(ser) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, x]) => [k, ser(x)])) : typeof o === "number" && !Number.isInteger(o) ? +o.toPrecision(10) : o);
const body = JSON.stringify({ at: D.fetchedAt, v, d: ser(ctx.__pre) });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/pre.js`, "window.SCOUT_PRE=" + body + ";");
const idx = `${out}/index.html`;
if (fs.existsSync(idx)) fs.writeFileSync(idx, fs.readFileSync(idx, "utf8").replace('<meta name="pre-v" content="dev">', `<meta name="pre-v" content="${v}">`));
console.log(`pre.js ${(body.length / 1e6).toFixed(2)} MB, v ${v}, fits ${((Date.now() - t0) / 1000).toFixed(1)} s`);
