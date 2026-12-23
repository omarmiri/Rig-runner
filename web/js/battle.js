// Bolt Beats · Dance battle rules: routines, timing, scoring, boss skills.
"use strict";
// ================= Dance battle =================
const MOVES = ["up", "down", "left", "right", "act"];
const MOVE_NAME = { up: "Head spin", down: "Backspin", left: "Windmill", right: "Air freeze", act: "Flare" };
const MOVE_COLOR = { up: "#5ee7ff", down: "#ff5ec8", left: "#c6ff5e", right: "#ffb03a", act: "#ffffff", lasso: "#ff3a4a" };
const WIN_GOOD = 0.17, WIN_PERFECT = 0.085, WIN_SEARCH = 0.26, PASS = 0.6;

// Routines are written as hooks, not random moves: a catchy rhythm plus a melodic shape.
// Moves map to notes low to high (down, left, right, up), so a shape is a little melody.
// 8-beat routines state a phrase and then repeat it with a twist at the end, like a chorus.
const RHYTHMS = {   // offsets in beats inside a 4-beat phrase, by number of notes
  2: [[0, 2], [0, 3], [0, 1.5]],
  3: [[0, 1, 2], [0, 1, 3], [0, 2, 3], [0, 1.5, 3], [0, 0.5, 2], [0, 2.5, 3], [0, 1.5, 2]],
  4: [[0, 1, 2, 3], [0, 0.5, 1, 2], [0, 1, 1.5, 3], [0, 1.5, 2, 3], [0, 1, 2, 2.5], [0, 0.5, 2, 3], [0, 2, 2.5, 3], [0, 0.5, 1.5, 3]],
  5: [[0, 0.5, 1, 2, 3], [0, 1, 1.5, 2, 3], [0, 1, 2, 2.5, 3], [0, 0.5, 1.5, 2, 3], [0, 1.5, 2, 2.5, 3], [0, 0.5, 1, 1.5, 3]],
  6: [[0, 0.5, 1, 1.5, 2, 3], [0, 0.5, 1, 2, 2.5, 3], [0, 1, 1.5, 2, 2.5, 3], [0, 0.5, 1.5, 2, 2.5, 3]],
};
const SHAPES = {   // 0 = down (low) ... 3 = up (high)
  2: [[0, 3], [3, 0], [0, 2], [1, 3]],
  3: [[0, 0, 3], [0, 1, 2], [2, 1, 0], [0, 2, 3], [3, 1, 0], [0, 0, 2], [1, 2, 3]],
  4: [[0, 0, 0, 3], [0, 1, 2, 3], [3, 2, 1, 0], [0, 2, 0, 3], [0, 0, 2, 1], [1, 1, 3, 2], [0, 3, 2, 0], [2, 2, 0, 3]],
  5: [[0, 0, 0, 2, 3], [0, 1, 2, 1, 0], [0, 0, 3, 2, 0], [3, 3, 2, 1, 0], [0, 2, 0, 2, 3], [1, 1, 1, 0, 3]],
  6: [[0, 0, 2, 0, 0, 3], [0, 1, 2, 3, 2, 1], [3, 2, 3, 1, 0, 0], [0, 0, 1, 1, 2, 3]],
};
const LEVEL_MOVE = ["down", "left", "right", "up"];
const pickOf = a => a[Math.floor(Math.random() * a.length)];
function phrase(k, eighths) {
  k = Math.max(2, Math.min(6, k));
  let pool = RHYTHMS[k].filter(r => eighths || r.every(o => o % 1 === 0));
  if (!pool.length) pool = RHYTHMS[k];   // e.g. 5 notes in 4 beats needs eighths
  const rhythm = pickOf(pool), shape = pickOf(SHAPES[k]);
  const moves = shape.map(l => LEVEL_MOVE[l]);
  if (Math.random() < 0.35) moves[moves.length - 1] = "act";   // end the phrase on a "hey!"
  return rhythm.map((off, j) => ({ off, move: moves[j] }));
}
function hook(spec) {
  if (spec.beats <= 4) return phrase(spec.n, spec.eighths);
  const n1 = Math.ceil(spec.n / 2), n2 = spec.n - n1;
  const a = phrase(n1, spec.eighths);
  let b;
  if (n2 === n1) {   // answer phrase: same rhythm and tune, new last note
    b = a.map(x => ({ ...x }));
    const last = b[b.length - 1];
    const lv = LEVEL_MOVE.indexOf(last.move);
    last.move = last.move === "act" ? "up" : Math.random() < 0.4 ? "act" : LEVEL_MOVE[(Math.max(0, lv) + 2) % 4];
  } else b = phrase(n2, spec.eighths);
  return [...a, ...b.map(x => ({ off: x.off + spec.beats / 2, move: x.move }))];
}
// a written routine (a level's signature hook), with the same lead-in beat as generated ones
function makeFixedRound(list, beats) {
  return { beats: beats + 1, moves: list.map(([off, move]) => ({ off: off + 1, move, shown: false, sched: false, res: null })) };
}
function makeRound(spec, opts = {}) {
  const grid = [];
  for (let b = 0; b < spec.beats; b += spec.eighths ? 0.5 : 1) grid.push(b);
  // +1: an empty lead-in beat, so the first move lands one beat after GO! instead of on it
  const notes = opts.fixed ? opts.fixed.map(([off, move]) => ({ off, move })) : hook(spec);
  const moves = notes.map(x => ({ off: x.off + 1, move: x.move, shown: false, sched: false, res: null }));
  const r = { beats: spec.beats + 1, moves };
  if (opts.fake) {
    // a decoy in a free slot: the boss dances it in red, and copying it costs you
    const used = new Set(moves.map(m => m.off)), free = grid.map(o => o + 1).filter(o => !used.has(o));
    if (free.length) { const off = free[Math.floor(Math.random() * free.length)]; moves.push({ off, move: MOVES[Math.floor(Math.random() * MOVES.length)], decoy: true, shown: false, sched: false, res: null }); moves.sort((a, b) => a.off - b.off); }
  }
  if (opts.blackout) {
    const real = moves.filter(m => !m.decoy), m0 = real[Math.floor(Math.random() * real.length)];
    r.blackBeat = Math.floor(m0.off);
    for (const m of moves) if (Math.floor(m.off) === r.blackBeat) m.hidden = true;
  }
  return r;
}
function startBattle() {
  timing.checkOutput();
  if (state.paused) return;      // the sound moved: the pause card says so, and the dance-off starts after it
  const lead = 1.2;
  const B = { rival, pass: PASS, started: false, start: music.nextBar(music.now(), lead), lat: music.lat() + timing.offset(), rounds: [], score: 0, max: 0, outcome: null, done: false, countSched: false };
  let cur = 4;
  // tap-along warm-up (see timing.js): 4 beats count in, 10 to tap along to, 4 to get ready
  B.warm = timing.wantsWarmup();
  if (B.warm) { B.warmTaps = []; cur = WARM_COUNT + WARM_TAPS + 4; }
  B.deltas = [];                 // where on-target hits land, to fine-tune the timing afterwards
  const skills = (rival.ch.skills || []).slice();
  let specs = levelDef.rounds.slice();
  if (skills.includes("encore")) specs.push(specs[specs.length - 1]);
  if (skills.includes("double")) { const l = specs[specs.length - 1]; specs[specs.length - 1] = { beats: l.beats, n: Math.min(l.beats * 2 - 2, l.n + 3), eighths: true }; }
  B.skills = skills;
  for (const [ri, spec] of specs.entries()) {
    const sig = levelDef.signature && levelDef.signature.rounds[ri];
    const r = makeRound(spec, { fake: skills.includes("fake") && ri > 0, blackout: skills.includes("blackout"), fixed: sig || null });
    r.call = cur; r.count = cur + r.beats; r.resp = r.count + 4; cur = r.resp + r.beats + 4;
    B.max += r.moves.length * 2;
    B.rounds.push(r);
  }
  B.end = cur - 4;
  battle = B;
  music.intensity = 2;
  document.body.classList.add("battling");
  for (const k in input) input[k] = false;
  const rcb = rival.ch;
  banner = rcb.clone && state.endless ? { text: `Milestone boss: ${rcb.name}`, sub: rcb.blurb, until: state.time + 2.2, color: "#ff3a4a" }
    : rcb.clone ? { text: "Final dance-off", sub: "Your dark clone blocks the last dock", until: state.time + 1.8, color: "#ff3a4a" }
    : rcb.boss ? { text: `Boss: ${rcb.name}`, sub: rcb.blurb, until: state.time + 2.2, color: rcb.color }
    : { text: "Dance-off!", sub: `${rcb.name} blocks the dock`, until: state.time + 1.8, color: "#ff5ec8" };
}
function battleClock(t = music.now()) { return t - battle.lat; }
// When the player actually pressed, in seconds on the music clock. Input events carry the time the
// finger or key went down; on a slow device the handler can run tens of milliseconds later, and by
// a different amount each tap, which no calibration offset can cancel. Trust the stamp only when it
// is on the same clock and recent; otherwise fall back to "now".
function inputTime(e) {
  const now = music.now();
  const ts = e && typeof e.timeStamp === "number" ? e.timeStamp / 1000 : NaN;
  return ts > now - 0.25 && ts <= now + 0.002 ? ts : now;
}
function battleInput(move, at) {
  const B = battle; if (!B || B.outcome) return;
  const now = battleClock(at), bl = music.beatLen();
  pl.dance = { move, at: now };
  const hx = pl.x + ch.W / 2, hy = pl.y - 20;
  if (move === "act") burst(hx + 20, pl.y + ch.H * 0.35, 10, "#ffffff", 200, 20);
  if (B.warm && !B.warmDone) {
    // warm-up: any move counts
    if (timing.tap(B.warmTaps, now - B.start, bl)) pop(hx, hy, "✓", "#6fe0a0", 20);
    music.move(music.now(), move, 0.3);
    return;
  }
  let best = null, bd = 1e9;
  for (const r of B.rounds) for (const m of r.moves) {
    if (m.res) continue;
    const d = now - (B.start + (r.resp + m.off) * bl);
    if (Math.abs(d) < WIN_SEARCH && Math.abs(d) < Math.abs(bd)) { best = m; bd = d; }
  }
  if (!best) { music.move(music.now(), move, 0.18); return; }
  const ad = Math.abs(bd);
  if (best.decoy) { best.res = "miss"; pop(hx, hy, "FAKED OUT", "#ff5e6c"); audio.blip(140, 70, 0.15, "sawtooth", 0.08); return; }
  if (best.move === move) B.deltas.push(bd);
  if (best.move !== move) { best.res = "miss"; pop(hx, hy, "WRONG", "#ff5e6c"); audio.blip(140, 70, 0.15, "sawtooth", 0.08); }
  else if (ad <= WIN_PERFECT) { best.res = "perfect"; B.score += 2; pop(hx, hy, "PERFECT", "#6fe0a0", 22); music.move(music.now(), move, 0.5); burst(hx, hy + 10, 10, MOVE_COLOR[move], 180, 40); }
  else if (ad <= WIN_GOOD) { best.res = "good"; B.score += 1; pop(hx, hy, bd < 0 ? "GOOD · EARLY" : "GOOD · LATE", "#ffe08a"); music.move(music.now(), move, 0.38); }
  else { best.res = "miss"; pop(hx, hy, bd < 0 ? "TOO EARLY" : "TOO LATE", "#ff5e6c"); audio.blip(140, 70, 0.15, "sawtooth", 0.06); }
}
function updateBattle(dt) {
  const B = battle, bl = music.beatLen(), now = battleClock(), anow = music.now();
  if (!B.started) {
    // walk into position facing the rival
    const spot = rival.x - (rival.ch.kind === "spider" ? 270 : 230) - (ch.kind === "spider" ? 40 : 0) - Math.max(0, rival.ch.height - 140) * 0.9;
    const cx = pl.x + ch.W / 2;
    pl.vx = Math.abs(spot - cx) > 6 ? Math.sign(spot - cx) * 200 : 0;
    pl.face = 1;
    if (now >= B.start) { B.started = true; pl.vx = 0; }
  }
  const b = (now - B.start) / bl; B.b = b;
  // countdown ticks
  if (!B.ticks) {
    // intro count + a 3-2-1 before each response, with a high "go" blip on the response downbeat
    B.ticks = [1, 2, 3].map(k => ({ beat: k, f: 880 }));
    if (B.warm) {
      for (let k = WARM_COUNT; k < WARM_COUNT + WARM_TAPS; k++) B.ticks.push({ beat: k, f: k % 4 === 0 ? 1320 : 990 });
      const g0 = WARM_COUNT + WARM_TAPS;
      for (const k of [g0 + 1, g0 + 2, g0 + 3]) B.ticks.push({ beat: k, f: 880 });
    }
    for (const r of B.rounds) B.ticks.push({ beat: r.count + 1, f: 880 }, { beat: r.count + 2, f: 880 }, { beat: r.count + 3, f: 880 }, { beat: r.resp, f: 1320 });
  }
  for (const tk of B.ticks) {
    const t = B.start + tk.beat * bl;
    if (!tk.sched && t < anow + 0.15) { tk.sched = true; if (t > anow - 0.03 && music.running()) audio.blip(tk.f, tk.f, 0.09, "square", 0.07, music.toAudio(t)); }
  }
  for (const r of B.rounds) for (const m of r.moves) {
    const tc = B.start + (r.call + m.off) * bl;
    if (!m.sched && tc < anow + 0.15) { m.sched = true; if (tc > anow - 0.03) { if (m.decoy) { if (music.running()) audio.blip(240, 120, 0.2, "sawtooth", 0.08, music.toAudio(tc)); } else music.move(tc, m.move, 0.55, true); } }
    if (!m.shown && now >= tc) {
      m.shown = true; rival.dance = { move: m.move, at: tc };
      if (m.decoy) pop(rival.x, rival.y - rival.ch.height - 20, "FAKE", "#ff5e6c", 18);
      if (m.move === "act") burst(rival.x - 20, rival.y - rival.ch.height * 0.6, 10, "#ffffff", 200, 20);
    }
    const tr = B.start + (r.resp + m.off) * bl;
    if (!m.res && now > tr + WIN_SEARCH) {
      if (m.decoy) { m.res = "dodged"; B.score += 2; pop(pl.x + ch.W / 2, pl.y - 20, "DODGED", "#6fe0a0", 16); }
      else { m.res = "miss"; pop(pl.x + ch.W / 2, pl.y - 20, "MISS", "#ff5e6c"); }
    }
  }
  if (B.warm && !B.warmDone && b >= WARM_COUNT + WARM_TAPS + 0.6) {
    B.warmDone = true;
    const res = timing.measure(B.warmTaps, bl);
    B.warmOk = res.ok;
    if (res.ok) {
      // applies from round 1 on (saving clamps it: see OFFSET_MIN in timing.js)
      // The browser's own figure is read again: just after a switch of output it can still be settling,
      // and only the total (what the taps measured) is known to be right.
      const lat = music.lat();
      B.lat = lat + timing.save(timing.resolve(B.lat + res.delay - lat, bl));
      timing.recal = false;
      if (state.levelIdx === 0) timing.sessionLevel1 = true;
    } else {
      // nothing saved: a device never calibrated gets the warm-up again at its next dance-off
      // (the track banner and the robot's tag say so; battle-ui.js)
      B.warmWhy = res.why;
    }
  }
  if (!B.outcome && b >= B.end + 0.5) {
    timing.learn(B.deltas);
    B.acc = B.score / B.max;
    B.outcome = B.acc >= B.pass ? "win" : "lose";
    if (B.outcome === "win") {
      banner = { text: "You out-danced " + rival.ch.name, sub: `Accuracy ${Math.round(B.acc * 100)}% · the dock is open`, until: state.time + 2.6, color: "#6fe0a0" };
      shatter(rival.ch, rival.pose, rival.x, rival.y + 2, -1, "rival"); rival.shattered = true;
    } else {
      banner = { text: rival.ch.name + " wins the dance-off", sub: `Accuracy ${Math.round(B.acc * 100)}% · ${Math.round(B.pass * 100)}% needed`, until: state.time + 2.6, color: "#ff5e6c" };
      shatter(ch, pose, pl.x + ch.W / 2, pl.y + ch.H + 2, pl.face, "player"); pl.shattered = true;
    }
  }
  if (B.outcome && b >= B.end + 4.5 && !B.done) {
    B.done = true;
    if (B.outcome === "win") {
      rival.defeated = true; state.totalAcc.push(B.acc); battle = null; music.intensity = 1;
      document.body.classList.remove("battling");
    } else {
      const acc = Math.round(B.acc * 100);
      if (loseEnergy(ENERGY.battle, pl.x + ch.W / 2, pl.y)) { gameOver(); return; }
      showCard(`<span class="eyebrow neon">Level ${state.levelIdx + 1} · ${levelDef.name}</span><h1>Out-danced</h1>
        <p>${rival.ch.name} kept the dock and shook you to pieces: <b>-${ENERGY.battle} energy</b> (${state.energy} left, and the bolts went back into the level). You hit ${acc}% of the moves; you need ${Math.round(B.pass * 100)}% to win.</p>
        <div class="actions"><button class="btn" data-act="primary" type="button">Battle again</button>${ads.rewardReady() ? `<button class="btn reward" data-act="reward" type="button">Watch an ad · skip this boss</button>` : ""}${timing.wantsWarmup() ? "" : `<button class="btn ghost" data-act="recal" type="button">Recalibrate</button>`}${state.endless ? `<button class="btn ghost" data-act="end" type="button">End run</button>` : ""}<button class="btn ghost" data-act="menu" type="button">Menu</button></div>`,
        () => { play(); battle = null; rival.dance = null; for (let i = debris.length - 1; i >= 0; i--) if (debris[i].owner === "player") debris.splice(i, 1); pl.shattered = false; pl.flash = 0.6; startBattle(); });
      winCard.querySelector("[data-act=recal]")?.addEventListener("click", () => { timing.recalibrate(); cardPrimary(); });
      winCard.querySelector("[data-act=reward]")?.addEventListener("click", () => ads.showRewarded(skipBoss));
    }
  }
}
// The "skip the boss" reward (ads.js): put the player back together and count the boss as beaten, so the
// dock opens and the level finishes as usual. The energy lost in the dance-off stays lost.
function skipBoss() {
  if (!battle || battle.outcome !== "lose" || !rival) return;
  play();
  battle = null; rival.dance = null;
  for (let i = debris.length - 1; i >= 0; i--) if (debris[i].owner === "player") debris.splice(i, 1);
  pl.shattered = false; pl.flash = 0.6;
  shatter(rival.ch, rival.pose, rival.x, rival.y + 2, -1, "rival"); rival.shattered = true; rival.defeated = true;
  state.bossSkipped = state.levelIdx; music.intensity = 1;
  document.body.classList.remove("battling");
  banner = { text: rival.ch.name + " skipped", sub: "The dock is open", until: state.time + 2.6, color: "#6fe0a0" };
}
