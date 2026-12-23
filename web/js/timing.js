// Bolt Beats · Audio timing calibration for dance-offs.
//
// Dance-offs judge taps against the music clock, corrected by the latency the browser reports.
// Phones often report it wrong, and Bluetooth headphones add 150-250 ms on top, so the game also
// keeps its own offset: measured by a short tap-along warm-up (level 1's dance-off, and the first
// dance-off on any new audio output), then nudged after every dance-off from where the player's
// hits actually land.
//
// In the Android app the offset is kept per output (speaker, wired, each Bluetooth device by name...)
// via window.BoltBeatAudio, and a change of output mid-game pauses with the choice to recalibrate.
// A browser won't say which output is playing, so the website has one offset. It pauses and offers the
// same when the browser reports a device change (not all do); "Recalibrate" on the pause and
// "Out-danced" cards covers the rest.
"use strict";
const WARM_COUNT = 4, WARM_TAPS = 10;     // a 4-beat count-in, then 10 beats to tap along to
const WARM_SKIP = 2;                       // the first taps are the player finding the beat: not measured
// Sound can only ever arrive LATE, so a measurement that says "early" is the player tapping early,
// not the device: the offset never goes below this (a little slack for a browser that over-reports
// its own latency). Without the floor, rushing the warm-up made early taps count as on time.
const OFFSET_MIN = -0.03, OFFSET_MAX = 0.45;
const WARM_MAX_SPREAD = 0.06;              // taps scattered wider than this (median deviation) aren't a measurement; most must also be near the middle
const timing = {
  sessionLevel1: false,                   // level 1's warm-up already ran this session
  recal: false,                           // the player asked for the warm-up again
  out: null,                              // the output in use: { type, name }. Only checkOutput() changes it,
                                          // so a dance-off is judged and saved under one output throughout
  note: "",                               // what changed, for the pause card
  readOutput() {
    try { const o = JSON.parse(window.BoltBeatAudio.output()); if (o && o.type) return { type: o.type, name: o.name || "" }; } catch (e) {}
    return { type: "default", name: "" };
  },
  // Two Bluetooth devices can be 200 ms apart, so those go by name. The rest is one of each per phone.
  named(o) { return (o.type === "bluetooth" || o.type === "usb") && o.name; },
  key(o = this.out || (this.out = this.readOutput())) {
    return "rigrunner.timing." + o.type + (this.named(o) ? ":" + o.name : "");
  },
  label(o = this.out) {
    return this.named(o) ||
      { speaker: "the phone speaker", wired: "wired headphones", bluetooth: "Bluetooth", usb: "USB audio", hdmi: "HDMI", cast: "the car or cast device", line: "the line-out" }[o.type] || "this output";
  },
  // Has the sound moved somewhere else? Mid-run that pauses the game: the pause card says where the
  // sound went and offers to recalibrate, and resuming restarts a dance-off with the right timing.
  checkOutput() {
    const was = this.key(), o = this.readOutput();
    if (this.key(o) === was) return;
    this.out = o; this.recal = false;
    this.changed(this.calibrated()
      ? `Sound is now on ${this.label()}. Its saved timing is loaded${this.wantsWarmup() ? "" : "; recalibrate if the beat feels off"}.`
      : `Sound is now on ${this.label()}, which needs its own timing. The ${battle && !battle.outcome ? "" : "next "}dance-off opens with a quick tap-along to match it.`);
  },
  changed(note) {
    if (state.mode !== "play") return;    // on a menu there is nothing to interrupt; the next dance-off picks it up
    this.note = note;
    if (state.paused) refreshPause(); else pauseGame();
  },
  recalibrate() { this.recal = true; },
  load() {
    try { const v = JSON.parse(localStorage.getItem(this.key())); if (v && typeof v.offset === "number") return v; } catch (e) {}
    return null;
  },
  calibrated() { return !!this.load(); },
  // (clamped on read too, so an offset saved before the floor existed stops rewarding early taps)
  offset() { const v = this.load(); return v ? Math.max(OFFSET_MIN, Math.min(OFFSET_MAX, v.offset)) : 0; },
  save(offset) {
    offset = Math.max(OFFSET_MIN, Math.min(OFFSET_MAX, offset));
    try { localStorage.setItem(this.key(), JSON.stringify({ offset: +offset.toFixed(4), at: Date.now() })); } catch (e) {}
    return offset;
  },
  // Does this dance-off open with the tap-along warm-up?
  wantsWarmup() { return this.recal || !this.calibrated() || (state.levelIdx === 0 && !state.endless && !this.sessionLevel1); },
  median(a) { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; },
  // One warm-up tap, t seconds after the dance-off's start: the beat it belongs to and how far off it is.
  // Counted from where the previous tap landed, not from the nearest beat: with the sound half a beat
  // late, "nearest" would flip between two beats from one tap to the next.
  tap(taps, t, bl) {
    const last = taps.length ? taps[taps.length - 1].d : 0, k = Math.round((t - last) / bl);
    if (k < WARM_COUNT || k >= WARM_COUNT + WARM_TAPS || taps.some(x => x.k === k)) return false;
    taps.push({ k, d: t - k * bl });
    return true;
  },
  // Every click sounds the same, so taps only give the delay to within a whole beat: 0.35 s late looks
  // like 0.25 s early. Late is the likely one (cars and TVs), so take the reading up to OFFSET_MAX,
  // but keep at least 0.1 s of "early" for players who rush.
  resolve(offset, bl) {
    const lo = -Math.max(0.1, bl - OFFSET_MAX);
    return lo + (((offset - lo) % bl) + bl) % bl;
  },
  // The warm-up's verdict: the delay to add, or why there isn't one.
  measure(taps, bl) {
    let use = taps.slice().sort((a, b) => a.k - b.k).slice(WARM_SKIP).map(t => t.d);
    if (use.length < 5) return { ok: false, why: "few" };
    const mid = this.median(use);
    use = use.map(d => d - Math.round((d - mid) / bl) * bl);
    const med = this.median(use), spread = this.median(use.map(d => Math.abs(d - med)));
    const agree = use.filter(d => Math.abs(d - med) <= WARM_MAX_SPREAD * 1.7).length / use.length;
    if (spread > WARM_MAX_SPREAD || agree < 0.75) return { ok: false, why: "spread" };
    return { ok: true, delay: med };
  },
  // After a dance-off: move part of the way toward where the player's good hits landed
  // (only hits inside the scoring window, so wild misses don't drag it around).
  learn(deltas) {
    deltas = deltas.filter(d => Math.abs(d) <= WIN_GOOD);
    if (deltas.length < 6) return;
    const m = this.median(deltas);
    if (Math.abs(m) < 0.012) return;
    this.save(this.offset() + Math.max(-0.05, Math.min(0.05, m * 0.6)));
  },
};
// The Android app calls this when an output is connected or dropped (AudioRouteBridge.kt).
window.bbAudioChanged = () => timing.checkOutput();
// The browser's version can't say what changed, so it only offers.
if (!window.BoltBeatAudio && navigator.mediaDevices && navigator.mediaDevices.addEventListener)
  navigator.mediaDevices.addEventListener("devicechange", () => {
    if (!timing.wantsWarmup()) timing.changed("An audio device was connected or removed. If your sound moved, recalibrate so dance-offs stay on the beat.");
  });
