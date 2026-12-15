// WOSU! - osu!standard gameplay: rendering, input, judgement, HUD
(function (W) {
  const U = W.U, B = W.Beatmap, A = W.Audio, G = U.geom;
  const PLAYFIELD_W = 512, PLAYFIELD_H = 384;
  const DONE = new Set(['hit', 'miss', 'done']); // checked for every object on every frame: no new array each time

  class Game {
    constructor(app, canvas) {
      this.app = app; this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.cursor = { x: 256, y: 192, sx: 0, sy: 0 }; this.trail = [];
      this.heldKeys = new Set(); this.keyCounts = { K1: 0, K2: 0, M1: 0, M2: 0 }; this.keyDown = { K1: false, K2: false, M1: false, M2: false };
      this.bound = { down: this.onKeyDown.bind(this), up: this.onKeyUp.bind(this), move: this.onMove.bind(this), mdown: this.onMouseDown.bind(this), mup: this.onMouseUp.bind(this), ctx: (e) => e.preventDefault(), blur: () => { if (this.state === 'playing') this.pause(); } };
      this.running = false;
    }
    // ---------- lifecycle ----------
    async start(info, mods, opts = {}) {
      // info: {bm (parsed beatmap), audioUrl, videoUrl, videoOffset, bgUrl, storyboard, mapKey, setMeta}
      this.info = info; this.mods = mods.slice(); this.opts = opts; this.settings = W.Storage.settings;
      this.bm = W.Parser.parse(W.Parser.serialize(info.bm), info.bm.fileName); // fresh copy
      B.process(this.bm, this.mods);
      const P = this.bm.processed; this.P = P; this.radius = P.radius; this.rate = B.modRate(this.mods);
      this.auto = this.mods.includes('AT'); this.relax = this.mods.includes('RX'); this.hidden = this.mods.includes('HD'); this.flashlight = this.mods.includes('FL');
      this.stats = B.stats(this.bm); this.diffMult = B.difficultyMultiplier(this.bm, this.stats); this.modMult = B.modMultiplier(this.mods);
      this.stars = B.starRating(this.bm, this.mods);
      this.objs = this.bm.hitObjects; for (const o of this.objs) { o._rt = { state: 'idle', nestedIdx: 0, nestedHits: 0, tracking: false, headHit: false, rotations: 0, lastAngle: null, bonus: 0, spinSound: 0, fadeFrom: 0 }; }
      this.score = 0; this.combo = 0; this.maxCombo = 0; this.counts = { n300: 0, n100: 0, n50: 0, miss: 0 }; this.hp = 1; this.hpGraph = []; this.hitErrors = []; this.effects = []; this.lastComboBreak = 0;
      this.nextIdx = 0; this.state = 'intro'; this.failTime = 0; this.finishedAt = 0; this.pauseCount = 0; this.startedAt = Date.now();
      this.keyCounts = { K1: 0, K2: 0, M1: 0, M2: 0 }; this.heldKeys.clear();
      this.hudCombo = { scale: 1, t: 0 }; this.hudScore = this.score; this.hudAcc = 1;
      this.kiaiFlash = 0; this.breakIdx = 0; this.sectionShown = -1;
      // audio
      A.ctx(); this.music = await A.loadMusic(info.audioUrl).catch(() => null);
      if (this.music) { this.music.playbackRate = this.rate; try { this.music.preservesPitch = this.mods.includes('NC') ? false : true; } catch (e) { } if (this.mods.includes('DT') || this.mods.includes('HT')) this.music.preservesPitch = false; }
      this.clock = new A.Clock(this.music, this.rate);
      const first = this.objs[0]; const leadIn = this.bm.general.AudioLeadIn || 0;
      let startTime = Math.min(-leadIn, first ? first.time - P.preempt - 1800 : -1000, 0);
      this.startTime = startTime;
      // countdown: 3, 2, 1, GO on the four beats before the first note (beats kept between 300 and 600 ms)
      this.countStep = 0; this.countAt = -1;
      if (first && this.settings.countdown && !opts.fromEditor) { let b = first.timing && first.timing.beatLength > 0 ? first.timing.beatLength : 500; while (b > 600) b /= 2; while (b <= 300) b *= 2; this.countStep = b; }
      this.skipTarget = first ? first.time - Math.max(P.preempt + 1000, this.countStep * 4 + 200) : 0;
      this.canSkip = first && (this.skipTarget - startTime > 2000);
      // video
      this.video = this.app.bgVideo; this.videoActive = false; this.videoShown = undefined; this.videoSeekAt = 0;
      if (info.videoUrl && this.settings.showVideo) { this.video.src = info.videoUrl; this.video.playbackRate = this.rate; this.video.muted = true; this.video.load(); this.videoActive = true; this.videoOffset = info.videoOffset || 0; }
      this.app.setBackground(info.bgUrl, this.settings.bgDim, true);
      this.storyboard = (info.storyboard && this.settings.showStoryboard) ? info.storyboard : null; if (this.storyboard) this.storyboard.reset();
      this.bindInput(); this.resize(); this.running = true;
      if (document.fonts && document.fonts.load) document.fonts.load('600 40px "Exo 2"').then(() => this.clearSprites(), () => { }); // numbers drawn before the font arrived
      this.lastFrame = performance.now(); const loop = this.loopId = (this.loopId || 0) + 1;
      this.clock.start(startTime); this.state = 'playing';
      if (!this.auto) { const r = this.canvas.getBoundingClientRect(); this.aim(W.Screen.x - r.left, W.Screen.y - r.top); W.Screen.grab(this.canvas); W.Screen.enter(); } // in this order: asking for full screen uses up the click
      requestAnimationFrame(() => this.frame(loop));
    }
    stop() { this.running = false; this.loopId = (this.loopId || 0) + 1; this.unbindInput(); if (this.clock) this.clock.pause(); A.stopMusic(); if (this.video) { this.video.pause(); this.video.removeAttribute('src'); this.video.load(); } this.app.hideVideo(); }
    bindInput() { window.addEventListener('keydown', this.bound.down); window.addEventListener('keyup', this.bound.up); window.addEventListener('mousemove', this.bound.move); this.canvas.addEventListener('mousedown', this.bound.mdown); window.addEventListener('mouseup', this.bound.up2 = this.bound.mup); this.canvas.addEventListener('contextmenu', this.bound.ctx); window.addEventListener('blur', this.bound.blur); window.addEventListener('resize', this.bound.resize = () => this.resize()); }
    unbindInput() { window.removeEventListener('keydown', this.bound.down); window.removeEventListener('keyup', this.bound.up); window.removeEventListener('mousemove', this.bound.move); this.canvas.removeEventListener('mousedown', this.bound.mdown); window.removeEventListener('mouseup', this.bound.mup); this.canvas.removeEventListener('contextmenu', this.bound.ctx); window.removeEventListener('blur', this.bound.blur); window.removeEventListener('resize', this.bound.resize); }
    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1); const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      this.canvas.width = w * dpr; this.canvas.height = h * dpr; this.dpr = dpr; this.w = w; this.h = h;
      this.clearSprites();
      // osu! pixel space: 640x480 fitted to the screen height
      this.scale = Math.min(h / 480, w / 640);
      // some maps place an object a little past the edge: shrink the play area just enough to keep it whole (20% at most)
      const e = this.extent(); this.scale = Math.max(this.scale * 0.8, Math.min(this.scale, w / 2 / e.x, h / 2 / e.y)); this.offX = (w - PLAYFIELD_W * this.scale) / 2; this.offY = (h - PLAYFIELD_H * this.scale) / 2 + 8 * this.scale;
    }
    // ---------- pre-rendered sprites ----------
    // Gradients, outlines, blurred shadows and thick slider strokes are expensive to paint, and they look the same
    // from one frame to the next. Each one is painted once on its own small canvas, then only copied.
    clearSprites() { this.sprites = new Map(); for (const b of this.bodies || []) if (b.o) b.o._rt.body = null; this.bodies = []; this.hudSprites = {}; this.kiaiGrad = null; }
    sprite(key, half, paint) {
      let s = this.sprites.get(key); if (s) return s;
      if (this.sprites.size > 240) this.sprites.clear();
      const px = Math.ceil(half * this.dpr), c = document.createElement('canvas'); c.width = c.height = px * 2;
      const x = c.getContext('2d'); x.setTransform(this.dpr, 0, 0, this.dpr, px, px); paint(x);
      s = { c, half: px / this.dpr }; this.sprites.set(key, s); return s;
    }
    // full slider body. Canvases are recycled, oldest first.
    sliderBody(o, paint) {
      const rt = o._rt; if (rt.body) return rt.body;
      const b = this.bodies.length < 24 ? { c: document.createElement('canvas') } : this.bodies.shift(); if (b.o) b.o._rt.body = null;
      const pad = this.radius * this.scale + 2; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of o.path.points) { const s = this.toScreen(p.x - o.stackOffset, p.y - o.stackOffset); if (s.x < x0) x0 = s.x; if (s.x > x1) x1 = s.x; if (s.y < y0) y0 = s.y; if (s.y > y1) y1 = s.y; }
      const d = this.dpr; x0 = Math.floor((x0 - pad) * d); y0 = Math.floor((y0 - pad) * d); x1 = Math.ceil((x1 + pad) * d); y1 = Math.ceil((y1 + pad) * d);
      b.o = o; b.x = x0 / d; b.y = y0 / d; b.w = (x1 - x0) / d; b.h = (y1 - y0) / d; b.c.width = x1 - x0; b.c.height = y1 - y0;
      const x = b.c.getContext('2d'); x.setTransform(d, 0, 0, d, -x0, -y0); paint(x); this.bodies.push(b); return (rt.body = b);
    }
    // a HUD label with a soft shadow, repainted only when its text changes. (x, y) is its top-left or top-right corner.
    hudText(slot, text, font, px, fill, shadow, blur, x, y, right) {
      const d = this.dpr, pad = Math.ceil(blur * 2) + 2; const s = this.hudSprites[slot] || (this.hudSprites[slot] = { c: document.createElement('canvas') });
      const key = text + '|' + font;
      if (s.key !== key) {
        s.key = key; const g = s.c.getContext('2d'); g.font = font; const need = Math.ceil(g.measureText(text).width) + pad * 2;
        if (!s.w || need > s.w) { s.w = Math.max(need, Math.ceil(px * 5) + pad * 2); s.c.width = Math.ceil(s.w * d); s.c.height = Math.ceil((px * 1.4 + pad * 2) * d); } // keep the canvas: resizing it every time is slow
        const w = s.w; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, s.c.width, s.c.height); g.setTransform(d, 0, 0, d, 0, 0); g.font = font; g.textBaseline = 'top'; g.textAlign = right ? 'right' : 'left'; g.fillStyle = fill; g.shadowColor = shadow; g.shadowBlur = blur * d; g.fillText(text, right ? w - pad : pad, pad);
      }
      this.ctx.drawImage(s.c, right ? x - s.w + pad : x - pad, y - pad, s.c.width / d, s.c.height / d);
    }
    // how far the objects reach from the centre of the play area, circle included
    extent() {
      if (this._ext && this._extOf === this.objs) return this._ext; let x = 1, y = 1; const R = this.radius || 0;
      for (const o of this.objs || []) { if (o.objType === 'spinner') continue; for (const p of o.objType === 'slider' ? o.path.points : [{ x: o.rx, y: o.ry }]) { x = Math.max(x, Math.abs(p.x - o.stackOffset - 256) + R); y = Math.max(y, Math.abs(p.y - o.stackOffset - 184) + R); } } // 184: the area sits 8 px low
      this._extOf = this.objs; return (this._ext = { x, y });
    }
    toScreen(x, y) { return { x: this.offX + x * this.scale, y: this.offY + y * this.scale }; }
    toField(sx, sy) { return { x: (sx - this.offX) / this.scale, y: (sy - this.offY) / this.scale }; }
    // ---------- input ----------
    keyName(e) { const k = e.key.toLowerCase(); if (k === (this.settings.keyLeft || 'z')) return 'K1'; if (k === (this.settings.keyRight || 'x')) return 'K2'; return null; }
    onKeyDown(e) {
      if (e.repeat) return;
      if (e.key === 'Escape') { e.preventDefault(); if (this.state === 'paused' && performance.now() - this.pausedAt < 300) return; /* the same Esc already freed the mouse and paused */ if (this.state === 'playing') this.pause(); else if (this.state === 'paused') this.resume(); return; }
      if (e.key === ' ' && this.state === 'playing' && this.canSkip) { e.preventDefault(); this.skip(); return; }
      if (e.key === '`' || (e.key === 'r' && e.ctrlKey)) { e.preventDefault(); this.app.retry(); return; }
      const k = this.keyName(e); if (!k) return; e.preventDefault();
      if (this.keyDown[k]) return; this.keyDown[k] = true; this.keyCounts[k]++; this.heldKeys.add(k); this.press();
    }
    onKeyUp(e) { const k = this.keyName(e); if (!k) return; this.keyDown[k] = false; this.heldKeys.delete(k); }
    onMouseDown(e) { if (this.state !== 'playing') return; const rr = this.canvas.getBoundingClientRect(); const lock = W.Screen.locked; if (this.clickAt(lock ? this.cursor.sx : e.clientX - rr.left, lock ? this.cursor.sy : e.clientY - rr.top)) return; if (!this.settings.mouseButtons) return; const k = e.button === 2 ? 'M2' : 'M1'; if (this.keyDown[k]) return; this.keyDown[k] = true; this.keyCounts[k]++; this.heldKeys.add(k); this.press(); }
    onMouseUp(e) { const k = e.button === 2 ? 'M2' : 'M1'; this.keyDown[k] = false; this.heldKeys.delete(k); }
    onMove(e) {
      if (this.auto) return; const r = this.canvas.getBoundingClientRect(); const M = W.Screen;
      if (M.locked) { if (this.state !== 'playing') return; M.x = U.clamp(M.x + e.movementX, r.left, r.right); M.y = U.clamp(M.y + e.movementY, r.top, r.bottom); } else { M.x = e.clientX; M.y = e.clientY; } // locked: only movements are reported
      this.aim(M.x - r.left, M.y - r.top);
    }
    aim(sx, sy) { const p = this.toField(sx, sy); this.cursor.x = p.x; this.cursor.y = p.y; this.cursor.sx = sx; this.cursor.sy = sy; }
    press() {
      if (this.state !== 'playing' || this.auto) return; const now = this.now;
      this.handlePress(now);
    }
    // ---------- game flow ----------
    pause() { if (this.state !== 'playing') return; this.state = 'paused'; this.pausedAt = performance.now(); this.clock.pause(); if (this.videoActive) this.video.pause(); this.pauseCount++; this.app.showPause(true); }
    resume() { if (this.state !== 'paused') return; this.app.showPause(false); this.state = 'playing'; this.clock.resume(); this.lastFrame = performance.now(); }
    skip() { if (!this.canSkip) return; const now = this.clock.now(); if (this.skipTarget > now) { this.clock.seek(this.skipTarget); this.canSkip = false; A.play('menuhit', 0.6); } }
    fail() {
      this.state = 'failed'; this.failTime = performance.now(); this.clock.running = false; A.play('failsound', 0.8);
      if (this.music) { const m = this.music; const startRate = m.playbackRate; const t0 = performance.now(); const step = () => { const t = (performance.now() - t0) / 1800; if (t >= 1 || this.state !== 'failed') { m.pause(); return; } m.playbackRate = Math.max(0.3, startRate * (1 - t)); m.volume = Math.max(0, Math.min(1, A.masterVolume * A.musicVolume * (1 - t))); requestAnimationFrame(step); }; try { m.preservesPitch = false; } catch (e) { } step(); }
      if (this.videoActive) this.video.pause();
      const bgl = document.getElementById('bg-layer'); if (bgl) bgl.classList.add('failing');
      setTimeout(() => { if (this.state === 'failed') this.app.showFail(); }, 1600);
    }
    finish() { this.state = 'finished'; this.running = false; this.unbindInput(); const res = this.buildResult(); setTimeout(() => this.app.showResults(res), 600); }
    buildResult() {
      const acc = B.accuracy(this.counts); const grade = B.grade(this.counts, this.mods);
      const pp = B.estimatePP(this.stars, acc, this.maxCombo, this.stats.maxCombo, this.counts.miss, this.stats.objects, this.mods, this.P.diff.OverallDifficulty);
      const errs = this.hitErrors.map(h => h.err); const mean = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : 0; const ur = errs.length ? Math.sqrt(errs.reduce((a, b) => a + (b - mean) ** 2, 0) / errs.length) * 10 : 0;
      return { id: U.uid(), score: Math.round(this.score), combo: this.maxCombo, maxCombo: this.stats.maxCombo, counts: Object.assign({}, this.counts), accuracy: acc, grade, pp, mods: this.mods.slice(), date: Date.now(), player: this.settings.username, hpGraph: this.hpGraph, hitErrors: this.hitErrors.slice(-400), ur, mapKey: this.info.mapKey, title: `${this.bm.metadata.Artist} - ${this.bm.metadata.Title} [${this.bm.metadata.Version}]`, stars: this.stars.total, failed: false, fullCombo: this.counts.miss === 0 && this.maxCombo === this.stats.maxCombo };
    }
    // ---------- scoring ----------
    addScore(v, useCombo = true) { this.score += useCombo ? v + v * (Math.max(0, this.combo - 1) * this.diffMult * this.modMult) / 25 : v * this.modMult; }
    incCombo() { this.combo++; if (this.combo > this.maxCombo) this.maxCombo = this.combo; this.hudCombo.t = performance.now(); }
    breakCombo(playSound = true) { if (this.combo >= 20 && playSound) A.play('combobreak', 0.7); this.combo = 0; if (this.mods.includes('SD') && this.state === 'playing') this.fail(); }
    judge(type, o, x, y, playSound = true) {
      // type: 300 | 100 | 50 | 0 (miss)
      const HP = this.P.diff.HPDrainRate;
      if (type === 300) { this.counts.n300++; this.addScore(300); this.incCombo(); this.hp = Math.min(1, this.hp + 0.045 - HP * 0.002); }
      else if (type === 100) { this.counts.n100++; this.addScore(100); this.incCombo(); this.hp = Math.min(1, this.hp + 0.02); }
      else if (type === 50) { this.counts.n50++; this.addScore(50); this.incCombo(); this.hp = Math.min(1, this.hp + 0.006); }
      else { this.counts.miss++; this.breakCombo(playSound); this.hp -= 0.03 + HP * 0.012; if (this.mods.includes('PF')) this.fail(); }
      if (this.settings.showJudgements || type === 0) this.effects.push({ kind: 'judge', type, x, y, start: this.now, dur: type === 0 ? 700 : 600 });
      if (this.hp <= 0 && !this.mods.includes('NF') && !this.auto && !this.relax && this.state === 'playing') { this.hp = 0; this.fail(); }
    }
    judgeDelta(delta) { const w = this.P.windows; const d = Math.abs(delta); return d <= w.w300 ? 300 : d <= w.w100 ? 100 : d <= w.w50 ? 50 : 0; }
    handlePress(now) {
      // note-lock: only the earliest un-judged clickable object can be hit
      for (let i = this.nextIdx; i < this.objs.length; i++) {
        const o = this.objs[i]; const rt = o._rt;
        if (o.objType === 'spinner') continue;
        if (rt.state !== 'idle') continue;
        if (o.time - now > this.P.windows.miss) return; // nothing hittable yet
        const dx = this.cursor.x - o.sx, dy = this.cursor.y - o.sy; const r = this.radius;
        if (dx * dx + dy * dy > r * r) return; // clicked elsewhere: ignore (stable behaviour)
        const delta = now - o.time; const res = this.judgeDelta(delta);
        if (res === 0) { if (delta < 0) { rt.shake = now; } return; } // too early: shake
        this.hitErrors.push({ time: now, err: delta });
        if (o.objType === 'circle') { rt.state = 'hit'; rt.hitTime = now; rt.result = res; this.judge(res, o, o.sx, o.sy); A.playHitsound(o, o.timing, -1, undefined, o.sx); }
        else { // slider head
          rt.headHit = true; rt.nestedHits++; rt.nestedIdx = 1; rt.headTime = now; rt.tracking = true; rt.state = 'active'; this.addScore(30); this.incCombo(); this.hp = Math.min(1, this.hp + 0.01);
          A.playHitsound(o, o.timing, 0, undefined, o.sx); this.effects.push({ kind: 'light', x: o.sx, y: o.sy, start: now, colour: o.colour });
        }
        this.effects.push({ kind: 'light', x: o.sx, y: o.sy, start: now, colour: o.colour });
        return;
      }
    }
    // ---------- update ----------
    update(now, dt) {
      const P = this.P, W50 = P.windows.w50;
      // breaks
      const inBreak = this.bm.events.breaks.some(b => now >= b.start && now <= b.end);
      const first = this.objs[0], last = this.objs[this.objs.length - 1];
      const drainActive = first && now > first.time && now < B.endTime(last) && !inBreak && this.state === 'playing';
      if (drainActive && !this.auto && !this.relax && !this.mods.includes('NF')) { this.hp -= (0.00003 + P.diff.HPDrainRate * 0.00002) * dt * this.rate; if (this.hp <= 0) { this.hp = 0; this.fail(); return; } }
      if (this.auto || this.relax || this.mods.includes('NF')) this.hp = Math.max(0, this.hp);
      if (!this.hpGraph.length || now - this.hpGraph[this.hpGraph.length - 1].t > 500) this.hpGraph.push({ t: now, hp: Math.max(0, this.hp) });
      // section pass/fail at break end
      this.bm.events.breaks.forEach((b, i) => { if (now >= b.end - 1500 && now < b.end && this.sectionShown !== i && b.end - b.start > 3000) { this.sectionShown = i; const pass = this.hp >= 0.5; A.play(pass ? 'sectionpass' : 'sectionfail', 0.6); this.effects.push({ kind: 'section', pass, start: now, dur: 1400 }); } });
      // autoplay cursor
      if (this.auto) this.autoUpdate(now);
      // objects
      const held = this.heldKeys.size > 0 || this.auto || this.relax;
      for (let i = this.nextIdx; i < this.objs.length; i++) {
        const o = this.objs[i], rt = o._rt;
        if (o.time - now > P.preempt + 200) break;
        if (o.objType === 'circle') {
          if (rt.state === 'idle') {
            if (this.relax && now >= o.time && U.dist(this.cursor.x, this.cursor.y, o.sx, o.sy) <= this.radius) { rt.state = 'hit'; rt.hitTime = now; rt.result = 300; this.judge(300, o, o.sx, o.sy); A.playHitsound(o, o.timing, -1, undefined, o.sx); }
            else if (now - o.time > W50) { rt.state = 'miss'; rt.hitTime = now; rt.result = 0; this.judge(0, o, o.sx, o.sy); }
          }
        } else if (o.objType === 'slider') {
          if (rt.state === 'idle') {
            if (this.relax && now >= o.time && U.dist(this.cursor.x, this.cursor.y, o.sx, o.sy) <= this.radius) { rt.headHit = true; rt.nestedHits++; rt.nestedIdx = 1; rt.state = 'active'; rt.tracking = true; this.addScore(30); this.incCombo(); A.playHitsound(o, o.timing, 0, undefined, o.sx); }
            else if (now - o.time > W50) { rt.state = 'active'; rt.nestedIdx = 1; this.breakCombo(); this.effects.push({ kind: 'judge', type: 0, x: o.sx, y: o.sy, start: now, dur: 600, small: true }); this.hp -= 0.02; }
          }
          if (rt.state === 'active') {
            // ball position & tracking
            const pos = this.sliderPos(o, now); rt.ballX = pos.x; rt.ballY = pos.y;
            const followR = (rt.tracking ? 2.4 : 1) * this.radius; const d = U.dist(this.cursor.x, this.cursor.y, pos.x, pos.y);
            const tracking = held && d <= followR && now >= o.time;
            if (rt.tracking && !tracking) rt.trackLost = now; if (!rt.tracking && tracking) rt.trackGain = now;
            rt.tracking = tracking;
            // nested judgements
            while (rt.nestedIdx < o.nested.length && now >= o.nested[rt.nestedIdx].time) {
              const n = o.nested[rt.nestedIdx]; rt.nestedIdx++;
              if (rt.tracking) {
                rt.nestedHits++;
                if (n.type === 'tick') { this.addScore(10); this.incCombo(); this.hp = Math.min(1, this.hp + 0.01); A.playTick(o.timing, n.x); this.effects.push({ kind: 'tick', x: n.x - o.stackOffset, y: n.y - o.stackOffset, start: now }); }
                else { this.addScore(30); this.incCombo(); this.hp = Math.min(1, this.hp + 0.01); A.playHitsound(o, o.timing, n.type === 'end' ? o.repeats : n.span, undefined, n.x); }
              } else { if (n.type !== 'end') this.breakCombo(); this.hp -= 0.02; }
            }
            if (now >= o.endTime) {
              rt.state = 'done'; rt.hitTime = now; const total = o.nested.length, hits = rt.nestedHits;
              const res = hits === total ? 300 : hits >= total / 2 ? 100 : hits > 0 ? 50 : 0;
              rt.result = res; this.judge(res, o, o.finalX - o.stackOffset, o.finalY - o.stackOffset, res === 0 && hits === 0);
              if (res > 0) this.effects.push({ kind: 'light', x: o.finalX - o.stackOffset, y: o.finalY - o.stackOffset, start: now, colour: o.colour });
            }
          }
        } else if (o.objType === 'spinner') {
          if (rt.state === 'idle' && now >= o.time) { rt.state = 'active'; rt.required = Math.max(1, B.spinsPerSecond(P.diff.OverallDifficulty) * o.duration / 1000 * 0.8 / this.rate * this.rate); rt.rotations = 0; rt.lastAngle = null; rt.rpm = 0; rt.angle = 0; rt.lastRotationScored = 0; }
          if (rt.state === 'active') {
            if (now <= o.endTime) {
              const ang = Math.atan2(this.cursor.y - 192, this.cursor.x - 256);
              if (held && rt.lastAngle !== null) { let da = ang - rt.lastAngle; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; const maxDa = 0.05 * dt; da = U.clamp(da, -maxDa, maxDa); rt.angle += da; rt.rotations += Math.abs(da) / (2 * Math.PI); rt.rpm = rt.rpm * 0.9 + Math.abs(da) / (2 * Math.PI) / (dt / 60000) * 0.1; }
              else rt.rpm *= 0.9;
              rt.lastAngle = ang;
              const whole = Math.floor(rt.rotations);
              while (rt.lastRotationScored < whole) { rt.lastRotationScored++; if (rt.lastRotationScored <= rt.required) { this.addScore(100, false); this.hp = Math.min(1, this.hp + 0.01); if (rt.lastRotationScored % 2 === 0) A.play('spinnerspin', 0.5, 1 + rt.lastRotationScored / rt.required * 0.5); } else { rt.bonus += 1000; this.addScore(1000, false); A.play('spinnerbonus', 0.7); } }
            } else {
              rt.state = 'done'; rt.hitTime = now; const ratio = rt.rotations / rt.required; const res = ratio >= 1 ? 300 : ratio >= 0.9 ? 100 : ratio >= 0.75 ? 50 : 0; rt.result = res;
              this.judge(res, o, 256, 192); if (res > 0) A.playHitsound(o, o.timing, -1, undefined, 256);
            }
          }
        }
      }
      while (this.nextIdx < this.objs.length && DONE.has(this.objs[this.nextIdx]._rt.state)) this.nextIdx++;
      // finish
      if (last && now > B.endTime(last) + 1200 && this.state === 'playing') { this.finish(); }
      if (this.music && this.music.ended && this.state === 'playing' && this.nextIdx >= this.objs.length) this.finish();
      // effects cleanup
      this.effects = this.effects.filter(e => now - e.start < (e.dur || 500) && now >= e.start - 5);
    }
    sliderPos(o, now) {
      const t = U.clamp((now - o.time) / o.spanDuration, 0, o.repeats); const span = Math.min(o.repeats - 1, Math.floor(t)); let prog = t - span; if (span % 2 === 1) prog = 1 - prog;
      if (t >= o.repeats) prog = o.repeats % 2 === 1 ? 1 : 0;
      const p = G.pathAt(o.path, prog * o.length); return { x: p.x - o.stackOffset, y: p.y - o.stackOffset };
    }
    autoUpdate(now) {
      // move the cursor towards the next relevant object; press at the right time
      let target = null, hold = false;
      for (let i = this.nextIdx; i < this.objs.length; i++) {
        const o = this.objs[i]; const rt = o._rt;
        if (o.objType === 'slider' && rt.state === 'active') { const p = this.sliderPos(o, now); target = p; hold = true; break; }
        if (o.objType === 'spinner' && rt.state === 'active') { const ang = now / 1000 * Math.PI * 2 * 4.5; target = { x: 256 + Math.cos(ang) * 60, y: 192 + Math.sin(ang) * 60 }; hold = true; break; }
        if (rt.state === 'idle') { target = { x: o.sx, y: o.sy }; if (o.objType !== 'spinner' && now >= o.time) { this.cursor.x = o.sx; this.cursor.y = o.sy; this.heldKeys.add('K1'); this.keyDown.K1 = true; this.keyCounts.K1++; this.handlePress(now); } break; }
      }
      if (target) { const prev = this.autoPrev || target; const k = hold ? 1 : Math.min(1, 0.35); this.cursor.x += (target.x - this.cursor.x) * (hold ? 1 : k); this.cursor.y += (target.y - this.cursor.y) * (hold ? 1 : k); this.autoPrev = target; }
      if (!hold && this.heldKeys.has('K1')) { let nextIdleCircle = null; for (let i = this.nextIdx; i < this.objs.length; i++) if (this.objs[i]._rt.state === 'idle') { nextIdleCircle = this.objs[i]; break; } /* no copy of the whole map every frame */ if (!nextIdleCircle || now < nextIdleCircle.time - 30) { this.heldKeys.delete('K1'); this.keyDown.K1 = false; } }
      const s = this.toScreen(this.cursor.x, this.cursor.y); this.cursor.sx = s.x; this.cursor.sy = s.y;
    }
    // ---------- frame ----------
    frame(loop) {
      if (!this.running || loop !== this.loopId) return; // a retry started a new loop: this one ends (two loops = double work every frame)
      const pnow = performance.now(); let dt = pnow - this.lastFrame; this.lastFrame = pnow; if (dt > 100) dt = 100;
      if (this.state === 'playing') { this.now = this.clock.now() + (this.settings.offset || 0); this.update(this.now, dt); }
      else if (this.state === 'failed') { /* frozen time */ }
      this.syncVideo();
      if (this.storyboard) this.storyboard.render(this.now, this.state === 'failed' ? 'fail' : 'pass');
      this.render(this.now, pnow);
      requestAnimationFrame(() => this.frame(loop));
    }
    syncVideo() {
      if (!this.videoActive) return; const v = this.video; const t = this.now - this.videoOffset;
      const show = t >= 0; if (show !== this.videoShown) { this.videoShown = show; this.app.showVideo(show); }
      if (!show) { if (!v.paused) v.pause(); return; }
      // Seeking a video is slow (it decodes again from the previous key frame) and froze the game when it happened
      // every few frames. Now it only seeks for big gaps; small drift is fixed by playing a little faster or slower.
      if (this.state === 'playing') {
        if (v.seeking || v.readyState < 2) return;
        if (v.paused) { v.currentTime = t / 1000; v.play().catch(() => { }); return; }
        const drift = v.currentTime * 1000 - t; const pn = performance.now();
        if (Math.abs(drift) > 400 && pn - (this.videoSeekAt || 0) > 1500) { this.videoSeekAt = pn; v.currentTime = t / 1000; v.playbackRate = this.rate; }
        else { const want = Math.abs(drift) > 40 ? this.rate * (1 - U.clamp(drift / 2000, -0.1, 0.1)) : this.rate; if (Math.abs(v.playbackRate - want) > 0.005) v.playbackRate = want; }
      }
      else if (!v.paused) v.pause();
    }
    // ---------- rendering ----------
    render(now, pnow) {
      const ctx = this.ctx; const dpr = this.dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, this.w, this.h);
      const P = this.P; const r = this.radius * this.scale;
      // kiai glow
      const kiai = this.objs.length && this.nextIdx < this.objs.length ? this.objs[Math.min(this.nextIdx, this.objs.length - 1)].timing.kiai && now > this.objs[0].time : false;
      if (kiai) { let g = this.kiaiGrad; if (!g) { g = this.kiaiGrad = ctx.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.2, this.w / 2, this.h / 2, this.h * 0.75); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,120,190,0.08)'); } ctx.fillStyle = g; ctx.fillRect(0, 0, this.w, this.h); }
      // flashlight mask later
      // visible objects (draw later objects first)
      const visible = [];
      for (let i = Math.max(0, this.nextIdx - 12); i < this.objs.length; i++) { const o = this.objs[i]; if (o.time - now > P.preempt + 50) break; const rt = o._rt; const endT = o.objType === 'circle' ? o.time : o.endTime; if (DONE.has(rt.state) && now - rt.hitTime > 400) continue; if (now > endT + 800) continue; visible.push(o); }
      const fk = this.state === 'failed' ? U.clamp((pnow - this.failTime) / 1500, 0, 1) : 0; const fe = fk * fk; // ease-in: slow at first, then faster
      const hsh = (n) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
      for (let i = visible.length - 1; i >= 0; i--) {
        const o = visible[i];
        if (fk > 0) { const c = this.toScreen(o.sx, o.sy); const k = hsh(o.time); const dy = fe * this.h * (1.05 + k * 0.35), rot = fe * (k < 0.5 ? -1 : 1) * (0.35 + k * 0.5); ctx.save(); ctx.translate(c.x, c.y + dy); ctx.rotate(rot); ctx.translate(-c.x, -c.y); }
        if (o.objType === 'circle') this.drawCircle(o, now); else if (o.objType === 'slider') this.drawSlider(o, now); else this.drawSpinner(o, now);
        if (fk > 0) ctx.restore();
      }
      // follow points between consecutive objects of the same combo
      if (!fk) this.drawFollowPoints(now);
      // effects
      if (!fk) for (const e of this.effects) this.drawEffect(e, now);
      if (this.flashlight) this.drawFlashlight();
      if (fk < 0.6) { ctx.save(); ctx.globalAlpha = 1 - fk / 0.6; this.drawHUD(now, pnow); ctx.restore(); ctx.globalAlpha = 1; }
      this.drawCursor(pnow);
      if (fk > 0) { const g = ctx.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.15, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.75); g.addColorStop(0, `rgba(255,40,80,${0.05 * fk})`); g.addColorStop(1, `rgba(200,10,50,${0.5 * fk})`); ctx.fillStyle = g; ctx.fillRect(0, 0, this.w, this.h); }
    }
    objAlpha(o, now) {
      const P = this.P; const rt = o._rt; const appear = o.time - P.preempt;
      if (this.hidden) { const fadeInEnd = appear + P.preempt * 0.4; const fadeOutEnd = fadeInEnd + P.preempt * 0.3; if (now < fadeInEnd) return U.clamp((now - appear) / (P.preempt * 0.4), 0, 1); if (o.objType === 'circle') return U.clamp(1 - (now - fadeInEnd) / (P.preempt * 0.3), 0, 1); return U.clamp(1 - (now - fadeInEnd) / (P.preempt * 0.3), 0, 1); }
      return U.clamp((now - appear) / P.fadeIn, 0, 1);
    }
    drawApproach(o, now, x, y, colour) {
      const P = this.P; if (this.hidden || now > o.time) return; const prog = U.clamp((now - (o.time - P.preempt)) / P.preempt, 0, 1); const scale = 4 - 3 * prog; const r = this.radius * this.scale * scale;
      const ctx = this.ctx; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.lineWidth = Math.max(2, r * 0.09); ctx.strokeStyle = U.rgb(colour, this.objAlpha(o, now)); ctx.stroke();
    }
    drawHitCircle(x, y, colour, alpha, number, scaleMul = 1, shadow = true) {
      if (alpha <= 0) return; const ctx = this.ctx, d = this.dpr; const r = this.radius * this.scale; if (number === undefined) number = null;
      const s = this.sprite(`${colour[0]},${colour[1]},${colour[2]}|${number}|${shadow ? 1 : 0}`, r * 1.08 + 1, (g) => this.paintHitCircle(g, r, colour, number, shadow));
      const h = s.half * scaleMul; if (scaleMul === 1) { x = Math.round(x * d) / d; y = Math.round(y * d) / d; } // whole pixels keep it sharp
      ctx.globalAlpha = alpha; ctx.drawImage(s.c, x - h, y - h, h * 2, h * 2); ctx.globalAlpha = 1;
    }
    paintHitCircle(ctx, r, colour, number, shadow) {
      const x = 0, y = 0;
      if (shadow) { ctx.beginPath(); ctx.arc(x, y + r * 0.04, r * 1.02, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill(); }
      // body gradient
      const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r); g.addColorStop(0, U.rgb(U.lighten(colour, 0.35))); g.addColorStop(1, U.rgb(U.darken(colour, 0.85)));
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      // overlay ring (white border)
      ctx.lineWidth = r * 0.14; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(x, y, r - ctx.lineWidth / 2, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = r * 0.04; ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.beginPath(); ctx.arc(x, y, r * 0.86, 0, Math.PI * 2); ctx.stroke();
      if (number !== undefined && number !== null) { ctx.font = `600 ${r * 0.95}px "Exo 2", "Segoe UI", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = r * 0.08; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.strokeText(number, x, y + r * 0.04); ctx.fillStyle = '#fff'; ctx.fillText(number, x, y + r * 0.04); }
    }
    drawCircle(o, now) {
      const rt = o._rt; const s = this.toScreen(o.sx, o.sy); let x = s.x, y = s.y;
      if (rt.shake && now - rt.shake < 120) x += Math.sin((now - rt.shake) / 12) * 4 * this.scale;
      if (rt.state === 'idle') { const a = this.objAlpha(o, now); this.drawHitCircle(x, y, o.colour, a, o.comboNumber); this.drawApproach(o, now, x, y, o.colour); }
      else if (rt.state === 'hit') { const t = U.clamp((now - rt.hitTime) / 240, 0, 1); if (this.settings.hitLighting) this.drawHitCircle(x, y, o.colour, (1 - t) * 0.9, null, 1 + 0.4 * U.ease.outQuad(t), false); }
      else if (rt.state === 'miss') { const t = U.clamp((now - rt.hitTime) / 400, 0, 1); this.drawHitCircle(x, y + t * 20 * this.scale, o.colour, (1 - t) * 0.6, o.comboNumber, 1, false); }
    }
    drawSlider(o, now) {
      const rt = o._rt, P = this.P, ctx = this.ctx; const r = this.radius * this.scale; const alpha = rt.state === 'done' ? U.clamp(1 - (now - rt.hitTime) / 240, 0, 1) : this.objAlpha(o, now);
      if (alpha <= 0) return;
      const off = o.stackOffset; const pts = o.path.points; const tr = (p) => this.toScreen(p.x - off, p.y - off);
      // snaking in
      let drawPts = pts; let snakeEndDist = o.length;
      if (this.settings.snakingSliders && now < o.time) { const prog = U.clamp((now - (o.time - P.preempt)) / (P.preempt * 0.6), 0, 1); snakeEndDist = o.length * prog; let k = 1; while (k < o.path.cum.length && o.path.cum[k] <= snakeEndDist) k++; drawPts = pts.slice(0, k); drawPts.push(G.pathAt(o.path, snakeEndDist)); }
      // body (osu! style: white border, dark translucent inner with colour tint)
      ctx.save(); ctx.globalAlpha = alpha * (this.hidden && now > o.time ? U.clamp(1 - (now - o.time) / (o.duration), 0, 1) : 1);
      const paint = (ctx) => {
      const path2d = new Path2D(); const f0 = tr(drawPts[0]); path2d.moveTo(f0.x, f0.y); for (let i = 1; i < drawPts.length; i++) { const p = tr(drawPts[i]); path2d.lineTo(p.x, p.y); }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = r * 2; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke(path2d);
      ctx.lineWidth = r * 2 * 0.86; ctx.strokeStyle = U.rgb(U.darken(o.colour, 0.28), 0.95); ctx.stroke(path2d);
      ctx.lineWidth = r * 2 * 0.5; ctx.strokeStyle = U.rgb(U.darken(o.colour, 0.45), 0.6); ctx.stroke(path2d);
      };
      if (snakeEndDist >= o.length - 0.5) { const b = this.sliderBody(o, paint); ctx.drawImage(b.c, b.x, b.y, b.w, b.h); } else paint(ctx); // still growing: painted live
      ctx.restore();
      // ticks
      ctx.save(); ctx.globalAlpha = alpha;
      const curSpan = rt.state === 'active' ? Math.min(o.repeats - 1, Math.floor((now - o.time) / o.spanDuration)) : 0;
      for (const n of o.nested) { if (n.type !== 'tick' || n.span !== curSpan || n.time < now) continue; if (n.type === 'tick' && !rt.state.match(/idle|active/)) continue; const d = o.path.cum ? null : null; const p = tr(n); ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.12, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill(); }
      // reverse arrows
      const drawArrow = (p, dirFrom) => { const ang = Math.atan2(p.y - dirFrom.y, p.x - dirFrom.x); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang + Math.PI); const pulse = 1 + 0.08 * Math.sin(now / 90); ctx.scale(pulse, pulse); ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = r * 0.06; ctx.beginPath(); ctx.moveTo(-r * 0.42, -r * 0.42); ctx.lineTo(r * 0.3, 0); ctx.lineTo(-r * 0.42, r * 0.42); ctx.lineTo(-r * 0.2, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); };
      const endP = tr({ x: o.endX, y: o.endY }), startP = tr(pts[0]);
      const remaining = o.repeats - 1 - curSpan;
      if (rt.state !== 'done' && remaining > 0 && snakeEndDist >= o.length - 0.5) {
        const p2 = pts[pts.length - 2] || pts[0], p1 = pts[1] || pts[0];
        if (curSpan % 2 === 0) { drawArrow(endP, tr(p2)); if (remaining > 1) drawArrow(startP, tr(p1)); }
        else { drawArrow(startP, tr(p1)); if (remaining > 1) drawArrow(endP, tr(p2)); }
      }
      // end circle (plain)
      if (rt.state !== 'done') { const ep = o.repeats % 2 === 1 ? endP : startP; if (snakeEndDist >= o.length - 0.5 || true) { const tailP = snakeEndDist >= o.length - 0.5 ? endP : tr(G.pathAt(o.path, snakeEndDist)); this.drawHitCircle(tailP.x, tailP.y, o.colour, alpha * 0.9, null, 1, false); } }
      ctx.restore();
      // head
      const head = tr(pts[0]);
      if (rt.state === 'idle') { this.drawHitCircle(head.x, head.y, o.colour, alpha, o.comboNumber); this.drawApproach(o, now, head.x, head.y, o.colour); }
      else if (rt.headHit && now - (rt.headTime || o.time) < 240) { const t = U.clamp((now - (rt.headTime || o.time)) / 240, 0, 1); if (this.settings.hitLighting) this.drawHitCircle(head.x, head.y, o.colour, (1 - t) * 0.8, null, 1 + 0.4 * t, false); }
      else if (!rt.headHit && rt.state === 'active' && now - o.time < 300) { const t = U.clamp((now - o.time) / 300, 0, 1); this.drawHitCircle(head.x, head.y, o.colour, (1 - t) * 0.5, o.comboNumber, 1, false); }
      // ball & follow circle
      if (rt.state === 'active' && now >= o.time) {
        const bp = this.toScreen(rt.ballX ?? o.sx, rt.ballY ?? o.sy);
        ctx.save();
        if (rt.tracking || (rt.trackLost && now - rt.trackLost < 150)) { const fr = rt.tracking ? 2.4 : 2.4 - (now - rt.trackLost) / 150 * 1.2; ctx.beginPath(); ctx.arc(bp.x, bp.y, r * fr, 0, Math.PI * 2); ctx.lineWidth = r * 0.12; ctx.strokeStyle = `rgba(255,255,255,${rt.tracking ? 0.8 : 0.4})`; ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill(); }
        const g = ctx.createRadialGradient(bp.x - r * 0.3, bp.y - r * 0.3, r * 0.1, bp.x, bp.y, r); g.addColorStop(0, U.rgb(U.lighten(o.colour, 0.5))); g.addColorStop(1, U.rgb(o.colour));
        ctx.beginPath(); ctx.arc(bp.x, bp.y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = r * 0.12; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.restore();
      }
    }
    drawSpinner(o, now) {
      const rt = o._rt, ctx = this.ctx; const c = this.toScreen(256, 192); const R = 180 * this.scale;
      const alpha = rt.state === 'done' ? U.clamp(1 - (now - rt.hitTime) / 300, 0, 1) : U.clamp((now - (o.time - 400)) / 400, 0, 1); if (alpha <= 0) return;
      ctx.save(); ctx.globalAlpha = alpha;
      // background darkening
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, this.w, this.h);
      // approach ring
      const prog = U.clamp((now - o.time) / o.duration, 0, 1); const ar = R * 1.15 * (1 - prog) + R * 0.1;
      ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(ar, R * 0.1), 0, Math.PI * 2); ctx.lineWidth = 4 * this.scale; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
      // disc
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(rt.angle || 0);
      const g = ctx.createRadialGradient(0, 0, R * 0.1, 0, 0, R); g.addColorStop(0, 'rgba(60,60,80,0.9)'); g.addColorStop(1, 'rgba(20,20,30,0.95)');
      ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 6 * this.scale; ctx.strokeStyle = U.rgb(o.colour || [255, 102, 170]); ctx.stroke();
      for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(0, -R * 0.2); ctx.lineTo(R * 0.09, -R * 0.9); ctx.lineTo(-R * 0.09, -R * 0.9); ctx.closePath(); ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(255,102,170,0.35)'; ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, 0, R * 0.16, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.restore();
      // meter
      const ratio = rt.required ? U.clamp(rt.rotations / rt.required, 0, 1) : 0; const mx = this.toScreen(0, 0).x - 40 * this.scale, my = c.y + R * 1.05, mh = R * 2.1; const bars = 10;
      for (let i = 0; i < bars; i++) { const lit = ratio * bars > i; ctx.fillStyle = lit ? (i === bars - 1 ? '#ff66aa' : '#fff') : 'rgba(255,255,255,0.15)'; ctx.fillRect(mx, my - (i + 1) * (mh / bars) + 3, 26 * this.scale, mh / bars - 6); }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = `700 ${22 * this.scale}px "Exo 2", sans-serif`;
      if (rt.state === 'active' && ratio >= 1) { ctx.fillStyle = '#ff66aa'; ctx.fillText('CLEAR!', c.x, c.y - R * 1.28); }
      else if (rt.state !== 'done') { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `800 ${34 * this.scale}px "Exo 2", sans-serif`; ctx.fillText('SPIN!', c.x, c.y + R * 1.28); }
      ctx.font = `600 ${16 * this.scale}px "Exo 2", sans-serif`; ctx.fillStyle = '#fff'; ctx.fillText(`${Math.round(rt.rpm || 0)} RPM`, c.x, c.y + R * 1.12 + 26 * this.scale);
      if (rt.bonus) { ctx.font = `800 ${40 * this.scale}px "Exo 2", sans-serif`; ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillText(String(rt.bonus), c.x, c.y + R * 0.55); }
      ctx.restore();
    }
    drawFollowPoints(now) {
      const ctx = this.ctx; const P = this.P;
      for (let i = Math.max(1, this.nextIdx - 2); i < this.objs.length; i++) {
        const a = this.objs[i - 1], b = this.objs[i]; if (b.time - now > P.preempt) break; if (b.newCombo || a.objType === 'spinner' || b.objType === 'spinner') continue; if (now > b.time) continue;
        const ax = a.objType === 'slider' ? a.finalX - a.stackOffset : a.sx, ay = a.objType === 'slider' ? a.finalY - a.stackOffset : a.sy; const bx = b.sx, by = b.sy;
        const d = U.dist(ax, ay, bx, by); if (d < this.radius * 2.6) continue;
        const startT = B.endTime(a), endT = b.time; const fadeStart = startT - P.preempt * 0.5;
        const s0 = this.toScreen(ax, ay), s1 = this.toScreen(bx, by); const n = Math.floor((d - this.radius * 2) / 32); const ux = (s1.x - s0.x) / d, uy = (s1.y - s0.y) / d;
        for (let k = 1; k <= n; k++) { const frac = (this.radius + k * ((d - this.radius * 2) / (n + 1))) / d; const t = fadeStart + (endT - P.preempt - fadeStart) * frac; const appear = t; const alpha = U.clamp((now - appear) / 200, 0, 1) * U.clamp((startT + (endT - startT) * frac + 100 - now) / 200, 0, 1); if (alpha <= 0) continue; const px = s0.x + (s1.x - s0.x) * frac, py = s0.y + (s1.y - s0.y) * frac; ctx.globalAlpha = alpha * 0.8; ctx.fillStyle = '#fff'; ctx.save(); ctx.translate(px, py); ctx.rotate(Math.atan2(uy, ux)); ctx.fillRect(-6 * this.scale, -1.5 * this.scale, 12 * this.scale, 3 * this.scale); ctx.restore(); }
        ctx.globalAlpha = 1;
      }
    }
    drawEffect(e, now) {
      const ctx = this.ctx; const t = U.clamp((now - e.start) / (e.dur || 500), 0, 1);
      if (e.kind === 'judge') {
        const s = this.toScreen(e.x, e.y); const labels = { 300: '300', 100: '100', 50: '50', 0: '✕' }; const cols = { 300: '#5ce1ff', 100: '#7bff5c', 50: '#ffb15c', 0: '#ff4a4a' };
        if (e.type === 300 && !this.settings.showJudgements) return;
        let scale = e.type === 0 ? 1 : 0.6 + 0.4 * U.ease.outBack(Math.min(1, t * 2.5)); const alpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4; let dy = e.type === 0 ? t * 30 * this.scale : 0;
        ctx.save(); ctx.globalAlpha = alpha; ctx.translate(s.x, s.y + dy); ctx.scale(scale, scale); ctx.font = `800 ${(e.small ? 16 : e.type === 300 ? 18 : 24) * this.scale}px "Exo 2", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.strokeText(labels[e.type], 0, 0); ctx.fillStyle = cols[e.type]; ctx.fillText(labels[e.type], 0, 0); ctx.restore();
      } else if (e.kind === 'light') { if (!this.settings.hitLighting) return; const s = this.toScreen(e.x, e.y); const r = this.radius * this.scale * (1 + t * 1.2); ctx.save(); ctx.globalAlpha = (1 - t) * 0.45; const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r); g.addColorStop(0, U.rgb(U.lighten(e.colour, 0.6), 0.9)); g.addColorStop(1, U.rgb(e.colour, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
      else if (e.kind === 'tick') { const s = this.toScreen(e.x, e.y); ctx.save(); ctx.globalAlpha = 1 - t; ctx.beginPath(); ctx.arc(s.x, s.y, this.radius * this.scale * 0.12 * (1 + t * 3), 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore(); }
      else if (e.kind === 'section') { ctx.save(); ctx.globalAlpha = t < 0.2 ? t / 0.2 : t > 0.8 ? (1 - t) / 0.2 : 1; ctx.font = `800 ${48 * this.scale}px "Exo 2", sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = e.pass ? '#8cff8c' : '#ff6b6b'; ctx.fillText(e.pass ? 'SECTION PASS' : 'SECTION FAIL', this.w / 2, this.h / 2 - 20); ctx.restore(); }
    }
    drawFlashlight() {
      const ctx = this.ctx; const r = (this.combo >= 200 ? 100 : this.combo >= 100 ? 130 : 160) * this.scale; const c = { x: this.cursor.sx, y: this.cursor.sy };
      ctx.save(); const g = ctx.createRadialGradient(c.x, c.y, r * 0.6, c.x, c.y, r); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); ctx.fillStyle = g; ctx.fillRect(0, 0, this.w, this.h); ctx.restore();
    }
    drawCursor(pnow) {
      const ctx = this.ctx; const c = this.cursor; const size = (this.settings.cursorSize || 1) * 20 * this.scale;
      const style = W.Cursor.style(this.settings); this.trail.push({ x: c.sx, y: c.sy, t: pnow }); W.Cursor.prune(this.trail, pnow, style);
      W.Cursor.trail(ctx, this.trail, pnow, style, this.settings.cursorColor, size);
      W.Cursor.draw(ctx, c.sx, c.sy, size, this.heldKeys.size > 0, this.settings.cursorColor);
    }
    drawHUD(now, pnow) {
      const ctx = this.ctx; const s = Math.min(this.w / 1280, this.h / 720) * 1.1; const font = (w, px) => `${w} ${px * s}px "Exo 2", "Segoe UI", sans-serif`;
      // ---- minimal HUD: thin progress line, small score and accuracy, combo next to the cursor, red edges when health is low ----
      this.hudScore += (this.score - this.hudScore) * 0.3; if (Math.abs(this.score - this.hudScore) < 1) this.hudScore = this.score;
      const acc = B.accuracy(this.counts); this.hudAcc += (acc - this.hudAcc) * 0.3;
      const first = this.objs[0], last = this.objs[this.objs.length - 1];
      let prog = 0; if (first && now >= first.time) prog = U.clamp((now - first.time) / Math.max(1, B.endTime(last) - first.time), 0, 1);
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, 0, this.w, 3 * s); ctx.fillStyle = '#ff66aa'; ctx.fillRect(0, 0, this.w * prog, 3 * s);
      this.hudText('score', String(Math.round(this.hudScore)).replace(/\B(?=(\d{3})+$)/g, ','), font(600, 26), 26 * s, 'rgba(255,255,255,0.88)', 'rgba(0,0,0,0.55)', 5 * s, this.w - 24 * s, 18 * s, true);
      this.hudText('acc', (this.hudAcc * 100).toFixed(2) + '%', font(500, 15), 15 * s, 'rgba(214,205,227,0.9)', 'rgba(0,0,0,0.55)', 5 * s, this.w - 24 * s, 50 * s, true);
      if (this.mods.length) { let mx = this.w - 24 * s; for (const m of this.mods.slice().reverse()) { this.drawModIcon(ctx, mx - 12 * s, 86 * s, m, 12 * s); mx -= 28 * s; } }
      if (this.combo > 0) {
        const comboT = U.clamp((pnow - this.hudCombo.t) / 220, 0, 1); const cScale = 1 + 0.3 * (1 - comboT);
        ctx.save(); ctx.translate(this.cursor.sx + 26 * s, this.cursor.sy + 26 * s); ctx.scale(cScale, cScale); this.hudText('combo', String(this.combo), font(800, 20), 20 * s, '#ffb3d6', 'rgba(0,0,0,0.7)', 6 * s, 0, 0, false); ctx.restore();
      }
      ctx.shadowBlur = 0;
      const low = U.clamp((0.5 - U.clamp(this.hp, 0, 1)) / 0.5, 0, 1);
      if (low > 0 && !this.auto) { const g = ctx.createRadialGradient(this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.35, this.w / 2, this.h / 2, Math.max(this.w, this.h) * 0.75); g.addColorStop(0, 'rgba(255,40,80,0)'); g.addColorStop(1, `rgba(255,40,80,${(0.55 * low).toFixed(3)})`); ctx.fillStyle = g; ctx.fillRect(0, 0, this.w, this.h); }
      // key overlay
      if (this.settings.keyOverlay) { const kx = this.w - 44 * s, ky0 = this.h / 2 - 90 * s; ['K1', 'K2', 'M1', 'M2'].forEach((k, i) => { const ky = ky0 + i * 46 * s; const down = this.keyDown[k]; ctx.fillStyle = down ? (k[0] === 'K' ? '#ff66aa' : '#b06cff') : 'rgba(0,0,0,0.5)'; this.roundRect(kx, ky, 36 * s, 38 * s, 6 * s); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = font(600, this.keyCounts[k] > 999 ? 11 : 14); ctx.fillText(this.keyCounts[k] ? String(this.keyCounts[k]) : k, kx + 18 * s, ky + 19 * s); }); }
      // hit error bar
      if (this.settings.hitErrorBar) {
        const w = this.P.windows; const bw = 2.2 * s, bx = this.w / 2, by = this.h - 26 * s; const pxPerMs = (160 * s) / w.w50;
        ctx.fillStyle = 'rgba(255,177,92,0.5)'; ctx.fillRect(bx - w.w50 * pxPerMs, by - 3 * s, w.w50 * 2 * pxPerMs, 6 * s);
        ctx.fillStyle = 'rgba(123,255,92,0.6)'; ctx.fillRect(bx - w.w100 * pxPerMs, by - 3 * s, w.w100 * 2 * pxPerMs, 6 * s);
        ctx.fillStyle = 'rgba(92,225,255,0.8)'; ctx.fillRect(bx - w.w300 * pxPerMs, by - 3 * s, w.w300 * 2 * pxPerMs, 6 * s);
        const recent = this.hitErrors.slice(-30); let sum = 0; for (const h of recent) { const age = now - h.time; const a = U.clamp(1 - age / 4000, 0, 1); sum += h.err; ctx.fillStyle = `rgba(255,255,255,${a * 0.9})`; ctx.fillRect(bx + h.err * pxPerMs - bw / 2, by - 10 * s, bw, 20 * s); }
        if (recent.length) { const avg = sum / recent.length; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(bx + avg * pxPerMs, by - 14 * s); ctx.lineTo(bx + avg * pxPerMs - 5 * s, by - 22 * s); ctx.lineTo(bx + avg * pxPerMs + 5 * s, by - 22 * s); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = '#fff'; ctx.fillRect(bx - 1, by - 12 * s, 2, 24 * s);
      }
      // skip button
      if (this.canSkip && this.state === 'playing' && now < this.skipTarget - 300) { const bw = 190 * s, bh = 54 * s, bx = this.w - bw - 24 * s, by = this.h - bh - 70 * s; const hov = this.cursor.sx >= bx && this.cursor.sx <= bx + bw && this.cursor.sy >= by && this.cursor.sy <= by + bh; ctx.fillStyle = hov ? 'rgba(255,102,170,0.9)' : 'rgba(0,0,0,0.55)'; this.roundRect(bx, by, bw, bh, 10 * s); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = font(700, 20); ctx.fillText('SKIP  ▶▶', bx + bw / 2, by + bh / 2); this.skipRect = { x: bx, y: by, w: bw, h: bh }; } else this.skipRect = null;
      // countdown / intro text
      if (this.countStep && first && now < first.time) {
        const passed = 4 - (first.time - now) / this.countStep, k = Math.floor(passed); // k: 0 = "3", 1 = "2", 2 = "1", 3 = "GO!"
        if (k >= 0 && k <= 3) {
          const t = passed - k; if (k !== this.countAt) { this.countAt = k; if (this.state === 'playing' && t * this.countStep < 150) A.play(k === 3 ? 'countgo' : 'count', 0.8); }
          const a = 1 - t; ctx.save(); ctx.globalAlpha *= a * a * 0.9; ctx.translate(this.w / 2, this.h / 2 - 60 * s); const z = 1 + 0.35 * (1 - U.ease.outQuad(Math.min(1, t * 2))); ctx.scale(z, z); // fades within its beat, so the first note stays readable
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = font(800, 96); ctx.fillStyle = k === 3 ? '#ff8cc6' : '#fff'; ctx.fillText(['3', '2', '1', 'GO!'][k], 0, 0); ctx.restore();
        }
      }
      // break overlay
      const brk = this.bm.events.breaks.find(b => now >= b.start && now <= b.end);
      if (brk && brk.end - brk.start > 2500) { const left = brk.end - now; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = font(600, 26); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillText(`break  ${U.fmtTime(left)}`, this.w / 2, this.h - 80 * s); const t = (now - brk.start) / (brk.end - brk.start); ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(this.w / 2 - 200 * s, this.h - 60 * s, 400 * s, 4 * s); ctx.fillStyle = '#fff'; ctx.fillRect(this.w / 2 - 200 * s, this.h - 60 * s, 400 * s * (1 - t), 4 * s); }
      if (this.settings.fpsCounter) { ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.font = font(500, 13); ctx.fillStyle = 'rgba(255,255,255,0.7)'; const fps = Math.round(1000 / Math.max(1, pnow - (this._lastP || pnow - 16))); this._lastP = pnow; ctx.fillText(`${fps} fps  ${U.fmtTime(now, true)}`, this.w - 12 * s, this.h - 8 * s); }
      ctx.shadowBlur = 0;
    }
    drawModIcon(ctx, cx, cy, mod, r) { const cols = { EZ: '#8cd97a', NF: '#4c9ee0', HT: '#4c9ee0', HR: '#ff4e6f', SD: '#ff4e6f', PF: '#ff4e6f', DT: '#b06cff', NC: '#b06cff', HD: '#ffc24c', FL: '#ffc24c', AT: '#55d5e0', RX: '#55d5e0' }; ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = cols[mod] || '#aaa'; ctx.fill(); ctx.lineWidth = r * 0.12; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = `800 ${r * 0.85}px "Exo 2", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(mod, cx, cy + r * 0.05); ctx.restore(); }
    roundRect(x, y, w, h, r) { const ctx = this.ctx; r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    clickAt(sx, sy) { if (this.skipRect && sx >= this.skipRect.x && sx <= this.skipRect.x + this.skipRect.w && sy >= this.skipRect.y && sy <= this.skipRect.y + this.skipRect.h) { this.skip(); return true; } return false; }
  }
  W.Game = Game;
})(window.WOSU);
