// WOSU! - beatmap editor (core: compose mode, timelines, playback, selection, undo)
(function (W) {
  const U = W.U, B = W.Beatmap, A = W.Audio, P = W.Parser, G = U.geom; const $ = U.$, el = U.el;
  const DIVISORS = [1, 2, 3, 4, 6, 8, 12, 16];
  const DIV_COLOURS = { 1: '#ffffff', 2: '#ff4e4e', 3: '#c86cff', 4: '#4c9ee0', 6: '#c86cff', 8: '#ffd94a', 12: '#9a9a9a', 16: '#9a9a9a' };
  const Ed = {
    isActive: false, mode: 'compose', tool: 'select', divisor: 4, gridSize: 16, gridSnap: true, distSnap: false, distSpacing: 1.0, zoom: 1, rate: 1,
    newCombo: false, hs: { whistle: false, finish: false, clap: false }, sampleSet: 0, addSet: 0, showBg: true, metronome: false, dirty: false,
    // ---------- open / close ----------
    async open(set, mapIndex = 0) {
      if (set._load) await set._load; if (!W.App.canEdit(set)) { W.App.noEdit(set); return; }
      const map = set.maps[mapIndex]; if (!map) return;
      this.set = set; this.mapIndex = mapIndex; this.bm = P.clone(map.bm); this.bm.fileName = map.fileName; this.origFileName = map.fileName;
      this.selection = new Set(); this.undoStack = []; this.redoStack = []; this.dirty = false; this.drawing = null; this.clipboard = null; this.taps = [];
      const st = W.App.settings; this.divisor = this.bm.editor.BeatDivisor || st.editorBeatDivisor || 4; this.gridSize = this.bm.editor.GridSize || st.editorGridSize || 16; this.showVideo = true; this.showGrid = true; this.distSpacing = this.bm.editor.DistanceSpacing || 1; this.zoom = this.bm.editor.TimelineZoom || 1;
      W.App.stopMusic(); A.ctx(); this.clearPendingAudio(); this.pendingFiles = null;
      this.audio = new Audio(set.audioUrl); this.audio.preload = 'auto'; this.audio.volume = Math.min(1, A.masterVolume * A.musicVolume);
      this.clock = new A.Clock(this.audio, 1); this.clock.virtual = 0; this.playing = false;
      this.bgUrl = set.bgUrl; this.bgImg = null; if (this.bgUrl) { const img = new Image(); img.src = this.bgUrl; img.onload = () => { this.bgImg = img; }; }
      this.peaks = null; this.loadWaveform(set.audioUrl); A.loadBeatmapSamples(set);
      this.recompute(); this.build(); this.setMode('compose'); this.isActive = true; W.App.show('editor'); this.loadVideo();
      this.bindGlobal(); this.resize(); this.lastFrame = performance.now(); const loop = this.loopId = (this.loopId || 0) + 1; requestAnimationFrame(() => this.frame(loop));
      W.App.toast(`Editor: ${this.bm.metadata.Title} [${this.bm.metadata.Version}]`);
    },
    openNew() {
      const audioIn = el('input', { type: 'file', accept: 'audio/*,.mp3,.ogg' }), bgIn = el('input', { type: 'file', accept: 'image/*' });
      const f = (label, key, val) => { const i = el('input', { type: 'text', value: val || '' }); i.dataset.key = key; return el('div', { class: 'field' }, el('label', {}, label), i); };
      const body = el('div', {}, el('div', { class: 'field' }, el('label', {}, 'Audio file (mp3 / ogg) *'), audioIn), el('div', { class: 'field' }, el('label', {}, 'Background image (optional)'), bgIn),
        el('div', { class: 'field-row' }, f('Artist', 'Artist', ''), f('Title', 'Title', '')), el('div', { class: 'field-row' }, f('Creator', 'Creator', W.App.settings.username), f('Difficulty (version)', 'Version', 'Normal')), el('div', { class: 'field-row' }, f('BPM (can be changed later)', 'bpm', '120'), f('Offset (ms)', 'offset', '0')));
      W.App.dialog({ title: 'New beatmap', body, actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Create', cls: 'pink', onClick: () => { const af = audioIn.files[0]; if (!af) { W.App.toast('Choose an audio file', 'err'); return false; } const vals = {}; U.$$('input[data-key]', body).forEach(i => vals[i.dataset.key] = i.value.trim()); this.createNew(af, bgIn.files[0], vals); } }] });
    },
    async createNew(audioFile, bgFile, v) {
      const bm = P.defaultBeatmap(); const audioName = audioFile.name.replace(/[^\w.\- ]/g, '_'); bm.general.AudioFilename = audioName;
      Object.assign(bm.metadata, { Artist: v.Artist || 'Unknown Artist', ArtistUnicode: v.Artist || 'Unknown Artist', Title: v.Title || audioFile.name.replace(/\.[^.]+$/, ''), TitleUnicode: v.Title || '', Creator: v.Creator || W.App.settings.username, Version: v.Version || 'Normal', BeatmapSetID: -1, BeatmapID: 0 });
      const bpm = parseFloat(v.bpm) || 120; bm.timingPoints.push({ time: parseFloat(v.offset) || 0, beatLength: 60000 / bpm, meter: 4, sampleSet: 2, sampleIndex: 0, volume: 70, uninherited: true, effects: 0 });
      bm.colours = [[255, 102, 170], [92, 225, 255], [255, 217, 74], [123, 255, 92]]; bm.editor.BeatDivisor = W.App.settings.editorBeatDivisor || 4; bm.editor.GridSize = W.App.settings.editorGridSize || 16;
      const files = { [audioName]: audioFile }; if (bgFile) { const bgName = bgFile.name.replace(/[^\w.\- ]/g, '_'); files[bgName] = bgFile; bm.events.background = bgName; }
      const fileName = this.osuFileName(bm); files[fileName] = new Blob([P.serialize(bm)], { type: 'text/plain' });
      const rec = { id: 'u' + U.uid(), meta: { title: bm.metadata.Title, artist: bm.metadata.Artist, creator: bm.metadata.Creator, source: '' }, osu: [fileName], files, created: Date.now() };
      const set = await W.App.saveUserSet(rec); if (!set) { W.App.toast('Could not create the beatmap', 'err'); return; }
      this.open(set, 0);
    },
    osuFileName(bm) { return `${bm.metadata.Artist} - ${bm.metadata.Title} (${bm.metadata.Creator}) [${bm.metadata.Version}].osu`.replace(/[\\/:*?"<>|]/g, '_'); },
    async close(force) {
      if (!this.isActive) return;
      if (this.dirty && !force) { if (!(await W.App.confirm('Unsaved changes', 'Exit the editor without saving?'))) return; }
      this.teardown(); A.play('menuback', 0.8); W.App.show('select');
    },
    teardown() { this.isActive = false; this.dirty = false; this.pause(); this.unbindGlobal(); this.unloadVideo(); if (this.audio) { this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load(); } this.clearPendingAudio(); this.pendingFiles = null; $('#screen-editor').innerHTML = ''; },
    clearPendingAudio() { if (this.pendingAudio) URL.revokeObjectURL(this.pendingAudio.url); this.pendingAudio = null; },
    resume() { // back from test play
      if (!this.bm) return; this.isActive = true; this.playing = false; this.clock.running = false; W.App.show('editor'); this.bindGlobal(); this.resize(); this.lastFrame = performance.now(); const loop = this.loopId = (this.loopId || 0) + 1; requestAnimationFrame(() => this.frame(loop));
    },
    // ---------- audio ----------
    async loadWaveform(url) {
      try { const buf = await (await fetch(url)).arrayBuffer(); const ab = await A.ctx().decodeAudioData(buf); const ch = ab.getChannelData(0); const n = 3000; const peaks = new Float32Array(n); const per = Math.floor(ch.length / n); for (let i = 0; i < n; i++) { let m = 0; for (let j = i * per; j < (i + 1) * per; j += 4) { const v = Math.abs(ch[j]); if (v > m) m = v; } peaks[i] = m; } this.peaks = peaks; this.duration = ab.duration * 1000; } catch (e) { console.warn('waveform', e); }
    },
    get now() { return this.clock ? this.clock.virtual : 0; },
    play() { if (this.playing) return; A.ctx(); this.playing = true; this.clock.setRate(this.rate); this.clock.resume(); this.lastBeatIdx = null; this.lastHsTime = this.now; },
    pause() { if (!this.playing) return; this.playing = false; this.clock.pause(); this.seek(this.snap(this.now)); },
    seek(t) { const d = this.duration || (this.audio && this.audio.duration * 1000) || 1e9; t = U.clamp(t, 0, d); this.clock.seek(t); if (this.audio && !this.playing) this.audio.currentTime = t / 1000; },
    // ---------- timing helpers ----------
    tp(t) { return B.timingAt(this.bm, t); },
    tick(t) { const tp = this.tp(t); return tp.beatLength / this.divisor; },
    snap(t, div) { const tp = this.tp(t); if (!tp.beatLength) return t; const tick = tp.beatLength / (div || this.divisor); const base = tp.uninherited.time; return Math.round(base + Math.round((t - base) / tick) * tick); },
    step(dir, beats = false) { const tp = this.tp(this.now + (dir < 0 ? -1 : 1)); const tick = beats ? tp.beatLength : tp.beatLength / this.divisor; const base = tp.uninherited.time; const cur = (this.now - base) / tick; const n = dir > 0 ? Math.floor(cur + 1e-6) + 1 : Math.ceil(cur - 1e-6) - 1; this.seek(Math.round(base + n * tick)); },
    divisorOf(t) { // which divisor a time lands on (for tick colours)
      const tp = this.tp(t); const base = tp.uninherited.time; const beat = (t - base) / tp.beatLength; const frac = beat - Math.floor(beat);
      for (const d of [1, 2, 4, 8, 16, 3, 6, 12]) { const v = frac * d; if (Math.abs(v - Math.round(v)) < 0.02) return d; } return 0;
    },
    // ---------- model ----------
    recompute() { try { B.process(this.bm, []); } catch (e) { console.warn(e); } this.stats = B.stats(this.bm); this.stars = B.starRating(this.bm, []); this.radius = B.circleRadius(this.bm.difficulty.CircleSize); this.preempt = B.preempt(this.bm.difficulty.ApproachRate); this.updateStatus(); },
    snapshot() { return JSON.stringify({ h: this.bm.hitObjects.map(o => P.serializeHitObject(o)), t: this.bm.timingPoints, d: this.bm.difficulty, b: this.bm.events.breaks, c: this.bm.colours, bk: this.bm.editor.Bookmarks }); },
    restore(s) { const d = JSON.parse(s); this.bm.hitObjects = d.h.map(l => P.parseHitObject(l)); this.bm.timingPoints = d.t; this.bm.difficulty = d.d; this.bm.events.breaks = d.b; this.bm.colours = d.c; this.bm.editor.Bookmarks = d.bk; this.selection.clear(); this.recompute(); },
    pushUndo() { this.undoStack.push(this.snapshot()); if (this.undoStack.length > 100) this.undoStack.shift(); this.redoStack = []; this.dirty = true; this.updateTitle(); },
    undo() { if (!this.undoStack.length) return; this.redoStack.push(this.snapshot()); this.restore(this.undoStack.pop()); this.dirty = true; this.updateTitle(); W.App.toast('Undone'); },
    redo() { if (!this.redoStack.length) return; this.undoStack.push(this.snapshot()); this.restore(this.redoStack.pop()); this.dirty = true; this.updateTitle(); W.App.toast('Redone'); },
    changed() { this.recompute(); this.renderInspector(); this.dirty = true; this.updateTitle(); },
    selected() { return this.bm.hitObjects.filter(o => this.selection.has(o)); },
    select(objs, add) { if (!add) this.selection.clear(); for (const o of objs) this.selection.add(o); this.renderInspector(); },
    addObject(o) { o.extras = o.extras || { sampleSet: this.sampleSet, additionSet: this.addSet, customIndex: 0, volume: 0, filename: '' }; o.hitSound = (this.hs.whistle ? 2 : 0) | (this.hs.finish ? 4 : 0) | (this.hs.clap ? 8 : 0); o.newCombo = this.newCombo; o.comboSkip = 0; this.pushUndo(); this.bm.hitObjects.push(o); this.bm.hitObjects.sort((a, b) => a.time - b.time); this.newCombo = false; this.updateToggles(); this.changed(); this.select([o]); A.playHitsound(o, this.tp(o.time), -1, undefined, o.x); },
    deleteSelected() { if (!this.selection.size) return; this.pushUndo(); this.bm.hitObjects = this.bm.hitObjects.filter(o => !this.selection.has(o)); this.selection.clear(); this.changed(); },
    // ---------- UI build ----------
    build() {
      const root = $('#screen-editor'); root.innerHTML = '';
      const icon = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"></path></svg>`;
      // row 1: menus + title
      this.menubar = el('div', { class: 'ed-menubar' }, ...this.buildMenus(), this.titleEl = el('div', { class: 'ed-title' }));
      // row 2: time | object timeline | zoom | modes (osu! stable)
      this.timeEl = el('div', { class: 'ed-time' }, '0:00:000');
      this.bpmEl = el('span'); this.svEl = el('span'); this.kiaiEl = el('span', { class: 'ed-kiai' });
      const timeBlock = el('div', { class: 'ed-timeblock' }, this.timeEl, el('div', { class: 'ed-tinfo' }, this.bpmEl, ' BPM · SV ', this.svEl, ' ', this.kiaiEl));
      this.objTl = el('canvas', { id: 'ed-objtimeline' });
      const zoom = el('div', { class: 'ed-zoom' }, el('button', { onclick: () => this.setZoom(this.zoom * 1.25), title: 'Zoom in (Ctrl+wheel)', 'aria-label': 'Zoom in' }, '+'), el('button', { onclick: () => this.setZoom(this.zoom / 1.25), title: 'Zoom out', 'aria-label': 'Zoom out' }, '−'));
      const modes = el('div', { class: 'ed-modes', role: 'tablist' }, ...[['compose', 'Compose'], ['design', 'Design'], ['timing', 'Timing'], ['setup', 'Song Setup'], ['verify', 'Verify']].map(([k, l]) => { const b = el('button', { class: 'ed-mode', 'data-mode': k, role: 'tab' }, l); b.addEventListener('click', () => this.setMode(k)); return b; }));
      const topbar = el('div', { class: 'ed-topbar' }, timeBlock, el('div', { class: 'ed-tl' }, this.objTl), zoom, modes);
      // body: left toolbox | playfield | right column
      this.leftEl = el('div', { class: 'ed-left' });
      this.canvas = el('canvas', { id: 'ed-canvas' }); this.statusEl = el('div', { class: 'ed-status' }); this.hintEl = el('div', { class: 'ed-hint' }); this.panelEl = el('div', { class: 'ed-panel hidden' });
      this.mainEl = el('div', { class: 'ed-main' }, this.canvas, this.statusEl, this.hintEl, this.panelEl);
      this.sideEl = el('div', { class: 'ed-side' });
      this.buildLeft(); this.buildSide();
      // bottom: song progress | transport | playback rate | actions
      this.overview = el('canvas', { id: 'ed-overview' });
      const tb = (label, d, fn) => { const b = el('button', { class: 'ed-tbtn', 'aria-label': label, title: label, html: icon(d) }); b.addEventListener('click', fn); return b; };
      const toEnd = () => { this.pause(); const o = this.bm.hitObjects; this.seek(o.length ? B.endTime(o[o.length - 1]) : 0); };
      const transport = el('div', { class: 'ed-transport' }, tb('Go to start (Home)', 'M6 5h2v14H6zM20 5v14L9 12z', () => { this.pause(); this.seek(0); }), tb('Play (Space)', 'M7 4l13 8-13 8z', () => this.play()), tb('Pause (Space)', 'M6 5h4v14H6zM14 5h4v14h-4z', () => this.pause()), tb('Stop', 'M6 6h12v12H6z', () => { this.pause(); this.seek(0); }), tb('Go to end (End)', 'M16 5h2v14h-2zM4 5v14l11-7z', toEnd));
      const rateBtn = (r) => { const b = el('button', { class: 'ed-rate' + (this.rate === r ? ' on' : ''), 'data-rate': r }, Math.round(r * 100) + '%'); b.addEventListener('click', () => this.setRate ? this.setRate(r) : (this.rate = r)); return b; };
      this.metroBtn = el('button', { class: 'ed-btn' + (this.metronome ? ' on' : ''), title: 'Click on every beat while playing' }, 'Metronome'); this.metroBtn.addEventListener('click', () => { this.metronome = !this.metronome; this.metroBtn.classList.toggle('on', this.metronome); });
      const bottom = el('div', { class: 'ed-bottom' },
        el('div', { class: 'ed-ovwrap' }, this.overview), transport,
        el('div', { class: 'ed-rates' }, el('span', { class: 'ed-lbl' }, 'Playback'), rateBtn(0.25), rateBtn(0.5), rateBtn(0.75), rateBtn(1)),
        this.metroBtn,
        el('button', { class: 'ed-btn', title: 'Add or remove a bookmark (Ctrl+B)', onclick: () => this.toggleBookmark() }, 'Bookmark'),
        el('button', { class: 'ed-btn', title: 'Test play (F5)', onclick: () => this.testPlay() }, 'Test'),
        el('button', { class: 'ed-btn', title: 'Replace the music of this map', onclick: () => this.pickAudio() }, 'Change song'),
        el('button', { class: 'ed-btn', title: 'Save, then publish this map to the Workshop', onclick: () => this.publishWorkshop() }, 'Publish'),
        el('button', { class: 'ed-btn pink', title: 'Save (Ctrl+S)', onclick: () => this.save() }, 'Save'));
      root.append(this.menubar, topbar, el('div', { class: 'ed-body' }, this.leftEl, this.mainEl, this.sideEl), bottom);
      this.bindCanvas(); this.updateTitle(); this.updateToggles(); this.updateStatus();
    },
    buildLeft() {
      const s = this.leftEl; s.innerHTML = '';
      const tool = (key, label, hot, ic) => { const b = el('button', { class: 'ed-stool', 'data-tool': key, title: `${label} (${hot})` }, W.icon(ic, 18), label, el('small', {}, hot)); b.addEventListener('click', () => this.setTool(key)); return b; };
      s.append(tool('select', 'Select', '1', 'cursor'), tool('circle', 'Circle', '2', 'circle'), tool('slider', 'Slider', '3', 'slider'), tool('spinner', 'Spinner', '4', 'spinner'));
      this.divisorEl = el('div', { class: 'ed-divisor' }, ...DIVISORS.map(d => { const b = el('button', { 'data-div': d, class: this.divisor === d ? 'on' : '' }, '1/' + d); b.addEventListener('click', () => this.setDivisor(d)); return b; }));
      s.append(el('div', { class: 'ed-lbl2' }, 'Beat snap divisor'), this.divisorEl);
      const grid = el('div', { class: 'ed-grid4' }, ...[[4, 'Tiny'], [8, 'Small'], [16, 'Medium'], [32, 'Large']].map(([v, l]) => { const b = el('button', { 'data-grid': v, title: v + ' px' }, l); b.addEventListener('click', () => { this.gridSize = v; this.bm.editor.GridSize = v; this.updateToggles(); }); return b; }));
      s.append(el('div', { class: 'ed-lbl2' }, 'Grid size (G)'), grid);
      this.srEl = el('div', { class: 'ed-stats' }); s.append(el('div', { class: 'grow' }), this.srEl);
      this.gridBtn = null; this.gridSelect = null;
    },
    buildSide() {
      const s = this.sideEl; s.innerHTML = '';
      const tog = (key, label, hot) => { const b = el('button', { class: 'ed-stog', 'data-tog': key, title: `${label} (${hot})` }, label, el('small', {}, hot)); b.addEventListener('click', () => { if (key === 'nc') this.toggleNewCombo(); else this.toggleHs(key); }); return b; };
      s.append(tog('nc', 'New combo', 'Q'), tog('whistle', 'Whistle', 'W'), tog('finish', 'Finish', 'E'), tog('clap', 'Clap', 'R'));
      const setSel = (label, key) => { const sel = el('select', { 'aria-label': label }, ...[[0, 'Auto'], [1, 'Normal'], [2, 'Soft'], [3, 'Drum']].map(([v, l]) => el('option', { value: v }, l))); sel.value = this[key]; sel.addEventListener('change', () => { this[key] = +sel.value; const objs = this.selected(); if (objs.length) { this.pushUndo(); objs.forEach(o => { o.extras = o.extras || { sampleSet: 0, additionSet: 0, customIndex: 0, volume: 0, filename: '' }; o.extras[key === 'sampleSet' ? 'sampleSet' : 'additionSet'] = +sel.value; }); this.changed(); } }); s.append(el('div', { class: 'ed-lbl2' }, label), sel); };
      setSel('Sampleset', 'sampleSet'); setSel('Additions', 'addSet');
      const snap = (key, label) => { const b = el('button', { class: 'ed-stog snap', 'data-togkey': key }, label); b.addEventListener('click', () => { this[key] = !this[key]; this.updateToggles(); }); return b; };
      s.append(el('div', { class: 'ed-lbl2' }, 'Placement'), snap('gridSnap', 'Grid snap'), snap('distSnap', 'Distance snap'));
      const ds = el('input', { type: 'number', step: 0.1, min: 0.1, max: 5, value: this.distSpacing, 'aria-label': 'Distance spacing' }); ds.addEventListener('change', () => { this.distSpacing = parseFloat(ds.value) || 1; }); this.dsInput = ds;
      s.append(el('label', { class: 'ed-dsrow' }, el('span', {}, 'Spacing (Alt+wheel)'), ds));
      s.append(el('div', { class: 'ed-lbl2' }, 'Selection'), this.inspector = el('div', { class: 'ed-inspector' }));
      this.renderInspector();
    },
    renderInspector() {
      const ins = this.inspector; if (!ins) return; ins.innerHTML = ''; const objs = this.selected();
      if (!objs.length) { ins.append(el('div', { class: 'muted' }, 'No object selected. Click an object or drag a selection box.')); return; }
      if (objs.length > 1) { ins.append(el('div', {}, el('b', {}, objs.length + ' objects'), ` · ${U.fmtTime(objs[0].time, true)} → ${U.fmtTime(B.endTime(objs[objs.length - 1]), true)}`), el('div', { class: 'muted' }, 'Q/W/E/R apply to the selection.')); return; }
      const o = objs[0]; const num = (label, get, set, step = 1) => { const i = el('input', { type: 'number', step, value: Math.round(get() * 100) / 100 }); i.addEventListener('change', () => { this.pushUndo(); set(parseFloat(i.value) || 0); this.bm.hitObjects.sort((a, b) => a.time - b.time); this.changed(); }); ins.append(el('div', { class: 'ins-row' }, el('span', {}, label), i)); };
      ins.append(el('div', { class: 'ins-row' }, el('b', {}, { circle: 'Circle', slider: 'Slider', spinner: 'Spinner' }[o.objType] + ' #' + (o.index + 1)), el('span', { class: 'muted' }, 'combo ' + o.comboNumber)));
      num('Time (ms)', () => o.time, v => { const d = v - o.time; o.time = v; if (o.objType === 'spinner') o.endTime += d; });
      if (o.objType !== 'spinner') { num('X', () => o.x, v => { if (o.objType === 'slider') { const d = v - o.x; o.points.forEach(p => p.x += d); } o.x = v; }); num('Y', () => o.y, v => { if (o.objType === 'slider') { const d = v - o.y; o.points.forEach(p => p.y += d); } o.y = v; }); }
      if (o.objType === 'slider') { num('Repeats', () => o.repeats, v => { o.repeats = Math.max(1, Math.round(v)); }); num('Length (px)', () => o.length, v => { o.length = Math.max(1, v); }, 1); ins.append(el('div', { class: 'ins-row' }, el('span', {}, 'Duration'), el('span', {}, Math.round(o.duration) + ' ms')), el('div', { class: 'ins-row' }, el('span', {}, 'Curve type'), (() => { const sel = el('select', {}, ...[['B', 'Bezier'], ['P', 'Perfect circle'], ['L', 'Linear'], ['C', 'Catmull']].map(([v, l]) => el('option', { value: v }, l))); sel.value = o.curveType; sel.addEventListener('change', () => { this.pushUndo(); o.curveType = sel.value; this.changed(); }); return sel; })())); }
      if (o.objType === 'spinner') num('End (ms)', () => o.endTime, v => { o.endTime = Math.max(o.time + 100, v); });
      const nc = el('input', { type: 'checkbox' }); nc.checked = o.newCombo; nc.addEventListener('change', () => { this.pushUndo(); o.newCombo = nc.checked; this.changed(); }); ins.append(el('div', { class: 'ins-row' }, el('span', {}, 'New combo'), nc));
      const hsRow = el('div', { class: 'ins-hs' }); [[2, 'W'], [4, 'F'], [8, 'C']].forEach(([bit, l]) => { const b = el('button', { class: 'ed-btn' + (o.hitSound & bit ? ' on' : '') }, l); b.addEventListener('click', () => { this.pushUndo(); o.hitSound ^= bit; this.changed(); }); hsRow.append(b); }); ins.append(el('div', { class: 'ins-row' }, el('span', {}, 'Hitsounds'), hsRow));
      ins.append(el('div', { class: 'ins-row' }, el('span', { class: 'muted' }, 'Snap'), el('span', { class: 'muted' }, this.divisorOf(o.time) ? '1/' + this.divisorOf(o.time) : 'unsnapped!')));
    },
    updateToggles() {
      U.$$('[data-tool]', $('#screen-editor')).forEach(b => b.classList.toggle('on', b.dataset.tool === this.tool));
      U.$$('[data-tog]', $('#screen-editor')).forEach(b => { const k = b.dataset.tog; b.classList.toggle('on', k === 'nc' ? this.newCombo : this.hs[k]); });
      U.$$('[data-togkey]', $('#screen-editor')).forEach(t => t.classList.toggle('on', !!this[t.dataset.togkey])); U.$$('[data-grid]', $('#screen-editor')).forEach(b => b.classList.toggle('on', +b.dataset.grid === this.gridSize));
      if (this.dsInput) this.dsInput.value = Math.round(this.distSpacing * 100) / 100; if (this.gridSelect) this.gridSelect.value = this.gridSize; if (this.gridBtn) this.gridBtn.textContent = this.gridSize;
      const hints = { select: 'Click: select · Drag: move / selection box · Right-click: delete · Ctrl+click: add to selection', circle: 'Click: place a circle at the current time', slider: 'Click: add a point · Double-click: red point (sharp corner) · Right-click / Enter: finish · Esc: cancel', spinner: 'Click: place a spinner (length = 2 beats, editable in the inspector)' };
      if (this.hintEl) this.hintEl.textContent = hints[this.tool];
    },
    updateTitle() { if (this.titleEl) this.titleEl.innerHTML = `<b>${U.escapeHtml(this.bm.metadata.Artist)} - ${U.escapeHtml(this.bm.metadata.Title)}</b> [${U.escapeHtml(this.bm.metadata.Version)}] ${this.dirty ? '<i>*</i>' : ''} · published by ${U.escapeHtml(this.set.publisher)}`; },
    updateStatus() { if (this.srEl) this.srEl.textContent = `★ ${this.stars.total.toFixed(2)} · ${this.stats.objects} objects · ${this.stats.maxCombo}x max combo`; },
    setTool(t) { this.tool = t; this.drawing = null; this.updateToggles(); },
    setMode(m) { this.mode = m; this.closeMenus(); U.$$('.ed-mode', $('#screen-editor')).forEach(b => b.classList.toggle('on', b.dataset.mode === m)); const compose = m === 'compose'; this.panelEl.classList.toggle('hidden', compose); this.sideEl.classList.toggle('hidden', !compose); if (this.leftEl) this.leftEl.classList.toggle('hidden', !compose); if (!compose) this.renderPanel(); requestAnimationFrame(() => this.resize()); },
    setDivisor(d) { this.divisor = d; this.bm.editor.BeatDivisor = d; U.$$('[data-div]', this.divisorEl).forEach(b => b.classList.toggle('on', +b.dataset.div === d)); },
    setZoom(z) { this.zoom = U.clamp(z, 0.25, 8); this.bm.editor.TimelineZoom = this.zoom; },
    cycleGrid() { const g = [4, 8, 16, 32]; this.gridSize = g[(g.indexOf(this.gridSize) + 1) % g.length]; this.bm.editor.GridSize = this.gridSize; this.updateToggles(); },
    toggleNewCombo() { const objs = this.selected(); if (objs.length) { this.pushUndo(); const v = !objs[0].newCombo; objs.forEach(o => o.newCombo = v); this.changed(); } else { this.newCombo = !this.newCombo; } this.updateToggles(); },
    toggleHs(k) { const bit = { whistle: 2, finish: 4, clap: 8 }[k]; const objs = this.selected(); if (objs.length) { this.pushUndo(); const on = !(objs[0].hitSound & bit); objs.forEach(o => { o.hitSound = on ? (o.hitSound | bit) : (o.hitSound & ~bit); }); this.changed(); } else this.hs[k] = !this.hs[k]; this.updateToggles(); },
    toggleBookmark() { const bk = this.bm.editor.Bookmarks; const t = Math.round(this.now); const i = bk.findIndex(b => Math.abs(b - t) < 30); if (i >= 0) bk.splice(i, 1); else { bk.push(t); bk.sort((a, b) => a - b); } this.dirty = true; this.updateTitle(); },
    closeMenus() { U.$$('.ed-menu.open').forEach(m => m.classList.remove('open')); },
    // ---------- edit operations ----------
    flip(dir) { const objs = this.selected(); if (!objs.length) return; this.pushUndo(); for (const o of objs) { if (o.objType === 'spinner') continue; if (dir === 'h') { o.x = 512 - o.x; if (o.points) o.points.forEach(p => p.x = 512 - p.x); } else { o.y = 384 - o.y; if (o.points) o.points.forEach(p => p.y = 384 - p.y); } } this.changed(); },
    rotate(deg, about) { const objs = this.selected().filter(o => o.objType !== 'spinner'); if (!objs.length) return; this.pushUndo(); const c = about || this.selectionCenter(objs); const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a); const rp = (p) => { const dx = p.x - c.x, dy = p.y - c.y; p.x = Math.round(U.clamp(c.x + dx * cos - dy * sin, 0, 512)); p.y = Math.round(U.clamp(c.y + dx * sin + dy * cos, 0, 384)); }; for (const o of objs) { rp(o); if (o.points) { o.points.forEach(rp); o.points[0].x = o.x; o.points[0].y = o.y; } } this.changed(); },
    rotateDialog() { const inp = el('input', { type: 'number', value: 45 }); W.App.dialog({ title: 'Rotate', body: el('div', { class: 'field' }, el('label', {}, 'Angle (degrees, clockwise)'), inp), actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Around playfield center', cls: 'blue', onClick: () => this.rotate(parseFloat(inp.value) || 0, { x: 256, y: 192 }) }, { label: 'Around selection', cls: 'pink', onClick: () => this.rotate(parseFloat(inp.value) || 0) }] }); },
    selectionCenter(objs) { let sx = 0, sy = 0, n = 0; for (const o of objs) { sx += o.x; sy += o.y; n++; } return n ? { x: sx / n, y: sy / n } : { x: 256, y: 192 }; },
    reverseSelection() { const objs = this.selected().filter(o => o.objType !== 'spinner'); if (objs.length < 2) return; this.pushUndo(); const t0 = objs[0].time, t1 = objs[objs.length - 1].time; const times = objs.map(o => o.time); for (let i = 0; i < objs.length; i++) { const o = objs[i]; o.time = t0 + t1 - times[i]; if (o.objType === 'slider') { o.time -= o.duration; o.points.reverse(); o.x = o.points[0].x; o.y = o.points[0].y; } } this.bm.hitObjects.sort((a, b) => a.time - b.time); this.changed(); },
    sliderToStream() { const objs = this.selected().filter(o => o.objType === 'slider'); if (!objs.length) return; this.pushUndo(); for (const s of objs) { const tick = this.tick(s.time); const n = Math.max(1, Math.round(s.duration / tick)); const idx = this.bm.hitObjects.indexOf(s); const circles = []; for (let i = 0; i <= n; i++) { const t = s.time + i * s.duration / n; const prog = (i / n) * s.repeats; const span = Math.floor(prog) % 2; let f = prog - Math.floor(prog); if (i === n) f = s.repeats % 2; if (span === 1) f = 1 - f; const p = G.pathAt(s.path, f * s.length); circles.push({ x: Math.round(p.x), y: Math.round(p.y), time: Math.round(t), type: 1, newCombo: i === 0 && s.newCombo, comboSkip: 0, hitSound: s.hitSound, objType: 'circle', extras: Object.assign({}, s.extras) }); } this.bm.hitObjects.splice(idx, 1, ...circles); } this.selection.clear(); this.changed(); },
    resetCombos() { this.pushUndo(); this.bm.hitObjects.forEach((o, i) => { o.newCombo = i === 0; o.comboSkip = 0; }); this.changed(); },
    copy() { const objs = this.selected(); if (!objs.length) return; this.clipboard = { t0: objs[0].time, lines: objs.map(o => P.serializeHitObject(o)) }; W.App.toast(`${objs.length} object(s) copied`); },
    cut() { this.copy(); this.deleteSelected(); },
    paste() { if (!this.clipboard) return; this.pushUndo(); const off = this.snap(this.now) - this.clipboard.t0; const news = this.clipboard.lines.map(l => { const o = P.parseHitObject(l); o.time += off; if (o.endTime !== undefined && o.objType === 'spinner') o.endTime += off; return o; }); this.bm.hitObjects.push(...news); this.bm.hitObjects.sort((a, b) => a.time - b.time); this.changed(); this.select(news); },
    moveSelection(dx, dy) { const objs = this.selected(); for (const o of objs) { if (o.objType === 'spinner') continue; o.x += dx; o.y += dy; if (o.points) o.points.forEach(p => { p.x += dx; p.y += dy; }); } },
    // ---------- coordinates ----------
    resize() { const dpr = Math.min(2, devicePixelRatio || 1); for (const c of [this.canvas, this.objTl, this.overview]) { if (!c) continue; c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr; } this.dpr = dpr; const w = this.canvas.clientWidth, h = this.canvas.clientHeight; this.scale = Math.min((h - 40) / 384, (w - 40) / 512) * 0.92; this.offX = (w - 512 * this.scale) / 2; this.offY = (h - 384 * this.scale) / 2; },
    toScreen(x, y) { return { x: this.offX + x * this.scale, y: this.offY + y * this.scale }; },
    toField(sx, sy) { return { x: (sx - this.offX) / this.scale, y: (sy - this.offY) / this.scale }; },
    snapPos(p) { if (!this.gridSnap) return { x: Math.round(p.x), y: Math.round(p.y) }; const g = this.gridSize; return { x: U.clamp(Math.round(p.x / g) * g, 0, 512), y: U.clamp(Math.round(p.y / g) * g, 0, 384) }; },
    distSnapPos(p, time) { // snap distance from the previous object
      if (!this.distSnap) return p; const prev = this.bm.hitObjects.filter(o => o.time < time && o.objType !== 'spinner').pop(); if (!prev) return p;
      const px = prev.objType === 'slider' ? prev.finalX : prev.x, py = prev.objType === 'slider' ? prev.finalY : prev.y; const tp = this.tp(time);
      const dt = Math.max(1, time - B.endTime(prev)); const dist = this.distSpacing * this.bm.difficulty.SliderMultiplier * 100 * tp.svMult * dt / tp.beatLength; // osu distance spacing is per beat
      const ang = Math.atan2(p.y - py, p.x - px); const d = Math.min(dist, 600); return { x: Math.round(px + Math.cos(ang) * d), y: Math.round(py + Math.sin(ang) * d) };
    },
    // ---------- hit testing ----------
    objectAt(fp, time) {
      const r = this.radius; let best = null, bestD = Infinity;
      for (const o of this.bm.hitObjects) {
        if (!this.visibleAt(o, time)) continue; let d = Infinity;
        if (o.objType === 'spinner') { d = U.dist(fp.x, fp.y, 256, 192) <= 120 ? 90 : Infinity; }
        else if (o.objType === 'circle') d = U.dist(fp.x, fp.y, o.x, o.y) <= r ? U.dist(fp.x, fp.y, o.x, o.y) : Infinity;
        else { if (U.dist(fp.x, fp.y, o.x, o.y) <= r) d = U.dist(fp.x, fp.y, o.x, o.y); else if (o.path) { for (let i = 0; i < o.path.points.length; i += 2) { const q = o.path.points[i]; const dd = U.dist(fp.x, fp.y, q.x, q.y); if (dd <= r && dd < d) d = dd + 5; } } }
        const score = d + Math.abs(o.time - time) / 50; if (d < Infinity && score < bestD) { bestD = score; best = o; }
      }
      return best;
    },
    visibleAt(o, time) { const endT = B.endTime(o); return time >= o.time - this.preempt && time <= endT + 400; },
    anchorAt(fp) { // control point of a selected slider under the cursor
      for (const o of this.selected()) { if (o.objType !== 'slider') continue; for (let i = o.points.length - 1; i >= 0; i--) { if (U.dist(fp.x, fp.y, o.points[i].x, o.points[i].y) <= 8 / this.scale * 2) return { o, i }; } } return null;
    },
    // ---------- canvas input ----------
    bindCanvas() {
      const c = this.canvas; let drag = null;
      const fpOf = (e) => { const r = c.getBoundingClientRect(); return this.toField(e.clientX - r.left, e.clientY - r.top); };
      c.addEventListener('contextmenu', (e) => e.preventDefault());
      c.addEventListener('mousemove', (e) => { const fp = fpOf(e); this.cursorF = fp; this.cursorS = { x: e.clientX, y: e.clientY };
        if (drag) { if (drag.kind === 'move') { const dxr = fp.x - drag.start.x, dyr = fp.y - drag.start.y; const first = drag.objs[0]; let nx = drag.orig[0].x + dxr, ny = drag.orig[0].y + dyr; const sp = this.snapPos({ x: nx, y: ny }); const dx = sp.x - first.x, dy = sp.y - first.y; this.moveSelection(dx, dy); drag.moved = true; }
          else if (drag.kind === 'anchor') { const sp = this.snapPos(fp); const { o, i } = drag; o.points[i] = sp; if (i === 0) { o.x = sp.x; o.y = sp.y; } drag.moved = true; o.length = G.buildPath(o.curveType, o.points, 0).length; this.snapSliderLength(o); this.recompute(); }
          else if (drag.kind === 'box') drag.cur = fp; }
      });
      c.addEventListener('mousedown', (e) => {
        if (this.mode !== 'compose') return; A.ctx(); const fp = fpOf(e); const now = this.snap(this.now);
        if (e.button === 2) { if (this.drawing) { this.finishSlider(); return; } const o = this.objectAt(fp, this.now); if (o) { this.pushUndo(); this.bm.hitObjects = this.bm.hitObjects.filter(x => x !== o); this.selection.delete(o); this.changed(); } return; }
        if (e.button !== 0) return;
        if (this.tool === 'select') {
          const a = this.anchorAt(fp); if (a) { this.pushUndo(); drag = { kind: 'anchor', o: a.o, i: a.i }; return; }
          const o = this.objectAt(fp, this.now);
          if (o) { if (e.ctrlKey || e.shiftKey) { if (this.selection.has(o)) this.selection.delete(o); else this.selection.add(o); this.renderInspector(); } else if (!this.selection.has(o)) this.select([o]); const objs = this.selected(); drag = { kind: 'move', start: fp, objs, orig: objs.map(x => ({ x: x.x, y: x.y })), snap: this.snapshot() }; }
          else { if (!e.ctrlKey && !e.shiftKey) this.select([]); drag = { kind: 'box', start: fp, cur: fp, add: e.ctrlKey || e.shiftKey }; }
        } else if (this.tool === 'circle') { const p = this.distSnapPos(this.snapPos(fp), now); if (this.bm.hitObjects.some(o => Math.abs(o.time - now) < 2 && o.objType !== 'spinner')) { W.App.toast('An object already exists at this time', 'err'); return; } this.addObject({ x: p.x, y: p.y, time: now, type: 1, objType: 'circle' }); }
        else if (this.tool === 'slider') {
          const p = this.snapPos(fp);
          if (!this.drawing) { const p0 = this.distSnapPos(p, now); this.drawing = { time: now, points: [p0], lastClick: 0 }; }
          else { const last = this.drawing.points[this.drawing.points.length - 1]; const dbl = performance.now() - this.drawing.lastClick < 350 && U.dist(last.x, last.y, p.x, p.y) < 6; if (dbl) { this.drawing.points.push({ x: last.x, y: last.y }); } else this.drawing.points.push(p); this.drawing.lastClick = performance.now(); }
          if (!this.drawing.lastClick) this.drawing.lastClick = performance.now();
        } else if (this.tool === 'spinner') { const tp = this.tp(now); const end = this.snap(now + tp.beatLength * 2); this.addObject({ x: 256, y: 192, time: now, endTime: Math.max(now + 100, end), type: 8, objType: 'spinner', newCombo: true }); }
      });
      window.addEventListener('mouseup', this._mouseup = (e) => {
        if (!drag) return; const d = drag; drag = null;
        if (d.kind === 'move') { if (d.moved) { this.undoStack.push(d.snap); this.redoStack = []; this.dirty = true; this.changed(); } }
        else if (d.kind === 'anchor') { this.changed(); }
        else if (d.kind === 'box') { const x0 = Math.min(d.start.x, d.cur.x), x1 = Math.max(d.start.x, d.cur.x), y0 = Math.min(d.start.y, d.cur.y), y1 = Math.max(d.start.y, d.cur.y); if (x1 - x0 > 3 || y1 - y0 > 3) { const objs = this.bm.hitObjects.filter(o => this.visibleAt(o, this.now) && o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1); this.select(objs, d.add); } }
      });
      c.addEventListener('dblclick', (e) => { if (this.tool === 'select') { const fp = fpOf(e); const a = this.anchorAt(fp); if (a && a.i > 0 && a.i < a.o.points.length - 1) { this.pushUndo(); const pts = a.o.points; const prev = pts[a.i - 1]; if (prev.x === pts[a.i].x && prev.y === pts[a.i].y) pts.splice(a.i - 1, 1); else if (pts[a.i + 1] && pts[a.i + 1].x === pts[a.i].x && pts[a.i + 1].y === pts[a.i].y) pts.splice(a.i + 1, 1); else pts.splice(a.i, 0, { x: pts[a.i].x, y: pts[a.i].y }); this.changed(); } } });
      c.addEventListener('wheel', (e) => { e.preventDefault(); if (e.altKey) { this.distSpacing = U.clamp(Math.round((this.distSpacing - Math.sign(e.deltaY) * 0.1) * 10) / 10, 0.1, 5); this.updateToggles(); return; } if (e.ctrlKey) { const i = DIVISORS.indexOf(this.divisor); this.setDivisor(DIVISORS[U.clamp(i - Math.sign(e.deltaY), 0, DIVISORS.length - 1)]); return; } this.pause(); this.step(e.deltaY > 0 ? 1 : -1, e.shiftKey); }, { passive: false });
      // object timeline
      const tl = this.objTl; let tlDrag = null;
      tl.addEventListener('mousedown', (e) => { const r = tl.getBoundingClientRect(); const x = e.clientX - r.left; const t = this.tlTimeAt(x); const o = this.tlObjectAt(x, e.clientY - r.top); if (o && e.button === 0) { if (e.ctrlKey) { if (this.selection.has(o)) this.selection.delete(o); else this.selection.add(o); this.renderInspector(); } else this.select([o]); if (o.objType === 'slider' && Math.abs(x - this.tlX(o.endTime)) < 8) tlDrag = { kind: 'len', o, snap: this.snapshot() }; else tlDrag = { kind: 'objmove', o, snap: this.snapshot(), t0: t, orig: this.selected().map(s => s.time) }; } else if (e.button === 0) { tlDrag = { kind: 'scrub' }; this.pause(); this.seek(this.snap(t)); } else if (e.button === 2 && o) { this.pushUndo(); this.bm.hitObjects = this.bm.hitObjects.filter(x => x !== o); this.selection.delete(o); this.changed(); } });
      tl.addEventListener('contextmenu', (e) => e.preventDefault());
      tl.addEventListener('mousemove', (e) => { if (!tlDrag) return; const r = tl.getBoundingClientRect(); const t = this.tlTimeAt(e.clientX - r.left); if (tlDrag.kind === 'scrub') this.seek(this.snap(t)); else if (tlDrag.kind === 'len') { const o = tlDrag.o; const dur = Math.max(this.tick(o.time) / 2, this.snap(t) - o.time); o.length = Math.max(1, dur / o.repeats * o.velocity); tlDrag.moved = true; this.recompute(); } else if (tlDrag.kind === 'objmove') { const off = this.snap(t) - this.snap(tlDrag.t0); const objs = this.selected(); objs.forEach((s, i) => { const d = tlDrag.orig[i] + off - s.time; s.time += d; if (s.objType === 'spinner') s.endTime += d; }); tlDrag.moved = off !== 0; this.bm.hitObjects.sort((a, b) => a.time - b.time); this.recompute(); } });
      window.addEventListener('mouseup', this._tlup = () => { if (tlDrag && tlDrag.moved) { this.undoStack.push(tlDrag.snap); this.redoStack = []; this.changed(); } tlDrag = null; });
      tl.addEventListener('wheel', (e) => { e.preventDefault(); if (e.ctrlKey) { this.setZoom(this.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)); return; } this.pause(); this.step(e.deltaY > 0 ? 1 : -1, e.shiftKey); }, { passive: false });
      // overview
      const ov = this.overview; let ovDrag = false; const ovSeek = (e) => { const r = ov.getBoundingClientRect(); const t = (e.clientX - r.left) / r.width * (this.duration || this.audio.duration * 1000 || 1); this.seek(U.clamp(t, 0, this.duration || 1e9)); };
      ov.addEventListener('mousedown', (e) => { ovDrag = true; ovSeek(e); }); window.addEventListener('mousemove', this._ovmove = (e) => { if (ovDrag) ovSeek(e); }); window.addEventListener('mouseup', this._ovup = () => { ovDrag = false; });
    },
    snapSliderLength(o) { const tp = this.tp(o.time); const vel = this.bm.difficulty.SliderMultiplier * 100 * tp.svMult / tp.beatLength; const tick = tp.beatLength / this.divisor; const dur = Math.max(tick, Math.round(o.length / vel / tick) * tick); o.length = Math.max(1, dur * vel); },
    finishSlider() {
      const d = this.drawing; this.drawing = null; if (!d || d.points.length < 2) return;
      const pts = d.points; let curveType = 'B'; if (pts.length === 2) curveType = 'L'; else if (pts.length === 3 && !(pts[1].x === pts[0].x && pts[1].y === pts[0].y) && !(pts[2].x === pts[1].x && pts[2].y === pts[1].y)) curveType = 'P';
      const o = { x: pts[0].x, y: pts[0].y, time: d.time, type: 2, objType: 'slider', curveType, points: pts, repeats: 1, length: G.buildPath(curveType, pts, 0).length, edgeSounds: [0, 0], edgeSets: [[0, 0], [0, 0]] };
      if (o.length < 5) return; this.snapSliderLength(o); this.addObject(o);
    },
    tlX(t) { const w = this.objTl.clientWidth; return w / 2 + (t - this.now) * 0.16 * this.zoom; },
    tlTimeAt(x) { const w = this.objTl.clientWidth; return this.now + (x - w / 2) / (0.16 * this.zoom); },
    tlObjectAt(x, y) { const h = this.objTl.clientHeight; const r = h * 0.3; let best = null, bd = Infinity; for (const o of this.bm.hitObjects) { const x0 = this.tlX(o.time), x1 = this.tlX(B.endTime(o)); if (x < x0 - r || x > x1 + r) continue; const d = Math.abs(x - x0); if (d < bd) { bd = d; best = o; } } return best; },
    // ---------- keyboard ----------
    bindGlobal() {
      this._key = (e) => {
        if (!this.isActive || W.App.current !== 'editor') return; if (!$('#dialog').classList.contains('hidden')) return;
        const tag = e.target.tagName; const inInput = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA'; if (inInput && e.key !== 'Escape' && e.key !== 'F5') return;
        const k = e.key.toLowerCase(); const ctrl = e.ctrlKey || e.metaKey;
        if (ctrl) { const map = { z: () => this.undo(), y: () => this.redo(), a: () => this.select(this.bm.hitObjects), c: () => this.copy(), v: () => this.paste(), x: () => this.cut(), h: () => this.flip('h'), j: () => this.flip('v'), r: () => e.shiftKey ? this.rotateDialog() : this.rotate(90), g: () => this.reverseSelection(), f: () => this.sliderToStream(), s: () => e.shiftKey ? this.scaleDialog() : this.save(), d: () => { if (e.shiftKey) this.polygonDialog(); }, b: () => this.toggleBookmark(), n: () => this.openNew(), o: () => this.openDialog(), arrowleft: () => this.jumpBookmark(-1), arrowright: () => this.jumpBookmark(1) }; if (map[k]) { e.preventDefault(); map[k](); } return; }
        switch (e.key) {
          case ' ': e.preventDefault(); this.playing ? this.pause() : this.play(); break;
          case 'ArrowLeft': e.preventDefault(); this.pause(); this.step(-1, e.shiftKey); break; case 'ArrowRight': e.preventDefault(); this.pause(); this.step(1, e.shiftKey); break;
          case 'ArrowUp': e.preventDefault(); { const i = DIVISORS.indexOf(this.divisor); this.setDivisor(DIVISORS[Math.min(DIVISORS.length - 1, i + 1)]); } break; case 'ArrowDown': e.preventDefault(); { const i = DIVISORS.indexOf(this.divisor); this.setDivisor(DIVISORS[Math.max(0, i - 1)]); } break;
          case 'Home': this.pause(); this.seek(0); break; case 'End': this.pause(); this.seek(this.bm.hitObjects.length ? B.endTime(this.bm.hitObjects[this.bm.hitObjects.length - 1]) : 0); break;
          case 'Delete': case 'Backspace': if (!inInput) { e.preventDefault(); this.deleteSelected(); } break;
          case 'Escape': if (inInput) { e.target.blur(); break; } if (this.drawing) this.drawing = null; else if (this.selection.size) this.select([]); else if (this.mode !== 'compose') this.setMode('compose'); else this.close(); break;
          case 'Enter': if (this.drawing) this.finishSlider(); break;
          case 'F1': e.preventDefault(); this.helpDialog(); break; case 'F5': e.preventDefault(); this.testPlay(); break;
          case '1': this.setTool('select'); break; case '2': this.setTool('circle'); break; case '3': this.setTool('slider'); break; case '4': this.setTool('spinner'); break;
          case 'q': case 'Q': this.toggleNewCombo(); break; case 'w': case 'W': this.toggleHs('whistle'); break; case 'e': case 'E': this.toggleHs('finish'); break; case 'r': case 'R': this.toggleHs('clap'); break;
          case 'g': case 'G': this.cycleGrid(); break; case 't': case 'T': if (this.mode === 'timing') this.tap(); break;
        }
      };
      window.addEventListener('keydown', this._key); this._resize = () => this.resize(); window.addEventListener('resize', this._resize); this._docclick = () => this.closeMenus(); document.addEventListener('click', this._docclick);
    },
    unbindGlobal() { window.removeEventListener('keydown', this._key); window.removeEventListener('resize', this._resize); document.removeEventListener('click', this._docclick); },
    jumpBookmark(dir) { const bk = this.bm.editor.Bookmarks; if (!bk.length) return; const t = this.now; const next = dir > 0 ? bk.find(b => b > t + 1) : bk.slice().reverse().find(b => b < t - 1); if (next !== undefined) { this.pause(); this.seek(next); } },
    // ---------- frame ----------
    frame(loop) {
      if (!this.isActive || W.App.current !== 'editor' || loop !== this.loopId) return; // only one loop at a time
      const pnow = performance.now(); const dt = pnow - this.lastFrame; this.lastFrame = pnow;
      if (this.playing) { const prev = this.now; const t = this.clock.now(); if (this.audio.ended || (this.duration && t >= this.duration)) { this.pause(); } this.playHitsounds(prev, t); if (this.metronome) this.playMetronome(prev, t); }
      this.timeEl.textContent = U.fmtTime(this.now, true);
      const tp = this.tp(this.now); this.bpmEl.textContent = (Math.round(tp.bpm * 100) / 100) + ''; this.svEl.textContent = (Math.round(tp.svMult * 100) / 100) + 'x'; this.kiaiEl.textContent = tp.kiai ? '✦ kiai' : '';
      if (this.mode === 'compose') this.renderCanvas(); this.renderObjTimeline(); this.renderOverview();
      if (this.mode === 'timing' && this.timingTick) this.timingTick();
      requestAnimationFrame(() => this.frame(loop));
    },
    playHitsounds(t0, t1) { for (const o of this.bm.hitObjects) { if (o.time > t1) break; if (o.time >= t0 && o.time < t1) A.playHitsound(o, o.timing || this.tp(o.time), o.objType === 'slider' ? 0 : -1, undefined, o.x); if (o.objType === 'slider' && o.nested) for (const n of o.nested) { if (n.time >= t0 && n.time < t1 && n.type !== 'head') { if (n.type === 'tick') A.playTick(o.timing, n.x); else A.playHitsound(o, o.timing, n.type === 'end' ? o.repeats : n.span, undefined, n.x); } } } },
    playMetronome(t0, t1) { const tp = this.tp(t1); const base = tp.uninherited.time; const b0 = Math.ceil((t0 - base) / tp.beatLength), b1 = Math.floor((t1 - base) / tp.beatLength); for (let b = b0; b <= b1; b++) { A.play(((b % tp.meter) + tp.meter) % tp.meter === 0 ? 'metronome-high' : 'metronome', 0.8); } },
    // ---------- rendering: playfield ----------
    renderCanvas() {
      const c = this.canvas, ctx = c.getContext('2d'); const dpr = this.dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); const w = c.clientWidth, h = c.clientHeight; ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#1b1826'; ctx.fillRect(0, 0, w, h);
      if (!this.drawVideo(ctx, w, h) && this.showBg && this.bgImg) { const iw = this.bgImg.width, ih = this.bgImg.height; const s = Math.max(w / iw, h / ih); ctx.globalAlpha = 0.28; ctx.drawImage(this.bgImg, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s); ctx.globalAlpha = 1; }
      const o0 = this.toScreen(0, 0), o1 = this.toScreen(512, 384);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(o0.x, o0.y, o1.x - o0.x, o1.y - o0.y);
      // grid
      if (this.showGrid !== false) { ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.beginPath(); for (let x = 0; x <= 512; x += this.gridSize) { const p = this.toScreen(x, 0); ctx.moveTo(p.x, o0.y); ctx.lineTo(p.x, o1.y); } for (let y = 0; y <= 384; y += this.gridSize) { const p = this.toScreen(0, y); ctx.moveTo(o0.x, p.y); ctx.lineTo(o1.x, p.y); } ctx.stroke(); }
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); const cx = this.toScreen(256, 192); ctx.moveTo(cx.x, o0.y); ctx.lineTo(cx.x, o1.y); ctx.moveTo(o0.x, cx.y); ctx.lineTo(o1.x, cx.y); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.strokeRect(o0.x, o0.y, o1.x - o0.x, o1.y - o0.y);
      const now = this.now; const r = this.radius * this.scale;
      const vis = this.bm.hitObjects.filter(o => this.visibleAt(o, now));
      for (let i = vis.length - 1; i >= 0; i--) { const o = vis[i]; this.drawObject(ctx, o, now, r); }
      // follow lines between selected / all objects of same combo (light)
      if (this.drawing) this.drawDrawing(ctx, r);
      if (this.boxSel) { }
      // box selection
      const bs = this._box; if (bs) { }
      // cursor-coordinates status
      const fp = this.cursorF; this.statusEl.textContent = `${fp ? `x:${Math.round(fp.x)} y:${Math.round(fp.y)} · ` : ''}${U.fmtTime(now, true)} · ${this.selection.size} selected · ${this.bm.hitObjects.length} objects · 1/${this.divisor} · grid ${this.gridSize}${this.distSnap ? ` · dist ${this.distSpacing.toFixed(1)}x` : ''}`;
    },
    drawObject(ctx, o, now, r) {
      const past = now > B.endTime(o); const dtIn = o.time - now; let alpha = 1; if (dtIn > 0) alpha = U.clamp(1 - dtIn / this.preempt, 0.15, 1) * 0.9; if (past) alpha = U.clamp(1 - (now - B.endTime(o)) / 400, 0, 1) * 0.5;
      const sel = this.selection.has(o); const col = o.colour || [255, 102, 170];
      ctx.save(); ctx.globalAlpha = alpha;
      if (o.objType === 'spinner') { const c = this.toScreen(256, 192); const R = 160 * this.scale; ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.strokeStyle = sel ? '#ff66aa' : 'rgba(255,255,255,0.6)'; ctx.lineWidth = 4; ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `700 ${16 * this.scale}px "Exo 2"`; ctx.textAlign = 'center'; ctx.fillText(`spinner ${Math.round(o.endTime - o.time)} ms`, c.x, c.y - R - 8); ctx.restore(); return; }
      if (o.objType === 'slider' && o.path) {
        const pts = o.path.points; ctx.beginPath(); const p0 = this.toScreen(pts[0].x, pts[0].y); ctx.moveTo(p0.x, p0.y); for (let i = 1; i < pts.length; i++) { const p = this.toScreen(pts[i].x, pts[i].y); ctx.lineTo(p.x, p.y); }
        ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = r * 2; ctx.strokeStyle = sel ? '#ff66aa' : 'rgba(255,255,255,0.85)'; ctx.stroke(); ctx.lineWidth = r * 1.7; ctx.strokeStyle = U.rgb(U.darken(col, 0.3), 0.95); ctx.stroke();
        // ball position when playing
        if (now >= o.time && now <= o.endTime) { const t = (now - o.time) / o.spanDuration; const span = Math.floor(t); let f = t - span; if (span % 2 === 1) f = 1 - f; const bp = G.pathAt(o.path, f * o.length); const b = this.toScreen(bp.x, bp.y); ctx.beginPath(); ctx.arc(b.x, b.y, r * 0.9, 0, Math.PI * 2); ctx.fillStyle = U.rgb(U.lighten(col, 0.3)); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); }
        // end circle & repeat arrows
        const ep = this.toScreen(o.endX, o.endY); ctx.beginPath(); ctx.arc(ep.x, ep.y, r, 0, Math.PI * 2); ctx.fillStyle = U.rgb(U.darken(col, 0.6)); ctx.fill(); ctx.lineWidth = r * 0.14; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
        if (o.repeats > 1) { ctx.fillStyle = '#fff'; ctx.font = `800 ${r * 0.9}px "Exo 2"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('↺' + (o.repeats > 2 ? o.repeats - 1 : ''), ep.x, ep.y); }
        // ticks
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; for (const n of o.nested) { if (n.type !== 'tick' || n.span !== 0) continue; const p = this.toScreen(n.x, n.y); ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.12, 0, Math.PI * 2); ctx.fill(); }
        // control points when selected
        if (sel) { ctx.globalAlpha = 1; ctx.beginPath(); for (let i = 0; i < o.points.length; i++) { const p = this.toScreen(o.points[i].x, o.points[i].y); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); } ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke(); for (let i = 0; i < o.points.length; i++) { const p = this.toScreen(o.points[i].x, o.points[i].y); const red = (i > 0 && o.points[i - 1].x === o.points[i].x && o.points[i - 1].y === o.points[i].y) || (i < o.points.length - 1 && o.points[i + 1].x === o.points[i].x && o.points[i + 1].y === o.points[i].y); ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fillStyle = red ? '#ff4e4e' : '#fff'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke(); } }
      }
      // head circle
      const hp = this.toScreen(o.x, o.y); const g = ctx.createRadialGradient(hp.x - r * 0.25, hp.y - r * 0.25, r * 0.1, hp.x, hp.y, r); g.addColorStop(0, U.rgb(U.lighten(col, 0.35))); g.addColorStop(1, U.rgb(U.darken(col, 0.85)));
      ctx.beginPath(); ctx.arc(hp.x, hp.y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = r * 0.14; ctx.strokeStyle = sel ? '#ff66aa' : 'rgba(255,255,255,0.95)'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `600 ${r * 0.95}px "Exo 2"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.comboNumber, hp.x, hp.y + r * 0.04);
      if (o.hitSound & 14) { ctx.font = `700 ${r * 0.35}px "Exo 2"`; ctx.fillStyle = '#ffd94a'; ctx.fillText([(o.hitSound & 2) ? 'W' : '', (o.hitSound & 4) ? 'F' : '', (o.hitSound & 8) ? 'C' : ''].join(''), hp.x, hp.y + r * 0.72); }
      if (dtIn > 0 && dtIn < this.preempt) { ctx.beginPath(); ctx.arc(hp.x, hp.y, r * (1 + 2.5 * dtIn / this.preempt), 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = U.rgb(col, 0.8); ctx.stroke(); }
      if (o.newCombo && o.index > 0) { ctx.fillStyle = '#ffd94a'; ctx.font = `700 ${r * 0.4}px "Exo 2"`; ctx.fillText('NC', hp.x + r * 0.9, hp.y - r * 0.9); }
      ctx.restore();
    },
    drawDrawing(ctx, r) {
      const d = this.drawing; const pts = d.points.slice(); if (this.cursorF) pts.push(this.snapPos(this.cursorF));
      let ct = 'B'; if (pts.length === 2) ct = 'L'; else if (pts.length === 3) ct = 'P'; const path = G.buildPath(ct, pts, 0);
      ctx.save(); ctx.globalAlpha = 0.8; ctx.beginPath(); path.points.forEach((p, i) => { const s = this.toScreen(p.x, p.y); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = r * 2; ctx.strokeStyle = 'rgba(255,102,170,0.7)'; ctx.stroke();
      ctx.beginPath(); pts.forEach((p, i) => { const s = this.toScreen(p.x, p.y); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke();
      pts.forEach((p, i) => { const s = this.toScreen(p.x, p.y); const red = i > 0 && pts[i - 1].x === p.x && pts[i - 1].y === p.y; ctx.beginPath(); ctx.arc(s.x, s.y, 5, 0, Math.PI * 2); ctx.fillStyle = red ? '#ff4e4e' : '#fff'; ctx.fill(); });
      const tp = this.tp(d.time); const vel = this.bm.difficulty.SliderMultiplier * 100 * tp.svMult / tp.beatLength; const s0 = this.toScreen(pts[0].x, pts[0].y); ctx.fillStyle = '#fff'; ctx.font = '12px "Exo 2"'; ctx.textAlign = 'left'; ctx.fillText(`${Math.round(path.length)} px · ${Math.round(path.length / vel)} ms`, s0.x + r, s0.y - r); ctx.restore();
    },
    // ---------- rendering: object timeline ----------
    renderObjTimeline() {
      const c = this.objTl, ctx = c.getContext('2d'); const dpr = this.dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); const w = c.clientWidth, h = c.clientHeight; ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#15121e'; ctx.fillRect(0, 0, w, h);
      const pxMs = 0.16 * this.zoom; const t0 = this.now - w / 2 / pxMs, t1 = this.now + w / 2 / pxMs;
      // beat ticks
      const unin = this.bm.timingPoints.filter(t => t.uninherited);
      for (let i = 0; i < unin.length; i++) { const tp = unin[i]; const end = i + 1 < unin.length ? unin[i + 1].time : t1 + 1; const tick = tp.beatLength / this.divisor; if (tick < 2) continue; let k = Math.max(0, Math.floor((t0 - tp.time) / tick)); for (let t = tp.time + k * tick; t < Math.min(end, t1); t += tick, k++) { const beatFrac = (k % this.divisor) / this.divisor; let div = 1; for (const d of [1, 2, 4, 8, 16, 3, 6, 12]) { if (Math.abs(beatFrac * d - Math.round(beatFrac * d)) < 1e-6) { div = d; break; } } const x = this.tlX(t); const isBar = k % (this.divisor * tp.meter) === 0; ctx.fillStyle = isBar ? '#fff' : DIV_COLOURS[div] || '#888'; const hh = isBar ? h * 0.55 : div === 1 ? h * 0.4 : h * 0.22; ctx.fillRect(x, h - hh, isBar ? 2 : 1, hh); } }
      // kiai & breaks
      for (const b of this.bm.events.breaks) { const x0 = this.tlX(b.start), x1 = this.tlX(b.end); ctx.fillStyle = 'rgba(100,200,255,0.12)'; ctx.fillRect(x0, 0, x1 - x0, h); }
      for (const t of this.bm.timingPoints) { if (t.time < t0 - 10 || t.time > t1) continue; const x = this.tlX(t.time); ctx.fillStyle = t.uninherited ? '#ff4e4e' : '#7bd97a'; ctx.fillRect(x - 1, 0, 2, h * 0.3); ctx.font = '10px "Exo 2"'; ctx.fillStyle = t.uninherited ? '#ff8080' : '#a0f0a0'; ctx.textAlign = 'left'; ctx.fillText(t.uninherited ? `${Math.round(60000 / t.beatLength * 10) / 10} bpm` : `${Math.round(-100 / t.beatLength * 100)}%`, x + 3, 10); }
      for (const b of this.bm.editor.Bookmarks) { if (b < t0 || b > t1) continue; const x = this.tlX(b); ctx.fillStyle = '#4c9ee0'; ctx.fillRect(x - 1, 0, 2, h); }
      // objects
      const cy = h * 0.5, r = h * 0.28;
      for (const o of this.bm.hitObjects) { const te = B.endTime(o); if (te < t0 - 200 || o.time > t1 + 200) continue; const x0 = this.tlX(o.time), x1 = this.tlX(te); const col = o.colour || [255, 102, 170]; const sel = this.selection.has(o);
        if (o.objType !== 'circle') { ctx.fillStyle = o.objType === 'spinner' ? 'rgba(255,255,255,0.35)' : U.rgb(U.darken(col, 0.5), 0.9); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, cy - r, Math.max(2, x1 - x0), r * 2, r) : ctx.rect(x0, cy - r, Math.max(2, x1 - x0), r * 2); ctx.fill(); if (sel) { ctx.strokeStyle = '#ff66aa'; ctx.lineWidth = 2; ctx.stroke(); } if (o.objType === 'slider') { for (let k = 1; k < o.repeats; k++) { const xr = this.tlX(o.time + k * o.spanDuration); ctx.fillStyle = '#fff'; ctx.fillRect(xr - 1, cy - r * 0.6, 2, r * 1.2); } ctx.beginPath(); ctx.arc(x1, cy, r * 0.7, 0, Math.PI * 2); ctx.fillStyle = U.rgb(col); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); } }
        if (o.objType !== 'spinner') { ctx.beginPath(); ctx.arc(x0, cy, r, 0, Math.PI * 2); ctx.fillStyle = U.rgb(col); ctx.fill(); ctx.lineWidth = sel ? 3 : 2; ctx.strokeStyle = sel ? '#ff66aa' : '#fff'; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = `700 ${r * 0.9}px "Exo 2"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.comboNumber, x0, cy + 1); if (o.newCombo) { ctx.fillStyle = '#ffd94a'; ctx.fillRect(x0 - r, cy - r - 4, r * 2, 2); } }
        else { ctx.fillStyle = '#fff'; ctx.font = `700 10px "Exo 2"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('spin', (x0 + x1) / 2, cy); }
      }
      // playhead
      ctx.fillStyle = '#ff66aa'; ctx.fillRect(w / 2 - 1, 0, 2, h); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '10px "Exo 2"'; ctx.textAlign = 'right'; ctx.fillText(`zoom ${this.zoom.toFixed(2)}x`, w - 6, 10);
    },
    // ---------- rendering: overview ----------
    renderOverview() {
      const c = this.overview, ctx = c.getContext('2d'); const dpr = this.dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); const w = c.clientWidth, h = c.clientHeight; ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#0f0c16'; ctx.fillRect(0, 0, w, h);
      const dur = this.duration || (this.audio && this.audio.duration * 1000) || 1; const X = (t) => t / dur * w;
      if (this.peaks) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; const n = this.peaks.length; for (let x = 0; x < w; x++) { const i = Math.floor(x / w * n); const v = this.peaks[i] * (h - 6); ctx.fillRect(x, h / 2 - v / 2, 1, Math.max(1, v)); } }
      for (const b of this.bm.events.breaks) { ctx.fillStyle = 'rgba(100,200,255,0.2)'; ctx.fillRect(X(b.start), 0, X(b.end) - X(b.start), h); }
      const kiais = this.bm.timingPoints; for (let i = 0; i < kiais.length; i++) { if (kiais[i].effects & 1) { const end = kiais[i + 1] ? kiais[i + 1].time : dur; ctx.fillStyle = 'rgba(255,217,74,0.18)'; ctx.fillRect(X(kiais[i].time), 0, X(end) - X(kiais[i].time), h); } }
      for (const t of this.bm.timingPoints) { ctx.fillStyle = t.uninherited ? '#ff4e4e' : 'rgba(123,217,122,0.7)'; ctx.fillRect(X(t.time), 0, 1, t.uninherited ? h : h * 0.35); }
      ctx.fillStyle = 'rgba(255,102,170,0.7)'; for (const o of this.bm.hitObjects) ctx.fillRect(X(o.time), h - 5, 1, 5);
      for (const b of this.bm.editor.Bookmarks) { ctx.fillStyle = '#4c9ee0'; ctx.fillRect(X(b) - 1, 0, 2, h); }
      ctx.fillStyle = '#fff'; ctx.fillRect(X(this.now) - 1, 0, 2, h);
    },
    // ---------- help ----------
    helpDialog() {
      const rows = [['Space', 'Play / pause'], ['← →', 'Step one tick (Shift: one beat)'], ['↑ ↓', 'Change beat snap divisor'], ['Wheel', 'Seek · Ctrl: beat snap · Alt: distance spacing'], ['1 2 3 4', 'Tools: select, circle, slider, spinner'], ['Q', 'New combo'], ['W E R', 'Whistle / Finish / Clap'], ['G', 'Grid size'], ['Del', 'Delete selection'], ['Ctrl+Z / Y', 'Undo / redo'], ['Ctrl+C / V / X', 'Copy / paste / cut'], ['Ctrl+A', 'Select all'], ['Ctrl+H / J', 'Flip horizontally / vertically'], ['Ctrl+R', 'Rotate 90° (Shift: custom angle)'], ['Ctrl+G', 'Reverse selection in time'], ['Ctrl+F', 'Convert slider to stream'], ['Ctrl+B', 'Bookmark · Ctrl+← →: jump between bookmarks'], ['Ctrl+S', 'Save'], ['F5', 'Test play'], ['T (Timing mode)', 'Tap BPM'], ['Right-click', 'Delete object / finish slider'], ['Esc', 'Cancel / deselect / exit']];
      W.App.dialog({ title: 'Editor shortcuts', body: el('div', { class: 'help-grid' }, rows.map(r => el('div', {}, el('span', {}, el('span', { class: 'kbd' }, r[0])), el('span', {}, r[1])))), actions: [{ label: 'Close', cls: 'pink' }] });
    }
  };
  W.Editor = Ed;
})(window.WOSU);
