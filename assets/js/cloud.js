// WOSU! - shared data: accounts, the Workshop, profiles, comments and stats.
// Online (assets/js/config.js filled in): players sign in with a Supabase account, records live in the Supabase
// database and files go to Backblaze B2 through the "upload" function (see supabase/).
// Offline (config empty): the same API is emulated in this browser (localStorage + IndexedDB) so everything can be tested.
// Trust rules: every player can publish, report and delete their OWN records. The author and their name are set by
// the database from the account, never by the page. Hiding maps, closing reports and official maps are for admins.
(function (W) {
  const U = W.U;
  const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
  const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.crossOrigin = 'anonymous'; s.onload = res; s.onerror = () => rej(new Error('could not load ' + src)); document.head.append(s); });
  // ---------- tiny IndexedDB file store (offline mode) ----------
  let dbp = null;
  const idb = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('wosu-cloud', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const idbPut = async (k, v) => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('files', 'readwrite'); tx.objectStore('files').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); };
  const idbGet = async (k) => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('files', 'readonly'); const q = tx.objectStore('files').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); };
  const idbDel = async (k) => { const db = await idb(); return new Promise((res) => { const tx = db.transaction('files', 'readwrite'); tx.objectStore('files').delete(k); tx.oncomplete = () => res(); tx.onerror = () => res(); }); };

  const C = {
    mode: 'local', user: null, isOwner: false, _subs: {}, _urls: {}, _cache: {}, _byId: new Map(), _admins: new Set(), _authSubs: [],
    get online() { return this.mode === 'server'; },
    get signedIn() { return !!(this.online && this.user); },
    async init() {
      const cfg = W.CONFIG || {};
      if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
        try { await this.initServer(cfg); } catch (e) { console.warn('cloud: offline mode', e); this.mode = 'local'; W.App && W.App.toast && W.App.toast('Could not reach the server: playing offline', 'err'); }
      }
      return this;
    },
    // ---------- online (Supabase) ----------
    async initServer(cfg) {
      // a password-reset link brings the player back here with "type=recovery" in the address
      this.recovery = /[#&?]type=recovery/.test(location.hash + location.search);
      if (!window.supabase) await loadScript(SUPABASE_JS);
      const sb = this.sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
      sb.auth.onAuthStateChange((ev, session) => {
        if (ev === 'PASSWORD_RECOVERY') { this.recovery = true; this._recoverySubs.forEach(f => f()); }
        if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'USER_UPDATED') setTimeout(() => this.setSession(session), 0);
      });
      await this.loadAll(); this.mode = 'server';
      const { data } = await sb.auth.getSession(); await this.setSession(data && data.session);
      sb.channel('wosu-records').on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, (p) => this.onChange(p)).subscribe();
    },
    async loadAll() {
      const { data: admins, error: e1 } = await this.sb.from('profiles').select('username').eq('is_admin', true); if (e1) throw e1;
      this._admins = new Set((admins || []).map(a => String(a.username).toLowerCase()));
      const rows = []; for (let from = 0; ; from += 1000) { const { data, error } = await this.sb.from('records').select('*').order('created_at', { ascending: false }).range(from, from + 999); if (error) throw error; rows.push(...data); if (data.length < 1000) break; }
      this._cache = {}; this._byId = new Map(); for (const r of rows) this.keep(r, false);
    },
    flat(row) { return Object.assign({}, row.data, { id: row.id, username: row.username, user_id: row.user_id, created_at: row.created_at }); },
    keep(row, emit = true) { // add or replace one row in the local copy
      const old = this._byId.get(row.id); const name = row.collection || (old && old.collection); if (!name) return;
      const list = this._cache[name] || (this._cache[name] = []); const f = this.flat(row); const i = list.findIndex(x => x.id === row.id);
      if (i >= 0) list[i] = f; else list.unshift(f); this._byId.set(row.id, { collection: name, data: row.data }); if (emit) this.emit(name);
    },
    drop(id) { const old = this._byId.get(id); if (!old) return; this._byId.delete(id); const list = this._cache[old.collection] || []; const i = list.findIndex(x => x.id === id); if (i >= 0) list.splice(i, 1); this.emit(old.collection); },
    onChange(p) { if (p.eventType === 'DELETE') this.drop(p.old && p.old.id); else if (p.new) this.keep(p.new); },
    emit(name) { const subs = this._subs[name] || []; const l = this.col(name).list(); subs.slice().forEach(f => { try { f(l); } catch (e) { console.warn(e); } }); },
    async setSession(session) {
      const u = session && session.user; let prof = null;
      if (u) { const { data } = await this.sb.from('profiles').select('username, is_admin, banned').eq('id', u.id).maybeSingle(); prof = data; }
      this.user = u ? { id: u.id, email: u.email, username: (prof && prof.username) || (u.user_metadata && u.user_metadata.username) || 'player', banned: !!(prof && prof.banned) } : null;
      this.isOwner = !!(prof && prof.is_admin);
      if (W.App && W.App.settings) { W.App.settings.username = this.user ? this.user.username : 'Guest'; W.Storage && W.Storage.saveSettings && W.Storage.saveSettings(); }
      this._authSubs.slice().forEach(f => { try { f(this.user); } catch (e) { console.warn(e); } });
      if (W.App && W.App.updateUser) W.App.updateUser();
    },
    onAuth(cb) { this._authSubs.push(cb); },
    _recoverySubs: [],
    onRecovery(cb) { this._recoverySubs.push(cb); if (this.recovery) setTimeout(cb, 0); },
    needAccount() { if (!this.signedIn) throw new Error('sign in to do this'); if (this.user && this.user.banned) throw new Error('your account is suspended'); },
    // ---------- sign-in protection in this browser ----------
    // After 3 failed sign-ins the form waits 30 s, then 60 s, 120 s... (kept across reloads). The server has its own
    // limits too; this one simply stops a script in a page from trying passwords as fast as it can.
    lockState() { try { return JSON.parse(localStorage.getItem('wosu.authlock') || '{"fails":0,"until":0}'); } catch (e) { return { fails: 0, until: 0 }; } },
    lockLeft() { return Math.max(0, Math.ceil((this.lockState().until - Date.now()) / 1000)); },
    noteFail() { const s = this.lockState(); s.fails++; if (s.fails >= 3) s.until = Date.now() + 30000 * Math.pow(2, Math.min(6, s.fails - 3)); localStorage.setItem('wosu.authlock', JSON.stringify(s)); },
    clearFails() { localStorage.removeItem('wosu.authlock'); },
    checkLock() { const left = this.lockLeft(); if (left) throw new Error('too many tries: wait ' + left + ' s'); },
    authError(error) {
      const m = String((error && error.message) || error || '');
      if (/captcha/i.test(m)) return 'the anti-robot check failed: try again';
      if (/not authori[sz]ed|address not allowed/i.test(m)) return 'the server cannot send e-mails to this address yet: its e-mail sender (SMTP) is not set up';
      if (/error sending|smtp|mail/i.test(m)) return 'the server could not send the e-mail: try again later';
      if (/rate limit|too many/i.test(m)) return 'too many tries: wait a few minutes';
      if (/weak|pwned|leaked|compromised/i.test(m)) return 'this password is too easy to guess or appeared in a leak: choose another one';
      if (/same.*password|different from the old/i.test(m)) return 'choose a password different from the old one';
      if (/network|fetch/i.test(m)) return 'no connection to the server';
      return m || 'something went wrong';
    },
    async signUp(email, password, username, captchaToken) {
      this.checkLock(); username = String(username || '').trim();
      if (!/^[A-Za-z0-9_-]{3,20}$/.test(username)) throw new Error('your name: 3 to 20 letters, numbers, _ or -');
      const { data: taken, error: e1 } = await this.sb.rpc('username_taken', { name: username }); if (e1) throw new Error(this.authError(e1)); if (taken) throw new Error('this name is not available');
      const { data, error } = await this.sb.auth.signUp({ email, password, options: { data: { username }, emailRedirectTo: location.origin + location.pathname, captchaToken } }); if (error) throw new Error(this.authError(error));
      return { needsConfirm: !data.session };
    },
    async signIn(email, password, captchaToken) {
      this.checkLock();
      const { error } = await this.sb.auth.signInWithPassword({ email, password, options: { captchaToken } });
      if (error) { if (/invalid/i.test(error.message)) { this.noteFail(); const left = this.lockLeft(); throw new Error('wrong e-mail or password' + (left ? ' (wait ' + left + ' s before trying again)' : '')); } throw new Error(/confirm/i.test(error.message) ? 'confirm your e-mail first (check your inbox)' : this.authError(error)); }
      this.clearFails();
    },
    async signOut(everywhere) { await this.sb.auth.signOut({ scope: everywhere ? 'global' : 'local' }); },
    // the answer is the same whether the e-mail has an account or not, so nobody can test which e-mails are registered
    async resetPassword(email, captchaToken) { this.checkLock(); const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname, captchaToken }); if (error) { console.warn('password reset', error); throw new Error(this.authError(error)); } }, // Supabase never says whether the e-mail exists, so its errors are safe to show
    async updatePassword(password) { const { error } = await this.sb.auth.updateUser({ password }); if (error) throw new Error(this.authError(error)); this.recovery = false; },
    async fn(body) { const { data, error } = await this.sb.functions.invoke('upload', { body }); if (error) { let msg = error.message; try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) { } throw new Error(msg); } if (data && data.error) throw new Error(data.error); return data; },
    // ---------- shared API (same calls online and offline) ----------
    me() { return this.online ? (this.user ? this.user.username : 'Guest') : ((W.App && W.App.settings.username) || 'Guest'); },
    isMine(r) { if (!r) return false; if (this.online) return !!(this.user && r.user_id === this.user.id); return String(r.username).toLowerCase() === String(this.me()).toLowerCase(); },
    trustedModerator(r) { return this.online ? !!(r && this._admins.has(String(r.username).toLowerCase())) : true; },
    col(name) {
      if (this.online) {
        const subs = (this._subs[name] = this._subs[name] || []);
        return {
          list: () => (this._cache[name] || []).slice(),
          create: async (d) => { this.needAccount(); const { data, error } = await this.sb.from('records').insert({ collection: name, data: d }).select().single(); if (error) throw new Error(error.message); this.keep(data); return this.flat(data); },
          update: async (id, d) => { this.needAccount(); const old = this._byId.get(id); const merged = Object.assign({}, old ? old.data : {}, d); const { data, error } = await this.sb.from('records').update({ data: merged }).eq('id', id).select().maybeSingle(); if (error) throw new Error(error.message); if (!data) throw new Error('you can only change your own records'); this.keep(data); return this.flat(data); },
          remove: async (id) => { this.needAccount(); const { error } = await this.sb.from('records').delete().eq('id', id); if (error) throw new Error(error.message); this.drop(id); },
          subscribe: (cb) => { subs.push(cb); return () => { const i = subs.indexOf(cb); if (i >= 0) subs.splice(i, 1); }; }
        };
      }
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
    async upload(file) {
      if (this.online) {
        this.needAccount(); const max = ((W.CONFIG && W.CONFIG.maxUploadMB) || 300) * 1048576; if (file.size > max) throw new Error('this file is larger than ' + Math.round(max / 1048576) + ' MB');
        const type = file.type || 'application/octet-stream'; const s = await this.fn({ action: 'sign', name: file.name, type, size: file.size });
        const r = await fetch(s.uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': type } }); if (!r.ok) throw new Error('upload failed (' + r.status + ')');
        return s.url;
      }
      const id = 'local:' + U.uid().replace(/[^a-z0-9]/gi, ''); await idbPut(id, file); return id;
    },
    async removeFile(url) { if (typeof url !== 'string') return; if (url.startsWith('local:')) return idbDel(url); if (this.signedIn) { try { await this.fn({ action: 'delete', url }); } catch (e) { console.warn('remove file', e); } } },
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
    async countView(key) { if (C.online && !C.signedIn) return; if (!key || this._busy.has(key) || this._mine(key)) return; this._busy.add(key); try { await C.col(this.STATS).create({ key, plays: 0 }); } catch (e) { console.warn('view', e); } finally { this._busy.delete(key); this._sidx = null; this.refreshBadges(); } },
    async countPlay(key) {
      if (C.online && !C.signedIn) return; if (!key || this._busy.has(key)) return; this._busy.add(key);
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
    async moderate(data) { if (!(C.isOwner || C.mode === 'local')) throw new Error('only admins can moderate'); return C.col(this.MOD).create(data); },
    subscribe(cb) { const offs = [this.MAPS, this.REPORTS, this.MOD].map(n => C.col(n).subscribe(cb)); return () => offs.forEach(f => f && f()); }
  };
  W.Cloud = C; W.WS = WS;
})(window.WOSU);
