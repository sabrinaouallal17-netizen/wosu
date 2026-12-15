// WOSU! - editor: osu!-style dropdown menus, pattern templates, background video, publishing
(function (W) {
  const U = W.U, B = W.Beatmap, A = W.Audio, P = W.Parser, G = U.geom; const $ = U.$, el = U.el; const Ed = W.Editor;
  const DIVS = [1, 2, 3, 4, 6, 8, 12, 16];

  // ---------- menu definitions (rebuilt each time a menu opens, so checks stay current) ----------
  Ed.menuDefs = function () {
    const sel = () => this.selection.size > 0, on = W.Online;
    return [
      ['File', [
        { l: 'New beatmap…', k: 'Ctrl+N', f: () => this.openNew() },
        { l: 'Open another map…', k: 'Ctrl+O', f: () => this.openDialog() },
        '-',
        { l: 'Save', k: 'Ctrl+S', f: () => this.save() },
        { l: 'Save as new difficulty…', f: () => this.saveAsNewDiff() },
        '-',
        { l: 'Export .osu file', f: () => this.exportOsu() },
        { l: 'Export beatmap as .osz', f: () => this.exportOsz() },
        '-',
        { l: 'Change song…', f: () => this.pickAudio() },
        { l: 'Publish to the Workshop…', f: () => this.publishWorkshop() },
        ...(on.isOwner ? [{ l: 'Publish as an official map', f: () => this.publish() }] : []),
        '-',
        { l: 'Test play', k: 'F5', f: () => this.testPlay() },
        { l: 'Exit editor', k: 'Esc', f: () => this.close() }]],
      ['Edit', [
        { l: 'Undo', k: 'Ctrl+Z', f: () => this.undo(), d: () => !this.undoStack.length },
        { l: 'Redo', k: 'Ctrl+Y', f: () => this.redo(), d: () => !this.redoStack.length },
        '-',
        { l: 'Cut', k: 'Ctrl+X', f: () => this.cut(), d: () => !sel() },
        { l: 'Copy', k: 'Ctrl+C', f: () => this.copy(), d: () => !sel() },
        { l: 'Paste', k: 'Ctrl+V', f: () => this.paste(), d: () => !this.clipboard },
        { l: 'Delete', k: 'Del', f: () => this.deleteSelected(), d: () => !sel() },
        { l: 'Select all', k: 'Ctrl+A', f: () => this.select(this.bm.hitObjects) },
        { l: 'Deselect all', k: 'Esc', f: () => this.select([]), d: () => !sel() },
        '-',
        { l: 'Flip horizontally', k: 'Ctrl+H', f: () => this.flip('h'), d: () => !sel() },
        { l: 'Flip vertically', k: 'Ctrl+J', f: () => this.flip('v'), d: () => !sel() },
        { l: 'Rotate 90°', k: 'Ctrl+R', f: () => this.rotate(90), d: () => !sel() },
        { l: 'Rotate…', k: 'Ctrl+Shift+R', f: () => this.rotateDialog(), d: () => !sel() },
        { l: 'Scale…', k: 'Ctrl+Shift+S', f: () => this.scaleDialog(), d: () => !sel() },
        { l: 'Reverse selection', k: 'Ctrl+G', f: () => this.reverseSelection(), d: () => !sel() },
        { l: 'Convert slider to stream', k: 'Ctrl+F', f: () => this.sliderToStream(), d: () => !this.selected().some(o => o.objType === 'slider') },
        '-',
        { l: 'New combo', k: 'Q', f: () => this.toggleNewCombo(), c: () => sel() ? this.selected()[0].newCombo : this.newCombo },
        { l: 'Reset all combos', f: () => this.resetCombos() }]],
      ['View', [
        { h: 'Mode' },
        ...[['compose', 'Compose'], ['design', 'Design'], ['timing', 'Timing'], ['setup', 'Song Setup'], ['verify', 'Verify']].map(([m, l]) => ({ l, f: () => this.setMode(m), c: () => this.mode === m })),
        '-',
        { l: 'Show background', f: () => { this.showBg = !this.showBg; }, c: () => this.showBg },
        { l: 'Show video', f: () => { this.showVideo = !this.showVideo; }, c: () => this.showVideo, d: () => !this.bm.events.video },
        { l: 'Show grid', f: () => { this.showGrid = !this.showGrid; }, c: () => this.showGrid },
        '-',
        { l: 'Timeline zoom in', k: 'Ctrl+Wheel', f: () => this.setZoom(this.zoom * 1.25) },
        { l: 'Timeline zoom out', f: () => this.setZoom(this.zoom / 1.25) },
        { l: 'Reset zoom', f: () => this.setZoom(1) }]],
      ['Compose', [
        { h: 'Tools' },
        ...[['select', 'Select', '1'], ['circle', 'Circle', '2'], ['slider', 'Slider', '3'], ['spinner', 'Spinner', '4']].map(([t, l, k]) => ({ l, k, f: () => { this.setMode('compose'); this.setTool(t); }, c: () => this.tool === t })),
        '-',
        { h: 'Beat snap' },
        ...DIVS.map(d => ({ l: '1/' + d, f: () => this.setDivisor(d), c: () => this.divisor === d })),
        '-',
        { l: 'Grid snap', f: () => { this.gridSnap = !this.gridSnap; this.updateToggles(); }, c: () => this.gridSnap },
        { l: 'Distance snap', f: () => { this.distSnap = !this.distSnap; this.updateToggles(); }, c: () => this.distSnap },
        { l: 'Cycle grid size', k: 'G', f: () => this.cycleGrid() },
        '-',
        { l: 'Polygon circles…', k: 'Ctrl+Shift+D', f: () => this.polygonDialog() },
        { l: 'Resnap selected objects', f: () => this.resnap(true), d: () => !sel() },
        { l: 'Resnap all objects', f: () => this.resnap(false) }]],
      ['Patterns', [
        { h: 'Inserted at current time' },
        { l: 'Triangle (3 circles)', f: () => this.insertPattern('poly', 3) },
        { l: 'Square (4 circles)', f: () => this.insertPattern('poly', 4) },
        { l: 'Pentagon (5 circles)', f: () => this.insertPattern('poly', 5) },
        { l: '5-point star', f: () => this.insertPattern('star', 5) },
        { l: 'Hexagon (6 circles)', f: () => this.insertPattern('poly', 6) },
        '-',
        { l: '8-note stream', f: () => this.insertPattern('stream', 8) },
        { l: '16-note stream', f: () => this.insertPattern('stream', 16) },
        { l: 'Circular stream (12 notes)', f: () => this.insertPattern('cstream', 12) },
        { l: 'Back-and-forth jumps (8 notes)', f: () => this.insertPattern('jumps', 8) },
        '-',
        { l: 'Straight slider', f: () => this.insertPattern('slider-line') },
        { l: 'Arc slider', f: () => this.insertPattern('slider-arc') },
        { l: 'Wave slider', f: () => this.insertPattern('slider-wave') },
        { l: 'Reverse slider', f: () => this.insertPattern('slider-repeat') },
        '-',
        { l: 'One-bar spinner', f: () => this.insertPattern('spinner') }]],
      ['Design', [
        { l: 'Add break here', f: () => { this.setMode('design'); this.addBreakHere(); } },
        { l: 'Toggle kiai here', f: () => this.toggleKiaiHere() },
        '-',
        { l: 'Choose background…', f: () => this.pickBackground() },
        { l: 'Choose video…', f: () => this.pickVideo() },
        { l: 'Remove video', f: () => this.removeVideo(), d: () => !this.bm.events.video },
        '-',
        { l: 'Combo colours…', f: () => { this.setupTab = 'colours'; this.setMode('setup'); } }]],
      ['Timing', [
        { l: 'Add timing point here', f: () => this.addTimingPoint(true) },
        { l: 'Add inherited point (SV) here', f: () => this.addTimingPoint(false) },
        { l: 'Open Timing panel', f: () => this.setMode('timing') },
        '-',
        { l: 'Metronome', f: () => { this.metronome = !this.metronome; if (this.metroBtn) this.metroBtn.classList.toggle('on', this.metronome); }, c: () => this.metronome },
        { l: 'Offset all objects…', f: () => { this.setMode('timing'); const b = U.$$('.btn', this.panelEl).find(x => /Offset all/.test(x.textContent)); if (b) b.click(); } },
        '-',
        { h: 'Playback rate' },
        ...[0.25, 0.5, 0.75, 1].map(r => ({ l: Math.round(r * 100) + ' %', f: () => this.setRate(r), c: () => this.rate === r }))]],
      ['Help', [
        { l: 'Keyboard shortcuts…', k: 'F1', f: () => this.helpDialog() },
        { l: 'About wosu!', f: () => W.UI.Help.open() }]]
    ];
  };
  Ed.buildMenus = function () {
    const frag = []; this.menuEls = [];
    for (const [title] of this.menuDefs()) {
      const dd = el('div', { class: 'ed-dd', role: 'menu' }); const m = el('div', { class: 'ed-menu', role: 'menuitem', 'aria-haspopup': 'true' }, el('span', {}, title), dd);
      const fill = () => {
        dd.innerHTML = ''; const def = this.menuDefs().find(d => d[0] === title); if (!def) return;
        for (const it of def[1]) {
          if (it === '-') { dd.append(el('div', { class: 'sep' })); continue; }
          if (it.h) { dd.append(el('div', { class: 'hd' }, it.h)); continue; }
          const dis = it.d && it.d(); const chk = it.c ? it.c() : null;
          const row = el('div', { class: 'it' + (dis ? ' disabled' : '') + (chk ? ' checked' : ''), role: it.c ? 'menuitemcheckbox' : 'menuitem' }, el('span', { class: 'ck' }, chk ? '✓' : ''), el('span', { class: 'lb' }, it.l), el('span', { class: 'kb' }, it.k || ''));
          if (!dis) row.addEventListener('click', (e) => { e.stopPropagation(); this.closeMenus(); try { it.f(); } catch (err) { console.error(err); W.App.toast('Error: ' + err.message, 'err'); } });
          dd.append(row);
        }
      };
      m.addEventListener('click', (e) => { e.stopPropagation(); const was = m.classList.contains('open'); this.closeMenus(); if (!was) { fill(); m.classList.add('open'); } });
      m.addEventListener('mouseenter', () => { if (U.$('.ed-menu.open') && !m.classList.contains('open')) { this.closeMenus(); fill(); m.classList.add('open'); } });
      frag.push(m); this.menuEls.push(m);
    }
    return frag;
  };
  // run a menu entry by path (used by tests and shortcuts)
  Ed.runMenu = function (menu, label) { const def = this.menuDefs().find(d => d[0] === menu); const it = def && def[1].find(i => i && i.l === label); if (!it) throw new Error('menu not found: ' + menu + ' > ' + label); if (it.d && it.d()) return false; it.f(); return true; };

  // ---------- helpers used by menus ----------
  Ed.setRate = function (r) { this.rate = r; this.clock.setRate(r); U.$$('[data-rate]').forEach(x => x.classList.toggle('on', +x.dataset.rate === r)); if (this.video) this.video.playbackRate = r; };
  Ed.addTimingPoint = function (red) { const c = this.tp(this.now); this.pushUndo(); this.bm.timingPoints.push({ time: Math.round(this.now), beatLength: red ? c.beatLength : -100 / c.svMult, meter: c.meter, sampleSet: c.sampleSet, sampleIndex: c.sampleIndex || 0, volume: c.volume, uninherited: red, effects: c.kiai ? 1 : 0 }); this.bm.timingPoints.sort((a, b) => a.time - b.time || (b.uninherited ? 1 : 0) - (a.uninherited ? 1 : 0)); this.changed(); if (this.mode === 'timing') this.renderPanel(); W.App.toast(red ? 'Timing point added' : 'Inherited point added', 'ok'); };
  Ed.toggleKiaiHere = function () { const c = this.tp(this.now); this.pushUndo(); const inh = c.inherited; if (inh && Math.abs(inh.time - this.now) < 5) inh.effects ^= 1; else { this.bm.timingPoints.push({ time: Math.round(this.now), beatLength: -100 / c.svMult, meter: c.meter, sampleSet: c.sampleSet, sampleIndex: 0, volume: c.volume, uninherited: false, effects: c.kiai ? 0 : 1 }); this.bm.timingPoints.sort((a, b) => a.time - b.time || (b.uninherited ? 1 : 0) - (a.uninherited ? 1 : 0)); } this.changed(); W.App.toast(this.tp(this.now + 1).kiai ? 'Kiai enabled here' : 'Kiai disabled here', 'ok'); };
  Ed.addBreakHere = function () { const bm = this.bm, t = this.now; const prev = bm.hitObjects.filter(o => B.endTime(o) < t).pop(); const next = bm.hitObjects.find(o => o.time > t); if (!prev || !next) { W.App.toast('Place the playhead between two objects', 'err'); return; } const start = B.endTime(prev) + 200, end = next.time - this.preempt; if (end - start < 650) { W.App.toast('Not enough room for a break here', 'err'); return; } this.pushUndo(); bm.events.breaks.push({ start: Math.round(start), end: Math.round(end) }); bm.events.breaks.sort((a, b) => a.start - b.start); this.changed(); if (this.mode === 'design') this.renderPanel(); W.App.toast('Break added', 'ok'); };
  Ed.clampPos = (p) => ({ x: Math.round(U.clamp(p.x, 0, 512)), y: Math.round(U.clamp(p.y, 0, 384)) });
  Ed.scaleDialog = function () { const inp = el('input', { type: 'number', value: 120, min: 10, max: 400 }); W.App.dialog({ title: 'Scale', body: el('div', { class: 'field' }, el('label', {}, 'Scale (%)'), inp), actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Around playfield center', cls: 'blue', onClick: () => this.scaleSelection((parseFloat(inp.value) || 100) / 100, { x: 256, y: 192 }) }, { label: 'Around selection', cls: 'pink', onClick: () => this.scaleSelection((parseFloat(inp.value) || 100) / 100) }] }); };
  Ed.scaleSelection = function (f, about) { const objs = this.selected().filter(o => o.objType !== 'spinner'); if (!objs.length) return; this.pushUndo(); const c = about || this.selectionCenter(objs); const sp = (p) => { const q = this.clampPos({ x: c.x + (p.x - c.x) * f, y: c.y + (p.y - c.y) * f }); p.x = q.x; p.y = q.y; }; for (const o of objs) { sp(o); if (o.points) { o.points.forEach(sp); o.points[0].x = o.x; o.points[0].y = o.y; o.length = G.buildPath(o.curveType, o.points, 0).length; this.snapSliderLength(o); } } this.changed(); };
  Ed.resnap = function (onlySel) { const objs = onlySel ? this.selected() : this.bm.hitObjects; if (!objs.length) return; this.pushUndo(); let moved = 0; for (const o of objs) { const t = this.snap(o.time); if (t !== o.time) moved++; if (o.objType === 'spinner') { o.endTime = Math.max(t + 100, this.snap(o.endTime)); } o.time = t; if (o.objType === 'slider') this.snapSliderLength(o); } this.bm.hitObjects.sort((a, b) => a.time - b.time); this.changed(); W.App.toast(`${moved} object(s) resnapped to 1/${this.divisor}`, 'ok'); };
  Ed.polygonDialog = function () {
    const f = (label, val, attrs = {}) => { const i = el('input', Object.assign({ type: 'number', value: val }, attrs)); return [i, el('div', { class: 'field' }, el('label', {}, label), i)]; };
    const [n, nf] = f('Number of circles', 6, { min: 3, max: 32 }), [r, rf] = f('Radius (px)', 100, { min: 10, max: 190 }), [a, af] = f('Start angle (°)', -90), [d, df] = f('Spacing (1/x of a beat)', this.divisor, { min: 1, max: 16 });
    W.App.dialog({ title: 'Polygon circles', body: el('div', {}, el('div', { class: 'field-row' }, nf, rf), el('div', { class: 'field-row' }, af, df)), actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Insert', cls: 'pink', onClick: () => this.insertPolygon(U.clamp(parseInt(n.value) || 6, 3, 32), U.clamp(parseFloat(r.value) || 100, 10, 190), parseFloat(a.value) || 0, U.clamp(parseInt(d.value) || this.divisor, 1, 16)) }] });
  };
  Ed.insertPolygon = function (count, radius, startDeg, div, order) {
    const t0 = this.snap(this.now); const tp = this.tp(t0); const step = tp.beatLength / div; const c = { x: 256, y: 192 }; const objs = [];
    const idx = order || [...Array(count).keys()];
    idx.forEach((k, i) => { const ang = (startDeg + 360 * k / count) * Math.PI / 180; const p = this.clampPos({ x: c.x + Math.cos(ang) * radius, y: c.y + Math.sin(ang) * radius }); objs.push({ x: p.x, y: p.y, time: Math.round(t0 + i * step), type: 1, objType: 'circle' }); });
    this.insertObjects(objs);
  };
  Ed.insertObjects = function (objs) {
    if (!objs.length) return; const t0 = objs[0].time, t1 = Math.max(...objs.map(o => o.endTime || o.time));
    const clash = this.bm.hitObjects.some(o => B.endTime(o) >= t0 - 2 && o.time <= t1 + 2); if (clash) W.App.toast('Warning: there were already objects in this range', 'err');
    this.pushUndo();
    objs.forEach((o, i) => { o.newCombo = i === 0; o.comboSkip = 0; o.hitSound = o.hitSound || 0; o.extras = { sampleSet: this.sampleSet, additionSet: this.addSet, customIndex: 0, volume: 0, filename: '' }; if (o.objType === 'slider') { o.edgeSounds = o.edgeSounds || new Array(o.repeats + 1).fill(0); o.edgeSets = o.edgeSets || new Array(o.repeats + 1).fill(0).map(() => [0, 0]); } });
    this.bm.hitObjects.push(...objs); this.bm.hitObjects.sort((a, b) => a.time - b.time); this.changed(); this.select(objs); this.setMode('compose');
    W.App.toast(`${objs.length} object(s) inserted`, 'ok');
  };
  Ed.makeSlider = function (t, pts, curveType, repeats = 1, beats = 1) { const tp = this.tp(t); const vel = this.bm.difficulty.SliderMultiplier * 100 * tp.svMult / tp.beatLength; const points = pts.map(p => this.clampPos(p)); const full = G.buildPath(curveType, points, 0).length; const len = Math.min(full, vel * tp.beatLength * beats); const o = { x: points[0].x, y: points[0].y, time: t, type: 2, objType: 'slider', curveType, points, repeats, length: Math.max(10, len) }; return o; };
  Ed.insertPattern = function (kind, n) {
    const t0 = this.snap(this.now); const tp = this.tp(t0); const beat = tp.beatLength; const c = { x: 256, y: 192 }; const objs = [];
    const circ = (x, y, t) => { const p = this.clampPos({ x, y }); objs.push({ x: p.x, y: p.y, time: Math.round(t), type: 1, objType: 'circle' }); };
    switch (kind) {
      case 'poly': return this.insertPolygon(n, 110, -90, 2);
      case 'star': return this.insertPolygon(5, 130, -90, 2, [0, 2, 4, 1, 3]);
      case 'stream': { const step = beat / 4, len = 22; for (let i = 0; i < n; i++) circ(c.x - (n - 1) * len / 2 + i * len, c.y + Math.sin(i / 2) * 18, t0 + i * step); break; }
      case 'cstream': { const step = beat / 4; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i / n * Math.PI * 2; circ(c.x + Math.cos(a) * 80, c.y + Math.sin(a) * 80, t0 + i * step); } break; }
      case 'jumps': { const step = beat / 2; for (let i = 0; i < n; i++) circ(i % 2 ? 400 : 112, 120 + (i >> 1) * 48, t0 + i * step); break; }
      case 'slider-line': objs.push(this.makeSlider(t0, [{ x: 150, y: 192 }, { x: 362, y: 192 }], 'L', 1, 1)); break;
      case 'slider-arc': objs.push(this.makeSlider(t0, [{ x: 150, y: 240 }, { x: 256, y: 130 }, { x: 362, y: 240 }], 'P', 1, 1)); break;
      case 'slider-wave': objs.push(this.makeSlider(t0, [{ x: 110, y: 192 }, { x: 180, y: 110 }, { x: 250, y: 192 }, { x: 250, y: 192 }, { x: 320, y: 274 }, { x: 400, y: 192 }], 'B', 1, 2)); break;
      case 'slider-repeat': objs.push(this.makeSlider(t0, [{ x: 190, y: 192 }, { x: 322, y: 192 }], 'L', 3, 0.5)); break;
      case 'spinner': { const end = this.snap(t0 + beat * (tp.meter || 4)); objs.push({ x: 256, y: 192, time: t0, endTime: end, type: 8, objType: 'spinner' }); break; }
    }
    this.insertObjects(objs);
  };

  // ---------- background picture & video ----------
  Ed.pickFile = function (accept) { return new Promise(res => { const i = el('input', { type: 'file', accept }); i.addEventListener('change', () => res(i.files[0] || null)); i.click(); }); };
  Ed.safeName = (n) => n.replace(/[^\w.\- ]/g, '_');
  Ed.pickBackground = async function () { const f = await this.pickFile('image/*'); if (!f) return; this.setBackgroundFile(f); };
  Ed.setBackgroundFile = function (f) { const name = this.safeName(f.name); this.pendingFiles = this.pendingFiles || {}; this.pendingFiles[name] = f; this.bm.events.background = name; this.bgUrl = URL.createObjectURL(f); const img = new Image(); img.src = this.bgUrl; img.onload = () => { this.bgImg = img; }; this.dirty = true; this.updateTitle(); W.App.toast('Background changed. Save to keep it.', 'ok'); if (this.mode === 'setup') this.renderPanel(); };
  // ---------- song ----------
  Ed.pickAudio = async function () { const f = await this.pickFile('audio/mpeg,audio/ogg,audio/wav,.mp3,.ogg,.wav'); if (f) await this.setAudioFile(f); };
  Ed.setAudioFile = async function (f) {
    if (!/\.(mp3|ogg|wav)$/i.test(f.name)) { W.App.toast('Choose an MP3, OGG or WAV file', 'err'); return false; }
    let length; try { length = (await A.ctx().decodeAudioData(await f.arrayBuffer())).duration * 1000; } catch (e) { W.App.toast('This audio file cannot be read. Try another one.', 'err'); return false; }
    const at = this.now; this.pause(); const name = this.safeName(f.name); const bm = this.bm;
    if (this.pendingAudio && this.pendingFiles) delete this.pendingFiles[this.pendingAudio.name]; // replaced again before saving
    this.pendingFiles = this.pendingFiles || {}; this.pendingFiles[name] = f; if (this.pendingAudio) URL.revokeObjectURL(this.pendingAudio.url);
    this.pendingAudio = { name, url: URL.createObjectURL(f) }; bm.general.AudioFilename = name; if (bm.general.PreviewTime > length) bm.general.PreviewTime = -1;
    if (this.audio) { this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load(); }
    this.audio = new Audio(this.pendingAudio.url); this.audio.preload = 'auto'; this.audio.volume = Math.min(1, A.masterVolume * A.musicVolume);
    this.clock = new A.Clock(this.audio, this.rate); this.peaks = null; this.duration = length; this.seek(Math.min(at, length)); this.loadWaveform(this.pendingAudio.url);
    this.dirty = true; this.updateTitle(); if (this.mode === 'setup') this.renderPanel();
    const late = bm.hitObjects.filter(o => B.endTime(o) > length).length;
    W.App.dialog({ title: 'Song changed', body: el('div', {}, el('p', {}, late ? `${late} object${late === 1 ? ' is' : 's are'} after the end of the new song. Delete or move ${late === 1 ? 'it' : 'them'} before publishing.` : 'Your objects stay where they were.'), el('p', {}, 'If the new song has another rhythm, set its BPM and offset in Timing. Saving changes the song of every difficulty of this map.')), actions: [{ label: 'Stay here', cls: 'ghost' }, { label: 'Open Timing', cls: 'pink', onClick: () => this.setMode('timing') }] });
    return true;
  };
  Ed.pickVideo = async function () { const f = await this.pickFile('video/mp4,video/webm,.mp4,.webm'); if (!f) return; this.setVideoFile(f); };
  Ed.setVideoFile = function (f, offset) { const name = this.safeName(f.name); this.pendingFiles = this.pendingFiles || {}; this.pendingFiles[name] = f; this.bm.events.video = { offset: offset !== undefined ? offset : (this.bm.events.video ? this.bm.events.video.offset : 0), file: name }; this.dirty = true; this.updateTitle(); this.showVideo = true; this.loadVideo(); W.App.toast('Background video added. Save to keep it.', 'ok'); if (this.mode === 'setup' || this.mode === 'design') this.renderPanel(); };
  Ed.removeVideo = function () { this.bm.events.video = null; this.dirty = true; this.updateTitle(); this.unloadVideo(); W.App.toast('Video removed', 'ok'); if (this.mode === 'setup') this.renderPanel(); };
  Ed.videoUrl = function () {
    const v = this.bm.events.video; if (!v) return null;
    if (this.pendingFiles && this.pendingFiles[v.file]) return URL.createObjectURL(this.pendingFiles[v.file]);
    const mp4 = v.file.replace(/\.(avi|flv|mkv|wmv|mov|mpg|mpeg|webm|mp4)$/i, '.mp4');
    if (this.set.files) { if (this.set.files[v.file]) return this.set.fileUrl(v.file); if (this.set.files[mp4]) return this.set.fileUrl(mp4); return null; }
    if (this.set.videoUrl) return this.set.videoUrl; return (this.set.allFiles || []).includes(mp4) ? this.set.fileUrl(mp4) : null;
  };
  Ed.loadVideo = function () {
    this.unloadVideo(); const url = this.videoUrl(); if (!url) return;
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url; v.addEventListener('loadeddata', () => { this.videoReady = true; }); v.addEventListener('error', () => { this.videoReady = false; });
    this.video = v; this.videoReady = false; this.lastVideoSeek = 0;
  };
  Ed.unloadVideo = function () { if (this.video) { this.video.pause(); this.video.removeAttribute('src'); this.video.load(); } this.video = null; this.videoReady = false; };
  Ed.syncVideo = function () {
    const v = this.video; if (!v || !this.videoReady || !this.bm.events.video) return false; const target = (this.now - this.bm.events.video.offset) / 1000;
    if (target < 0 || (v.duration && target > v.duration)) { if (!v.paused) v.pause(); return false; }
    if (this.playing) { v.playbackRate = this.rate; if (v.paused) { v.currentTime = target; v.play().catch(() => { }); } else if (Math.abs(v.currentTime - target) > 0.2) v.currentTime = target; }
    else { if (!v.paused) v.pause(); const pn = performance.now(); if (Math.abs(v.currentTime - target) > 0.04 && pn - this.lastVideoSeek > 60 && !v.seeking) { v.currentTime = target; this.lastVideoSeek = pn; } }
    return true;
  };
  Ed.drawVideo = function (ctx, w, h) { if (!this.showVideo || !this.syncVideo()) return false; const v = this.video; const iw = v.videoWidth, ih = v.videoHeight; if (!iw) return false; const s = Math.max(w / iw, h / ih); ctx.globalAlpha = 0.45; ctx.drawImage(v, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s); ctx.globalAlpha = 1; return true; };

  // ---------- publishing to the Workshop (everyone): saves, then opens the upload page already filled in ----------
  Ed.publishWorkshop = async function () {
    if (this._publishing) return; if (!this.bm.hitObjects.length) { W.App.toast('Add some objects before publishing', 'err'); return; }
    this._publishing = true;
    try {
      this.pause(); if (this.dirty || this.set.source !== 'user') await this.save(); if (this.dirty) return; // the save failed and said why
      const set = this.set; const blob = await W.App.buildOsz(set); const name = `${set.meta.artist} - ${set.meta.title}.osz`.replace(/[\\/:*?"<>|]/g, '_');
      this.teardown(); W.App.show('workshop', { view: 'upload' }); W.UI.Workshop.pickFile(new File([blob], name, { type: 'application/octet-stream' }));
    } catch (e) { console.error(e); W.App.toast('Could not prepare the map: ' + e.message, 'err'); } finally { this._publishing = false; }
  };

  // ---------- official publishing (owner only) ----------
  Ed.publish = async function () {
    if (!W.Online.isOwner) { W.App.toast('Only an admin can publish official maps. Share yours in the Workshop.', 'err'); return; }
    if (this.dirty || this.set.source !== 'user') await this.save(); if (this.dirty) return;
    await W.App.publishSet(this.set);
  };
})(window.WOSU);
