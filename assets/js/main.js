// WOSU! - application shell: library, screens, background, music controller, dialogs
(function (W) {
  const U = W.U, B = W.Beatmap, A = W.Audio, S = W.Storage, P = W.Parser; const $ = U.$, el = U.el;
  const App = {
    settings: S.settings, library: [], current: 'intro', currentBg: null, game: null, lastPlay: null,
    async init() {
      this.bgImg = $('#bg-img'); this.bgVideo = $('#bg-video'); this.bgDim = $('#bg-dim'); this.sbCanvas = $('#sb-canvas');
      this.trailCanvas = $('#cursor-trail'); this.menuTrail = []; this.applyCursor();
      W.UI.Menu.init(); W.UI.Select.init();
      // intro: wait for a click (audio autoplay policy)
      const intro = $('#screen-intro'); const sub = intro.querySelector('.intro-sub');
      sub.textContent = 'loading beatmaps…';
      try { await this.loadLibrary((done, total) => { sub.textContent = `loading beatmaps… ${done}/${total}`; }); } catch (e) { console.error(e); this.toast('Could not load the library', 'err'); }
      sub.textContent = 'connecting…';
      try { await W.Cloud.init(); W.WS.watchStats(); } catch (e) { console.warn('cloud', e); }
      try { await W.Online.init(); if (W.Online.available) W.Online.refresh(); } catch (e) { console.warn('online', e); }
      sub.textContent = 'click anywhere to start';
      intro.addEventListener('click', () => this.begin(), { once: true });
      window.addEventListener('keydown', (e) => { if (this.current === 'intro' && e.key === 'Enter') this.begin(); });
      W.Screen.init(); this.bindGlobal(); this.updateUser(); this.frame(performance.now());
    },
    begin() {
      W.Screen.enter();
      A.ctx(); A.setVolumes(this.settings.masterVolume, this.settings.effectVolume, this.settings.musicVolume);
      $('#toolbar').classList.remove('hidden'); this.show('menu');
      const set = this.library[Math.floor(Math.random() * this.library.length)]; if (set) { this.currentBg = set.bgUrl; this.playPreview(set); this.setBackground(set.bgUrl, 0.72, false, true); }
      A.play('menuhit', 0.6);
    },
    // ---------- library ----------
    async loadLibrary(progress) {
      const lib = []; let idx = []; try { const r = await fetch('songs/index.json'); if (r.ok) idx = await r.json(); } catch (e) { idx = []; }
      let done = 0; const total = idx.reduce((a, s) => a + s.osu.length, 0);
      for (const s of idx) {
        const set = { id: s.id, source: 'official', publisher: s.publisher || 'WOSU! OFFICIALS', dir: s.dir, maps: [], fileUrl: (n) => `${s.dir}/${encodeURIComponent(n)}`, created: parseInt(s.id) || 0 };
        set.maps = (await Promise.all(s.osu.map(async (name) => {
          let map = null; try { const text = await (await fetch(set.fileUrl(name))).text(); map = this.buildMap(P.parse(text, name), name); } catch (e) { console.warn('map load failed', name, e); }
          progress && progress(++done, total); return map;
        }))).filter(Boolean);
        if (!set.maps.length) continue;
        this.finalizeSet(set, s.files || []); lib.push(set);
      }
      try { const users = await S.allSets(); for (const rec of users) { const set = this.buildUserSet(rec); if (set) lib.push(set); } } catch (e) { console.warn('user sets', e); }
      await Promise.all(lib.filter(s => s._load).map(s => s._load.catch(e => console.warn('user set', e)))); // build the whole library before anyone sees it
      const removed = new Set(this.settings.removedSets || []); this.library = lib.filter(s => !removed.has(s.id) && s.meta && s.maps.length);
    },
    // the video of one difficulty (maps can give a video to some difficulties and an image to others)
    videoFor(set, map) {
      const v = map && map.bm.events.video; if (!v) return null; const VEXT = /\.(mp4|webm|avi|flv|mkv|mov|m4v|wmv|mpg|mpeg)$/i;
      const names = set.files ? Object.keys(set.files) : (set.fileList || []); const low = (n) => n.toLowerCase().replace(/\\/g, '/'); const want = low(v.file);
      const name = names.find(n => low(n) === want) || names.find(n => /\.(mp4|webm)$/i.test(n) && low(n).replace(VEXT, '') === want.replace(VEXT, ''));
      if (name) return { url: set.fileUrl(name), offset: v.offset };
      return set.videoUrl ? { url: set.videoUrl, offset: v.offset } : null; // official sets list converted .mp4 files under the original name
    },
    buildMap(bm, fileName) { B.process(bm, []); return { bm, fileName, stats: B.stats(bm), stars: B.starRating(bm, []), bpm: B.bpmRange(bm) }; },
    finalizeSet(set, files) {
      const bm0 = set.maps[0].bm; set.meta = { title: bm0.metadata.Title, artist: bm0.metadata.Artist, creator: bm0.metadata.Creator, source: bm0.metadata.Source };
      set.audioUrl = set.fileUrl(bm0.general.AudioFilename);
      set.bgUrl = bm0.events.background ? set.fileUrl(bm0.events.background) : null;
      const vid = set.maps.map(m => m.bm.events.video).find(v => v);
      if (vid) { const mp4 = vid.file.replace(/\.(avi|flv|mkv|wmv|mov|mpg|mpeg|webm|mp4)$/i, '.mp4'); const has = files.includes(mp4) || (set.files && set.files[mp4]) || (set.files && set.files[vid.file]); if (has) { set.videoUrl = set.fileUrl(set.files && set.files[vid.file] && !set.files[mp4] ? vid.file : mp4); set.videoOffset = vid.offset; } }
      set.fileList = files.slice ? files.slice() : [];
      const osb = files.find(f => f.toLowerCase().endsWith('.osb')) || (set.files && Object.keys(set.files).find(f => f.toLowerCase().endsWith('.osb')));
      set.osbName = osb || null; set.hasStoryboard = !!osb || set.maps.some(m => m.bm.events.storyboard.length > 5);
      set.allFiles = files;
    },
    buildUserSet(rec) {
      const set = { id: rec.id, source: 'user', publisher: rec.workshop ? '@' + rec.workshop.uploader : ((rec.meta && rec.meta.creator) || this.settings.username), maps: [], files: rec.files, record: rec, created: rec.created || 0, urls: {} };
      set.fileUrl = (n) => { if (!n) return null; if (!set.urls[n] && set.files[n]) set.urls[n] = URL.createObjectURL(set.files[n]); return set.urls[n] || null; };
      for (const name of rec.osu) { const blob = rec.files[name]; if (!blob) continue; try { const text = blob._text || null; if (text) set.maps.push(this.buildMap(P.parse(text, name), name)); else set._pending = true; } catch (e) { console.warn(e); } }
      // Blobs need async text read: do it synchronously via cached text when saved; else load lazily
      if (set._pending) { set._load = Promise.all(rec.osu.map(async n => { const blob = rec.files[n]; if (!blob) return; const text = await blob.text(); set.maps.push(this.buildMap(P.parse(text, n), n)); })).then(() => { if (set.maps.length) this.finalizeSet(set, Object.keys(rec.files)); set._pending = false; }); return set; }
      if (!set.maps.length) return null; this.finalizeSet(set, Object.keys(rec.files)); return set;
    },
    async saveUserSet(rec) {
      rec.updated = Date.now(); if (!rec.created) rec.created = Date.now();
      await S.putSet(rec);
      this.library = this.library.filter(s => s.id !== rec.id);
      const set = this.buildUserSet(rec); if (set && set._load) await set._load; if (set && set.maps.length) this.library.push(set);
      if (set) set.publisher = rec.meta.creator || this.settings.username;
      return set;
    },
    async deleteUserSet(id) { await S.deleteSet(id); this.library = this.library.filter(s => s.id !== id); if (W.UI.Select.sel.set && W.UI.Select.sel.set.id === id) W.UI.Select.sel.set = null; if (this.current === 'select') W.UI.Select.enter(); this.toast('Beatmap deleted', 'ok'); },
    // remove a song from Play. Your own and Workshop maps are deleted from this browser; official maps are only hidden (Options > Maintenance brings them back)
    async removeFromLibrary(set) {
      if (!set) return false; if (this.library.length <= 1) { this.toast('Keep at least one song in your library', 'err'); return false; }
      const own = set.source === 'user' && !(set.record && set.record.workshop), ws = set.source === 'user' && !own;
      const text = own ? `${set.meta.title} is a map you made or imported. It will be deleted from this browser and cannot be brought back.` : ws ? `${set.meta.title} will be removed from Play. You can add it again from the Workshop.` : `${set.meta.title} will be removed from Play. You can bring it back in Options > Maintenance.`;
      const ok = await new Promise(res => this.dialog({ title: own ? 'Delete this map?' : 'Remove from your library?', body: el('p', {}, text), actions: [{ label: 'Cancel', cls: 'ghost', onClick: () => res(false) }, { label: own ? 'Delete' : 'Remove', cls: 'pink', onClick: () => res(true) }] }));
      if (!ok) return false;
      if (set.source === 'user') await S.deleteSet(set.id); else { const l = this.settings.removedSets = (this.settings.removedSets || []).filter(x => x !== set.id); l.push(set.id); S.saveSettings(); }
      const sel = W.UI.Select; const order = sel.sortedSets ? sel.sortedSets() : this.library; const i = order.indexOf(set);
      this.library = this.library.filter(s => s !== set);
      if (sel.sel.set === set) { const rest = order.filter(s => s !== set); const next = rest[Math.min(Math.max(i, 0), rest.length - 1)] || this.library[0]; sel.sel.set = next; sel.sel.map = next ? sel.defaultDiff(next) : 0; }
      if (this.previewSet === set) { this.stopMusic(); if (sel.sel.set) this.playPreview(sel.sel.set); }
      if (this.current === 'select') sel.enter();
      this.toast(own ? 'Map deleted' : 'Removed from your library', 'ok'); return true;
    },
    async restoreRemoved() { const n = (this.settings.removedSets || []).length; this.settings.removedSets = []; S.saveSettings(); this.toast(n ? `Bringing back ${n} song${n === 1 ? '' : 's'}…` : 'Nothing to bring back'); if (!n) return; const sel = W.UI.Select, id = sel.sel.set && sel.sel.set.id; await this.loadLibrary(); const keep = this.library.find(x => x.id === id) || this.library[0]; if (keep) { sel.sel.set = keep; sel.sel.map = sel.defaultDiff(keep); } if (this.current === 'select') sel.enter(); if (W.Online.available) W.Online.refresh(); this.toast(`${n} song${n === 1 ? '' : 's'} back in Play`, 'ok'); },
    async importOsz(file) {
      try {
        this.toast(`Importing ${file.name}…`); const files = await W.Zip.read(await file.arrayBuffer());
        const osuNames = Object.keys(files).filter(n => n.toLowerCase().endsWith('.osu')); if (!osuNames.length) throw new Error('no .osu file');
        const rec = { id: 'u' + U.uid(), osu: [], files: {}, created: Date.now() };
        for (const n in files) { const low = n.toLowerCase(); const type = low.endsWith('.osu') ? 'text/plain' : low.endsWith('.mp3') ? 'audio/mpeg' : low.endsWith('.ogg') ? 'audio/ogg' : low.endsWith('.jpg') || low.endsWith('.jpeg') ? 'image/jpeg' : low.endsWith('.png') ? 'image/png' : low.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream'; rec.files[n] = new Blob([files[n]], { type }); }
        let creator = '';
        for (const n of osuNames) { const text = new TextDecoder().decode(files[n]); const bm = P.parse(text, n); if (bm.general.Mode !== 0) continue; rec.osu.push(n); creator = bm.metadata.Creator; rec.meta = { title: bm.metadata.Title, artist: bm.metadata.Artist, creator, source: bm.metadata.Source }; }
        if (!rec.osu.length) throw new Error('no osu!standard difficulty in this file');
        const set = await this.saveUserSet(rec); set.publisher = creator || 'import';
        this.toast(`Imported: ${rec.meta.artist} - ${rec.meta.title} (${rec.osu.length} diff.)`, 'ok');
        if (this.current === 'select') { W.UI.Select.renderCarousel(); W.UI.Select.select(set, 0); W.UI.Select.scrollToSelected(); }
      } catch (e) { console.error(e); this.toast('Import failed: ' + e.message, 'err'); }
    },
    async buildOsz(set) {
      const entries = [];
      if (set.files) { for (const n in set.files) entries.push({ name: n, data: set.files[n] }); }
      else { const names = new Set(set.allFiles || []); for (const m of set.maps) names.add(m.fileName); for (const n of names) { const r = await fetch(set.fileUrl(n)); if (r.ok) entries.push({ name: n, data: new Uint8Array(await r.arrayBuffer()) }); } }
      return W.Zip.write(entries);
    },
    async publishSet(set) {
      if (!W.Online.isOwner) { this.toast('Only an admin can publish official maps. Share yours in the Workshop.', 'err'); return; }
      try { this.toast('Publishing…'); await W.Online.publish(set); this.toast(`Published for everyone: ${set.meta.title}`, 'ok'); } catch (e) { console.error(e); this.toast('Publishing failed: ' + e.message, 'err'); }
    },
    async unpublishSet(set) { if (!set.onlineRecord) return; if (!(await this.confirm('Unpublish?', `${set.meta.title} will no longer be visible to other players.`))) return; try { await W.Online.unpublish(set.onlineRecord.id); this.toast('Unpublished', 'ok'); } catch (e) { this.toast('Failed: ' + e.message, 'err'); } },
    async syncOnline(added, all) {
      const ids = new Set(all.map(r => 'w' + r.id)); const before = this.library.length;
      this.library = this.library.filter(s => s.source !== 'online' || ids.has(s.id));
      for (const r of added) {
        if (this.library.some(s => s.id === 'w' + r.id) || (this.settings.removedSets || []).includes('w' + r.id)) continue;
        try {
          const files = await W.Zip.read(await (await fetch(r.oszUrl)).arrayBuffer());
          const rec = { id: 'w' + r.id, osu: [], files: {}, meta: { title: r.title, artist: r.artist, creator: r.creator }, created: r.publishedAt || 0 };
          for (const n in files) { rec.files[n] = new Blob([files[n]]); if (n.toLowerCase().endsWith('.osu')) rec.osu.push(n); }
          const set = this.buildUserSet(rec); if (!set) continue; if (set._load) await set._load; if (!set.maps.length) continue;
          set.source = 'online'; set.publisher = 'WOSU! OFFICIALS'; set.onlineRecord = r; this.library.push(set);
        } catch (e) { console.warn('online set', r.title, e); }
      }
      if (this.current === 'select' && this.library.length !== before) W.UI.Select.renderCarousel();
    },
    // the uploader of a Workshop map can keep other players from editing it (their choice today, else the one saved with the map)
    canEdit(set) {
      const w = set && set.record && set.record.workshop; if (!w || String(w.uploader).toLowerCase() === String(W.Cloud.me()).toLowerCase()) return true;
      const m = W.WS.get(w.id); return m ? m.allowEdit : w.allowEdit !== false;
    },
    noEdit(set) { this.toast(`@${set.record.workshop.uploader} does not allow editing this map`, 'err'); },
    async exportSet(set) {
      if (!this.canEdit(set)) { this.noEdit(set); return; }
      try {
        const blob = await this.buildOsz(set); const a = el('a', { href: URL.createObjectURL(blob), download: `${set.meta.artist} - ${set.meta.title}.osz`.replace(/[\\/:*?"<>|]/g, '_') }); document.body.append(a); a.click(); a.remove(); this.toast('.osz export ready', 'ok');
      } catch (e) { this.toast('Export failed: ' + e.message, 'err'); }
    },
    mapKey(set, map) { return U.hash(set.id + '|' + map.fileName); },
    // ---------- screens ----------
    isActive(name) { return this.current === name; },
    show(name, opts = {}) {
      const prev = this.current; if (prev === name && name !== 'select') { }
      const prevEl = prev && prev !== name && prev !== 'intro' ? $('#screen-' + prev) : null;
      this.current = name;
      U.$$('.screen').forEach(s => { const on = s.id === 'screen-' + name; if (on) { s.classList.remove('fading'); s.classList.add('active'); } else if (s.classList.contains('active')) { s.classList.remove('active'); } });
      $('#toolbar').classList.toggle('hidden', name === 'play' || name === 'intro' || name === 'editor' || name === 'menu' || name === 'select' || name === 'workshop' || name === 'profile');
      if (name !== 'select' && W.UI.Mods.barOpen) W.UI.Mods.closeBar();
      $('#cursor').classList.toggle('hide', name === 'play'); document.body.classList.toggle('show-native-cursor', name === 'editor');
      this.setTriangles(name === 'menu' || name === 'select' || name === 'results');
      if (name !== 'play' && prev === 'play' && this.game) { this.game.stop(); this.game = null; }
      if (name !== 'select') W.Shuffle.cancel();
      if (name !== 'play') { W.Screen.release(); $('#bg-layer').classList.remove('failing'); this.hideVideo(); this.sbCanvas.classList.remove('on'); }
      if (prevEl && this.settings.transitions !== false) this.playTransition(prevEl, $('#screen-' + name));
      if (W.Dropdown) W.Dropdown.close();
      if (prev !== name) this.prevScreen = prev;
      if (prev === 'workshop' && name !== 'workshop') W.UI.Workshop.leave();
      if (prev === 'profile' && name !== 'profile') W.UI.Profile.leave();
      if (name === 'profile') W.UI.Profile.enter(opts);
      if (name === 'workshop') W.UI.Workshop.enter(opts);
      if (name === 'menu') W.UI.Menu.enter(); else if (name === 'select') W.UI.Select.enter(opts); else if (name === 'results') { this.bgDim.style.opacity = 0.6; }
      if (name === 'editor') { this.stopMusic(); }
      if (prev === 'editor' && name !== 'editor' && name !== 'play') { const s = W.UI.Select.sel.set; if (s) this.playPreview(s); }
    },
    setTriangles() { },
    playTransition(oldEl, newEl) {
      const bg = $('#bg-layer'); clearTimeout(this._trT); U.$$('.tr-old, .tr-new').forEach(e => e.classList.remove('tr-old', 'tr-new')); const old = $('#tr-ring'); if (old) old.remove();
      const p = this.lastPointer && performance.now() - this.lastPointer.t < 1500 ? this.lastPointer : { x: innerWidth / 2, y: innerHeight / 2 };
      const rs = document.documentElement.style; rs.setProperty('--tx', p.x + 'px'); rs.setProperty('--ty', p.y + 'px');
      void newEl.offsetWidth; oldEl.classList.add('tr-old'); newEl.classList.add('tr-new'); bg.classList.add('tr-new');
      const ring = el('div', { id: 'tr-ring' }); document.body.append(ring);
      this._trT = setTimeout(() => { oldEl.classList.remove('tr-old'); newEl.classList.remove('tr-new'); bg.classList.remove('tr-new'); ring.remove(); }, 600);
    },
    editCurrent() {
      const lib = this.library; if (!lib.length) { W.Editor.openNew(); return; }
      const sel = W.UI.Select.sel; const set = this.previewSet && lib.includes(this.previewSet) ? this.previewSet : (sel.set && lib.includes(sel.set) ? sel.set : lib[0]);
      let idx = sel.set === set ? sel.map : -1; if (idx < 0) { const sorted = set.maps.slice().sort((a, b) => a.stars.total - b.stars.total); idx = set.maps.indexOf(sorted[sorted.length - 1]); }
      W.Editor.open(set, idx);
    },
    applyCursor() { const s = this.settings; const cur = $('#cursor'); if (!cur) return; cur.style.setProperty('--cur-col', s.cursorColor || '#ff66aa'); const sz = 34 * (s.cursorSize || 1); cur.style.width = cur.style.height = sz + 'px'; cur.style.margin = (-sz / 2) + 'px 0 0 ' + (-sz / 2) + 'px'; const kind = s.cursorStyle || 'classic'; if (cur.dataset.kind !== kind) { cur.dataset.kind = kind; cur.innerHTML = W.Cursor.svg(kind); } },
    drawMenuTrail(t) {
      const c = this.trailCanvas; if (!c) return; const ctx = c.getContext('2d'); const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(innerWidth * dpr)) { c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr); }
      const off = this.current === 'play' || this.current === 'editor'; if (off) this.menuTrail.length = 0;
      if (off !== this.trailOff) { this.trailOff = off; c.style.display = off ? 'none' : ''; } // no full-screen layer over the game
      if (off || (this.menuTrail.length < 2 && this.trailClean)) return; this.trailClean = this.menuTrail.length < 2;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
      const style = W.Cursor.style(this.settings); W.Cursor.prune(this.menuTrail, t, style); W.Cursor.trail(ctx, this.menuTrail, t, style, this.settings.cursorColor, 15 * (this.settings.cursorSize || 1));
    },
    setBackground(url, dim, isPlay, blur) {
      if (url !== this.bgImg.getAttribute('src')) { this.bgImg.style.opacity = 0; setTimeout(() => { this.bgImg.src = url || ''; this.bgImg.style.opacity = url ? 1 : 0; }, 120); }
      this.currentBg = url; this.bgImg.classList.toggle('blur', !!blur); this.bgDim.style.opacity = dim;
    },
    showVideo(on) { this.bgVideo.classList.toggle('on', on); },
    hideVideo() { this.bgVideo.classList.remove('on'); },
    applySettings() { this.updateUser(); this.applyCursor(); if (this.current === 'select') W.UI.Select.renderInfo(); },
    openSettings() { W.UI.Settings.build(); $('#overlay-settings').classList.remove('hidden'); A.play('menuclick'); },
    closeSettings() { $('#overlay-settings').classList.add('hidden'); W.UI.Settings.stopPreview(); },
    // ---------- music controller (menu / song select preview) ----------
    previewSet: null,
    async playPreview(set) {
      if (!set || this.current === 'play' || this.current === 'editor') return; if (this.previewSet === set && A.music && !A.music.paused) return;
      if (set._load) await set._load; this.previewSet = set; const bm = set.maps[0].bm;
      $('#tb-music-title').textContent = set.meta.title; $('#tb-music-artist').textContent = set.meta.artist;
      try { const m = await A.loadMusic(set.audioUrl); if (this.previewSet !== set) return; const pv = bm.general.PreviewTime; m.currentTime = pv > 0 ? pv / 1000 : Math.max(0, (m.duration || 60) * 0.4); m.loop = false; m.volume = Math.min(1, A.masterVolume * A.musicVolume); if (this.settings.musicPreview) m.play().catch(() => { }); $('#tb-play').textContent = '⏸'; m.onended = () => { if (this.current === 'menu' || this.current === 'select') this.nextTrack(); }; } catch (e) { console.warn('preview', e); }
    },
    stopMusic() { A.stopMusic(); this.previewSet = null; $('#tb-play').textContent = '▶'; },
    nextTrack(dir = 1) { const sets = this.library; if (!sets.length) return; let i = sets.indexOf(this.previewSet); i = (i + dir + sets.length) % sets.length; const set = sets[i]; this.previewSet = null; this.playPreview(set); if (this.current === 'menu') this.setBackground(set.bgUrl, 0.72, false, true); if (this.current === 'select') { W.UI.Select.select(set, 0); W.UI.Select.scrollToSelected(); } },
    beatInfo() {
      const set = this.previewSet; if (!set || !A.music || A.music.paused) return null; const bm = set.maps[0].bm; const t = A.music.currentTime * 1000; const tp = B.timingAt(bm, t); if (!tp.beatLength) return null;
      const off = tp.uninherited.time; const beats = (t - off) / tp.beatLength; return { phase: beats - Math.floor(beats), index: Math.floor(beats), beatLength: tp.beatLength };
    },
    // ---------- gameplay ----------
    async play(set, mapIdx, mods, opts = {}) {
      if (set._load) await set._load; const map = set.maps[mapIdx]; if (!map) return;
      this.lastPlay = { set, mapIdx, mods: mods.slice(), opts }; this.stopMusic();
      $('#pause-menu').classList.add('hidden'); $('#fail-menu').classList.add('hidden'); $('#bg-layer').classList.remove('failing');
      this.show('play'); const canvas = $('#game-canvas');
      if (!opts.fromEditor) W.WS.countPlay(W.WS.statKey(set));
      let storyboard = null;
      if (set.hasStoryboard && this.settings.showStoryboard) {
        const kept = this.lastStoryboard; // a retry reuses the storyboard it already read
        if (kept && kept.set === set && kept.lines === map.bm.events.storyboard) { storyboard = kept.sb; this.sbCanvas.width = window.innerWidth; this.sbCanvas.height = window.innerHeight; this.sbCanvas.classList.add('on'); }
        else try { let lines = map.bm.events.storyboard.slice(); if (set.osbName) { const txt = await (await fetch(set.fileUrl(set.osbName))).text(); lines = txt.split(/\r?\n/).concat(lines); } storyboard = W.Storyboard.parse(lines, (p) => set.fileUrl(p)); storyboard.canvas = this.sbCanvas; this.sbCanvas.width = window.innerWidth; this.sbCanvas.height = window.innerHeight; this.sbCanvas.classList.add('on'); this.lastStoryboard = { set, lines: map.bm.events.storyboard, sb: storyboard }; } catch (e) { console.warn('storyboard', e); storyboard = null; }
      }
      try { await A.loadBeatmapSamples(set); } catch (e) { console.warn('samples', e); }
      this.game = new W.Game(this, canvas);
      const vf = this.videoFor(set, map);
      await this.game.start({ bm: opts.bm || map.bm, audioUrl: (opts.fromEditor && W.Editor.pendingAudio && W.Editor.pendingAudio.url) || set.audioUrl, videoUrl: vf ? vf.url : null, videoOffset: vf ? vf.offset : 0, bgUrl: set.bgUrl, storyboard, mapKey: this.mapKey(set, map), set, map, fromEditor: !!opts.fromEditor }, mods, opts);
      if (opts.startTime !== undefined && this.game.clock) { this.game.clock.seek(opts.startTime); this.game.canSkip = false; }
    },
    retry() { if (!this.lastPlay) return; const { set, mapIdx, mods, opts } = this.lastPlay; if (this.game) { this.game.stop(); this.game = null; } this.play(set, mapIdx, mods, opts); },
    quitPlay() { const fromEditor = this.lastPlay && this.lastPlay.opts && this.lastPlay.opts.fromEditor; if (this.game) { this.game.stop(); this.game = null; } if (fromEditor && W.Editor) { this.show('editor'); W.Editor.resume(); } else this.show('select'); },
    showPause(on) { if (on) W.Screen.release(); else if (this.game && !this.game.auto) W.Screen.grab(this.game.canvas); $('#pause-menu').classList.toggle('hidden', !on); $('#cursor').classList.toggle('hide', !on); },
    showFail() { W.Screen.release(); const g = this.game; if (g && g.info) { const v = g.bm && g.bm.metadata ? g.bm.metadata.Version : ''; $('#fail-info').textContent = `${g.info.set ? g.info.set.meta.title : ''} [${v}] · failed at ${U.fmtTime(Math.max(0, g.now))}` + ((g.counts.n300 + g.counts.n100 + g.counts.n50 + g.counts.miss) ? ` · ${(B.accuracy(g.counts) * 100).toFixed(2)}%` : ''); } $('#fail-menu').classList.remove('hidden'); $('#cursor').classList.remove('hide'); const r = $('#fail-menu .retry'); if (r) setTimeout(() => r.focus(), 50); },
    showResults(res) {
      if (this.lastPlay && this.lastPlay.opts && this.lastPlay.opts.fromEditor) { this.quitPlay(); return; }
      const { set, mapIdx } = this.lastPlay; const map = set.maps[mapIdx]; const key = this.mapKey(set, map);
      if (!res.mods.includes('AT') && !res.failed) {
        const prevBest = S.getScores(key)[0]; res.rank = S.addScore(key, res); res.newBest = !prevBest || res.score > prevBest.score;
        const prof = S.getProfile(); prof.plays++; prof.totalScore += res.score; prof.hits += res.counts.n300 + res.counts.n100 + res.counts.n50; prof.best = prof.best || {}; prof.best[key] = Math.max(prof.best[key] || 0, res.pp); S.saveProfile(prof); this.updateUser();
      }
      if (this.game) { this.game.stop(); this.game = null; }
      this.show('results'); W.UI.Results.show(res, set, map); this.setBackground(set.bgUrl, 0.6, false, true); this.playPreview(set);
    },
    testPlay(bm, set, fromTime) { return this.play(set, 0, ['NF'], { bm, fromEditor: true, startTime: fromTime }); },
    updateUser() {
      const prof = S.getProfile(); const best = Object.values(prof.best || {}).sort((a, b) => b - a); const pp = Math.round(best.reduce((a, v, i) => a + v * Math.pow(0.95, i), 0));
      const req = (n) => n <= 100 ? 5000 / 3 * (4 * n ** 3 - 3 * n ** 2 - 3 * n) + 1.25 * Math.pow(1.8, n - 60) : 26931190827 + 99999999999 * (n - 100);
      let lvl = 1; while (lvl < 200 && req(lvl + 1) <= prof.totalScore) lvl++;
      $('#tb-username').textContent = this.settings.username; $('#tb-userstats').textContent = `Lv${lvl} · ${pp}pp · ${prof.plays} play${prof.plays === 1 ? '' : 's'}`; if (W.UI.Menu.updateUser) W.UI.Menu.updateUser();
    },
    // ---------- account (online only) ----------
    openAccount(tab) {
      const C = W.Cloud;
      if (C.signedIn) {
        const body = el('div', { class: 'acc-box' }, el('p', {}, 'Signed in as ', el('b', {}, C.user.username), C.isOwner ? ' (admin)' : ''), el('p', { class: 'pf-muted' }, C.user.email || ''));
        return this.dialog({ title: 'Your account', body, actions: [{ label: 'Close', cls: 'ghost' }, { label: 'Settings', cls: 'ghost', onClick: () => this.openSettings() }, { label: 'Sign out', cls: 'pink', onClick: () => { C.signOut().then(() => this.toast('Signed out', 'ok'), e => this.toast(e.message, 'err')); } }] });
      }
      const mode = tab || 'in'; const signup = mode === 'up';
      const field = (label, attrs) => { const i = el('input', Object.assign({ class: 'pf-input' }, attrs)); return [el('label', { class: 'pf-field' }, el('span', {}, label), i), i]; };
      const [fName, name] = field('Player name', { type: 'text', maxlength: 20, autocomplete: 'username', placeholder: '3 to 20 letters, numbers, _ or -' });
      const [fMail, mail] = field('E-mail', { type: 'email', autocomplete: 'email' });
      const [fPass, pass] = field('Password', { type: 'password', autocomplete: signup ? 'new-password' : 'current-password', placeholder: signup ? 'at least 8 characters' : '' });
      const err = el('p', { class: 'pf-err hidden', role: 'alert' }); const fail = (m) => { err.textContent = m; err.classList.remove('hidden'); };
      const submit = el('button', { class: 'btn pink', type: 'submit' }, signup ? 'Create my account' : 'Sign in');
      const swap = el('button', { class: 'btn ghost', type: 'button' }, signup ? 'I already have an account' : 'Create an account'); swap.addEventListener('click', () => this.openAccount(signup ? 'in' : 'up'));
      const forgot = el('button', { class: 'btn ghost', type: 'button' }, 'Forgot password');
      forgot.addEventListener('click', async () => { if (!mail.value.trim()) return fail('type your e-mail first'); try { await C.resetPassword(mail.value.trim()); this.toast('Check your inbox to choose a new password', 'ok'); } catch (e) { fail(e.message); } });
      const form = el('form', { class: 'acc-form' }, ...(signup ? [fName] : []), fMail, fPass, err, el('div', { class: 'dialog-actions' }, swap, ...(signup ? [] : [forgot]), submit));
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); err.classList.add('hidden'); submit.disabled = true;
        try {
          if (signup) {
            if (pass.value.length < 8) throw new Error('the password needs at least 8 characters');
            const r = await C.signUp(mail.value.trim(), pass.value, name.value);
            if (r.needsConfirm) { this.dialog({ title: 'Almost done', body: 'We sent you an e-mail. Click the link inside, then sign in.', actions: [{ label: 'OK', cls: 'pink' }] }); return; }
          } else await C.signIn(mail.value.trim(), pass.value);
          this.closeDialog(); this.toast('Welcome, ' + C.me() + '!', 'ok');
        } catch (e2) { fail(e2.message || String(e2)); } finally { submit.disabled = false; }
      });
      this.dialog({ title: signup ? 'Create an account' : 'Sign in', body: form, actions: [] });
    },
    // ---------- dialogs & toasts ----------
    // notifications live inside the top bar of the current screen (a pill + a pink sweep); screens without a bar get a small pill at the top
    toast(msg, type) {
      const kind = type === 'ok' || type === 'err' ? type : 'info'; const live = $('#toasts'); live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30);
      clearTimeout(this._noteT); clearTimeout(this._noteT2); U.$$('.note-pill, .note-sweep').forEach(n => n.remove()); U.$$('.noting').forEach(n => n.classList.remove('noting'));
      const scr = $('#screen-' + this.current); let host = scr ? (scr.querySelector('.ss-head') || scr.querySelector('.mn-head') || scr.querySelector('.ed-menubar')) : null;
      if (host && !host.getClientRects().length) host = null;
      const float = this._noteFloat || (this._noteFloat = el('div', { class: 'note-float' })); if (!float.isConnected) document.body.append(float);
      float.classList.toggle('on', !host); if (!host) host = float;
      const pill = el('span', { class: 'note-pill ' + kind }, W.icon({ ok: 'check', err: 'alert', info: 'info' }[kind], 15), el('span', { class: 'note-txt' }, msg));
      const spacers = U.$$(':scope > .grow', host); const anchor = spacers[spacers.length - 1]; // right side of the bar, just before its buttons
      const player = host.querySelector('.ssh-player'); // a crowded bar (song select): the message takes the mini player's place for a moment
      if (player) { player.before(pill); host.classList.add('noting'); } else if (anchor) anchor.after(pill); else if (host.querySelector('.ed-title')) host.querySelector('.ed-title').before(pill); else host.append(pill);
      if (host !== float) host.append(el('i', { class: 'note-sweep ' + kind, 'aria-hidden': 'true' }));
      this._noteT = setTimeout(() => { pill.classList.add('out'); this._noteT2 = setTimeout(() => { pill.remove(); U.$$('.note-sweep').forEach(n => n.remove()); U.$$('.noting').forEach(n => n.classList.remove('noting')); float.classList.remove('on'); }, 300); }, kind === 'err' ? 5000 : 3200);
    },
    dialog({ title, body, actions = [] }) {
      const box = $('#dialog-box'); box.innerHTML = ''; box.append(el('h2', {}, title)); if (typeof body === 'string') box.append(el('p', { html: body })); else if (body) box.append(body);
      const acts = el('div', { class: 'dialog-actions' }); for (const a of actions) { const b = el('button', { class: 'btn ' + (a.cls || '') }, a.label); b.addEventListener('click', () => { const r = a.onClick ? a.onClick() : undefined; if (r !== false) this.closeDialog(); }); acts.append(b); } box.append(acts);
      $('#dialog').classList.remove('hidden'); const first = box.querySelector('input'); if (first) setTimeout(() => first.focus(), 50);
    },
    closeDialog() { $('#dialog').classList.add('hidden'); },
    confirm(title, text) { return new Promise(res => this.dialog({ title, body: text, actions: [{ label: 'Cancel', cls: 'ghost', onClick: () => res(false) }, { label: 'Confirm', cls: 'pink', onClick: () => res(true) }] })); },
    ctxMenu(x, y, items) { return W.Dropdown.menu({ x, y }, items.map(it => ({ label: it.label, desc: it.desc, icon: it.icon, tone: it.tone, danger: it.cls === 'danger', act: it.act }))); },
    ctxMenuOld(x, y, items) { const m = $('#ctxmenu'); m.innerHTML = ''; for (const it of items) { const d = el('div', { class: it.cls || '' }, it.label); d.addEventListener('click', () => { m.classList.add('hidden'); it.act(); }); m.append(d); } m.classList.remove('hidden'); m.style.left = Math.min(x, window.innerWidth - 200) + 'px'; m.style.top = Math.min(y, window.innerHeight - items.length * 36 - 10) + 'px'; },
    // ---------- global bindings ----------
    bindGlobal() {
      $('#tb-logo').addEventListener('click', () => { if (this.current !== 'play') { A.play('menuback'); this.show('menu'); } });
      $('#tb-settings').addEventListener('click', () => this.openSettings()); $('#tb-help').addEventListener('click', () => W.UI.Help.open());
      $('#tb-user').addEventListener('click', () => (W.Cloud.online ? this.openAccount() : this.openSettings()));
      $('#tb-prev').addEventListener('click', () => this.nextTrack(-1)); $('#tb-next').addEventListener('click', () => this.nextTrack(1));
      $('#tb-play').addEventListener('click', () => { if (!A.music) { if (this.previewSet) this.playPreview(this.previewSet); return; } if (A.music.paused) { A.music.play(); $('#tb-play').textContent = '⏸'; } else { A.music.pause(); $('#tb-play').textContent = '▶'; } });
      U.$$('[data-close]').forEach(b => b.addEventListener('click', () => $('#' + b.dataset.close).classList.add('hidden')));
      $('#overlay-settings').addEventListener('click', (e) => { if (e.target.id === 'overlay-settings') this.closeSettings(); });
      $('#dialog').addEventListener('click', (e) => { if (e.target.id === 'dialog') this.closeDialog(); });
      document.addEventListener('click', (e) => { if (!$('#ctxmenu').contains(e.target)) $('#ctxmenu').classList.add('hidden'); });
      U.$$('#pause-menu .pbtn, #fail-menu .pbtn').forEach(b => b.addEventListener('click', () => { const a = b.dataset.act; A.play(a === 'quit' ? 'menuback' : 'menuhit'); if (a === 'continue') this.game && this.game.resume(); else if (a === 'retry') this.retry(); else if (a === 'quit') this.quitPlay(); }));
      $('#game-canvas').addEventListener('mousedown', (e) => { if (this.game && this.game.clickAt) { const r = e.target.getBoundingClientRect(); this.game.clickAt(e.clientX - r.left, e.clientY - r.top); } });
      // custom cursor
      window.addEventListener('pointerdown', (e) => { this.lastPointer = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
      const cur = $('#cursor'); window.addEventListener('mousemove', (e) => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; this.menuTrail.push({ x: e.clientX, y: e.clientY, t: performance.now() }); }); window.addEventListener('mousedown', () => cur.classList.add('down')); window.addEventListener('mouseup', () => cur.classList.remove('down'));
      let lastHover = null; document.addEventListener('mouseover', (e) => { const t = e.target.closest && e.target.closest('button, .tb-btn, .set-head, .cookie, .ss-bbtn, .modbtn'); if (t && t !== lastHover && this.current !== 'play' && this.current !== 'editor') A.play('hover', 0.8); lastHover = t; });
      window.addEventListener('keydown', (e) => {
        if (document.getElementById('overlay-help')) return;
        if (!$('#dialog').classList.contains('hidden')) { if (e.key === 'Escape') this.closeDialog(); return; }
        if (!$('#overlay-settings').classList.contains('hidden')) { if (e.key === 'Escape') this.closeSettings(); return; }
        if (!$('#overlay-mods').classList.contains('hidden')) { if (e.key === 'Escape' || e.key === 'F1') { e.preventDefault(); W.UI.Mods.close(); } return; }
        if (e.ctrlKey && e.key.toLowerCase() === 'o' && this.current !== 'editor') { e.preventDefault(); this.openSettings(); return; }
        if (this.current === 'menu') W.UI.Menu.key(e);
        else if (this.current === 'workshop') W.UI.Workshop.key(e);
        else if (this.current === 'profile') W.UI.Profile.key(e);
        else if (this.current === 'select') W.UI.Select.key(e);
        else if (this.current === 'results') { if (e.key === 'Escape' || e.key === 'Enter') { A.play('menuback', 0.8); this.show('select'); } else if (e.key === '`') this.retry(); }
      });
      window.addEventListener('resize', () => { if (this.sbCanvas.classList.contains('on')) { this.sbCanvas.width = window.innerWidth; this.sbCanvas.height = window.innerHeight; } });
      window.dispatchEvent(new Event('resize'));
      setInterval(() => { const d = new Date(); $('#tb-clock').textContent = `${U.pad(d.getHours(), 2)}:${U.pad(d.getMinutes(), 2)}`; }, 1000);
    },
    frame(t) {
      const dt = Math.min(100, t - (this.lastT || t)); this.lastT = t;
      this.drawMenuTrail(t);
      if (this.current === 'select') W.UI.Select.frame();
      if (this.current !== 'play' && this.current !== 'editor') { W.UI.Menu.frame(dt); if (A.music && A.music.duration) $('#tb-music-progress div').style.width = (A.music.currentTime / A.music.duration * 100) + '%'; }
      requestAnimationFrame(this.frame.bind(this));
    }
  };
  W.App = App;
  window.addEventListener('DOMContentLoaded', () => App.init());
})(window.WOSU);
