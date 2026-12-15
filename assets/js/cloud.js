// WOSU! - shared data for the Workshop.
// On WebSim: records live in the project's database (room.collection) and files go through websim.upload.
// Anywhere else: the same API is emulated in this browser (localStorage + IndexedDB) so everything can be tested.
// Trust rules: every player can publish, report and delete their OWN records. Records that hide maps or close
// reports only count when written by the owner (@Miiso). The author of a record is set by WebSim, not by the page.
(function (W) {
  const U = W.U; const OWNER = 'miiso';
  // ---------- tiny IndexedDB file store (offline mode) ----------
  let dbp = null;
  const idb = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('wosu-cloud', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const idbPut = async (k, v) => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('files', 'readwrite'); tx.objectStore('files').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); };
  const idbGet = async (k) => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('files', 'readonly'); const q = tx.objectStore('files').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); };
  const idbDel = async (k) => { const db = await idb(); return new Promise((res) => { const tx = db.transaction('files', 'readwrite'); tx.objectStore('files').delete(k); tx.oncomplete = () => res(); tx.onerror = () => res(); }); };

  const C = {
    mode: 'local', user: { username: 'Guest' }, room: null, isOwner: false, _subs: {}, _urls: {},
    async init() {
      if (window.websim && typeof window.WebsimSocket !== 'undefined') {
        try {
          this.room = (W.Online && W.Online.room) || new window.WebsimSocket(); if (!(W.Online && W.Online.room) && this.room.initialize) await this.room.initialize();
          const u = window.websim.getCurrentUser ? await window.websim.getCurrentUser() : null; this.user = { username: (u && u.username) || 'player' }; this.mode = 'websim';
        } catch (e) { console.warn('cloud', e); this.mode = 'local'; }
      }
      if (this.mode === 'local') this.user = { username: (W.App && W.App.settings.username) || 'Guest' };
      this.isOwner = this.mode === 'websim' && this.user.username.toLowerCase() === OWNER;
      return this;
    },
    me() { return this.mode === 'local' ? ((W.App && W.App.settings.username) || 'Guest') : this.user.username; },
    isMine(r) { return r && String(r.username).toLowerCase() === String(this.me()).toLowerCase(); },
    trustedModerator(r) { return this.mode === 'local' ? true : !!(r && String(r.username).toLowerCase() === OWNER); },
    col(name) {
      if (this.mode === 'websim') { const c = this.room.collection(name); return { list: () => (c.getList() || []).slice(), create: (d) => c.create(d), update: (id, d) => c.update(id, d), remove: (id) => c.delete(id), subscribe: (cb) => (c.subscribe ? c.subscribe(cb) : () => { }) }; }
      const key = 'wosu.cloud.' + name; const read = () => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { return []; } }; const write = (l) => localStorage.setItem(key, JSON.stringify(l));
      const subs = (this._subs[name] = this._subs[name] || []); const emit = () => subs.slice().forEach(f => { try { f(read()); } catch (e) { console.warn(e); } });
      return {
        list: read,
        create: async (d) => { const l = read(); const r = Object.assign({}, d, { id: 'r' + U.uid(), username: this.me(), created_at: new Date().toISOString() }); l.unshift(r); write(l); emit(); return r; },
        update: async (id, d) => { const l = read(); const r = l.find(x => x.id === id); if (!r || !this.isMine(r)) throw new Error('you can only change your own records'); Object.assign(r, d); write(l); emit(); return r; },
        remove: async (id) => { const l = read(); const r = l.find(x => x.id === id); if (!r) return; if (!this.isMine(r)) throw new Error('you can only delete your own records'); write(l.filter(x => x.id !== id)); emit(); },
        subscribe: (cb) => { subs.push(cb); return () => { const i = subs.indexOf(cb); if (i >= 0) subs.splice(i, 1); }; }
      };
    },
    // ---------- files ----------
    safeUrl(u) { return typeof u === 'string' && (/^local:[a-z0-9]+$/i.test(u) || /^https:\/\/[^\s"'()<>\\]+$/i.test(u)); },
    async upload(file) { if (this.mode === 'websim') return window.websim.upload(file); const id = 'local:' + U.uid().replace(/[^a-z0-9]/gi, ''); await idbPut(id, file); return id; },
    async removeFile(url) { if (typeof url === 'string' && url.startsWith('local:')) await idbDel(url); },
    async download(url) { if (!this.safeUrl(url)) throw new Error('this file link is not allowed'); if (url.startsWith('local:')) { const b = await idbGet(url); if (!b) throw new Error('the file is missing'); return b; } const r = await fetch(url); if (!r.ok) throw new Error('download failed (' + r.status + ')'); return r.blob(); },
    async url(u) { if (!this.safeUrl(u)) return null; if (!u.startsWith('local:')) return u; if (this._urls[u]) return this._urls[u]; const b = await idbGet(u); if (!b) return null; return (this._urls[u] = URL.createObjectURL(b)); }
  };

  // ---------- Workshop service ----------
  const str = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  const num = (v, min, max, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
  const WS = {
    MAPS: 'wosu_workshop_v1', REPORTS: 'wosu_report_v1', MOD: 'wosu_moderation_v1', STATS: 'wosu_stats_v1',
    // ---------- views and plays: one record per player and song, which only that player can change ----------
    statKey(set) { if (!set) return null; return set.record && set.record.workshop ? 'ws:' + set.record.workshop.id : 'set:' + set.id; },
    statIndex() {
      if (this._sidx && performance.now() - this._sidxT < 800) return this._sidx; const idx = new Map();
      for (const r of C.col(this.STATS).list()) { if (!r || typeof r.key !== 'string' || r.key.length > 80) continue; let e = idx.get(r.key); if (!e) idx.set(r.key, e = { views: 0, plays: 0, users: new Set() }); const u = String(r.username).toLowerCase(); if (e.users.has(u)) continue; e.users.add(u); e.views++; e.plays += Math.floor(num(r.plays, 0, 100000)); }
      this._sidxT = performance.now(); return (this._sidx = idx);
    },
    stats(key) { return this.statIndex().get(key) || { views: 0, plays: 0 }; },
    _mine(key) { return C.col(this.STATS).list().find(r => r && r.key === key && C.isMine(r)); },
    _busy: new Set(),
    async countView(key) { if (!key || this._busy.has(key) || this._mine(key)) return; this._busy.add(key); try { await C.col(this.STATS).create({ key, plays: 0 }); } catch (e) { console.warn('view', e); } finally { this._busy.delete(key); this._sidx = null; this.refreshBadges(); } },
    async countPlay(key) {
      if (!key || this._busy.has(key)) return; this._busy.add(key);
      try { const mine = this._mine(key); if (mine) await C.col(this.STATS).update(mine.id, { key, plays: Math.floor(num(mine.plays, 0, 100000)) + 1 }); else await C.col(this.STATS).create({ key, plays: 1 }); }
      catch (e) { console.warn('play count', e); } finally { this._busy.delete(key); this._sidx = null; this.refreshBadges(); }
    },
    fmt(n) { return n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(n); },
    // a small "views / plays" label that keeps itself up to date
    badge(key, cls = '') { const v = U.el('b'), p = U.el('b'); const node = U.el('span', { class: 'stat-badge ' + cls, 'data-stat': key }, U.el('span', { class: 'sb-i', title: 'Players who opened this song' }, W.icon('eye', 14), v, U.el('span', { class: 'sb-w' }, ' views')), U.el('span', { class: 'sb-i', title: 'Times it was played' }, W.icon('playcount', 14), p, U.el('span', { class: 'sb-w' }, ' plays'))); this.fillBadge(node); return node; },
    fillBadge(node) { const s = this.stats(node.dataset.stat); const [v, p] = node.querySelectorAll('b'); v.textContent = this.fmt(s.views); p.textContent = this.fmt(s.plays); const [wv, wp] = node.querySelectorAll('.sb-w'); wv.textContent = s.views === 1 ? ' view' : ' views'; wp.textContent = s.plays === 1 ? ' play' : ' plays'; node.setAttribute('aria-label', `${s.views} views, ${s.plays} plays`); },
    refreshBadges() { document.querySelectorAll('[data-stat]').forEach(n => this.fillBadge(n)); },
    watchStats() { if (this._watching) return; this._watching = true; C.col(this.STATS).subscribe(() => { this._sidx = null; this.refreshBadges(); }); },
    clean(r) { // never trust what another player wrote: keep only well-formed fields
      if (!r || !r.id || !C.safeUrl(r.oszUrl)) return null; const title = str(r.title, 120); if (!title) return null;
      const diffs = Array.isArray(r.diffs) ? r.diffs.slice(0, 40).map(d => ({ v: str(d && d.v, 60) || '?', s: num(d && d.s, 0, 20), c: /^#[0-9a-f]{6}$/i.test(d && d.c) ? d.c : '#ffffff', m: d && d.m ? 1 : 0 })) : [];
      return { id: String(r.id), username: str(r.username, 40) || 'player', created: Date.parse(r.created_at) || 0, title, artist: str(r.artist, 120), mapper: str(r.mapper, 60), description: str(r.description, 1000), tags: (Array.isArray(r.tags) ? r.tags : []).map(t => str(t, 30).toLowerCase()).filter(Boolean).slice(0, 10), diffs, minStars: num(r.minStars, 0, 20), maxStars: num(r.maxStars, 0, 20), hasVideo: !!r.hasVideo, hasImage: !!r.hasImage, hasStoryboard: !!r.hasStoryboard, allowEdit: r.allowEdit !== false, length: num(r.length, 0, 36e5), bpm: str(String(r.bpm || ''), 20), previewTime: num(r.previewTime, -1, 36e5, -1), size: num(r.size, 0, 1e10), oszUrl: r.oszUrl, coverUrl: C.safeUrl(r.coverUrl) ? r.coverUrl : null, audioUrl: C.safeUrl(r.audioUrl) ? r.audioUrl : null };
    },
    modState() { // latest trusted decision per map / report
      const hidden = new Set(), closed = new Set(); const list = C.col(this.MOD).list().filter(r => C.trustedModerator(r)).sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
      for (const r of list) { if (r.mapId && r.action === 'hide') hidden.add(r.mapId); if (r.mapId && r.action === 'show') hidden.delete(r.mapId); if (r.reportId && r.action === 'close') closed.add(r.reportId); }
      return { hidden, closed };
    },
    maps(opts = {}) { const { hidden } = this.modState(); return C.col(this.MAPS).list().map(r => this.clean(r)).filter(r => r && (opts.includeHidden || !hidden.has(r.id))).sort((a, b) => b.created - a.created); },
    get(id) { return this.maps({ includeHidden: C.isOwner || C.mode === 'local' }).find(m => m.id === id) || null; },
    isHidden(id) { return this.modState().hidden.has(id); },
    // read an .osz in the browser and describe it, before publishing
    async inspect(file) {
      if (!/\.(osz|zip)$/i.test(file.name)) throw new Error('choose an .osz file');
      if (file.size > 200 * 1024 * 1024) throw new Error('this file is larger than 200 MB');
      let files; try { files = await W.Zip.read(await file.arrayBuffer()); } catch (e) { throw new Error('this is not a valid .osz file'); } const names = Object.keys(files); const lower = (n) => n.toLowerCase();
      const maps = [];
      for (const n of names.filter(x => lower(x).endsWith('.osu'))) { try { const bm = W.Parser.parse(new TextDecoder().decode(files[n]), n); if (bm.general.Mode !== 0) continue; maps.push(W.App.buildMap(bm, n)); } catch (e) { } }
      if (!maps.length) throw new Error('no osu!standard difficulty found in this file');
      maps.sort((a, b) => a.stars.total - b.stars.total); const main = maps[maps.length - 1].bm, first = maps[0].bm;
      const find = (n) => n && names.find(x => lower(x) === lower(n.replace(/\\/g, '/')));
      const bgName = maps.map(m => find(m.bm.events.background)).find(Boolean);
      const VEXT = /\.(mp4|webm|avi|flv|mkv|mov|m4v)$/i; const base = (n) => lower(n.replace(/\\/g, '/')).replace(VEXT, '');
      const findVideo = (n) => n && (find(n) || names.find(x => VEXT.test(x) && base(x) === base(n))); // maps often say .avi when the file was converted to .mp4
      const vid = maps.map(m => m.bm.events.video).find(v => v && findVideo(v.file));
      const audioName = find(first.general.AudioFilename);
      const rows = maps.map(m => { const v = m.bm.events.video; return { file: m.fileName, v: m.bm.metadata.Version, s: Math.round(m.stars.total * 100) / 100, c: W.Beatmap.starColour(m.stars.total), bg: find(m.bm.events.background) || bgName || null, mode: v && findVideo(v.file) ? 'video' : 'image' }; });
      return {
        rows, videoOffset: vid ? vid.offset : 0,
        file, files, maps, bgName, audioName, videoName: vid ? findVideo(vid.file) : null,
        title: first.metadata.Title || '', artist: first.metadata.Artist || '', mapper: first.metadata.Creator || '', tags: (first.metadata.Tags || '').split(/\s+/).filter(Boolean).slice(0, 6).join(', '),
        diffs: maps.map(m => ({ v: m.bm.metadata.Version, s: Math.round(m.stars.total * 100) / 100, c: W.Beatmap.starColour(m.stars.total) })),
        hasVideo: !!vid, hasImage: !!bgName, hasStoryboard: names.some(n => lower(n).endsWith('.osb')) || maps.some(m => m.bm.events.storyboard.length > 5),
        length: Math.max(...maps.map(m => m.stats.length)), bpm: (() => { const b = maps[maps.length - 1].bpm; return b.min === b.max ? String(Math.round(b.common)) : `${Math.round(b.min)}–${Math.round(b.max)}`; })(), previewTime: first.general.PreviewTime
      };
    },
    // put a Video line in the difficulties that should play the video, and take it out of the others (standard .osu format)
    setVideoLine(text, videoName, offset) {
      const nl = text.includes('\r\n') ? '\r\n' : '\n'; const lines = text.split(/\r?\n/); const out = []; let inEvents = false;
      for (const line of lines) {
        const t = line.trim(); if (/^\[.+\]$/.test(t)) { inEvents = t === '[Events]'; out.push(line); if (inEvents && videoName) out.push(`Video,${Math.round(offset) || 0},"${videoName.replace(/"/g, '')}"`); continue; }
        if (inEvents && /^(Video|1)\s*,/.test(t)) continue; out.push(line);
      }
      return out.join(nl);
    },
    async buildOsz(info, form) {
      const modes = form.modes || {}; const added = form.addedVideo || null;
      const changed = added || info.rows.some(r => (modes[r.file] || r.mode) !== r.mode); if (!changed) return info.file;
      const videoName = added ? 'video' + (/\.webm$/i.test(added.name) ? '.webm' : '.mp4') : info.videoName;
      const enc = new TextEncoder(), dec = new TextDecoder(); const entries = [];
      for (const n of Object.keys(info.files)) {
        const row = info.rows.find(r => r.file === n);
        if (row) entries.push({ name: n, data: enc.encode(this.setVideoLine(dec.decode(info.files[n]), (modes[n] || row.mode) === 'video' ? videoName : null, info.videoOffset)) });
        else entries.push({ name: n, data: info.files[n] });
      }
      if (added) entries.push({ name: videoName, data: new Uint8Array(await added.arrayBuffer()) });
      return new File([await W.Zip.write(entries)], info.file.name, { type: 'application/octet-stream' });
    },
    async publish(info, form, progress = () => { }) {
      const title = str(form.title, 120); if (!title) throw new Error('give your map a title');
      const modes = form.modes || {}; const canVideo = !!(info.videoName || form.addedVideo);
      progress('Preparing the difficulties…', 0.05); const osz = await this.buildOsz(info, form);
      const diffs = info.rows.map(r => ({ v: r.v, s: r.s, c: r.c, m: canVideo && (modes[r.file] || r.mode) === 'video' ? 1 : 0 })); const anyVideo = diffs.some(d => d.m);
      const mime = (n) => /\.png$/i.test(n) ? 'image/png' : /\.jpe?g$/i.test(n) ? 'image/jpeg' : /\.mp3$/i.test(n) ? 'audio/mpeg' : /\.ogg$/i.test(n) ? 'audio/ogg' : /\.wav$/i.test(n) ? 'audio/wav' : 'application/octet-stream';
      progress('Uploading the map (1 of 3)…', 0.15); const oszUrl = await C.upload(new File([osz], info.file.name.replace(/[^\w.\- ()!&']/g, '_'), { type: 'application/octet-stream' }));
      progress('Uploading the cover (2 of 3)…', 0.65); const coverUrl = info.bgName ? await C.upload(new File([info.files[info.bgName]], 'cover' + (info.bgName.match(/\.\w+$/) || ['.jpg'])[0], { type: mime(info.bgName) })) : null;
      progress('Uploading the preview audio (3 of 3)…', 0.75); const audioUrl = info.audioName ? await C.upload(new File([info.files[info.audioName]], 'audio' + (info.audioName.match(/\.\w+$/) || ['.mp3'])[0], { type: mime(info.audioName) })) : null;
      const tags = String(form.tags || '').split(',').map(t => str(t, 30).toLowerCase()).filter(Boolean).slice(0, 10);
      return C.col(this.MAPS).create({ title, artist: str(form.artist, 120), mapper: str(info.mapper, 60), description: str(form.description, 1000), tags, diffs, minStars: diffs[0].s, maxStars: diffs[diffs.length - 1].s, hasVideo: anyVideo, hasImage: info.hasImage, hasStoryboard: info.hasStoryboard, allowEdit: form.allowEdit !== false, length: info.length, bpm: info.bpm, previewTime: info.previewTime, size: osz.size, oszUrl, coverUrl, audioUrl });
    },
    async setAllowEdit(m, on) { return C.col(this.MAPS).update(m.id, { allowEdit: !!on }); },
    async unpublish(m) { await C.col(this.MAPS).remove(m.id); for (const u of [m.oszUrl, m.coverUrl, m.audioUrl]) await C.removeFile(u); },
    reports() { const { closed } = this.modState(); return C.col(this.REPORTS).list().filter(r => r && r.mapId && !closed.has(r.id)).map(r => ({ id: r.id, mapId: String(r.mapId), mapTitle: str(r.mapTitle, 120), reason: str(r.reason, 60), details: str(r.details, 500), username: str(r.username, 40), created: Date.parse(r.created_at) || 0 })).sort((a, b) => b.created - a.created); },
    hasReported(mapId) { return C.col(this.REPORTS).list().some(r => r.mapId === mapId && C.isMine(r)); },
    async report(m, reason, details) { if (this.hasReported(m.id)) throw new Error('you already reported this map'); return C.col(this.REPORTS).create({ mapId: m.id, mapTitle: m.title, reason: str(reason, 60), details: str(details, 500) }); },
    async moderate(data) { if (!(C.isOwner || C.mode === 'local')) throw new Error('only @Miiso can moderate'); return C.col(this.MOD).create(data); },
    subscribe(cb) { const offs = [this.MAPS, this.REPORTS, this.MOD].map(n => C.col(n).subscribe(cb)); return () => offs.forEach(f => f && f()); }
  };
  W.Cloud = C; W.WS = WS;
})(window.WOSU);
