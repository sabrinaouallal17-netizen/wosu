// WOSU! - Workshop: maps uploaded by players. Browse (grid or list), feed, map page, upload, library, reports.
(function (W) {
  const U = W.U, A = W.Audio, B = W.Beatmap; const $ = U.$, el = U.el; const C = W.Cloud, WS = W.WS;
  const ic = (n, s = 16) => W.icon(n, s);
  const ago = (t) => { if (!t) return ''; const d = (Date.now() - t) / 1000; if (d < 60) return 'just now'; if (d < 3600) return Math.floor(d / 60) + ' min ago'; if (d < 86400) return Math.floor(d / 3600) + ' h ago'; if (d < 172800) return 'yesterday'; if (d < 2592000) return Math.floor(d / 86400) + ' days ago'; return new Date(t).toLocaleDateString(); };
  const stars = (m) => (m.minStars === m.maxStars ? m.minStars.toFixed(1) : `${m.minStars.toFixed(1)}–${m.maxStars.toFixed(1)}`) + ' ★';
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const diffWord = (n) => `${n} difficult${n === 1 ? 'y' : 'ies'}`;
  const hue = (s) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
  const avatar = (name, size = 22) => W.Prof.avatarEl(name, size); // their own picture, else their WebSim picture, else a letter
  const who = (name, size = 20, cls = '') => { const b = el('button', { class: 'pf-link ' + cls, title: `Open @${name}'s profile` }, avatar(name, size), '@' + name); b.addEventListener('click', (e) => { e.stopPropagation(); W.App.show('profile', { user: name, from: 'workshop' }); }); return b; };
  const media = (m, size = '') => el('span', { class: 'wsm ' + size }, m.hasVideo ? el('span', { class: 'wsm-b video', title: 'Has a background video' }, ic('video', size === 'lg' ? 16 : 12), 'VIDEO') : null, m.hasImage ? el('span', { class: 'wsm-b image', title: 'Has a background image' }, ic('image', size === 'lg' ? 16 : 12), 'IMAGE') : null);
  const dots = (m) => el('span', { class: 'ws-dots' }, ...m.diffs.map(d => el('i', { style: { background: d.c }, title: `${d.v} · ${d.s.toFixed(2)}★` })));
  const button = (label, cls, icon, fn, extra = {}) => { const b = el('button', Object.assign({ class: 'ws-btn ' + (cls || '') }, extra), icon ? ic(icon, 16) : null, label); if (fn) b.addEventListener('click', (e) => { e.stopPropagation(); fn(e); }); return b; };
  const cover = (node, url) => { if (!url) return node; C.url(url).then(u => { if (u) node.style.backgroundImage = `url("${u}")`; }); return node; };
  // text-only confirm: titles come from other players, never insert them as HTML
  const ask = (title, text) => new Promise(res => W.App.dialog({ title, body: el('p', {}, text), actions: [{ label: 'Cancel', cls: 'ghost', onClick: () => res(false) }, { label: 'Confirm', cls: 'pink', onClick: () => res(true) }] }));
  const REASONS = ['Broken or not an osu! map', 'Uploaded without the creator’s permission', 'Inappropriate image or video', 'Spam or a duplicate', 'Something else'];

  const WK = {
    view: 'browse', layout: 'grid', q: '', sort: 'new', f: { video: false, image: false, easy: false, mid: false, hard: false, today: false, week: false, mine: false }, feedShow: 'all', detailId: null, previewId: null, pending: null, busy: false,
    // ---------- shell ----------
    enter(opts = {}) {
      if (opts.view) this.view = opts.view; if (opts.detailId) { this.view = 'detail'; this.detailId = opts.detailId; }
      W.App.setBackground(null, 1, false, false); this.build();
      if (this.unsub) this.unsub(); this.unsub = WS.subscribe(() => { if (W.App.current !== 'workshop') return; if (this.view === 'upload' && this.pending) { this.renderMyUploads(); return; } if (this.view === 'fast') return; this.render(); });
      this.render();
    },
    leave() { if (this.unsub) { this.unsub(); this.unsub = null; } if (this.previewId) { A.stopMusic(); this.previewId = null; const s = W.UI.Select.sel.set || W.App.library[0]; if (s) W.App.playPreview(s); } },
    build() {
      const root = $('#screen-workshop'); if (root.dataset.built) return; root.dataset.built = '1';
      const home = el('button', { class: 'ssh-home', title: 'Back to the main menu (Esc)' }, el('span', { class: 'ssh-dot' }), 'Home'); home.addEventListener('click', () => { A.play('menuback', 0.8); W.App.show('menu'); });
      const wsLink = el('button', { class: 'ws-crumb' }, 'Workshop'); wsLink.addEventListener('click', () => this.go('browse'));
      this.crumbSub = el('span', { class: 'ssh-cur' });
      this.note = el('span', { class: 'ws-note' }); this.userEl = el('span', { class: 'ws-user' });
      const head = el('header', { class: 'ss-head ws-head' }, el('nav', { class: 'ssh-crumbs', 'aria-label': 'You are here' }, home, el('span', { class: 'ssh-sep' }, '/'), wsLink, this.crumbSep = el('span', { class: 'ssh-sep' }, '/'), this.crumbSub), el('span', { class: 'grow' }), this.note, this.userEl);
      this.tabs = el('nav', { class: 'ws-tabs', role: 'tablist', 'aria-label': 'Workshop sections' });
      this.body = el('div', { class: 'ws-body' });
      root.append(head, this.tabs, this.body);
      const file = el('input', { type: 'file', accept: '.osz,.zip', hidden: true }); file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; if (f) this.pickFile(f); }); root.append(file); this.fileInput = file;
      root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('drag'); });
      root.addEventListener('dragleave', (e) => { if (e.target === root) root.classList.remove('drag'); });
      root.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('drag'); const all = [...e.dataTransfer.files].filter(x => /\.(osz|zip)$/i.test(x.name)); const f = all[0]; if (f && this.canFast() && (this.view === 'fast' || all.length > 1)) { if (this.view !== 'fast') this.go('fast'); this.fastAdd(all); } else if (f) this.pickFile(f); else W.App.toast('Drop an .osz file', 'err'); });
    },
    go(view, id) { const back = this.view === 'detail' && view === 'browse'; this.view = view; if (id) this.detailId = id; A.play(back ? 'menuback' : 'menuclick', back ? 0.8 : 0.5); this.render(); this.body.scrollTop = 0; },
    moderator() { return C.isOwner || C.mode === 'local'; },
    render() {
      this.note.textContent = C.mode === 'websim' ? 'Maps uploaded by players. Official maps stay in Play.' : 'Offline test: uploads stay in this browser. On WebSim everyone sees them.';
      this.userEl.innerHTML = ''; this.userEl.append(who(C.me(), 30, 'ws-me'));
      const tabs = [['browse', 'Browse', 'grid'], ['feed', 'Feed', 'layers'], ['library', 'My library', 'download'], ['upload', 'Upload', 'upload']]; if (this.canFast()) tabs.push(['fast', 'Fast upload', 'layers']); if (this.moderator()) tabs.push(['reports', 'Reports', 'flag']);
      this.tabs.innerHTML = '';
      for (const [k, l, i] of tabs) { const on = this.view === k || (k === 'browse' && this.view === 'detail'); const b = el('button', { class: 'ws-tab' + (on ? ' on' : '') + (k === 'upload' ? ' up' : ''), role: 'tab', 'aria-selected': String(on) }, ic(i, 16), l); if (k === 'reports') { const n = WS.reports().length; if (n) b.append(el('span', { class: 'ws-count' }, String(n))); } b.addEventListener('click', () => this.go(k)); this.tabs.append(b); }
      const sub = { browse: '', feed: 'Feed', library: 'My library', upload: 'Upload', reports: 'Reports', fast: 'Fast upload' }[this.view];
      let crumb = sub; if (this.view === 'detail') { const m = WS.get(this.detailId); crumb = m ? m.title : 'Map'; }
      this.crumbSub.textContent = crumb || ''; this.crumbSep.style.display = crumb ? '' : 'none';
      this.body.innerHTML = ''; this.body.className = 'ws-body v-' + this.view;
      ({ browse: () => this.renderBrowse(), feed: () => this.renderFeed(), detail: () => this.renderDetail(), upload: () => this.renderUpload(), library: () => this.renderLibrary(), reports: () => this.renderReports(), fast: () => this.renderFast() })[this.view]();
      this.syncPreview();
    },
    key(e) {
      const t = e.target.tagName; if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') { if (e.key === 'Escape') e.target.blur(); return; }
      if (e.key === 'Escape') { if (this.view === 'detail') this.go('browse'); else { A.play('menuback', 0.8); W.App.show('menu'); } }
    },
    // ---------- shared helpers ----------
    inLibrary(id) { return W.App.library.find(s => s.record && s.record.workshop && s.record.workshop.id === id) || null; },
    filtered(list) {
      const q = this.q.trim().toLowerCase(); const f = this.f; const now = Date.now();
      let out = list.filter(m => {
        if (q && !`${m.title} ${m.artist} ${m.mapper} ${m.username} ${m.tags.join(' ')}`.toLowerCase().includes(q)) return false;
        if (f.video && !m.hasVideo) return false; if (f.image && !m.hasImage) return false;
        if (f.easy || f.mid || f.hard) { const ok = (f.easy && m.minStars < 2) || (f.mid && m.maxStars >= 2 && m.minStars < 5) || (f.hard && m.maxStars >= 5); if (!ok) return false; }
        if (f.today && now - m.created > 86400e3) return false; if (f.week && now - m.created > 7 * 86400e3) return false; if (f.mine && !C.isMine(m)) return false;
        return true;
      });
      const by = { new: (a, b) => b.created - a.created, old: (a, b) => a.created - b.created, title: (a, b) => a.title.localeCompare(b.title), artist: (a, b) => a.artist.localeCompare(b.artist), hard: (a, b) => b.maxStars - a.maxStars, easy: (a, b) => a.minStars - b.minStars }[this.sort];
      return out.sort(by);
    },
    previewBtn(m, cls = '') { const b = el('button', { class: 'ws-prev ' + cls, 'data-prev': m.id, 'aria-label': 'Preview the song', title: m.audioUrl ? 'Preview the song' : 'No preview audio' }); b.addEventListener('click', (e) => { e.stopPropagation(); this.preview(m); }); return b; },
    async preview(m) {
      if (this.previewId === m.id && A.music && !A.music.paused) { A.music.pause(); this.previewId = null; this.syncPreview(); return; }
      if (!m.audioUrl) { W.App.toast('This map has no preview audio', 'err'); return; }
      try {
        this.previewId = m.id; this.syncPreview(); const url = await C.url(m.audioUrl); if (!url) throw new Error('audio file missing');
        const au = await A.loadMusic(url); if (this.previewId !== m.id) return; W.App.previewSet = null;
        au.loop = false; au.volume = Math.min(1, A.masterVolume * A.musicVolume); au.currentTime = m.previewTime > 0 ? m.previewTime / 1000 : (au.duration || 60) * 0.35; await au.play().catch(() => { });
        au.onended = () => { this.previewId = null; this.syncPreview(); }; au.onpause = () => this.syncPreview(); au.onplay = () => this.syncPreview();
        this.syncPreview();
      } catch (e) { this.previewId = null; this.syncPreview(); W.App.toast('Preview failed: ' + e.message, 'err'); }
    },
    syncPreview() { U.$$('[data-prev]').forEach(b => { const on = b.dataset.prev === this.previewId && A.music && !A.music.paused; b.classList.toggle('on', on); b.innerHTML = ''; b.append(ic(on ? 'pause' : b.classList.contains('listen') ? 'music' : 'play', b.classList.contains('big') ? 18 : 16)); if (b.classList.contains('big')) b.append(on ? 'Stop preview' : 'Preview'); b.setAttribute('aria-label', on ? 'Stop the preview' : 'Preview the song'); }); },
    async addToLibrary(m, quiet) {
      const have = this.inLibrary(m.id); if (have) return have; if (this.busy) return null; this.busy = true;
      try {
        if (!quiet) W.App.toast(`Downloading ${m.title}…`);
        const blob = await C.download(m.oszUrl); const files = await W.Zip.read(await blob.arrayBuffer());
        const rec = { id: 'u' + U.uid(), osu: [], files: {}, created: Date.now(), workshop: { id: m.id, uploader: m.username, title: m.title, allowEdit: m.allowEdit } };
        const type = (n) => /\.osu$/i.test(n) ? 'text/plain' : /\.mp3$/i.test(n) ? 'audio/mpeg' : /\.ogg$/i.test(n) ? 'audio/ogg' : /\.jpe?g$/i.test(n) ? 'image/jpeg' : /\.png$/i.test(n) ? 'image/png' : /\.mp4$/i.test(n) ? 'video/mp4' : 'application/octet-stream';
        for (const n in files) rec.files[n] = new Blob([files[n]], { type: type(n) });
        for (const n of Object.keys(files).filter(x => /\.osu$/i.test(x))) { try { const bm = W.Parser.parse(new TextDecoder().decode(files[n]), n); if (bm.general.Mode !== 0) continue; rec.osu.push(n); rec.meta = { title: bm.metadata.Title, artist: bm.metadata.Artist, creator: bm.metadata.Creator, source: bm.metadata.Source }; } catch (e) { } }
        if (!rec.osu.length) throw new Error('no playable difficulty in this file');
        const set = await W.App.saveUserSet(rec); if (!set) throw new Error('could not save it'); set.publisher = '@' + m.username;
        if (!quiet) W.App.toast('Added to your library. You can find it in Play.', 'ok');
        return set;
      } catch (e) { W.App.toast('Could not add it: ' + e.message, 'err'); return null; }
      finally { this.busy = false; if (W.App.current === 'workshop') this.render(); }
    },
    async removeFromLibrary(m) { const set = this.inLibrary(m.id); if (!set) return; if (!(await ask('Remove from your library?', `${m.title} will be removed from Play in this browser. You can add it again from the Workshop.`))) return; await W.App.deleteUserSet(set.id); this.render(); },
    async play(m) { const set = await this.addToLibrary(m, true); if (!set) return; const sel = W.UI.Select; sel.sel.set = set; sel.sel.map = sel.defaultDiff(set); sel.editMode = false; W.App.show('select'); },
    libraryButton(m, small) { const have = this.inLibrary(m.id); return have ? button(small ? 'In library' : 'In your library', 'ok', 'check', () => this.removeFromLibrary(m), { title: 'Remove from your library' }) : button(small ? 'Add' : 'Add to my library', '', 'plus', () => this.addToLibrary(m)); },
    report(m) {
      if (WS.hasReported(m.id)) { W.App.toast('You already reported this map. Thanks!', 'ok'); return; }
      let reason = ''; const opts = el('div', { class: 'ws-reasons', role: 'radiogroup', 'aria-label': 'Reason' }); const err = el('p', { class: 'ws-err hidden' }, 'Pick a reason.');
      REASONS.forEach(r => { const b = el('button', { class: 'ws-reason', role: 'radio', 'aria-checked': 'false' }, el('span', { class: 'ws-radio' }), r); b.addEventListener('click', () => { reason = r; U.$$('.ws-reason', opts).forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }); err.classList.add('hidden'); }); opts.append(b); });
      const details = el('textarea', { rows: 3, maxlength: 500, placeholder: 'Anything that helps @Miiso check it (optional)', 'aria-label': 'Details' });
      W.App.dialog({ title: 'Report this map', body: el('div', { class: 'ws-report' }, el('p', {}, `Why should “${m.title}” be checked?`), opts, err, details), actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Send report', cls: 'pink', onClick: () => { if (!reason) { err.classList.remove('hidden'); return false; } WS.report(m, reason, details.value).then(() => W.App.toast('Report sent. @Miiso will look at it.', 'ok')).catch(e => W.App.toast(e.message, 'err')); } }] });
    },
    async unpublish(m) { if (!(await ask('Unpublish this map?', `${m.title} will disappear from the Workshop for everyone. Players who added it keep their copy.`))) return; try { await WS.unpublish(m); W.App.toast('Unpublished', 'ok'); this.go(this.view === 'detail' ? 'browse' : this.view); } catch (e) { W.App.toast('Could not unpublish: ' + e.message, 'err'); } },
    async setHidden(m, hide) { try { await WS.moderate({ mapId: m.id, action: hide ? 'hide' : 'show' }); W.App.toast(hide ? 'Hidden from the Workshop' : 'Visible again', 'ok'); this.render(); } catch (e) { W.App.toast(e.message, 'err'); } },
    pickFile(f) { this.view = 'upload'; this.pending = { reading: true, name: f.name }; this.render(); WS.inspect(f).then(info => { this.pending = { info, modes: Object.fromEntries(info.rows.map(r => [r.file, r.mode])), selected: (info.rows.find(r => r.mode === 'video') || info.rows[info.rows.length - 1]).file, addedVideo: null, allowEdit: true, title: info.title, artist: info.artist, description: '', tags: info.tags }; this.render(); }).catch(e => { this.pending = { error: e.message, name: f.name }; this.render(); }); },
    // ---------- browse (design 1, list mode = design 2) ----------
    renderBrowse() {
      const all = WS.maps(); const check = (key, label, icon) => { const b = el('button', { class: 'ws-check' + (this.f[key] ? ' on' : ''), role: 'checkbox', 'aria-checked': String(this.f[key]) }, el('span', { class: 'ws-box' }, ic('check', 12)), icon ? ic(icon, 15) : null, label); b.addEventListener('click', () => { this.f[key] = !this.f[key]; b.classList.toggle('on', this.f[key]); b.setAttribute('aria-checked', String(this.f[key])); this.renderResults(); }); return b; };
      const sort = el('select', { 'aria-label': 'Sort by' }, ...[['new', 'Newest'], ['old', 'Oldest'], ['title', 'Title'], ['artist', 'Artist'], ['hard', 'Hardest first'], ['easy', 'Easiest first']].map(([v, l]) => el('option', { value: v }, l))); sort.value = this.sort; sort.addEventListener('change', () => { this.sort = sort.value; this.renderResults(); });
      const aside = el('aside', { class: 'ws-filters' }, el('b', { class: 'ws-ftitle' }, 'Sort by'), sort, el('b', { class: 'ws-ftitle' }, 'Media'), check('video', 'Has a video', 'video'), check('image', 'Has an image', 'image'), el('b', { class: 'ws-ftitle' }, 'Difficulty'), check('easy', 'Easy (under 2★)'), check('mid', 'Normal to Hard'), check('hard', 'Insane and above (5★+)'), el('b', { class: 'ws-ftitle' }, 'Uploaded'), check('today', 'Today'), check('week', 'This week'), check('mine', 'By me'));
      const search = el('input', { type: 'search', class: 'ws-search', placeholder: 'Search the Workshop…', value: this.q, 'aria-label': 'Search the Workshop' }); let wait = 0; search.addEventListener('input', () => { this.q = search.value; clearTimeout(wait); wait = setTimeout(() => { if (this.view === 'browse' && search.isConnected) this.renderResults(); }, 120); });
      const lay = el('div', { class: 'ws-seg', role: 'radiogroup', 'aria-label': 'Layout' }, ...[['grid', 'Grid'], ['list', 'List']].map(([k, l]) => { const b = el('button', { class: this.layout === k ? 'on' : '', role: 'radio', 'aria-checked': String(this.layout === k), title: l + ' view', 'aria-label': l + ' view' }, ic(k, 16), l); b.addEventListener('click', () => { this.layout = k; this.render(); }); return b; }));
      this.countEl = el('p', {}); this.results = el('div', { class: 'ws-results' });
      const main = el('main', { class: 'ws-main' }, el('div', { class: 'ws-titlerow' }, el('div', { class: 'ws-titles' }, el('h1', {}, 'Workshop'), this.countEl), el('label', { class: 'ws-searchbox' }, ic('search', 16), search), lay, button('Upload an .osz', 'pink', 'upload', () => this.go('upload'))), this.results);
      this.body.append(aside, main); this.allMaps = all; this.renderResults();
    },
    renderResults() {
      const all = this.allMaps || WS.maps(); const list = this.filtered(all); const R = this.results; R.innerHTML = '';
      this.countEl.textContent = all.length ? `${plural(all.length, 'map')} uploaded by players${list.length !== all.length ? ` · ${list.length} shown` : ''}` : 'No maps yet';
      if (!all.length) { R.append(this.empty('Nobody has uploaded a map yet', 'Be the first: drop an .osz here or upload one.', true)); return; }
      if (!list.length) { R.append(this.empty('No map matches', 'Try fewer filters or another search.', false)); return; }
      if (this.layout === 'grid') {
        const g = el('div', { class: 'ws-grid wc-grid-' + W.Cards.current() }); for (const m of list) g.append(this.card(m));
        const share = el('button', { class: 'ws-share' }, ic('upload', 26), el('b', {}, 'Share your map'), 'Drop an .osz here'); share.addEventListener('click', () => this.go('upload')); g.append(share); R.append(g);
      } else {
        const t = el('table', { class: 'ws-table' }); t.append(el('thead', {}, el('tr', {}, ...[['Map', '32%'], ['Uploaded by', '14%'], ['Difficulties', '13%'], ['Media', '15%'], ['Uploaded', '10%'], ['', '16%']].map(([h, w]) => el('th', { scope: 'col', style: { width: w } }, h)))));
        const tb = el('tbody');
        for (const m of list) {
          const name = el('button', { class: 'ws-rowlink' }, cover(el('span', { class: 'ws-thumb' }), m.coverUrl), el('span', {}, el('b', {}, m.title), el('small', {}, m.artist || '—'))); name.addEventListener('click', () => { this.go('detail', m.id); this.preview(m); });
          tb.append(el('tr', {}, el('th', { scope: 'row' }, name), el('td', {}, who(m.username, 20, 'ws-by'), WS.badge('ws:' + m.id, 'sm')), el('td', {}, el('div', { class: 'ws-dcell' }, dots(m), el('b', { class: 'ws-stars' }, stars(m)))), el('td', {}, media(m)), el('td', { class: 'ws-muted' }, ago(m.created)), el('td', {}, el('div', { class: 'ws-actions' }, this.previewBtn(m, 'sm'), button('Play', 'pink sm', 'play', () => this.play(m)), this.libraryButton(m, true)))));
        }
        t.append(tb); R.append(t);
      }
      this.syncPreview();
    },
    // one map card, in the design chosen in the options (js/cards.js)
    card(m) {
      return W.Cards.build(W.Cards.current(), m, {
        cover: (node) => cover(node, m.coverUrl), who, inLibrary: !!this.inLibrary(m.id), preview: (cls) => this.previewBtn(m, cls),
        open: () => { this.go('detail', m.id); this.preview(m); }, play: () => this.play(m)
      });
    },
    empty(title, text, upload) { return el('div', { class: 'ws-empty' }, ic(upload ? 'upload' : 'search', 30), el('h2', {}, title), el('p', {}, text), upload ? button('Upload an .osz', 'pink', 'upload', () => this.go('upload')) : button('Clear filters', '', null, () => { this.q = ''; Object.keys(this.f).forEach(k => this.f[k] = false); this.render(); })); },
    // ---------- feed (design 8) ----------
    renderFeed() {
      const all = WS.maps(); const q = (this.feedQ || '').trim().toLowerCase();
      const list = all.filter(m => (this.feedShow === 'video' ? m.hasVideo : this.feedShow === 'image' ? m.hasImage : true) && (!q || `${m.title} ${m.artist} ${m.username}`.toLowerCase().includes(q)));
      const main = el('main', { class: 'ws-feed' });
      if (!list.length) main.append(this.empty(all.length ? 'Nothing here' : 'The feed is empty', all.length ? 'Try another filter.' : 'When players publish maps, they show up here.', !all.length));
      for (const m of list) {
        const cv = cover(el('button', { class: 'ws-pcv', 'aria-label': `Open ${m.title}` }), m.coverUrl); cv.addEventListener('click', () => { this.go('detail', m.id); this.preview(m); });
        const mine = C.isMine(m);
        main.append(el('article', { class: 'ws-post' },
          el('div', { class: 'ws-phead' }, avatar(m.username, 36), el('div', { class: 'grow' }, el('div', {}, who(m.username, 0, 'bare'), el('span', { class: 'ws-muted' }, ' published a map')), el('small', { class: 'ws-muted' }, ago(m.created))), media(m)),
          cv,
          el('div', { class: 'ws-pfoot' }, el('div', { class: 'grow' }, el('b', { class: 'ws-pt' }, m.title), el('div', { class: 'ws-muted' }, `${m.artist || '—'} · ${diffWord(m.diffs.length)} · ${stars(m)}`), WS.badge('ws:' + m.id)), this.previewBtn(m), button('Play', 'pink', 'play', () => this.play(m)), this.libraryButton(m, true), mine ? null : button('', 'icon', 'flag', () => this.report(m), { 'aria-label': 'Report this map', title: 'Report this map' }))));
      }
      const share = el('section', { class: 'ws-sharebox' }, el('b', {}, 'Share your map'), el('p', {}, 'Drop an .osz, give it a title, and every player can play it.'), (() => { const z = el('button', { class: 'ws-drop' }, ic('upload', 20), 'Drop an .osz here'); z.addEventListener('click', () => this.fileInput.click()); return z; })(), button('Choose a file', 'pink', 'upload', () => this.fileInput.click()));
      const show = el('section', { class: 'ws-showbox', role: 'radiogroup', 'aria-label': 'Show' }, el('b', {}, 'Show'), ...[['all', 'Everything'], ['video', 'Maps with a video'], ['image', 'Maps with an image']].map(([k, l]) => { const b = el('button', { class: 'ws-reason' + (this.feedShow === k ? ' on' : ''), role: 'radio', 'aria-checked': String(this.feedShow === k) }, el('span', { class: 'ws-radio' }), l); b.addEventListener('click', () => { this.feedShow = k; this.render(); }); return b; }));
      const search = el('input', { type: 'search', class: 'ws-search', placeholder: 'Search the feed…', value: this.feedQ || '', 'aria-label': 'Search the feed' }); search.addEventListener('change', () => { this.feedQ = search.value; this.render(); });
      this.body.append(main, el('aside', { class: 'ws-side' }, share, show, el('label', { class: 'ws-searchbox' }, ic('search', 16), search)));
    },
    // ---------- map page (design 7) ----------
    renderDetail() {
      const m = WS.get(this.detailId); if (!m) { this.body.append(this.empty('This map is not available', 'It may have been unpublished.', false)); return; }
      const mine = C.isMine(m), hidden = WS.isHidden(m.id); WS.countView('ws:' + m.id);
      const hero = cover(el('section', { class: 'ws-hero' }), m.coverUrl);
      hero.append(el('div', { class: 'ws-hshade' }), button('Back to the Workshop', 'glass', 'back', () => this.go('browse')),
        el('div', { class: 'ws-hbody' }, el('div', { class: 'grow' }, el('p', { class: 'ws-hartist' }, m.artist || '—'), el('h1', {}, m.title), media(m, 'lg'), this.coverCredits(m), hidden ? el('p', { class: 'ws-warn' }, 'Hidden from the Workshop by a moderator') : null),
          el('div', { class: 'ws-hact' }, this.previewBtn(m, 'big'), button('Play', 'pink', 'play', () => this.play(m)), this.libraryButton(m), mine ? button('Unpublish', 'danger', 'trash', () => this.unpublish(m)) : button('Report', '', 'flag', () => this.report(m)), this.moderator() && !mine ? button(hidden ? 'Show again' : 'Hide', '', hidden ? 'eye' : 'eyeoff', () => this.setHidden(m, !hidden)) : null)));
      const diffs = el('section', { class: 'ws-dlist' }, el('b', { class: 'ws-ftitle' }, 'Difficulties'), ...m.diffs.map(d => el('div', { class: 'ws-drow' }, el('i', { style: { background: d.c } }), el('span', { class: 'grow' }, d.v), d.m ? el('span', { class: 'wsm-b video', title: 'This difficulty plays the video' }, ic('video', 12), 'VIDEO') : null, el('b', { class: 'ws-stars' }, d.s.toFixed(2) + ' ★'))));
      if (m.description) diffs.append(el('b', { class: 'ws-ftitle' }, 'About this map'), el('p', { class: 'ws-desc' }, m.description));
      if (m.tags.length) diffs.append(el('div', { class: 'ws-tags' }, ...m.tags.map(t => el('span', {}, t))));
      const kv = (k, v, cls) => [el('span', { class: 'ws-muted' }, k), el('b', { class: cls || '' }, v)];
      const aside = el('aside', { class: 'ws-dside' },
        el('div', { class: 'ws-upl' }, avatar(m.username, 48), el('div', { class: 'grow' }, who(m.username, 0, 'bare strong'), el('div', { class: 'ws-muted' }, 'uploaded ' + ago(m.created))), mine ? el('span', { class: 'ws-you' }, 'you') : null),
        el('div', { class: 'ws-kv' }, ...kv('Mapped by', m.mapper || '—'), ...kv('Length', U.fmtTime(m.length)), ...kv('BPM', m.bpm || '—'), ...kv('Video', m.hasVideo ? 'Included' : 'None', m.hasVideo ? 'c-video' : ''), ...kv('Background image', m.hasImage ? 'Included' : 'None', m.hasImage ? 'c-image' : ''), ...kv('Storyboard', m.hasStoryboard ? 'Included' : 'None'), ...kv('Editing', m.allowEdit ? 'Allowed' : 'Not allowed'), ...kv('File size', (m.size / 1048576).toFixed(1) + ' MB')), mine ? this.editSwitch(m.allowEdit, (v) => WS.setAllowEdit(m, v)) : null);
      this.body.append(hero, el('div', { class: 'ws-dbody' }, diffs, aside));
    },
    // creators and numbers right on the cover (creators design 4)
    coverCredits(m) {
      const mapper = m.mapper || m.username; const same = mapper.toLowerCase() === m.username.toLowerCase();
      const duo = el('span', { class: 'ws-duo' }, W.Prof.avatarEl(mapper, 44, { letterOnly: !same }), same ? null : W.Prof.avatarEl(m.username, 44));
      const up = el('button', { class: 'pf-link ws-upby', title: `Open @${m.username}'s profile` }, '@' + m.username); up.addEventListener('click', () => W.App.show('profile', { user: m.username, from: 'workshop' }));
      const names = el('div', { class: 'ws-credit' }, el('div', {}, 'mapped by ', el('b', {}, mapper)), el('div', { class: 'ws-muted' }, 'uploaded by ', up));
      return el('div', { class: 'ws-cover-stats' }, duo, names, el('span', { class: 'ws-vsep', 'aria-hidden': 'true' }), WS.badge('ws:' + m.id, 'cover'));
    },
    // ---------- upload (design 4) ----------
    renderUpload() {
      const left = el('section', { class: 'ws-form' }); const P = this.pending;
      left.append(el('h1', {}, 'Publish a map to the Workshop'));
      if (!P || P.error) {
        const z = el('button', { class: 'ws-bigdrop' }, ic('upload', 36), el('b', {}, 'Drop an .osz here'), el('span', {}, 'or click to choose a file'));
        z.addEventListener('click', () => this.fileInput.click()); left.append(z);
        if (P && P.error) left.append(el('p', { class: 'ws-err' }, `“${P.name}” could not be read: ${P.error}.`));
        left.append(el('p', { class: 'ws-muted' }, C.mode === 'websim' ? 'Everyone will be able to play what you publish. Only publish maps you made or have permission to share.' : 'Offline test: what you publish stays in this browser. On WebSim everyone can play it.'));
      } else if (P.reading) {
        left.append(el('div', { class: 'ws-filebox reading' }, ic('file', 26), el('div', {}, el('b', {}, P.name), el('div', { class: 'ws-muted' }, 'Reading the file…'))));
      } else {
        const info = P.info;
        const change = el('button', { class: 'ws-link' }, 'Choose another file'); change.addEventListener('click', () => this.fileInput.click());
        left.append(el('div', { class: 'ws-filebox' }, ic('file', 26), el('div', { class: 'grow' }, el('b', {}, info.file.name), el('div', { class: 'ws-muted' }, `${diffWord(info.diffs.length)} found · ${(info.file.size / 1048576).toFixed(1)} MB · ready to publish`)), change));
        left.append(this.detectEl = el('div', { class: 'ws-detect' }), this.diffBox = el('section', { class: 'ws-diffs', 'aria-label': 'Difficulties' })); this.renderDiffs();
        const err = el('span', { class: 'ws-err hidden' }, 'Give your map a title.');
        const field = (label, key, opts = {}) => { const inp = el(opts.area ? 'textarea' : 'input', Object.assign({ class: 'ws-input', value: P[key] || '', maxlength: opts.max || 120 }, opts.area ? { rows: 3 } : { type: 'text' }, opts.ph ? { placeholder: opts.ph } : {})); if (opts.area) inp.value = P[key] || ''; inp.addEventListener('input', () => { P[key] = inp.value; if (key === 'title') { err.classList.toggle('hidden', !!inp.value.trim()); this.updateCard(); } }); return el('label', { class: 'ws-field' }, el('span', {}, label), inp, opts.hint ? el('small', {}, opts.hint) : null, key === 'title' ? err : null); };
        left.append(el('div', { class: 'ws-two' }, field('Title', 'title', { hint: 'Taken from the map. You can change it.' }), field('Artist', 'artist')), field('Description', 'description', { area: true, max: 1000, ph: 'Tell players what is special about this map (optional)' }), field('Tags', 'tags', { hint: 'Separate tags with commas. They help people find your map.' }));
        left.append(this.editSwitch(P.allowEdit, (v) => { P.allowEdit = v; }));
        this.progressEl = el('span', { class: 'ws-muted grow' }, C.mode === 'websim' ? 'Everyone will be able to play it. You can unpublish it any time.' : 'Offline test: it stays in this browser.');
        const publish = button('Publish to the Workshop', 'pink', 'upload', async () => {
          if (!(P.title || '').trim()) { err.classList.remove('hidden'); return; }
          publish.disabled = true; cancel.disabled = true;
          try { const rec = await WS.publish(info, P, (t) => { this.progressEl.textContent = t; }); this.pending = null; W.App.toast('Published! Every player can find it in the Workshop.', 'ok'); this.go('detail', rec.id); }
          catch (e) { this.progressEl.textContent = 'Publishing failed: ' + e.message + '. Try again.'; publish.disabled = false; cancel.disabled = false; }
        });
        const cancel = button('Cancel', '', null, () => { this.pending = null; this.render(); });
        left.append(el('div', { class: 'grow' }), el('div', { class: 'ws-pubrow' }, this.progressEl, cancel, publish));
      }
      this.myUploadsEl = el('div', { class: 'ws-mine' });
      const right = el('aside', { class: 'ws-side' }, el('b', { class: 'ws-ftitle' }, 'Preview'), this.cardEl = el('div'), el('b', { class: 'ws-ftitle' }, 'Your uploads'), this.myUploadsEl);
      this.body.append(left, right); this.updateCard(); this.renderMyUploads();
    },
    // ---------- fast upload: several .osz at once. Test phase: only @Miiso (and the offline version) has it ----------
    FAST_MAX: 5, fast: [],
    canFast() { return C.isOwner || C.mode === 'local'; },
    fastBusy() { return this.fast.some(i => i.state === 'publishing'); },
    async fastAdd(files) {
      if (!this.canFast()) return; this.fast = this.fast.filter(i => i.state !== 'done');
      const fresh = files.filter(f => /\.(osz|zip)$/i.test(f.name) && !this.fast.some(i => i.file.name === f.name && i.file.size === f.size)); const room = this.FAST_MAX - this.fast.length; const take = fresh.slice(0, room);
      if (!fresh.length) W.App.toast(files.length ? 'These files are already in the list' : 'Choose .osz files', 'err');
      else if (fresh.length > room) W.App.toast(`${this.FAST_MAX} maps at most. ${fresh.length - room} file${fresh.length - room === 1 ? ' was' : 's were'} left out.`, 'err');
      const items = take.map(file => ({ file, state: 'reading', text: 'Reading the file…' })); this.fast.push(...items); this.paintFast();
      for (const it of items) { // one after the other: unzipping five files together would fill the memory
        if (!this.fast.includes(it)) continue;
        try {
          it.info = await WS.inspect(it.file); it.state = 'ready'; it.text = 'Ready';
          const same = WS.maps({ includeHidden: true }).some(m => C.isMine(m) && m.title.toLowerCase() === it.info.title.toLowerCase() && m.artist.toLowerCase() === it.info.artist.toLowerCase()); if (same) it.warn = 'You already published this song. Remove it, or publish it twice.';
        } catch (e) { it.state = 'error'; it.text = 'Could not be read: ' + e.message; }
        this.paintFast();
      }
    },
    async fastPublish(list) {
      if (!this.canFast()) { W.App.toast('Fast upload is reserved for @Miiso for now', 'err'); return; }
      const go = list.filter(i => i.info && (i.state === 'ready' || i.state === 'error')).slice(0, this.FAST_MAX); if (!go.length) return;
      const stay = (e) => { e.preventDefault(); e.returnValue = ''; }; window.addEventListener('beforeunload', stay);
      go.forEach(i => { i.state = 'publishing'; i.text = 'Starting…'; i.k = 0; }); this.paintFast();
      await Promise.all(go.map(async (i) => {
        try { const info = i.info; const rec = await WS.publish(info, { title: info.title || i.file.name.replace(/\.\w+$/, ''), artist: info.artist, tags: info.tags, description: '', allowEdit: this.fastEdit !== false }, (t, k) => { i.text = t; i.k = k; this.paintFast(); }); i.id = rec.id; i.state = 'done'; i.text = 'Published'; i.k = 1; i.name = info.title; i.artist = info.artist; i.info = null; }
        catch (e) { console.warn('fast upload', e); i.state = 'error'; i.text = 'Publishing failed: ' + e.message; }
        this.paintFast();
      }));
      window.removeEventListener('beforeunload', stay);
      const ok = go.filter(i => i.state === 'done').length, ko = go.length - ok; W.App.toast(ko ? `${ok} published, ${ko} failed. You can try again.` : `${plural(ok, 'map')} published`, ko ? 'err' : 'ok');
    },
    renderFast() {
      const input = el('input', { type: 'file', accept: '.osz,.zip', multiple: true, hidden: true }); input.addEventListener('change', () => { const f = [...input.files]; input.value = ''; this.fastAdd(f); });
      this.fastDrop = el('button', { class: 'wf-drop' }); this.fastDrop.addEventListener('click', () => input.click());
      this.fastList = el('div', { class: 'wf-list', role: 'list' }); this.fastFoot = el('div', { class: 'wf-foot' });
      this.body.append(el('main', { class: 'wf' }, el('h1', {}, 'Fast upload'), el('p', {}, `Publish up to ${this.FAST_MAX} maps at the same time. Titles, tags and covers come from the files. In test: only @Miiso can use it.`), this.fastDrop, input, this.fastList, this.fastFoot)); this.paintFast();
    },
    paintFast() {
      if (this.view !== 'fast' || !this.fastList || !this.fastList.isConnected) return; const L = this.fast, left = this.FAST_MAX - L.filter(i => i.state !== 'done').length;
      this.fastDrop.disabled = left <= 0; this.fastDrop.innerHTML = ''; this.fastDrop.append(ic('upload', 26), el('b', {}, left <= 0 ? 'The list is full' : 'Drop your .osz files here'), left <= 0 ? 'Remove a map to add another one' : `or click to choose them, ${left} more at most`);
      this.fastList.innerHTML = '';
      for (const i of L) {
        const info = i.info; const thumb = el('span', { class: 'ws-thumb' }); if (info) { i.cover = i.cover || this.imageUrl(info, info.bgName); } if (i.cover) thumb.style.backgroundImage = `url("${i.cover}")`;
        const warn = i.state === 'ready' && i.warn;
        this.fastList.append(el('div', { class: 'wf-row', role: 'listitem' }, thumb,
          el('div', { class: 'wf-name' }, el('b', {}, (info && info.title) || i.name || i.file.name), el('span', {}, info ? `${info.artist || 'Unknown artist'}, ${diffWord(info.diffs.length)}, ${stars({ minStars: info.diffs[0].s, maxStars: info.diffs[info.diffs.length - 1].s })}` : i.artist || `${(i.file.size / 1048576).toFixed(1)} MB`)),
          el('div', { class: 'wf-state ' + (warn ? 'warn' : i.state) }, warn || i.text, i.state === 'publishing' ? el('div', { class: 'wf-bar' }, el('i', { style: { width: Math.round((i.k || 0) * 100) + '%' } })) : null),
          i.state === 'done' ? button('Open', 'sm', null, () => this.go('detail', i.id)) : i.state === 'error' && info ? button('Try again', 'sm', 'restore', () => this.fastPublish([i])) : null,
          i.state === 'ready' || i.state === 'error' ? button('', 'icon', 'x', () => { this.fast = this.fast.filter(x => x !== i); this.paintFast(); }, { 'aria-label': 'Remove ' + i.file.name, title: 'Remove' }) : null));
      }
      const ready = L.filter(i => i.state === 'ready').length, busy = this.fastBusy(), reading = L.some(i => i.state === 'reading'); this.fastFoot.innerHTML = '';
      if (L.length) { const sw = this.editSwitch(this.fastEdit !== false, (v) => { this.fastEdit = v; }); sw.querySelector('b').textContent = 'Let other players edit these maps'; sw.disabled = busy; this.fastFoot.append(sw, el('span', { class: 'grow' })); }
      if (L.length) this.fastFoot.append(button(busy ? 'Publishing…' : reading ? 'Reading the files…' : ready ? `Publish ${plural(ready, 'map')}` : 'Nothing left to publish', 'pink lg', 'upload', () => this.fastPublish(this.fast.filter(i => i.state === 'ready')), { disabled: busy || reading || !ready }));
    },
    // 'can other players edit this map?', on the upload pages and on the page of your own map
    editSwitch(on, change) {
      const text = el('small'); const b = el('button', { class: 'ws-switch', role: 'switch' }, el('span', { class: 'pf-knob' }), el('span', {}, el('b', {}, 'Let other players edit this map'), text));
      const paint = () => { b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); text.textContent = on ? 'They can open it in the editor and save their own private copy.' : 'They can play it, but not open it in the editor or export it.'; }; paint();
      b.addEventListener('click', async () => { on = !on; paint(); A.play('menuclick', 0.5); try { await change(on); } catch (e) { on = !on; paint(); W.App.toast('Could not change it: ' + e.message, 'err'); } }); return b;
    },
    hasVideoFile(P) { return !!(P.info.videoName || P.addedVideo); },
    renderDiffs() {
      const P = this.pending; if (!P || !P.info || !this.diffBox) return; const info = P.info, box = this.diffBox, canVideo = this.hasVideoFile(P);
      const anyVideo = canVideo && info.rows.some(r => P.modes[r.file] === 'video');
      this.detectEl.innerHTML = ''; this.detectEl.append(...[media({ hasVideo: anyVideo, hasImage: info.hasImage }, 'lg'), el('span', { class: 'ws-chip' }, ic('star', 14), stars({ minStars: info.rows[0].s, maxStars: info.rows[info.rows.length - 1].s })), anyVideo || info.hasImage ? null : el('span', { class: 'ws-muted' }, 'No video or background image in this file')].filter(Boolean));
      const setAll = (mode) => { info.rows.forEach(r => P.modes[r.file] = mode); this.renderDiffs(); this.updateCard(); };
      box.innerHTML = '';
      box.append(el('div', { class: 'ws-dhead' }, el('div', { class: 'grow' }, el('b', {}, `Difficulties (${info.rows.length})`), el('p', {}, canVideo ? 'Choose what plays behind each difficulty. Click one to preview it.' : 'This file has no video, so every difficulty shows its image.')),
        canVideo ? button('All video', 'sm', 'video', () => setAll('video')) : null, canVideo ? button('All image', 'sm', 'image', () => setAll('image')) : null));
      const list = el('div', { class: 'ws-dlist2', role: 'list' });
      for (const r of info.rows) {
        const mode = canVideo ? P.modes[r.file] : 'image'; const on = P.selected === r.file;
        const seg = el('div', { class: 'ws-seg sm', role: 'radiogroup', 'aria-label': 'Background for ' + r.v }, ...[['video', 'Video'], ['image', 'Image']].map(([k, l]) => { const b = el('button', { class: mode === k ? 'on' : '', role: 'radio', 'aria-checked': String(mode === k), disabled: k === 'video' && !canVideo ? true : null, title: k === 'video' && !canVideo ? 'Add a video first' : '' }, ic(k, 14), l); b.addEventListener('click', (e) => { e.stopPropagation(); P.modes[r.file] = k; P.selected = r.file; this.renderDiffs(); this.updateCard(); }); return b; }));
        const pick = el('button', { class: 'ws-dpick', 'aria-pressed': String(on), title: 'Preview this difficulty' }, el('i', { style: { background: r.c } }), el('span', { class: 'grow' }, r.v), el('b', { class: 'ws-stars' }, r.s.toFixed(2) + ' ★'));
        pick.addEventListener('click', () => { P.selected = r.file; this.renderDiffs(); this.updateCard(); });
        list.append(el('div', { class: 'ws-drow2' + (on ? ' on' : ''), role: 'listitem' }, pick, seg));
      }
      box.append(list);
      if (!info.videoName) {
        const add = button(P.addedVideo ? 'Change video' : 'Add a video', '', 'video', async () => {
          const f = await new Promise(res => { const i = el('input', { type: 'file', accept: 'video/mp4,video/webm', hidden: true }); i.addEventListener('change', () => { res(i.files[0] || null); i.remove(); }); document.body.append(i); i.click(); }); if (!f) return;
          if (!/^video\/(mp4|webm)$/.test(f.type)) { W.App.toast('Choose an MP4 or WebM video', 'err'); return; }
          if (f.size > 150 * 1024 * 1024) { W.App.toast('This video is larger than 150 MB', 'err'); return; }
          P.addedVideo = f; if (this._vidFile !== f) { if (this._vidUrl) URL.revokeObjectURL(this._vidUrl); this._vidUrl = null; }
          info.rows.forEach(r => P.modes[r.file] = 'video'); this.renderDiffs(); this.updateCard(); W.App.toast('Video added to every difficulty. Switch any of them back to Image.', 'ok');
        });
        box.append(el('div', { class: 'ws-addvid' }, add, el('small', { class: 'ws-muted' }, P.addedVideo ? `${P.addedVideo.name} · ${(P.addedVideo.size / 1048576).toFixed(1)} MB · played as uploaded, no quality loss` : 'MP4 or WebM, up to 150 MB. It is uploaded as it is, without lowering its quality.')));
      }
    },
    videoUrl(P) {
      const src = P.addedVideo || (P.info.videoName ? P.info.files[P.info.videoName] : null); if (!src) return null;
      if (this._vidFor !== src) { if (this._vidUrl) URL.revokeObjectURL(this._vidUrl); this._vidFor = src; this._vidUrl = URL.createObjectURL(src instanceof Blob ? src : new Blob([src], { type: /\.webm$/i.test(P.info.videoName || '') ? 'video/webm' : 'video/mp4' })); }
      return this._vidUrl;
    },
    imageUrl(info, name) { if (!name) return null; this._imgUrls = this._imgUrls || new Map(); const key = info.file.name + '|' + name; if (!this._imgUrls.has(key)) this._imgUrls.set(key, URL.createObjectURL(new Blob([info.files[name]]))); return this._imgUrls.get(key); },
    updateCard() {
      if (!this.cardEl) return; const P = this.pending; this.cardEl.innerHTML = '';
      if (!P || !P.info) { this.cardEl.append(el('div', { class: 'ws-cardph' }, 'Your map card appears here once you choose a file.')); return; }
      const info = P.info; const row = info.rows.find(r => r.file === P.selected) || info.rows[0]; const mode = this.hasVideoFile(P) ? P.modes[row.file] : 'image';
      const card = W.Cards.build(W.Cards.current(), { title: P.title || 'Untitled', artist: P.artist, username: C.me(), diffs: info.diffs, minStars: info.diffs[0].s, maxStars: info.diffs[info.diffs.length - 1].s, length: info.length, hasVideo: info.rows.some(r => this.hasVideoFile(P) && P.modes[r.file] === 'video') }, {
        who, inLibrary: false, preview: (cls) => el('button', { class: 'ws-prev ' + (cls || '') }, ic(cls === 'listen' ? 'music' : 'play', 16)), open: () => { }, play: () => { },
        cover: (cv) => {
          const img = this.imageUrl(info, row.bg); if (img) cv.style.backgroundImage = `url("${img}")`;
          if (mode === 'video') { const v = el('video', { class: 'ws-cvvid', muted: true, loop: true, playsinline: true, autoplay: true, preload: 'auto', 'aria-label': 'Video of ' + row.v }); v.muted = true; v.src = this.videoUrl(P); v.addEventListener('loadedmetadata', () => { if (v.duration > 20) v.currentTime = Math.min(v.duration * 0.3, 30); v.play().catch(() => { }); }); cv.append(v); }
          return cv;
        }
      });
      card.inert = true; // only a picture of the card: its buttons do nothing yet
      this.cardEl.append(card, el('p', { class: 'ws-cardnote' }, ic(mode, 13), `${row.v}: ${mode === 'video' ? 'video, full quality' : 'image'}`));
    },
    renderMyUploads() {
      const box = this.myUploadsEl; if (!box) return; box.innerHTML = ''; const mine = WS.maps({ includeHidden: true }).filter(m => C.isMine(m));
      if (!mine.length) { box.append(el('p', { class: 'ws-muted' }, 'You have not published anything yet.')); return; }
      for (const m of mine) { const open = el('button', { class: 'ws-rowlink' }, cover(el('span', { class: 'ws-thumb' }), m.coverUrl), el('span', {}, el('b', {}, m.title), el('small', {}, ago(m.created) + (WS.isHidden(m.id) ? ' · hidden by a moderator' : '')))); open.addEventListener('click', () => this.go('detail', m.id)); box.append(el('div', { class: 'ws-minerow' }, open, button('Unpublish', 'danger sm', null, () => this.unpublish(m)))); }
    },
    // ---------- library ----------
    renderLibrary() {
      const sets = W.App.library.filter(s => s.record && s.record.workshop);
      const main = el('main', { class: 'ws-libmain' }, el('div', { class: 'ws-titlerow' }, el('div', { class: 'ws-titles' }, el('h1', {}, 'My library'), el('p', {}, sets.length ? `${plural(sets.length, 'map')} from the Workshop. They are also in Play.` : 'Maps you add from the Workshop appear here and in Play.'))));
      if (!sets.length) { main.append(this.empty('Your library is empty', 'Open a map in the Workshop and choose “Add to my library”.', false)); main.lastChild.querySelector('button').replaceWith(button('Browse the Workshop', 'pink', 'grid', () => this.go('browse'))); }
      for (const s of sets) {
        const w = s.record.workshop; const online = WS.get(w.id);
        const row = el('div', { class: 'ws-librow' }, el('span', { class: 'ws-thumb lg', style: { backgroundImage: s.bgUrl ? `url("${s.bgUrl}")` : 'none' } }), el('div', { class: 'grow' }, el('b', {}, s.meta.title), el('div', { class: 'ws-muted' }, `${s.meta.artist} · from @${w.uploader} · ${diffWord(s.maps.length)}`), online ? null : el('div', { class: 'ws-warn' }, 'No longer in the Workshop. Your copy still works.')),
          button('Play', 'pink', 'play', () => { const sel = W.UI.Select; sel.sel.set = s; sel.sel.map = sel.defaultDiff(s); sel.editMode = false; W.App.show('select'); }), online ? button('Open page', '', null, () => this.go('detail', w.id)) : null,
          button('Remove', 'danger', 'trash', async () => { if (await ask('Remove from your library?', `${s.meta.title} will be removed from Play in this browser.`)) { await W.App.deleteUserSet(s.id); this.render(); } }));
        main.append(row);
      }
      this.body.append(main);
    },
    // ---------- reports (moderation) ----------
    renderReports() {
      const main = el('main', { class: 'ws-libmain' }, el('div', { class: 'ws-titlerow' }, el('div', { class: 'ws-titles' }, el('h1', {}, 'Reports'), el('p', {}, C.mode === 'websim' ? 'Only you (@Miiso) see this page.' : 'Offline test: on WebSim only @Miiso sees this page.'))));
      const reps = WS.reports(); const byMap = {}; reps.forEach(r => (byMap[r.mapId] = byMap[r.mapId] || []).push(r));
      if (!reps.length) main.append(this.empty('No open reports', 'When players report a map, it shows up here.', false)), main.lastChild.querySelector('button').remove();
      for (const id in byMap) {
        const list = byMap[id]; const m = WS.get(id); const hidden = WS.isHidden(id);
        const card = el('section', { class: 'ws-repcard' }, el('div', { class: 'ws-rephead' }, m ? cover(el('span', { class: 'ws-thumb lg' }), m.coverUrl) : el('span', { class: 'ws-thumb lg' }), el('div', { class: 'grow' }, el('b', {}, m ? m.title : list[0].mapTitle || 'Removed map'), el('div', { class: 'ws-muted' }, `${plural(list.length, 'report')}${m ? ' · uploaded by @' + m.username : ' · already unpublished'}${hidden ? ' · hidden' : ''}`)),
          m ? button('Open', '', null, () => this.go('detail', id)) : null, m ? button(hidden ? 'Show again' : 'Hide map', hidden ? '' : 'danger', hidden ? 'eye' : 'eyeoff', () => this.setHidden(m, !hidden)) : null,
          button('Close reports', '', 'check', async () => { try { for (const r of list) await WS.moderate({ reportId: r.id, action: 'close' }); W.App.toast('Reports closed', 'ok'); this.render(); } catch (e) { W.App.toast(e.message, 'err'); } })),
          ...list.map(r => el('div', { class: 'ws-rep' }, el('b', {}, r.reason), r.details ? el('p', {}, r.details) : null, el('small', { class: 'ws-muted' }, `@${r.username} · ${ago(r.created)}`))));
        main.append(card);
      }
      const hiddenMaps = WS.maps({ includeHidden: true }).filter(m => WS.isHidden(m.id) && !byMap[m.id]);
      if (hiddenMaps.length) { main.append(el('h2', { class: 'ws-h2' }, 'Hidden maps')); hiddenMaps.forEach(m => main.append(el('div', { class: 'ws-librow' }, cover(el('span', { class: 'ws-thumb lg' }), m.coverUrl), el('div', { class: 'grow' }, el('b', {}, m.title), el('div', { class: 'ws-muted' }, '@' + m.username)), button('Show again', '', 'eye', () => this.setHidden(m, false))))); }
      this.body.append(main);
    }
  };
  W.UI.Workshop = WK;
})(window.WOSU);
