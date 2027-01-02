// Keeps drawing inside the time between two screen refreshes: it goes by how often a frame comes
// late, lowers the resolution when that happens, and tries more again after a calm while. Three
// things it can change:
//   liquid  resolution of the liquid, compared to the canvas. In steps too small to see
//   ratio   canvas px per CSS px. Only when the liquid isn't the problem: this clears the canvas
//   every   draw every so many refreshes. Only when the first two are down to SHARP
// Not by the graphics card's own timer (EXT_disjoint_timer_query_webgl2): that can give the time
// between two refreshes instead of the work, which looks like overload and keeps the page blurry.

const TIGHT = 0.75, ROOMY = 0.5;   // part of the time between refreshes: more is too slow, less leaves room
const SHARP = 0.7, LEAST = 0.5;    // resolution: rather skip refreshes than go below SHARP, as long as that leaves 60 a second

const LATE = 0.0125;               // seconds. On a fast screen a quicker frame that slips isn't worth a blurry picture
const PATIENCE = 0.4, MOST_PATIENCE = 8;    // seconds without a late frame before it gets sharper; longer each time that was too much

export class Quality {
  // ratio: the best one for this screen.
  constructor(ratio) {
    this.best = ratio; this.ratio = ratio; this.liquid = 0.8; this.every = 1;
    this.over = 0; this.under = 0; this.skip = 0;             // frames in a row that were too slow, or had room; frames to ignore after a change
    this.late = 0; this.calm = 0; this.patience = PATIENCE;   // late frames lately; seconds without one, and how many before it tries more
    this.since = 1e9;                                         // seconds since it tried more
    this.frame = 0; this.busy = false;                        // busy: something else keeps the graphics card working, so times mean nothing
  }

  // Once per drawn frame. dt: since the last one, refresh: of the screen, both seconds; liquid:
  // is it in view. Returns whether the canvas needs another size.
  tick(dt, refresh, liquid) {
    this.frame++;
    return this.judge(this.guess(dt, refresh), refresh, liquid);
  }
  guess(dt, refresh) {
    this.late = this.late * 0.9 + (dt > Math.max(1.6 * refresh * this.every, LATE) && dt < 0.25 ? 1 : 0);
    this.since += dt;
    if (this.since > 2 && this.since < 1e8) this.patience = PATIENCE;   // the last raise went well
    if (this.late > 2) {
      if (this.since <= 2) { this.patience = Math.min(this.patience * 2, MOST_PATIENCE); this.since = 1e9; }   // that was too much. Once per raise
      this.late = 0; this.calm = 0;
      return 9;
    }
    this.calm = this.late < 1.1 ? this.calm + dt : 0;          // one stray late frame is fine
    if (this.calm < this.patience) return 0.6;
    this.calm = this.patience - 0.04;
    return -1;
  }

  // load: the part of the time that was used (9: too much, -1: try more).
  judge(load, refresh, liquid) {
    if (this.busy || this.frame < 60) { this.over = 0; return false; }   // the first moments neither
    if (this.skip > 0) { this.skip--; return false; }
    this.over = load > TIGHT ? this.over + 1 : 0;
    this.under = load < ROOMY ? this.under + 1 : 0;
    const surely = load === 9 || load === -1;
    if (this.over >= 6 || load === 9) return this.lower(surely ? 1 : load, refresh, liquid);
    if (surely) {                                             // guess() has done the waiting
      const { ratio, every, liquid: was } = this;
      this.under = 400;
      const changed = this.raise(0.1, liquid);
      if (this.ratio !== ratio || this.every !== every || this.liquid !== was) this.since = 0;
      return changed;
    }
    if (this.under >= 20) return this.raise(load, liquid);
    return false;
  }
  lower(load, refresh, liquid) {
    this.over = 0; this.skip = 6;                             // frames already on their way still have the old size
    const part = Math.max(Math.sqrt(0.6 / load), 0.6);
    const floor = this[liquid ? 'liquid' : 'ratio'] > SHARP * (liquid ? 1 : this.best) + 0.001 ? SHARP : LEAST;
    if (floor === LEAST && (this.every + 1) * refresh < 1 / 59) { this.every++; return false; }
    if (liquid && this.liquid > LEAST) { this.liquid = Math.max(this.liquid * part, floor); return false; }
    if (this.ratio <= LEAST * this.best) return false;
    this.ratio = Math.max(this.ratio * Math.min(part, 0.85), floor * this.best);
    return true;
  }
  raise(load, liquid) {
    if (liquid && this.liquid < SHARP) { this.under = 14; this.liquid = Math.min(this.liquid + 0.03, SHARP); return false; }
    if (this.every > 1 && (load * this.every) / (this.every - 1) < ROOMY) { this.under = 0; this.skip = 6; this.every--; return false; }
    if (liquid && this.liquid < 1) { this.under = 14; this.liquid = Math.min(this.liquid + 0.03, 1); return false; }
    // The canvas: only after some calm seconds, and when the result surely fits.
    const next = Math.min(this.ratio * 1.25, this.best);
    if (next === this.ratio || this.under < 400 || load * (next / this.ratio) ** 2 > 0.6) return false;
    this.under = 0; this.skip = 6; this.ratio = next;
    return true;
  }
}
