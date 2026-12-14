// Train the Robo Batsman: levels, deliveries, the robot's brain and the match rules.
// A delivery is described by 4 numbers between 0 and 1:
//   pace   0 = slow, 1 = very fast
//   length 0 = yorker (lands at the batsman's feet), 1 = bouncer (lands short, goes head high)
//   line   0 = leg stump, 0.5 = on the stumps, 1 = wide outside off
//   spin   0 = no spin, 1 = big turn

export const SHOTS = [
  { id: "drive",  label: "Drive",  color: "#22c55e", tip: "Full balls" },
  { id: "pull",   label: "Pull",   color: "#f59e0b", tip: "Short balls at the body, spin long-hops" },
  { id: "cut",    label: "Cut",    color: "#38bdf8", tip: "Short and wide outside off" },
  { id: "sweep",  label: "Sweep",  color: "#a78bfa", tip: "Full spin on leg stump" },
  { id: "defend", label: "Defend", color: "#94a3b8", tip: "Yorkers, and good length on the stumps" },
  { id: "leave",  label: "Leave",  color: "#f472b6", tip: "Good length wide outside off, or head-high wide bouncers" }
];

// The coach's rule: the correct shot for any ball. Players never see this code,
// but the coach tips on screen say the same thing in words.
export function rightShot(f) {
  const [pace, length, line, spin] = f;
  if (length < 0.15) return "defend";                       // yorker
  if (spin > 0.3) {                                          // spin bowling
    if (length >= 0.65) return "pull";                       // long-hop
    if (length < 0.45) return line < 0.35 ? "sweep" : "drive";
    return "defend";
  }
  if (length >= 0.65) {                                      // short pace
    if (line >= 0.72) return length >= 0.88 ? "leave" : "cut";
    return "pull";
  }
  if (length < 0.45) return "drive";                         // full pace
  return line >= 0.72 ? "leave" : "defend";                  // good length
}

// What the player sees on a ball card.
export function describe(f) {
  const [pace, length, line, spin] = f;
  const isSpin = spin > 0.3;
  const kmh = Math.round(isSpin ? 72 + pace * 25 : 112 + pace * 43);
  const len = length < 0.15 ? "Yorker" : length < 0.45 ? "Full" : length < 0.65 ? "Good length" : length < 0.88 ? "Short" : "Bouncer (head high)";
  const ln = line < 0.35 ? "Leg stump" : line < 0.72 ? "On the stumps" : "Wide outside off";
  return { kind: isSpin ? "Spin" : "Pace", kmh, length: len, line: ln };
}

// Ball types the bowlers use. Each level picks some of them.
const TYPES = {
  halfVolley:  [0.55, 0.30, 0.50, 0.0],
  fullWide:    [0.60, 0.30, 0.85, 0.0],
  bouncer:     [0.85, 0.78, 0.40, 0.0],
  shortWide:   [0.70, 0.76, 0.86, 0.0],
  yorker:      [0.90, 0.06, 0.50, 0.0],
  goodStumps:  [0.75, 0.55, 0.50, 0.0],
  goodWide:    [0.75, 0.55, 0.88, 0.0],
  highWide:    [0.92, 0.95, 0.88, 0.0],
  slowBouncer: [0.35, 0.80, 0.35, 0.0],
  flightLeg:   [0.20, 0.30, 0.18, 0.80],
  spinOff:     [0.20, 0.32, 0.62, 0.70],
  longHop:     [0.25, 0.82, 0.50, 0.60],
  spinStumps:  [0.25, 0.55, 0.50, 0.75]
};

export const LEVELS = [
  { n: 1, name: "Street Cricket",   place: "Neighbourhood gully",           bowler: "Tape-ball bowler",       balls: 12, wickets: 3, target: 22, noise: 0.07, nets: 9,
    types: ["halfVolley", "slowBouncer", "goodWide", "goodStumps"] },
  { n: 2, name: "Club Cup",         place: "Iqbal Stadium, Faisalabad",           bowler: "Club fast bowler",       balls: 12, wickets: 3, target: 24, noise: 0.09, nets: 12,
    types: ["halfVolley", "bouncer", "shortWide", "yorker", "goodStumps", "goodWide"] },
  { n: 3, name: "PSL Night Match",  place: "Multan Cricket Stadium",       bowler: "Mystery spinner",        balls: 18, wickets: 3, target: 44, noise: 0.10, nets: 14,
    types: ["flightLeg", "spinOff", "longHop", "spinStumps", "halfVolley", "bouncer"] },
  { n: 4, name: "Pace Attack",      place: "Pindi Cricket Stadium", bowler: "150 km/h express pace",  balls: 18, wickets: 3, target: 30, noise: 0.11, nets: 14,
    types: ["bouncer", "highWide", "yorker", "goodStumps", "goodWide", "shortWide", "fullWide"] },
  { n: 5, name: "National Trials",  place: "National Stadium, Karachi", bowler: "National selectors' XI",               balls: 24, wickets: 4, target: 54, noise: 0.12, nets: 16,
    types: Object.keys(TYPES) }
];

// Small seeded random generator, so every result can be worked out again.
function seeded(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) { h = Math.imul(h ^ text.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    const t = (h ^= h >>> 16) >>> 0;
    return t / 4294967296;
  };
}
const clamp = v => Math.max(0, Math.min(1, v));

function makeBall(type, noise, rnd) {
  const base = TYPES[type];
  const f = base.map((v, i) => i === 3 && v === 0 ? 0 : clamp(v + (rnd() * 2 - 1) * noise * (i === 0 ? 0.6 : 1)));
  return f.map(v => Math.round(v * 100) / 100);
}

// Practice balls in the nets: the same for every player.
export function netsFor(n) {
  const L = LEVELS[n - 1], rnd = seeded("nets-" + n), out = [];
  for (let i = 0; i < L.nets; i++) {
    const type = L.types[i % L.types.length];
    const f = makeBall(type, L.noise, rnd);
    out.push({ id: `L${n}n${i + 1}`, f, ...describe(f) });
  }
  return out;
}
const NETS = Object.fromEntries(LEVELS.map(L => [L.n, netsFor(L.n)]));
export const netBall = id => { const n = parseInt(String(id).slice(1), 10); return (NETS[n] || []).find(b => b.id === id) || null; };

// The robot's brain: for a new ball, find the most similar ball it was taught.
export function predict(examples, f) {
  if (!examples.length) return { shot: "defend", conf: 5, nearest: null };
  const near = {};
  for (const e of examples) {
    const d = Math.sqrt(e.f.reduce((s, v, i) => s + (v - f[i]) ** 2, 0));
    if (!near[e.shot] || d < near[e.shot].d) near[e.shot] = { d, id: e.id };
  }
  const ranked = Object.entries(near).sort((a, b) => a[1].d - b[1].d);
  const [shot, best] = ranked[0];
  const second = ranked[1] ? ranked[1][1].d : best.d + 0.8;
  const margin = (second + 0.03) / (best.d + second + 0.06);
  const closeness = Math.max(0.35, 1 - best.d / 0.9);
  return { shot, conf: Math.max(5, Math.min(99, Math.round(100 * margin * closeness))), nearest: best.id };
}

// What happens when the robot plays this shot to this ball.
function outcome(ideal, shot, conf, rnd) {
  const r = rnd();
  if (shot === ideal) {
    if (ideal === "leave") return { runs: 0, out: false, note: "Well left" };
    if (ideal === "defend") return r < 0.3 ? { runs: 1, out: false, note: "Blocked, quick single" } : { runs: 0, out: false, note: "Solid defence" };
    if (conf >= 65) return { runs: 6, out: false, note: "SIX!" };
    if (conf >= 40) return { runs: 4, out: false, note: "FOUR!" };
    return { runs: 2, out: false, note: "Two runs" };
  }
  if (ideal === "defend") return r < 0.7 ? { runs: 0, out: true, note: shot === "leave" ? "Bowled! It was hitting the stumps" : "Bowled!" } : { runs: 0, out: false, note: "Beaten! Close call" };
  if (ideal === "leave") return r < 0.5 ? { runs: 0, out: true, note: "Edged and caught behind!" } : { runs: 0, out: false, note: "Played and missed" };
  if (shot === "defend" || shot === "leave") return { runs: 0, out: false, note: "Missed a scoring chance" };
  return r < 0.4 ? { runs: 0, out: true, note: "Caught! Wrong shot" } : { runs: 1, out: false, note: "Mistimed, one run" };
}

// Play one match. examples = every net ball the player has labelled so far.
export function playMatch(n, examples, seedText) {
  const L = LEVELS[n - 1], rnd = seeded(seedText), balls = [];
  let runs = 0, wkts = 0;
  for (let i = 0; i < L.balls && wkts < L.wickets && runs < L.target; i++) {
    const type = L.types[Math.floor(rnd() * L.types.length)];
    const f = makeBall(type, L.noise * 1.25, rnd);
    const ideal = rightShot(f), p = predict(examples, f), o = outcome(ideal, p.shot, p.conf, rnd);
    runs += o.runs; if (o.out) wkts++;
    balls.push({ i: i + 1, f, ...describe(f), shot: p.shot, conf: p.conf, nearest: p.nearest, ideal, ...o, total: runs, wkts });
  }
  const won = runs >= L.target;
  const stars = !won ? 0 : wkts === 0 ? 3 : wkts === 1 ? 2 : 1;
  return { level: n, balls, runs, wkts, won, stars, target: L.target, maxBalls: L.balls, maxWkts: L.wickets };
}

export const publicLevels = () => LEVELS.map(({ types, noise, ...L }) => L);

// ---------- GRAND FINAL ----------
// Every robot faces the SAME six balls, so the final is fair for everyone.
export const FINAL_BALLS = (() => {
  const rnd = seeded("grand-final-v1");
  return ["halfVolley", "bouncer", "spinOff", "yorker", "shortWide", "flightLeg"].map((t, i) => {
    const f = makeBall(t, 0.13, rnd);
    return { i: i + 1, f, ...describe(f), ideal: rightShot(f) };
  });
})();

export function finalInnings(examples) {
  const balls = []; let runs = 0, out = false;
  for (const b of FINAL_BALLS) {
    if (out) break;
    const p = predict(examples, b.f);
    const o = outcome(b.ideal, p.shot, p.conf, seeded("final-ball-" + b.i));   // same luck for everyone
    runs += o.runs; if (o.out) out = true;
    balls.push({ i: b.i, shot: p.shot, conf: p.conf, ideal: b.ideal, runs: o.runs, out: o.out, note: o.note });
  }
  return { runs, out, faced: balls.length, balls };
}
