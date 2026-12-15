// WOSU! - audio: music playback clock, synthesized hitsounds & UI sounds
(function (W) {
  const A = {}; let ctx = null; const buffers = {};
  A.ctx = () => {
    if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); A.master = ctx.createGain(); A.master.connect(ctx.destination); A.sfx = ctx.createGain(); A.sfx.connect(A.master); A.buildSamples(); A.loadSkin(); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  A.musicVolume = 0.8; A.masterVolume = 0.6;
  A.setVolumes = (master, effect, music) => { A.ctx(); A.masterVolume = master; A.master.gain.value = 1; A.sfx.gain.value = master * effect; A.musicVolume = music; if (A.music) A.music.volume = Math.min(1, master * music); };
  // --- procedural sample synthesis ---
  const mk = (dur, fn) => { const sr = ctx.sampleRate, n = Math.ceil(sr * dur), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = fn(i / sr, i / n); return b; };
  const noise = () => Math.random() * 2 - 1;
  const env = (t, a, d) => t < a ? t / a : Math.exp(-(t - a) / d);
  A.buildSamples = () => {
    const sets = { normal: 1, soft: 0.8, drum: 0.65 };
    for (const set in sets) {
      const p = sets[set];
      buffers[`${set}-hitnormal`] = mk(0.12, (t) => { const f = 900 * p * Math.exp(-t * 60) + 180 * p; return Math.sin(2 * Math.PI * f * t) * env(t, 0.001, set === 'drum' ? 0.03 : 0.02) * 0.9 + noise() * env(t, 0.0005, 0.008) * (set === 'soft' ? 0.35 : 0.6); });
      buffers[`${set}-hitclap`] = mk(0.16, (t) => { let v = 0; for (let k = 0; k < 3; k++) { const tt = t - k * 0.009; if (tt > 0) v += noise() * Math.exp(-tt / 0.02) * 0.5; } return (v + noise() * Math.exp(-t / 0.06) * 0.6) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 1500 * p * t)) * 0.8; });
      buffers[`${set}-hitwhistle`] = mk(0.25, (t) => Math.sin(2 * Math.PI * (1400 * p) * t + 0.3 * Math.sin(2 * Math.PI * 40 * t)) * env(t, 0.004, 0.07) * 0.5 + Math.sin(2 * Math.PI * 2800 * p * t) * env(t, 0.004, 0.04) * 0.2);
      buffers[`${set}-hitfinish`] = mk(0.6, (t) => (noise() * Math.exp(-t / 0.18) * 0.5 + Math.sin(2 * Math.PI * 520 * p * t) * Math.exp(-t / 0.25) * 0.3 + Math.sin(2 * Math.PI * 1760 * p * t) * Math.exp(-t / 0.12) * 0.15) * 0.9);
      buffers[`${set}-slidertick`] = mk(0.06, (t) => Math.sin(2 * Math.PI * 2200 * p * t) * env(t, 0.001, 0.012) * 0.5);
    }
    buffers['combobreak'] = mk(0.5, (t) => (Math.sin(2 * Math.PI * (220 - 120 * t) * t) * 0.6 + noise() * 0.2) * Math.exp(-t / 0.18));
    buffers['menuhit'] = mk(0.12, (t) => Math.sin(2 * Math.PI * 1200 * t) * env(t, 0.002, 0.03) * 0.5);
    buffers['menuback'] = mk(0.15, (t) => Math.sin(2 * Math.PI * (700 - 300 * t) * t) * env(t, 0.002, 0.05) * 0.5);
    buffers['menuclick'] = mk(0.08, (t) => Math.sin(2 * Math.PI * 2000 * t) * env(t, 0.001, 0.015) * 0.35);
    buffers['hover'] = mk(0.06, (t) => Math.sin(2 * Math.PI * 2600 * t) * env(t, 0.001, 0.01) * 0.12);
    buffers['count'] = mk(0.1, (t) => Math.sin(2 * Math.PI * 960 * t) * env(t, 0.001, 0.03) * 0.5);
    buffers['countgo'] = mk(0.4, (t) => Math.sin(2 * Math.PI * 1920 * t) * env(t, 0.001, 0.12) * 0.5);
    buffers['sectionpass'] = mk(0.8, (t) => (Math.sin(2 * Math.PI * 660 * t) + Math.sin(2 * Math.PI * 990 * t) * (t > 0.15 ? 1 : 0) + Math.sin(2 * Math.PI * 1320 * t) * (t > 0.3 ? 1 : 0)) * Math.exp(-t / 0.4) * 0.3);
    buffers['sectionfail'] = mk(0.8, (t) => (Math.sin(2 * Math.PI * 330 * t) + Math.sin(2 * Math.PI * 247 * t) * (t > 0.2 ? 1 : 0)) * Math.exp(-t / 0.4) * 0.35);
    buffers['failsound'] = mk(1.5, (t) => (Math.sin(2 * Math.PI * (300 - 150 * t) * t) * 0.5 + noise() * 0.1) * Math.exp(-t / 0.7));
    buffers['spinnerbonus'] = mk(0.2, (t) => Math.sin(2 * Math.PI * 1800 * t) * env(t, 0.002, 0.05) * 0.4 + Math.sin(2 * Math.PI * 2700 * t) * env(t, 0.002, 0.03) * 0.2);
    buffers['metronome'] = mk(0.06, (t) => Math.sin(2 * Math.PI * 1500 * t) * env(t, 0.001, 0.01) * 0.6);
    buffers['metronome-high'] = mk(0.06, (t) => Math.sin(2 * Math.PI * 2200 * t) * env(t, 0.001, 0.012) * 0.7);
    buffers['applause'] = mk(2.5, (t) => { let v = 0; for (let k = 0; k < 6; k++) v += (Math.random() < 0.02 + 0.01 * Math.sin(t * 7 + k) ? noise() : noise() * 0.1); return v * 0.15 * Math.min(1, t * 4) * Math.exp(-Math.max(0, t - 1.5) / 0.6); });
  };
  // ---- skin: real osu! hit sound provided by the user (replaces the synthesized hitnormal) ----
  A.loadSkin = async () => {
    try { const r = await fetch('skin/normal-hitnormal.mp3'); if (!r.ok) return; const b = await ctx.decodeAudioData(await r.arrayBuffer()); buffers['normal-hitnormal'] = b; buffers['soft-hitnormal'] = b; buffers['drum-hitnormal'] = b; A.skinLoaded = true; } catch (e) { console.warn('skin hitsound', e); }
    // menu and countdown sounds: the synthesized ones stay in place if a file is missing
    const FILES = { hover: 'menu-hover', menuback: 'menu-back', count: 'count', countgo: 'count-go' };
    await Promise.all(Object.entries(FILES).map(async ([key, file]) => { try { const r = await fetch(`skin/${file}.wav`); if (r.ok) buffers[key] = await ctx.decodeAudioData(await r.arrayBuffer()); } catch (e) { console.warn('skin sound', file, e); } }));
  };
  // ---- beatmap samples (custom hitsounds shipped in the .osz, like osu!) ----
  const SILENT = { silent: true }; A.bm = {}; A.bmSetId = null;
  const SAMPLE_RE = /^(normal|soft|drum)-(hitnormal|hitclap|hitwhistle|hitfinish|slidertick)(\d*)\.(wav|ogg|mp3)$/i;
  A.loadBeatmapSamples = async (set) => {
    A.ctx(); if (!set || A.bmSetId === set.id) return; A.bm = {}; A.bmSetId = set.id;
    const names = set.source === 'user' ? Object.keys(set.files || {}) : (set.allFiles || []);
    const custom = new Set(); for (const m of set.maps || []) for (const o of m.bm.hitObjects) if (o.extras && o.extras.filename) custom.add(o.extras.filename.toLowerCase());
    const want = names.filter(n => SAMPLE_RE.test(n) || custom.has(n.toLowerCase()));
    await Promise.all(want.map(async (n) => {
      const key = n.toLowerCase(), base = key.replace(/\.(wav|ogg|mp3)$/, '');
      let buf = SILENT; // empty / undecodable files are silent in osu! (mappers use them to mute)
      try { const ab = await (await fetch(set.fileUrl(n))).arrayBuffer(); if (ab.byteLength > 64) buf = await ctx.decodeAudioData(ab); } catch (e) { buf = SILENT; }
      if (!(base in A.bm) || /\.wav$/.test(key)) A.bm[base] = buf; A.bm[key] = buf;
    }));
  };
  const pick = (set, name, index) => { if (index > 0) { const k = `${set}-${name}${index > 1 ? index : ''}`; if (k in A.bm) return A.bm[k]; } return buffers[`${set}-${name}`]; };
  A.play = (name, vol = 1, rate = 1, pan = 0) => {
    if (!ctx) return; const b = typeof name === 'string' ? buffers[name] : name; if (!b || b === SILENT) return;
    const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; let node = s;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = W.U.clamp(pan, -1, 1); s.connect(p); node = p; }
    const g = ctx.createGain(); g.gain.value = vol; node.connect(g); g.connect(A.sfx); s.start();
  };
  const SETNAMES = ['normal', 'normal', 'soft', 'drum'];
  // hitSound bitmask: 1 normal, 2 whistle, 4 finish, 8 clap
  A.playHitsound = (obj, timing, edgeIndex = -1, overrideSound, x) => {
    if (!ctx) return;
    let sound = obj.hitSound | 0, sampleSet = obj.extras ? obj.extras.sampleSet : 0, addSet = obj.extras ? obj.extras.additionSet : 0;
    if (edgeIndex >= 0 && obj.edgeSounds && obj.edgeSounds.length > edgeIndex) { sound = obj.edgeSounds[edgeIndex]; if (obj.edgeSets && obj.edgeSets[edgeIndex]) { sampleSet = obj.edgeSets[edgeIndex][0]; addSet = obj.edgeSets[edgeIndex][1]; } }
    if (overrideSound !== undefined) sound = overrideSound;
    if (!sampleSet) sampleSet = timing.sampleSet || 1; if (!addSet) addSet = sampleSet;
    const vol = ((obj.extras && obj.extras.volume) || timing.volume || 100) / 100;
    const pan = x !== undefined ? (x - 256) / 512 * 0.8 : 0;
    const set = SETNAMES[sampleSet] || 'normal', aset = SETNAMES[addSet] || set;
    const index = (obj.extras && obj.extras.customIndex) || timing.sampleIndex || 0;
    const fn = edgeIndex < 0 && obj.extras && obj.extras.filename; if (fn && (fn.toLowerCase() in A.bm)) { A.play(A.bm[fn.toLowerCase()], vol, 1, pan); return; }
    A.play(pick(set, 'hitnormal', index), vol, 1, pan);
    if (sound & 2) A.play(pick(aset, 'hitwhistle', index), vol, 1, pan); if (sound & 4) A.play(pick(aset, 'hitfinish', index), vol, 1, pan); if (sound & 8) A.play(pick(aset, 'hitclap', index), vol, 1, pan);
  };
  A.playTick = (timing, x) => { const set = SETNAMES[timing.sampleSet] || 'normal'; A.play(pick(set, 'slidertick', timing.sampleIndex || 0), (timing.volume || 100) / 100, 1, x !== undefined ? (x - 256) / 512 * 0.8 : 0); };

  // ---- Music element ----
  A.music = null;
  A.loadMusic = (url) => new Promise((resolve, reject) => {
    A.stopMusic(); const el = new Audio(); el.preload = 'auto'; el.src = url;
    el.volume = Math.min(1, A.masterVolume * A.musicVolume);
    let done = false; const ok = () => { if (!done) { done = true; resolve(el); } };
    el.addEventListener('canplay', ok, { once: true }); el.addEventListener('loadeddata', ok, { once: true });
    el.addEventListener('error', (e) => { if (!done) { done = true; reject(e); } }, { once: true }); el.load(); A.music = el;
  });
  A.stopMusic = () => { if (A.music) { A.music.pause(); A.music.removeAttribute('src'); A.music.load(); A.music = null; } };
  // Clock: returns song time in ms, smoothed from the media element (supports negative lead-in time)
  A.Clock = class {
    constructor(el, rate = 1) { this.el = el; this.rate = rate; this.lastPerf = 0; this.running = false; this.virtual = 0; }
    start(fromMs) { this.virtual = fromMs; this.lastPerf = performance.now(); this.running = true; if (this.el) { this.el.playbackRate = this.rate; if (fromMs >= 0) { this.el.currentTime = fromMs / 1000; this.el.play().catch(() => { }); } else this.el.pause(); } }
    pause() { this.running = false; if (this.el) this.el.pause(); }
    resume() { this.lastPerf = performance.now(); this.running = true; if (this.el && this.virtual >= 0) { this.el.currentTime = Math.max(0, this.virtual / 1000); this.el.play().catch(() => { }); } }
    seek(ms) { this.virtual = ms; this.lastPerf = performance.now(); if (this.el && ms >= 0) this.el.currentTime = ms / 1000; }
    setRate(r) { this.rate = r; if (this.el) this.el.playbackRate = r; }
    now() {
      if (!this.running) return this.virtual;
      const p = performance.now(); const dt = p - this.lastPerf; this.lastPerf = p; this.virtual += dt * this.rate;
      if (this.virtual >= 0 && this.el) {
        if (this.el.paused && !this.el.ended && this.el.readyState >= 2) { this.el.currentTime = this.virtual / 1000; this.el.play().catch(() => { }); }
        // Browsers update currentTime in coarse steps, so it often reads 40+ ms off for a frame. Jumping to it made
        // every note visibly stutter. Small gaps are now eased out; only a real gap (seek, audio hiccup) snaps.
        else if (!this.el.paused) { const real = this.el.currentTime * 1000; const diff = real - this.virtual; if (Math.abs(diff) > 150) this.virtual = real; else this.virtual += W.U.clamp(diff * 0.05, -2, 2); }
      }
      return this.virtual;
    }
    get ended() { return this.el ? this.el.ended : false; }
  };
  W.Audio = A;
})(window.WOSU);
