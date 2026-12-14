// Train the Robo Batsman server. One address, many actions: /api/ck?a=<action>
// Players:   levels, nets, join, progress, play, me
// Dashboard: admin, reset, remove   (need the PIN if DASHBOARD_PIN is set)
// Matches are played HERE from the player's saved training, so a page cannot fake a score.
import { redis, pinOk } from "./_db.js";
import { LEVELS, SHOTS, netsFor, netBall, playMatch, publicLevels, FINAL_BALLS, finalInnings } from "./_cricket.js";

const KEY = "ck:players", FINAL_KEY = "ck:final";
const MAX_TRIES_BEFORE_SKIP = 2;   // a level opens the next one after a win, or after this many tries
const str = (v, n) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, n);
const okId = id => /^[a-z0-9-]{6,40}$/i.test(String(id || ""));
const parse = (v, d) => { try { return v ? JSON.parse(v) : d; } catch { return d; } };
// "6", "class 6", "6th", "Grade 6" all become "Class 6"
function normClass(v) {
  const t = str(v, 20); const n = t.match(/\d{1,2}/);
  if (n) return "Class " + parseInt(n[0], 10);
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
}

// Points for one match: runs, plus a bonus for winning quickly and keeping wickets.
function pointsOf(m) {
  if (!m.won) return m.runs;
  return m.runs + 20 + (m.maxBalls - m.balls.length) * 2 + (m.maxWkts - m.wkts) * 5;
}

function progressOf(p) {
  const lv = p.lv || {};
  let unlocked = 1;
  for (const L of LEVELS) {
    const s = lv[L.n];
    if (s && (s.won || s.tries >= MAX_TRIES_BEFORE_SKIP)) unlocked = L.n + 1; else break;
  }
  const levels = LEVELS.map(L => {
    const s = lv[L.n] || {};
    return { n: L.n, tries: s.tries || 0, won: !!s.won, stars: s.stars || 0, best: s.best || 0, bestRuns: s.bestRuns || 0, open: L.n <= unlocked };
  });
  const total = levels.reduce((t, x) => t + x.best, 0);
  const stars = levels.reduce((t, x) => t + x.stars, 0);
  const done = levels.filter(x => x.tries > 0).length;
  return { unlocked: Math.min(unlocked, LEVELS.length), finished: unlocked > LEVELS.length, levels, total, stars, done };
}

async function allPlayers() {
  const raw = await redis(["HGETALL", KEY]) || [];
  const out = [];
  for (let i = 1; i < raw.length; i += 2) { const p = parse(raw[i], null); if (p) out.push(p); }
  return out;
}
function board(players) {
  return players.map(p => ({ id: p.id, name: p.name, cls: p.cls, school: p.school || "", joined: p.joined, seen: p.seen, ...progressOf(p) }))
    .sort((a, b) => b.total - a.total || b.stars - a.stars || a.name.localeCompare(b.name));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const a = String(req.query.a || "");
  let b = req.body || {};
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  try {
    if (a === "levels") {
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.status(200).json({ levels: publicLevels(), shots: SHOTS });
    }
    if (a === "nets") {
      const n = Math.max(1, Math.min(LEVELS.length, parseInt(req.query.l, 10) || 1));
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.status(200).json({ level: n, balls: netsFor(n) });
    }
    if (a === "join" && req.method === "POST") {
      if (!okId(b.id)) return res.status(400).json({ error: "Bad id" });
      const old = parse(await redis(["HGET", KEY, b.id]), null);
      const p = { ...(old || { lv: {}, joined: Date.now() }), id: b.id, name: str(b.name, 30) || "Player", cls: normClass(b.cls), school: str(b.school, 60), seen: Date.now() };
      await redis(["HSET", KEY, b.id, JSON.stringify(p)]);
      return res.status(200).json({ ok: true, progress: progressOf(p), labels: labelsOf(p) });
    }
    if (a === "progress") {
      const p = okId(req.query.id) ? parse(await redis(["HGET", KEY, req.query.id]), null) : null;
      if (!p) return res.status(404).json({ error: "Not found" });
      return res.status(200).json({ progress: progressOf(p), labels: labelsOf(p) });
    }
    if (a === "play" && req.method === "POST") {
      if (!okId(b.id)) return res.status(400).json({ error: "Bad id" });
      const n = parseInt(b.level, 10); if (!(n >= 1 && n <= LEVELS.length)) return res.status(400).json({ error: "Bad level" });
      const p = parse(await redis(["HGET", KEY, b.id]), null); if (!p) return res.status(404).json({ error: "Join first" });
      p.lv = p.lv || {};
      if (n > progressOf(p).unlocked) return res.status(409).json({ error: "This level is still locked." });
      // keep only real net balls of this level, with real shot names
      const shotIds = SHOTS.map(s => s.id), labels = {};
      for (const [id, shot] of Object.entries(b.labels || {})) if (id.startsWith(`L${n}n`) && netBall(id) && shotIds.includes(shot)) labels[id] = shot;
      if (Object.keys(labels).length < 3) return res.status(400).json({ error: "Teach your robot at least 3 balls first." });
      const s = p.lv[n] = { ...(p.lv[n] || {}), labels };
      s.tries = (s.tries || 0) + 1;
      // the robot remembers every ball taught in this level and the levels before it
      const examples = [];
      for (let k = 1; k <= n; k++) for (const [id, shot] of Object.entries((p.lv[k] || {}).labels || {})) { const nb = netBall(id); if (nb) examples.push({ id, f: nb.f, shot }); }
      const m = playMatch(n, examples, `${p.id}|${n}|${s.tries}`);
      const pts = pointsOf(m);
      if (pts > (s.best || 0)) { s.best = pts; s.bestRuns = m.runs; }
      if (m.won) s.won = true;
      s.stars = Math.max(s.stars || 0, m.stars);
      p.seen = Date.now();
      await redis(["HSET", KEY, p.id, JSON.stringify(p)]);
      return res.status(200).json({ match: m, points: pts, memory: examples.length, progress: progressOf(p) });
    }
    if (a === "me") {
      const list = board(await allPlayers());
      const i = list.findIndex(x => x.id === req.query.id);
      return res.status(200).json({ rank: i + 1, players: list.length, me: i >= 0 ? list[i] : null, top: list.slice(0, 5).map(x => ({ name: x.name, cls: x.cls, school: x.school, total: x.total, stars: x.stars })) });
    }

    // ---------- dashboard ----------
    if (["admin", "reset", "remove", "final", "lastfinal"].includes(a)) {
      if (!pinOk(req)) return res.status(401).json({ error: "Wrong PIN" });
      if (a === "admin") {
        const last = parse(await redis(["GET", FINAL_KEY]), null);
        return res.status(200).json({ players: board(await allPlayers()), levels: publicLevels(), lastFinal: last ? { at: last.at, squad: last.squad.length, podium: last.podium, won: last.won } : null, now: Date.now() });
      }
      if (a === "lastfinal") return res.status(200).json({ final: parse(await redis(["GET", FINAL_KEY]), null) });
      if (a === "final" && req.method === "POST") {
        const players = await allPlayers();
        const career = Object.fromEntries(board(players).map(x => [x.id, x.total]));
        const squad = players.map(p => {
          const examples = [];
          for (const s of Object.values(p.lv || {})) for (const [id, shot] of Object.entries(s.labels || {})) { const nb = netBall(id); if (nb) examples.push({ id, f: nb.f, shot }); }
          return { p, examples };
        }).filter(x => x.examples.length > 0)
          .map(({ p, examples }) => ({ id: p.id, name: p.name, cls: p.cls, school: p.school || "", career: career[p.id] || 0, memory: examples.length, ...finalInnings(examples) }));
        if (!squad.length) return res.status(400).json({ error: "No trained robots yet. Players must play at least one level first." });
        // weakest career first, best last: the stars bat at the end
        squad.sort((a, b) => a.career - b.career || a.name.localeCompare(b.name));
        squad.forEach((r, i) => r.no = i + 1);
        const total = squad.reduce((t, r) => t + r.runs, 0), wkts = squad.filter(r => r.out).length;
        const target = Math.max(12, Math.round(squad.length * FINAL_BALLS.length * 1.4));
        const ranked = [...squad].sort((a, b) => b.runs - a.runs || a.faced - b.faced || b.career - a.career || a.name.localeCompare(b.name));
        const podium = ranked.slice(0, 3).map((r, i) => ({ place: i + 1, id: r.id, name: r.name, cls: r.cls, school: r.school, runs: r.runs, faced: r.faced, career: r.career }));
        const result = { at: Date.now(), balls: FINAL_BALLS, squad, total, wkts, target, won: total >= target, podium };
        await redis(["SET", FINAL_KEY, JSON.stringify(result)]);
        return res.status(200).json({ final: result });
      }
      if (a === "reset" && req.method === "POST") { await redis(["DEL", KEY]); await redis(["DEL", FINAL_KEY]); return res.status(200).json({ ok: true }); }
      if (a === "remove" && req.method === "POST") { await redis(["HDEL", KEY, String(b.id || "")]); return res.status(200).json({ ok: true }); }
    }
    return res.status(400).json({ error: "Unknown action" });
  } catch (e) {
    return res.status(e.code === "NODB" ? 503 : 500).json({ error: e.message, code: e.code || "" });
  }
}

function labelsOf(p) {
  const out = {};
  for (const [n, s] of Object.entries(p.lv || {})) Object.assign(out, s.labels || {});
  return out;
}
