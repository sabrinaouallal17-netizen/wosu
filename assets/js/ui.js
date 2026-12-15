// WOSU! - screens: main menu, song select, mods, results, settings, help
(function (W) {
  const U = W.U, B = W.Beatmap, A = W.Audio, S = W.Storage; const UI = {}; const $ = U.$, el = U.el;
  const MOD_COLS = { EZ: '#8cd97a', NF: '#4c9ee0', HT: '#4c9ee0', HR: '#ff4e6f', SD: '#ff4e6f', PF: '#ff4e6f', DT: '#b06cff', NC: '#b06cff', HD: '#ffc24c', FL: '#ffc24c', AT: '#55d5e0', RX: '#55d5e0' };
  UI.modIcon = (m, small) => el('span', { class: 'modicon' + (small ? ' sm' : ''), style: { background: MOD_COLS[m] || '#888' }, title: B.MODS[m] ? B.MODS[m].name : m }, m);
  UI.stars = (n) => { const row = el('span', { class: 'starrow' }); for (let i = 0; i < 10; i++) { const cls = n >= i + 0.75 ? '' : n >= i + 0.25 ? 'half' : 'off'; row.append(el('i', { class: cls })); } return row; };
  UI.gradeClass = (g) => 'g-' + g;
  UI.gradeText = (g) => ({ X: 'SS', XH: 'SS', SH: 'S', S: 'S', A: 'A', B: 'B', C: 'C', D: 'D' })[g] || g;
  UI.setTitle = (set) => set.meta.title; UI.setArtist = (set) => set.meta.artist;

  // ================= MAIN MENU (editorial: big words + now-playing card) =================
  UI.Menu = {
    open: false, sel: 0,
    init() {
      this.btns = U.$$('#mn-nav .mn-w');
      this.btns.forEach((b, i) => { b.addEventListener('mouseenter', () => this.focus(i)); b.addEventListener('focus', () => this.focus(i)); b.addEventListener('click', () => this.act(b.dataset.act)); });
      $('#mn-help').addEventListener('click', () => UI.Help.open()); $('#mn-user').addEventListener('click', () => W.App.show('profile'));
      $('#mn-brand').addEventListener('click', () => { this.focus(0); A.play('menuhit', 0.6); });
      $('#mn-prev').addEventListener('click', () => W.App.nextTrack(-1));
      $('#mn-next').addEventListener('click', () => W.App.nextTrack(1));
      $('#mn-toggle').addEventListener('click', () => this.togglePlay());
      $('#mn-prog').addEventListener('click', (e) => { const m = A.music; if (!m || !m.duration) return; const r = e.currentTarget.getBoundingClientRect(); m.currentTime = U.clamp((e.clientX - r.left) / r.width, 0, 1) * m.duration; });
      const viz = $('#mn-viz'); for (let i = 0; i < 20; i++) viz.append(el('i')); this.bars = U.$$('i', viz); this.levels = this.bars.map(() => 0.15);
      this.focus(0);
    },
    focus(i) { this.sel = U.clamp(i, 0, this.btns.length - 1); this.btns.forEach((b, k) => b.classList.toggle('on', k === this.sel)); },
    setOpen() { },
    act(a) {
      A.play('menuhit', 0.8);
      if (a === 'play') W.App.show('select');
      else if (a === 'edit') W.App.editCurrent();
      else if (a === 'workshop') W.App.show('workshop');
      else if (a === 'options') W.App.openSettings();
      else if (a === 'exit') W.App.dialog({ title: 'Quit wosu!?', body: 'See you soon! You can simply close this tab.', actions: [{ label: 'Stay', cls: 'pink' }, { label: 'Close', cls: 'red', onClick: () => { window.close(); location.href = 'about:blank'; } }] });
    },
    togglePlay() { const m = A.music; if (!m) { const s = W.App.previewSet || W.App.library[0]; if (s) W.App.playPreview(s); return; } if (m.paused) m.play().catch(() => { }); else m.pause(); },
    enter() {
      const lib = W.App.library; const d = lib.reduce((a, s) => a + s.maps.length, 0);
      $('#mn-play-sub').textContent = `${lib.length} song${lib.length === 1 ? '' : 's'}, ${d} difficult${d === 1 ? 'y' : 'ies'}`;
      this.updateUser(); this.focus(this.sel); this.shownSet = null; this.renderPlayer();
      W.App.setBackground(W.App.currentBg, 0.92, false, true);
    },
    updateUser() { const el2 = $('#mn-user'); if (!el2) return; const t = $('#tb-userstats') ? $('#tb-userstats').textContent : ''; el2.innerHTML = ''; el2.append('Signed in as ', el('b', {}, W.App.settings.username), t ? ` · ${t}` : ''); },
    renderPlayer() {
      const set = W.App.previewSet; this.shownSet = set;
      $('#mn-pcover').style.backgroundImage = set && set.bgUrl ? `url("${set.bgUrl}")` : 'none';
      $('#mn-cover').style.backgroundImage = set && set.bgUrl ? `url("${set.bgUrl}")` : 'none';
      $('#mn-ptitle').textContent = set ? set.meta.title : 'Nothing playing';
      $('#mn-partist').textContent = set ? set.meta.artist : 'Pick a song to start the music';
    },
    key(e) {
      switch (e.key) {
        case 'ArrowUp': e.preventDefault(); this.focus(this.sel - 1); A.play('hover', 0.8); break;
        case 'ArrowDown': e.preventDefault(); this.focus(this.sel + 1); A.play('hover', 0.8); break;
        case 'Enter': e.preventDefault(); this.act(this.btns[this.sel].dataset.act); break;
        case 'p': case 'P': this.act('play'); break;
        case 'e': case 'E': this.act('edit'); break;
        case 'w': case 'W': this.act('workshop'); break;
        case 'o': case 'O': this.act('options'); break;
        case ' ': e.preventDefault(); this.togglePlay(); break;
      }
    },
    frame(dt) {
      if (!W.App.isActive('menu') || !this.bars) return;
      if (W.App.previewSet !== this.shownSet) this.renderPlayer();
      const m = A.music; const playing = m && !m.paused;
      const tog = $('#mn-toggle'); const want = playing ? 'pause' : 'play'; if (tog.dataset.state !== want) { tog.dataset.state = want; tog.setAttribute('aria-label', playing ? 'Pause' : 'Play'); tog.innerHTML = playing ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"></path></svg>' : '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"></path></svg>'; }
      if (m && m.duration) { $('#mn-prog div').style.width = (m.currentTime / m.duration * 100) + '%'; $('#mn-time').textContent = `${U.fmtTime(m.currentTime * 1000)} / ${U.fmtTime(m.duration * 1000)}`; }
      const beat = W.App.beatInfo(); const t = performance.now() / 1000; const pulse = beat ? Math.max(0, 1 - beat.phase * 2.2) : 0;
      this.bars.forEach((b, i) => { const target = playing ? 0.18 + 0.5 * Math.abs(Math.sin(t * (2.1 + (i % 5) * 0.7) + i * 1.7)) + 0.32 * pulse * (0.6 + 0.4 * Math.sin(i)) : 0.12; this.levels[i] += (target - this.levels[i]) * 0.25; b.style.height = Math.round(U.clamp(this.levels[i], 0.08, 1) * 100) + '%'; });
    }
  };

  // ================= SONG SELECT (layouts: "scene" = immersive, "gallery" = cover grid) =================
  const SORTS = [['title', 'Title'], ['artist', 'Artist'], ['difficulty', 'Difficulty'], ['length', 'Length'], ['bpm', 'BPM'], ['date', 'Date added']];
  const SOURCES = [['all', 'All'], ['official', 'Official'], ['mine', 'My maps']];
  const ic = (n, s) => W.icon(n, s);
  const sortedMaps = (set) => set.maps.slice().sort((a, b) => a.stars.total - b.stars.total);
  UI.starPill = (n) => { const c = B.starColour(n); const dark = n < 6.5; return el('span', { class: 'starpill', style: { background: c, color: dark ? '#14101c' : '#ffd94a' } }, ic('star', 12), n.toFixed(2)); };
  UI.Select = {
    init() {
      const App = W.App; this.sel = { set: null, map: 0 }; this.mods = []; this.search = ''; this.sort = 'title'; this.sortDir = 1; this.source = 'all'; this.editMode = false; this.built = null; this.dom = {};
      $('#ss-import-file').addEventListener('change', async (e) => { for (const f of e.target.files) await App.importOsz(f); e.target.value = ''; });
      const scr = $('#screen-select');
      scr.addEventListener('dragover', (e) => { e.preventDefault(); $('#ss-drop').classList.remove('hidden'); });
      scr.addEventListener('dragleave', (e) => { if (e.target === scr || e.target.id === 'ss-drop') $('#ss-drop').classList.add('hidden'); });
      scr.addEventListener('drop', async (e) => { e.preventDefault(); $('#ss-drop').classList.add('hidden'); for (const f of e.dataTransfer.files) if (/\.(osz|zip)$/i.test(f.name)) await App.importOsz(f); });
    },
    layout() { return S.settings.selectLayout === 'gallery' ? 'gallery' : 'scene'; },
    enter(opts = {}) {
      this.editMode = !!opts.editMode;
      if (this.built !== this.layout()) this.build();
      const sets = this.sortedSets();
      if (!this.sel.set || !W.App.library.includes(this.sel.set)) { const first = sets[0] || W.App.library[0]; if (first) { this.sel.set = first; this.sel.map = this.defaultDiff(first); } }
      this.renderAll();
      if (this.sel.set) { this.applyBg(this.sel.set); W.App.playPreview(this.sel.set); }
      setTimeout(() => this.scrollToSelected(), 60);
    },
    applyBg(set) { if (this.layout() === 'scene') W.App.setBackground(set.bgUrl, 0.1, false, false); else W.App.setBackground(set.bgUrl, 0.6, false, true); },
    defaultDiff(set) { const m = sortedMaps(set); return set.maps.indexOf(m[Math.min(m.length - 1, Math.floor(m.length / 2))]); },
    isMine(s) { return s.source === 'user'; },
    sortedSets() {
      let sets = W.App.library.slice();
      if (this.source === 'official') sets = sets.filter(s => !this.isMine(s)); else if (this.source === 'mine') sets = sets.filter(s => this.isMine(s));
      if (this.search) { const terms = this.search.split(/\s+/).filter(Boolean); sets = sets.filter(s => { const hay = `${s.meta.title} ${s.meta.artist} ${s.meta.creator} ${s.publisher} ${s.maps.map(m => `${m.bm.metadata.Version} ${m.bm.metadata.Tags} ${m.bm.metadata.Source} ${m.bm.metadata.TitleUnicode} ${m.bm.metadata.ArtistUnicode}`).join(' ')}`.toLowerCase(); return terms.every(t => hay.includes(t)); }); }
      const key = { title: s => s.meta.title.toLowerCase(), artist: s => s.meta.artist.toLowerCase(), difficulty: s => Math.max(...s.maps.map(m => m.stars.total)), length: s => Math.max(...s.maps.map(m => m.stats.length)), bpm: s => s.maps[0].bpm.common, date: s => s.created || 0 }[this.sort];
      const dir = this.sortDir; sets.sort((a, b) => { const ka = key(a), kb = key(b); return (ka < kb ? -1 : ka > kb ? 1 : 0) * dir; });
      return sets;
    },
    // ---------- shared controls ----------
    searchBox(ph) {
      const input = el('input', { id: 'ss-search', type: 'text', placeholder: ph, autocomplete: 'off', 'aria-label': 'Search', value: this.search });
      const clr = el('button', { id: 'ss-search-clear', class: this.search ? '' : 'hidden', 'aria-label': 'Clear search' }, ic('x', 14));
      let deb = null; input.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { this.search = input.value.trim().toLowerCase(); clr.classList.toggle('hidden', !input.value); this.refreshList(); }, 80); });
      clr.addEventListener('click', () => { input.value = ''; this.search = ''; clr.classList.add('hidden'); this.refreshList(); input.focus(); });
      return el('label', { class: 'ss-search' }, ic('search', 16), input, clr);
    },
    sortSelect() { const s = el('select', { class: 'ss-sort', 'aria-label': 'Sort' }, ...SORTS.map(([k, l]) => el('option', { value: k }, 'Sort: ' + l.toLowerCase()))); s.value = this.sort; s.addEventListener('change', () => { this.sort = s.value; this.refreshList(); }); return s; },
    sortChips() { const g = el('div', { class: 'chips' }); const paint = () => U.$$('.chip', g).forEach(b => b.classList.toggle('on', b.dataset.sort === this.sort)); SORTS.forEach(([k, l]) => { const b = el('button', { class: 'chip', 'data-sort': k }, l); b.addEventListener('click', () => { if (this.sort === k) { this.sortDir *= -1; this.paintDir(); } else this.sort = k; paint(); A.play('menuclick', 0.6); this.refreshList(); }); g.append(b); }); paint(); return g; },
    dirButton() { const b = el('button', { class: 'chip dir', title: 'Reverse order' }); this.dom.dir = b; this.paintDir(); b.addEventListener('click', () => { this.sortDir *= -1; this.paintDir(); A.play('menuclick', 0.6); this.refreshList(); }); return b; },
    paintDir() { const b = this.dom.dir; if (!b) return; b.innerHTML = ''; b.append(ic('sort', 15), el('span', {}, this.sortDir > 0 ? 'Ascending' : 'Descending')); },
    sourceSeg() { const g = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Show' }); const paint = () => U.$$('button', g).forEach(b => { const on = b.dataset.src === this.source; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }); SOURCES.forEach(([k, l]) => { const b = el('button', { role: 'radio', 'data-src': k }, l); b.addEventListener('click', () => { this.source = k; paint(); A.play('menuclick', 0.6); this.refreshList(); }); g.append(b); }); paint(); return g; },
    iconBtn(icon, label, fn) { const b = el('button', { class: 'ss-ib', 'aria-label': label, title: label }, ic(icon, 20)); b.addEventListener('click', fn); return b; },
    addMenu(e) { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); W.Dropdown.menu({ x: r.right + 10, y: r.top }, [{ icon: 'upload', tone: 'cyan', label: 'Import an .osz', desc: 'Add a beatmap file from your computer', act: () => $('#ss-import-file').click() }, { icon: 'plus', tone: 'yellow', label: 'Create a map', desc: 'Start a new beatmap from your audio', act: () => W.Editor.openNew() }]); },
    modsButton(cls) { const b = el('button', { class: cls }); b.addEventListener('click', () => UI.Mods.open()); this.dom.modsBtn = b; return b; },
    goMenu() { A.play('menuback', 0.8); W.App.show('menu'); },
    // ---------- build ----------
    buildHead() {
      if ($('#ss-head')) return; const ico = (d) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"></path></svg>`;
      const H = this.head = {};
      const home = el('button', { class: 'ssh-home', title: 'Back to the main menu (Esc)' }, el('span', { class: 'ssh-dot' }), 'Home'); home.addEventListener('click', () => this.goMenu());
      H.crumb = el('span', { class: 'ssh-cur' });
      const btn = (label, d, fn, cls = '') => { const b = el('button', { class: 'ssh-cb ' + cls, 'aria-label': label, title: label, html: ico(d) }); b.addEventListener('click', fn); return b; };
      H.toggle = btn('Pause', 'M6 5h4v14H6zM14 5h4v14h-4z', () => { const m = A.music; if (!m) { if (this.sel.set) W.App.playPreview(this.sel.set); return; } if (m.paused) m.play().catch(() => { }); else m.pause(); }, 'main');
      H.cover = el('span', { class: 'ssh-cover' }); H.title = el('b', {}); H.time = el('span', {});
      const player = el('div', { class: 'ssh-player', role: 'group', 'aria-label': 'Music player' }, H.cover, el('span', { class: 'ssh-ptxt' }, H.title, H.time), btn('Previous song', 'M6 5h2v14H6zM20 5v14L9 12z', () => W.App.nextTrack(-1)), H.toggle, btn('Next song', 'M16 5h2v14h-2zM4 5v14l11-7z', () => W.App.nextTrack(1)));
      const ib = (icon, label, fn) => { const b = el('button', { class: 'ssh-ib', 'aria-label': label, title: label }, W.icon(icon, 18)); b.addEventListener('click', fn); return b; };
      H.name = el('b', {}); H.stats = el('span', {});
      const user = el('button', { class: 'ssh-user', title: 'Your profile' }, el('span', { class: 'ssh-av' }), el('span', { class: 'ssh-utxt' }, H.name, H.stats)); user.addEventListener('click', () => W.App.show('profile'));
      const bar = el('header', { id: 'ss-head', class: 'ss-head' },
        el('nav', { class: 'ssh-crumbs', 'aria-label': 'You are here' }, home, el('span', { class: 'ssh-sep' }, '/'), el('b', {}, 'Play'), el('span', { class: 'ssh-sep' }, '/'), H.crumb),
        el('span', { class: 'grow' }), player, el('span', { class: 'grow' }),
        ib('search', 'Search (just start typing)', () => { const si = $('#ss-search'); if (si) si.focus(); }), ib('sliders', 'Options (F3)', () => W.App.openSettings()), ib('trash', 'Remove this song from your library (Delete)', () => W.App.removeFromLibrary(this.sel.set)), ib('help', 'Keys and shortcuts', () => UI.Help.open()), user);
      $('#screen-select').prepend(bar);
    },
    paintEdit(b, set) { const ok = W.App.canEdit(set); b.innerHTML = ''; b.append(ic(ok ? 'edit' : 'lock', 16), ok ? 'Edit' : 'No editing'); b.classList.toggle('locked', !ok); b.title = ok ? '' : 'The uploader does not allow editing'; },
    updateHead() { const H = this.head; if (!H) return; const set = this.sel.set; const m = set && set.maps[this.sel.map]; H.crumb.textContent = set && set.meta ? (m ? `${set.meta.title} [${m.bm.metadata.Version}]` : set.meta.title) : 'No map'; },
    frame() {
      const H = this.head; if (!H) return; const set = W.App.previewSet;
      if (set !== H.shown) { H.shown = set; H.cover.style.backgroundImage = set && set.bgUrl ? `url("${set.bgUrl}")` : 'none'; H.title.textContent = set ? set.meta.title : 'Nothing playing'; }
      const m = A.music; H.time.textContent = m && m.duration ? `${U.fmtTime(m.currentTime * 1000)} / ${U.fmtTime(m.duration * 1000)}` : '0:00 / 0:00';
      const playing = m && !m.paused; if (H.playing !== playing) { H.playing = playing; H.toggle.setAttribute('aria-label', playing ? 'Pause' : 'Play'); H.toggle.title = playing ? 'Pause' : 'Play'; H.toggle.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4l13 8-13 8z'}"></path></svg>`; }
      const name = W.App.settings.username; if (H.name.textContent !== name) H.name.textContent = name; const st = $('#tb-userstats'); const t = st ? st.textContent : ''; if (H.stats.textContent !== t) H.stats.textContent = t;
    },
    build() {
      this.buildHead();
      const root = $('#ss-root'); root.innerHTML = ''; this.dom = {}; const L = this.layout(); root.className = 'ss-' + L; this.built = L;
      if (L === 'scene') this.buildScene(); else this.buildGallery();
    },
    buildScene() {
      const d = this.dom, root = $('#ss-root');
      d.list = el('div', { class: 'sc-rail-list', role: 'listbox', 'aria-label': 'Songs' });
      d.tip = el('div', { class: 'sc-tip hidden' });
      const logo = el('button', { class: 'sc-logo', 'aria-label': 'Back to menu', title: 'Back to menu' }, el('span'));
      logo.addEventListener('click', () => this.goMenu());
      const add = this.iconBtn('plus', 'Import or create a map', (e) => this.addMenu(e));
      const rail = el('nav', { class: 'sc-rail', 'aria-label': 'Songs' }, logo, d.list, el('div', { class: 'sc-rail-tools' }, add, this.iconBtn('shuffle', 'Random (F2)', () => this.random()), this.iconBtn('sliders', 'Options (F3)', () => W.App.openSettings())));
      d.count = el('span', { class: 'ss-count' });
      const top = el('div', { class: 'sc-top' }, this.searchBox('Search a song…'), this.sortSelect(), this.dirButton(), this.sourceSeg(), d.count);
      d.lb = el('section', { class: 'sc-lb', 'aria-label': 'Local ranking' });
      d.head = el('div', { class: 'sc-head' }); d.diffs = el('div', { class: 'sc-diffs', role: 'listbox', 'aria-label': 'Difficulties' }); d.stats = el('div', { class: 'sc-stats' });
      d.play = el('button', { class: 'sc-play' }); d.play.addEventListener('click', () => this.start());
      const edit = el('button', { class: 'sc-ghost' }, ic('edit', 16), 'Edit'); edit.addEventListener('click', () => { if (this.sel.set) W.Editor.open(this.sel.set, this.sel.map); });
      d.edit = edit;
      d.main = el('div', { class: 'sc-main' }, d.head, d.diffs, el('div', { class: 'sc-actions' }, d.play, this.modsButton('sc-ghost'), edit, el('span', { class: 'grow' }), d.stats));
      d.empty = el('div', { class: 'sc-empty hidden' });
      root.append(el('div', { class: 'sc-shade' }), rail, top, d.lb, d.main, d.empty, d.tip);
    },
    buildGallery() {
      const d = this.dom, root = $('#ss-root');
      d.list = el('div', { class: 'gl-grid', role: 'listbox', 'aria-label': 'Songs' });
      d.count = el('p', { class: 'gl-count' });
      const back = el('button', { class: 'gl-back' }, ic('back', 16), 'Menu'); back.addEventListener('click', () => this.goMenu());
      const head = el('div', { class: 'gl-head' }, back, el('div', { class: 'gl-titles' }, el('h1', {}, 'Library'), d.count), this.searchBox('Search a title, an artist…'));
      const filters = el('div', { class: 'gl-filters' }, this.sourceSeg(), el('span', { class: 'gl-sep' }), this.sortChips(), this.dirButton(), el('span', { class: 'grow' }), this.iconBtn('shuffle', 'Random (F2)', () => this.random()), this.iconBtn('sliders', 'Options (F3)', () => W.App.openSettings()));
      d.main = el('main', { class: 'gl-main' }, head, filters, d.list);
      d.cover = el('div', { class: 'gl-cover' }); d.detail = el('div', { class: 'gl-detail' }); d.lb = el('section', { class: 'gl-lb', 'aria-label': 'Local ranking' });
      this.modsButton('gl-ghost');
      root.append(d.main, el('aside', { class: 'gl-drawer' }, d.cover, d.detail));
    },
    // ---------- render ----------
    renderAll() { this.renderList(); this.renderDetail(); this.renderLeaderboard(); this.renderMods(); },
    renderCarousel() { if (this.built !== this.layout()) this.build(); this.renderList(); this.renderDetail(); this.renderLeaderboard(); },
    renderInfo() { this.renderDetail(); },
    refreshList() { const sets = this.sortedSets(); if (sets.length && !sets.includes(this.sel.set)) { this.sel.set = sets[0]; this.sel.map = this.defaultDiff(sets[0]); this.applyBg(sets[0]); W.App.playPreview(sets[0]); } this.renderList(); this.renderDetail(); this.renderLeaderboard(); this.scrollToSelected(); },
    countText(sets) { const n = sets.reduce((a, s) => a + s.maps.length, 0); return `${sets.length} set${sets.length === 1 ? '' : 's'} · ${n} difficult${n === 1 ? 'y' : 'ies'}`; },
    emptyMessage() { return this.source === 'mine' && !this.search ? 'You do not have any map of your own yet. Create one or import an .osz.' : this.search ? `No map matches “${this.search}”.` : 'No maps in this list.'; },
    renderList() {
      const d = this.dom; if (!d.list) return; const sets = this.sortedSets(); d.list.innerHTML = ''; d.count.textContent = this.countText(sets);
      const empty = !sets.length;
      if (this.built === 'scene') {
        d.main.classList.toggle('hidden', empty); d.lb.classList.toggle('hidden', empty); d.empty.classList.toggle('hidden', !empty);
        if (empty) { d.empty.innerHTML = ''; d.empty.append(el('h2', {}, 'Nothing to show'), el('p', {}, this.emptyMessage()), el('div', { class: 'sc-actions' }, this.search ? el('button', { class: 'sc-ghost', onclick: () => $('#ss-search-clear').click() }, 'Clear search') : null, el('button', { class: 'sc-ghost', onclick: () => $('#ss-import-file').click() }, ic('upload', 16), 'Import an .osz'), el('button', { class: 'sc-ghost', onclick: () => W.Editor.openNew() }, ic('plus', 16), 'Create a map'))); }
        for (const set of sets) {
          const b = el('button', { class: 'sc-thumb', role: 'option', 'aria-label': `${set.meta.title}, ${set.meta.artist}`, style: { backgroundImage: set.bgUrl ? `url("${set.bgUrl}")` : 'none' } }, set.bgUrl ? null : el('span', {}, set.meta.title.slice(0, 2)), set.source === 'user' ? el('i', { class: 'mine' }) : null);
          b._set = set;
          b.addEventListener('click', () => { if (this.sel.set !== set) { this.select(set, this.defaultDiff(set)); } });
          b.addEventListener('mouseenter', () => { const r = b.getBoundingClientRect(); d.tip.innerHTML = ''; d.tip.append(el('b', {}, set.meta.title), el('span', {}, set.meta.artist), el('small', {}, `${set.maps.length} difficult${set.maps.length === 1 ? 'y' : 'ies'} · ${set.publisher}`)); d.tip.style.left = (r.right + 14) + 'px'; d.tip.style.top = (r.top + r.height / 2) + 'px'; d.tip.classList.remove('hidden'); });
          b.addEventListener('mouseleave', () => d.tip.classList.add('hidden'));
          b.addEventListener('contextmenu', (e) => { e.preventDefault(); this.ctxMenu(e, set, null); });
          d.list.append(b);
        }
      } else {
        if (empty) d.list.append(el('div', { class: 'gl-empty' }, ic('search', 28), el('p', {}, this.emptyMessage()), this.search ? el('button', { class: 'btn sm ghost', onclick: () => $('#ss-search-clear').click() }, 'Clear search') : null));
        for (const set of sets) {
          const maps = sortedMaps(set); const lo = maps[0].stars.total, hi = maps[maps.length - 1].stars.total;
          const badges = [set.videoUrl ? 'video' : null, set.hasStoryboard ? 'storyboard' : null, set.source === 'user' ? (set.record && set.record.workshop ? 'workshop' : 'private') : null, set.source === 'online' ? 'published' : null].filter(Boolean);
          const card = el('button', { class: 'gl-card', role: 'option' },
            el('div', { class: 'cv', style: { backgroundImage: set.bgUrl ? `url("${set.bgUrl}")` : 'none' } }, el('div', { class: 'bd' }, badges.map(t => el('span', {}, t))), W.App.previewSet === set ? el('span', { class: 'now' }, 'Now playing') : null),
            el('div', { class: 'tx' }, el('span', { class: 't' }, set.meta.title), el('span', { class: 'a' }, set.meta.artist), el('span', { class: 'ds' }, maps.map(m => el('i', { style: { background: B.starColour(m.stars.total) }, title: `${m.bm.metadata.Version} · ${m.stars.total.toFixed(2)}★` })), el('em', { class: 'rg' }, lo === hi ? `${lo.toFixed(2)} ★` : `${lo.toFixed(1)} – ${hi.toFixed(1)} ★`))));
          card._set = set;
          card.addEventListener('click', () => { if (this.sel.set !== set) this.select(set, this.defaultDiff(set)); });
          card.addEventListener('dblclick', () => { this.select(set, this.sel.set === set ? this.sel.map : this.defaultDiff(set), false); this.start(); });
          card.addEventListener('contextmenu', (e) => { e.preventDefault(); this.ctxMenu(e, set, null); });
          d.list.append(card);
        }
        const imp = el('button', { class: 'gl-add' }, ic('upload', 28), el('b', {}, 'Import an .osz'), 'or drop the file here'); imp.addEventListener('click', () => $('#ss-import-file').click());
        const crt = el('button', { class: 'gl-add' }, ic('plus', 28), el('b', {}, 'Create a map'), 'from your own audio'); crt.addEventListener('click', () => W.Editor.openNew());
        d.list.append(imp, crt);
      }
      this.updateCarouselSelection();
    },
    updateCarouselSelection() { const d = this.dom; if (!d.list) return; U.$$('.sc-thumb, .gl-card', d.list).forEach(b => { const on = b._set === this.sel.set; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }); },
    scrollToSelected() { const d = this.dom; if (!d.list) return; const on = d.list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); const cur = d.diffs && d.diffs.querySelector('.on'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' }); },
    calc() {
      const set = this.sel.set, m = set.maps[this.sel.map], bm = m.bm; const d = B.effectiveDiff(bm.difficulty, this.mods), base = bm.difficulty, st = m.stats, rate = B.modRate(this.mods);
      const bpm = m.bpm.min === m.bpm.max ? `${Math.round(m.bpm.common * rate)}` : `${Math.round(m.bpm.min * rate)}–${Math.round(m.bpm.max * rate)}`;
      const cmp = (k) => Math.abs(d[k] - base[k]) < 0.01 ? '' : d[k] > base[k] ? 'up' : 'down'; const r1 = (v) => String(Math.round(v * 10) / 10);
      return { set, m, bm, d, st, rate, bpm, cmp, r1, stars: B.starRating(bm, this.mods) };
    },
    renderDetail() {
      const D = this.dom; if (!D.list) return; const set = this.sel.set; this.updateHead(); if (!set) return;
      const c = this.calc(); const { m, bm, d, st, rate, bpm, cmp, r1, stars } = c; const maps = sortedMaps(set);
      const tags = [set.videoUrl ? 'video' : null, set.hasStoryboard ? 'storyboard' : null, set.source === 'user' ? (set.record && set.record.workshop ? 'workshop' : 'private') : null, set.source === 'online' ? 'published' : null].filter(Boolean);
      const diffClick = (idx) => () => { if (this.sel.map === idx) this.start(); else this.select(set, idx); };
      if (this.built === 'scene') {
        const t = bm.metadata.Title; const size = t.length > 34 ? ' xs' : t.length > 20 ? ' s' : '';
        D.head.innerHTML = ''; D.head.append(el('p', { class: 'sc-artist' }, bm.metadata.Artist), el('h1', { class: 'sc-title' + size }, t),
          el('p', { class: 'sc-meta' }, UI.starPill(stars.total), el('span', {}, 'mapped by ', el('b', {}, bm.metadata.Creator || '?')), el('span', {}, 'published by ', el('b', {}, set.publisher)), ...tags.map(x => el('span', { class: 'tag' }, x)), W.WS.badge(W.WS.statKey(set), 'on-scene')));
        D.diffs.innerHTML = '';
        for (const mm of maps) { const idx = set.maps.indexOf(mm); const on = idx === this.sel.map; const best = S.getScores(W.App.mapKey(set, mm))[0];
          const b = el('button', { class: 'sc-diff' + (on ? ' on' : ''), role: 'option', 'aria-selected': String(on) }, el('span', { class: 'bar' }), el('span', { class: 'nm' }, mm.bm.metadata.Version), el('span', { class: 'ft' }, el('b', { class: 'sv' }, '★ ' + mm.stars.total.toFixed(2)), best ? el('b', { class: 'gr ' + UI.gradeClass(best.grade) }, UI.gradeText(best.grade)) : null));
          b.style.setProperty('--dc', B.starColour(mm.stars.total));
          b.addEventListener('click', diffClick(idx)); b.addEventListener('contextmenu', (e) => { e.preventDefault(); this.ctxMenu(e, set, idx); }); D.diffs.append(b); }
        D.play.innerHTML = ''; D.play.append(ic(this.editMode ? 'edit' : 'play', 20), this.editMode ? 'Edit' : 'Play', el('small', {}, bm.metadata.Version)); this.paintEdit(D.edit, set);
        const stat = (v, l, cls = '') => el('span', { class: cls }, el('b', {}, v), l);
        D.stats.innerHTML = ''; D.stats.append(stat(U.fmtTime(st.length / rate), 'length'), stat(bpm, 'BPM'), stat(st.maxCombo + 'x', 'combo'), stat(`${r1(d.CircleSize)} / ${r1(d.ApproachRate)}`, 'CS / AR', cmp('CircleSize') || cmp('ApproachRate')), stat(`${r1(d.OverallDifficulty)} / ${r1(d.HPDrainRate)}`, 'OD / HP', cmp('OverallDifficulty') || cmp('HPDrainRate')));
      } else {
        D.cover.style.backgroundImage = set.bgUrl ? `url("${set.bgUrl}")` : 'none';
        const diffs = el('div', { class: 'gl-diffs', role: 'listbox', 'aria-label': 'Difficulties' });
        for (const mm of maps) { const idx = set.maps.indexOf(mm); const on = idx === this.sel.map; const b = el('button', { class: 'gl-diff' + (on ? ' on' : ''), role: 'option', 'aria-selected': String(on) }, el('i', { style: { background: B.starColour(mm.stars.total) } }), el('span', {}, mm.bm.metadata.Version), el('em', {}, mm.stars.total.toFixed(2) + ' ★')); b.addEventListener('click', diffClick(idx)); b.addEventListener('contextmenu', (e) => { e.preventDefault(); this.ctxMenu(e, set, idx); }); diffs.append(b); }
        const attr = (k, l) => el('div', { class: cmp(k) }, el('b', {}, r1(d[k])), l);
        const play = el('button', { class: 'gl-play' }, ic(this.editMode ? 'edit' : 'play', 18), this.editMode ? 'Edit' : 'Play'); play.addEventListener('click', () => this.start());
        const edit = el('button', { class: 'gl-ghost' }, ic('edit', 15), 'Edit'); edit.addEventListener('click', () => W.Editor.open(set, this.sel.map)); this.paintEdit(edit, set);
        D.detail.innerHTML = ''; D.detail.append(
          el('div', {}, el('h2', {}, bm.metadata.Title), el('p', { class: 'sub' }, `${bm.metadata.Artist} · mapped by ${bm.metadata.Creator || '?'}`), el('p', { class: 'pub' }, 'Published by ', el('b', {}, set.publisher), tags.length ? ' · ' + tags.join(', ') : '')),
          el('div', { class: 'gl-stats' }, el('span', {}, el('b', {}, U.fmtTime(st.length / rate)), ' length'), el('span', {}, el('b', {}, bpm), ' BPM'), el('span', {}, el('b', {}, st.maxCombo + 'x'), ' combo'), el('span', {}, el('b', {}, String(st.objects)), ' objects'), UI.starPill(stars.total)),
          diffs,
          el('div', { class: 'gl-attrs' }, attr('CircleSize', 'CS'), attr('ApproachRate', 'AR'), attr('OverallDifficulty', 'OD'), attr('HPDrainRate', 'HP')),
          el('div', { class: 'gl-actions' }, play, D.modsBtn, edit), D.lb);
      }
      this.renderMods(true);
    },
    renderLeaderboard() {
      const lb = this.dom.lb; if (!lb) return; lb.innerHTML = ''; const set = this.sel.set; if (!set) return; const m = set.maps[this.sel.map];
      const scores = S.getScores(W.App.mapKey(set, m));
      lb.append(el('div', { class: 'lb-head' }, el('b', {}, 'Local ranking'), el('span', {}, m.bm.metadata.Version)));
      if (!scores.length) lb.append(el('p', { class: 'lb-none' }, 'Nobody has a score here yet. Clear the map to take first place.'));
      else { const list = el('div', { class: 'lb-list' }); scores.slice(0, 5).forEach((s, i) => list.append(el('div', { class: 'lb-row' + (i === 0 ? ' top' : '') }, el('span', { class: 'rank' }, '#' + (i + 1)), el('span', { class: 'grade ' + UI.gradeClass(s.grade) }, UI.gradeText(s.grade)), el('div', { class: 'who' }, el('b', {}, s.player), el('span', {}, `${(s.accuracy * 100).toFixed(2)} % · ${s.combo}x`)), el('div', { class: 'mods' }, s.mods.map(x => UI.modIcon(x, true))), el('div', { class: 'val' }, el('b', {}, U.fmtNum(s.score)), el('span', {}, `${s.pp} pp`))))); lb.append(list); }
      const st = W.Online.status(); lb.append(el('p', { class: 'lb-online ' + st.mode }, ic(st.mode === 'owner' ? 'globe' : 'lock', 12), st.label));
    },
    renderMods(noDetail) {
      const b = this.dom.modsBtn; if (b) { b.innerHTML = ''; b.append(ic('layers', 16), 'Mods'); if (this.mods.length) { this.mods.forEach(m => b.append(UI.modIcon(m, true))); b.append(el('small', {}, '×' + B.modMultiplier(this.mods).toFixed(2))); } }
      if (!noDetail) this.renderDetail();
    },
    random() {
      if (W.Shuffle.busy) return; const sets = this.sortedSets(); if (!sets.length) return; const others = sets.filter(s => s !== this.sel.set); const pool = others.length ? others : sets, s = pool[Math.floor(Math.random() * pool.length)]; // never the same song twice
      const land = () => { this.select(s, Math.floor(Math.random() * s.maps.length)); this.scrollToSelected(); };
      W.Shuffle.run({ sets, from: this.sel.set, to: s, scene: this.built === 'scene', head: this.built === 'scene' ? this.dom.head : null, list: this.dom.list, land });
    },
    select(set, mapIdx, play = true) {
      W.Shuffle.cancel();
      const changedSet = this.sel.set !== set; this.sel.set = set; if (changedSet) W.WS.countView(W.WS.statKey(set)); this.sel.map = U.clamp(mapIdx, 0, set.maps.length - 1);
      if (play) A.play(changedSet ? 'menuclick' : 'hover', 0.8);
      if (changedSet) { this.applyBg(set); W.App.playPreview(set); if (this.built === 'gallery') this.renderList(); }
      this.renderDetail(); this.updateCarouselSelection(); this.renderLeaderboard();
    },
    start() {
      W.Shuffle.cancel(); if (!this.sel.set) return; A.play('menuhit', 0.9);
      if (this.editMode) { W.Editor.open(this.sel.set, this.sel.map); return; }
      W.App.play(this.sel.set, this.sel.map, this.mods);
    },
    ctxMenu(e, set, idx) {
      const items = []; const On = W.Online; const mine = set.source === 'user';
      if (idx !== null) items.push({ icon: 'play', tone: 'pink', label: 'Play', desc: 'Start ' + set.maps[idx].bm.metadata.Version, act: () => { this.editMode = false; this.select(set, idx); this.start(); } });
      const free = W.App.canEdit(set); if (free) items.push({ icon: 'edit', tone: 'yellow', label: 'Open in the editor', desc: mine ? 'Edit your map' : 'Changes go into a private copy', act: () => W.Editor.open(set, idx ?? (this.sel.set === set ? this.sel.map : this.defaultDiff(set))) });
      if (free) items.push({ icon: 'download', tone: 'cyan', label: 'Export as .osz', desc: 'Download the whole set', act: () => W.App.exportSet(set) });
      if (On.isOwner) items.push({ icon: 'globe', tone: 'violet', label: 'Publish for everyone', desc: 'Every player will see it', act: () => W.App.publishSet(set) });
      if (On.isOwner && set.onlineRecord) items.push({ icon: 'lock', tone: 'violet', label: 'Unpublish', desc: 'Hide it from other players', act: () => W.App.unpublishSet(set) });
      const own = mine && !(set.record && set.record.workshop);
      items.push('-', { icon: 'trash', danger: true, label: own ? 'Delete' : 'Remove from library', desc: own ? 'Delete your map from this browser' : 'Take it out of Play', key: 'Del', act: () => W.App.removeFromLibrary(set) });
      W.Dropdown.menu({ x: e.clientX, y: e.clientY }, items);
    },
    stepSet(dir) { const sets = this.sortedSets(); if (!sets.length) return; const i = sets.indexOf(this.sel.set); const s = sets[(i + dir + sets.length) % sets.length]; this.select(s, this.defaultDiff(s)); this.scrollToSelected(); },
    stepDiff(dir) { if (!this.sel.set) return; const maps = sortedMaps(this.sel.set); const k = U.clamp(maps.indexOf(this.sel.set.maps[this.sel.map]) + dir, 0, maps.length - 1); this.select(this.sel.set, this.sel.set.maps.indexOf(maps[k])); this.scrollToSelected(); },
    key(e) {
      if (UI.Mods.barOpen && (e.key === 'Escape' || e.key === 'F1')) { e.preventDefault(); UI.Mods.close(); return; }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') { if (e.key === 'Escape') { if (e.target.id === 'ss-search' && e.target.value) $('#ss-search-clear').click(); e.target.blur(); } else if (e.key === 'Enter' && e.target.id === 'ss-search') { e.target.blur(); this.start(); } return; }
      const scene = this.built === 'scene';
      switch (e.key) {
        case 'Escape': this.goMenu(); break;
        case 'Enter': this.start(); break;
        case 'F1': e.preventDefault(); UI.Mods.open(); break;
        case 'F2': e.preventDefault(); this.random(); break;
        case 'F3': e.preventDefault(); W.App.openSettings(); break;
        case 'Delete': e.preventDefault(); W.App.removeFromLibrary(this.sel.set); break;
        case 'ArrowUp': e.preventDefault(); scene ? this.stepSet(-1) : this.stepDiff(-1); break;
        case 'ArrowDown': e.preventDefault(); scene ? this.stepSet(1) : this.stepDiff(1); break;
        case 'ArrowLeft': e.preventDefault(); scene ? this.stepDiff(-1) : this.stepSet(-1); break;
        case 'ArrowRight': e.preventDefault(); scene ? this.stepDiff(1) : this.stepSet(1); break;
        default: if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && /[\p{L}\p{N} ]/u.test(e.key)) { const si = $('#ss-search'); if (si) si.focus(); }
      }
    }
  };

  // ================= MODS (quick bar for the Scene layout, cards + preview for the Gallery layout) =================
  UI.Mods = {
    INFO: {
      EZ: 'Bigger circles, slower approach, more forgiving.', NF: 'You cannot fail, even with an empty health bar.', HT: 'Music and notes slow down to 75 %.',
      HR: 'Smaller circles, stricter timing, flipped map.', SD: 'One miss and it is over.', PF: 'Anything but a 300 fails the map.',
      DT: 'Everything plays 1.5 times faster.', NC: 'Double Time with a higher pitched song.', HD: 'Circles fade out before you hit them.',
      FL: 'You only see around your cursor.', RX: 'You aim, the game clicks. Not ranked.', AT: 'The game plays the map for you.'
    },
    SHORT: { EZ: 'Easier', NF: 'No fail', HT: '75 % speed', HR: 'Stricter', SD: 'One miss = fail', PF: '300s only', DT: '1.5x speed', NC: 'DT, higher pitch', HD: 'Fading circles', FL: 'Limited view', RX: 'Not ranked', AT: 'Showcase' },
    GROUPS: [['Easier', ['EZ', 'NF', 'HT']], ['Harder', ['HR', 'SD', 'PF', 'DT', 'NC', 'HD', 'FL']], ['Automatic', ['RX', 'AT']]],
    PRESETS: [['Challenge', ['HD', 'HR']], ['Speed', ['DT']], ['Precision', ['HD', 'HR', 'PF']], ['Chill', ['EZ', 'NF']], ['Showcase', ['AT']]],
    barOpen: false,
    open() { if (this.barOpen) { this.close(); return; } if (UI.Select.layout() === 'gallery') this.openCards(); else this.openBar(); A.play('menuclick'); },
    close() { $('#overlay-mods').classList.add('hidden'); this.closeBar(); UI.Select.renderMods(); },
    toggle(m) { const sel = UI.Select; if (sel.mods.includes(m)) sel.mods = sel.mods.filter(x => x !== m); else { sel.mods = sel.mods.filter(x => !B.MODS[m].excl.includes(x)); sel.mods.push(m); } A.play('menuclick'); this.changed(); },
    setMods(list) { UI.Select.mods = list.slice(); A.play('menuclick'); this.changed(); },
    changed() { UI.Select.renderMods(); if (this.barOpen) this.renderBar(); if (!$('#overlay-mods').classList.contains('hidden')) this.renderCards(); },
    blocked(m) { const cur = UI.Select.mods; return !cur.includes(m) && cur.some(x => (B.MODS[x].excl || []).includes(m)); },
    summary() { const sel = UI.Select; const set = sel.sel.set; if (!set) return null; const bm = set.maps[sel.sel.map].bm; return { bm, base: bm.difficulty, d: B.effectiveDiff(bm.difficulty, sel.mods), s0: B.starRating(bm, []).total, s1: B.starRating(bm, sel.mods).total, mult: B.modMultiplier(sel.mods) }; },
    // ---------- quick bar (Scene) ----------
    openBar() {
      let bar = $('#mods-bar'); if (!bar) { bar = el('div', { id: 'mods-bar', role: 'dialog', 'aria-label': 'Mods' }); document.body.append(bar); this._outside = (e) => { if (!this.barOpen) return; const btn = UI.Select.dom.modsBtn; if (bar.contains(e.target) || (btn && btn.contains(e.target))) return; this.close(); }; document.addEventListener('mousedown', this._outside); }
      this.barOpen = true; bar.classList.remove('hidden'); this.renderBar(); this.placeBar();
    },
    closeBar() { const bar = $('#mods-bar'); if (bar) bar.classList.add('hidden'); this.barOpen = false; },
    placeBar() { const bar = $('#mods-bar'), btn = UI.Select.dom.modsBtn; if (!bar || !btn) return; const r = btn.getBoundingClientRect(); const left = Math.max(16, Math.min(r.left - 40, innerWidth - bar.offsetWidth - 16)); bar.style.left = left + 'px'; bar.style.bottom = (innerHeight - r.top + 16) + 'px'; bar.style.setProperty('--arrow', (r.left + r.width / 2 - left) + 'px'); },
    renderBar() {
      const bar = $('#mods-bar'); const cur = UI.Select.mods; const sm = this.summary(); bar.innerHTML = '';
      const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
      const presets = el('div', { class: 'mb-row' }, el('b', { class: 'mb-lbl' }, 'Presets'), ...this.PRESETS.map(([name, list]) => { const b = el('button', { class: 'mb-pre' + (same(cur, list) ? ' on' : '') }, name, el('small', {}, list.join(' '))); b.addEventListener('click', () => this.setMods(same(cur, list) ? [] : list)); return b; }), el('span', { class: 'grow' }),
        sm ? el('span', { class: 'mb-stat' }, 'score ', el('b', { class: 'pink' }, '×' + sm.mult.toFixed(2))) : null, sm ? el('span', { class: 'mb-stat' }, 'stars ', el('b', {}, sm.s1.toFixed(2))) : null);
      const pills = el('div', { class: 'mb-row' });
      this.GROUPS.forEach(([, list], gi) => { if (gi) pills.append(el('span', { class: 'mb-sep' })); list.forEach(m => { const on = cur.includes(m); const b = el('button', { class: 'mb-pill' + (on ? ' on' : '') + (this.blocked(m) ? ' dim' : ''), title: `${B.MODS[m].name}: ${this.INFO[m]}`, 'aria-pressed': String(on) }, m); b.style.setProperty('--mc', MOD_COLS[m]); b.addEventListener('click', () => this.toggle(m)); pills.append(b); }); });
      const off = el('button', { class: 'mb-off' }, 'Turn all off'); off.addEventListener('click', () => this.setMods([])); pills.append(el('span', { class: 'grow' }), off);
      const desc = el('p', { class: 'mb-desc' }); if (!cur.length) desc.append('No mods. Pick a preset or click a mod to turn it on.'); else cur.forEach((m, i) => { if (i) desc.append(' '); desc.append(el('b', {}, B.MODS[m].name), ': ' + this.INFO[m]); });
      bar.append(presets, pills, desc); requestAnimationFrame(() => this.placeBar());
    },
    // ---------- cards + preview (Gallery) ----------
    openCards() { this.renderCards(); const ov = $('#overlay-mods'); ov.classList.remove('hidden'); ov.onclick = (e) => { if (e.target === ov) this.close(); }; },
    renderCards() {
      const p = $('#mods-panel'); p.className = 'mods-cards'; p.innerHTML = ''; const cur = UI.Select.mods; const sm = this.summary(); const set = UI.Select.sel.set;
      const grid = el('div', { class: 'mc-grid' });
      for (const [, list] of this.GROUPS) for (const m of list) {
        const on = cur.includes(m), col = MOD_COLS[m];
        const k = el('button', { class: 'mc-card' + (on ? ' on' : '') + (this.blocked(m) ? ' dim' : ''), 'aria-pressed': String(on), title: this.INFO[m] }, el('b', {}, m), el('span', {}, B.MODS[m].name, el('em', {}, `${this.SHORT[m]} · ×${B.modMultiplier([m]).toFixed(2)}`)));
        k.style.background = on ? `linear-gradient(160deg, ${col}d0, #2a1f33 78%)` : `linear-gradient(160deg, ${col}55, #221c2e 72%)`; if (on) k.style.borderColor = col; k.querySelector('b').style.color = on ? '#fff' : col;
        k.addEventListener('click', () => this.toggle(m)); grid.append(k);
      }
      const main = el('div', { class: 'mc-main' }, el('div', { class: 'mc-head' }, el('h2', {}, 'Pick your mods'), el('p', {}, 'Click a card to turn it on. Dimmed cards conflict with a mod you picked: clicking one swaps it in.')), grid);
      const aside = el('aside', { class: 'mc-side' });
      if (sm && set) {
        const row = (k, label) => { const b = sm.base[k], v = sm.d[k]; const diff = Math.abs(v - b) > 0.01; const r1 = (x) => String(Math.round(x * 100) / 100); return el('div', { class: 'mc-cmp' }, el('b', {}, label), el('span', { class: 'mc-bar' }, el('i', { class: 'mod', style: { width: U.clamp(Math.max(v, b) / 10 * 100, 0, 100) + '%', background: v >= b ? '#ff6f8a' : '#6fb5ff' } }), el('i', { style: { width: U.clamp(Math.min(v, b) / 10 * 100, 0, 100) + '%' } })), el('span', {}, diff ? `${r1(b)} → ` : '', el('b', { class: diff ? (v > b ? 'up' : 'down') : '' }, r1(v)))); };
        aside.append(el('div', { class: 'mc-cover', style: { backgroundImage: set.bgUrl ? `url("${set.bgUrl}")` : 'none' } }),
          el('div', { class: 'mc-body' },
            el('div', {}, el('h3', {}, set.meta.title), el('p', { class: 'mc-sub' }, sm.bm.metadata.Version, cur.length ? ' with ' : ' with no mods', ...cur.map(m => el('b', { style: { color: MOD_COLS[m], marginRight: '4px' } }, m)))),
            el('div', { class: 'mc-kpis' }, el('div', { class: 'pinkbox' }, el('small', {}, 'Score'), el('b', {}, '×' + sm.mult.toFixed(2))), el('div', {}, el('small', {}, 'Stars'), el('b', {}, sm.s1.toFixed(2)), Math.abs(sm.s1 - sm.s0) > 0.005 ? el('span', {}, ` instead of ${sm.s0.toFixed(2)}`) : null)),
            el('div', { class: 'mc-cmps' }, row('CircleSize', 'CS'), row('ApproachRate', 'AR'), row('OverallDifficulty', 'OD'), row('HPDrainRate', 'HP')),
            el('p', { class: 'mc-note' }, 'White: original value. Red: what the mods add. Blue: what they remove.'),
            el('span', { class: 'grow' }),
            el('div', { class: 'mc-actions' }, el('button', { class: 'mc-ghost', onclick: () => this.setMods([]) }, 'Turn all off'), el('button', { class: 'mc-play', onclick: () => { this.close(); UI.Select.start(); } }, 'Play with these mods'))));
      }
      const close = el('button', { class: 'mc-close', 'aria-label': 'Close' }, W.icon('x', 18)); close.addEventListener('click', () => this.close());
      p.append(main, aside, close);
    }
  };

  // ================= RESULTS =================
  UI.Results = {
    show(res, set, map) {
      const c = $('#results-content'); c.innerHTML = ''; const bm = map.bm;
      const gradeTxt = UI.gradeText(res.grade);
      c.append(el('div', { class: 'res-head' }, el('h1', {}, `${bm.metadata.Title} [${bm.metadata.Version}]`), el('h2', {}, bm.metadata.Artist), el('div', { class: 'by' }, 'Published by ', el('b', {}, set.publisher), ` · Played by ${res.player} on ${new Date(res.date).toLocaleString()}`)));
      const cell = (cls, lbl, v, extra) => el('div', { class: 'res-cell' }, el('span', { class: 'lbl ' + cls }, lbl), el('span', {}, v, extra ? el('small', {}, ' ' + extra) : null));
      const graph = el('canvas'); const panel = el('div', { class: 'res-panel' },
        el('div', { class: 'res-score' }, U.pad(res.score, 8)),
        el('div', { class: 'res-grid' }, cell('l300', '300', res.counts.n300 + 'x'), cell('l100', '100', res.counts.n100 + 'x'), cell('l50', '50', res.counts.n50 + 'x'), cell('lmiss', '✕', res.counts.miss + 'x'),
          cell('lcombo', 'COMBO', res.combo + 'x', `/ ${res.maxCombo}x${res.fullCombo ? ' · FULL COMBO!' : ''}`), cell('lacc', 'ACCURACY', (res.accuracy * 100).toFixed(2) + '%')),
        el('div', { class: 'res-graph' }, graph),
        el('div', { class: 'res-extra' }, el('span', {}, 'Unstable rate: ', el('b', {}, res.ur.toFixed(2))), el('span', {}, 'Average error: ', el('b', {}, (res.hitErrors.length ? res.hitErrors.reduce((a, h) => a + h.err, 0) / res.hitErrors.length : 0).toFixed(1) + ' ms')), el('span', {}, 'Difficulty: ', el('b', {}, res.stars.toFixed(2) + '★')), res.rank ? el('span', {}, 'Local rank: ', el('b', {}, '#' + res.rank)) : null, res.newBest ? el('span', { style: { color: 'var(--pink-2)', fontWeight: 700 } }, '★ New personal best!') : null));
      const side = el('div', { class: 'res-side' }, el('div', { class: 'res-grade ' + UI.gradeClass(res.grade) }, gradeTxt), el('div', { class: 'res-pp' }, `${res.pp}pp`, el('small', {}, ' (estimated)')), el('div', { class: 'res-mods' }, res.mods.map(m => UI.modIcon(m))));
      c.append(el('div', { class: 'res-main' }, panel, side));
      c.append(el('div', { class: 'res-foot' }, el('button', { class: 'btn yellow', onclick: () => { A.play('menuhit'); W.App.retry(); } }, '↻ Retry'), el('div', { class: 'spacer' }), el('button', { class: 'btn pink', onclick: () => { A.play('menuback'); W.App.show('select'); } }, 'Back to song select ▶')));
      // graph
      requestAnimationFrame(() => { const dpr = window.devicePixelRatio || 1; graph.width = graph.clientWidth * dpr; graph.height = graph.clientHeight * dpr; const g = graph.getContext('2d'); g.scale(dpr, dpr); const w = graph.clientWidth, h = graph.clientHeight; const pts = res.hpGraph; if (pts.length > 1) { const t0 = pts[0].t, t1 = pts[pts.length - 1].t; g.beginPath(); g.moveTo(0, h); pts.forEach(p => g.lineTo((p.t - t0) / (t1 - t0) * w, h - p.hp * (h - 6) - 3)); g.lineTo(w, h); g.closePath(); const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, 'rgba(123,217,122,.8)'); grad.addColorStop(1, 'rgba(123,217,122,.1)'); g.fillStyle = grad; g.fill(); } g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '11px "Exo 2"'; g.fillText('health', 8, 14); });
      if (res.grade === 'X' || res.grade === 'XH' || res.fullCombo) A.play('applause', 0.6);
    }
  };

  // ================= SETTINGS (osu! stable style: icon strip + one long list) =================
  UI.Settings = {
    query: '',
    CURSOR_COLOURS: ['#ff66aa', '#ffd94a', '#5ce1ff', '#7bd97a', '#b06cff', '#ff4e4e', '#ffffff', '#ff8c3a'],
    build() {
      const s = S.settings, root = $('#settings-body'); root.innerHTML = ''; this.stopPreview();
      const save = () => { S.saveSettings(); A.setVolumes(s.masterVolume, s.effectVolume, s.musicVolume); W.App.applySettings(); };
      const pct = (v) => Math.round(v * 100) + '%';
      const item = (search, node) => { node.dataset.search = search.toLowerCase(); node.classList.add('os-item'); return node; };
      const check = (label, desc, key, after) => { const box = el('span', { class: 'os-box' + (s[key] ? ' on' : '') }, W.icon('check', 14)); const b = el('button', { class: 'os-check', role: 'checkbox', 'aria-checked': String(!!s[key]) }, box, el('span', { class: 'os-ctext' }, el('span', {}, label), desc ? el('small', {}, desc) : null)); b.addEventListener('click', () => { s[key] = !s[key]; box.classList.toggle('on', s[key]); b.setAttribute('aria-checked', String(s[key])); A.play('menuclick', 0.6); save(); after && after(); }); return item(`${label} ${desc || ''}`, b); };
      const range = (label, key, min, max, step, fmt = (v) => v) => { const val = el('span', { class: 'os-val' }, fmt(s[key])); const inp = el('input', { type: 'range', class: 'os-range', min, max, step, value: s[key], 'aria-label': label }); const paint = () => inp.style.setProperty('--p', ((s[key] - min) / (max - min) * 100) + '%'); paint(); inp.addEventListener('input', () => { s[key] = parseFloat(inp.value); val.textContent = fmt(s[key]); paint(); save(); }); return item(label, el('label', { class: 'os-slider' }, el('span', { class: 'os-lrow' }, el('span', {}, label), val), inp)); };
      const select = (label, key, opts, after) => { const sel = el('select', { 'aria-label': label }, ...opts.map(([v, l]) => el('option', { value: String(v) }, l))); sel.value = String(s[key]); sel.addEventListener('change', () => { const v = opts.find(o => String(o[0]) === sel.value)[0]; s[key] = v; save(); after && after(); }); return item(label, el('div', { class: 'os-field' }, el('span', { class: 'os-flabel' }, label), sel)); };
      const text = (label, key) => { const inp = el('input', { type: 'text', class: 'os-text', value: s[key], maxlength: 24, 'aria-label': label }); inp.addEventListener('change', () => { s[key] = inp.value.trim() || S.defaults[key]; inp.value = s[key]; save(); W.App.toast('Saved', 'ok'); }); return item(label, el('label', { class: 'os-field' }, el('span', { class: 'os-flabel' }, label), inp)); };
      const keybind = (label, key) => { const b = el('button', { class: 'os-key' }, s[key].toUpperCase()); b.addEventListener('click', () => { b.classList.add('listening'); b.textContent = 'press a key'; const h = (e) => { e.preventDefault(); e.stopPropagation(); if (e.key !== 'Escape') { s[key] = e.key.toLowerCase(); save(); } b.textContent = s[key].toUpperCase(); b.classList.remove('listening'); window.removeEventListener('keydown', h, true); }; window.addEventListener('keydown', h, true); }); return item(label, el('div', { class: 'os-krow' }, el('span', {}, label), b)); };
      const colour = (label, key) => { const wrap = el('div', { class: 'os-swatches' }); const custom = el('input', { type: 'color', value: s[key], 'aria-label': 'Custom colour' }); const paint = () => { U.$$('.os-sw[data-c]', wrap).forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === String(s[key]).toLowerCase())); custom.value = s[key]; }; this.CURSOR_COLOURS.forEach(c => { const b = el('button', { class: 'os-sw', 'data-c': c, style: { background: c }, 'aria-label': c, title: c }); b.addEventListener('click', () => { s[key] = c; paint(); save(); }); wrap.append(b); }); custom.addEventListener('input', () => { s[key] = custom.value; paint(); save(); }); wrap.append(el('label', { class: 'os-sw custom', title: 'Custom colour' }, custom)); paint(); return item(`${label} colour`, el('div', { class: 'os-field' }, el('span', { class: 'os-flabel' }, label), wrap)); };
      const button = (label, desc, btnLabel, cls, fn) => { const b = el('button', { class: 'os-btn ' + cls }, btnLabel); b.addEventListener('click', fn); return item(`${label} ${desc}`, el('div', { class: 'os-field' }, el('span', { class: 'os-flabel' }, label, el('small', {}, desc)), b)); };
      const note = (t) => item(t, el('p', { class: 'os-note' }, t));
      const st = W.Online.status();
      const SECTIONS = [
        ['general', 'general', 'user', () => [...(W.Cloud.online ? [] : [text('Player name', 'username')]), check('Show FPS counter', 'Frames per second, bottom right during play.', 'fpsCounter'), check('Full screen', 'Fills the screen from the first click. Hold Esc to leave it.', 'fullscreen', () => { if (s.fullscreen) W.Screen.enter(); else W.Screen.leave(); }), check('Screen transitions', 'A pink circle opens each new screen from where you clicked.', 'transitions'), select('Profile customize menu', 'customize', W.Customize.STYLES, () => { if (W.App.current === 'profile' && UI.Profile.edit) { W.Customize.tab = undefined; UI.Profile.render(); } }), select('Workshop cards', 'wsCard', [['player', 'Player'], ['poster', 'Poster']], () => { if (W.App.current === 'workshop') W.UI.Workshop.render(); }), select('Shuffle animation', 'shuffle', W.Shuffle.STYLES), select('Song select screen', 'selectLayout', [['scene', 'Immersive scene'], ['gallery', 'Gallery']], () => { if (W.App.current === 'select') W.UI.Select.enter(); }), note(`WebSim: ${st.label}`)]],
        ['audio', 'audio', 'volume', () => [range('Master', 'masterVolume', 0, 1, 0.01, pct), range('Music', 'musicVolume', 0, 1, 0.01, pct), range('Effect', 'effectVolume', 0, 1, 0.01, pct), range('Universal offset', 'offset', -200, 200, 1, (v) => v + 'ms'), check('Song preview in menus', 'Plays a clip of the selected song.', 'musicPreview')]],
        ['gameplay', 'gameplay', 'gamepad', () => [range('Background dim', 'bgDim', 0, 1, 0.01, pct), check('Lock the mouse while playing', 'It cannot leave the game by accident. Pausing frees it.', 'lockMouse'), check('Countdown', '3, 2, 1, GO on the beat before the first note.', 'countdown'), check('Show video', 'Plays the video of maps that have one.', 'showVideo'), check('Show storyboard', '', 'showStoryboard'), check('Snaking sliders', 'Slider bodies draw in progressively.', 'snakingSliders'), check('Hit lighting', '', 'hitLighting'), check('Show judgements (300 / 100 / 50)', '', 'showJudgements'), check('Hit error bar', 'Shows whether you hit early or late.', 'hitErrorBar'), check('Key overlay', '', 'keyOverlay'), check('Skip intro button', '', 'skipIntro')]],
        ['cursor', 'skin & cursor', 'cursor', () => [this.preview(), select('Cursor', 'cursorStyle', W.Cursor.CURSORS), colour('Cursor colour', 'cursorColor'), range('Cursor size', 'cursorSize', 0.5, 2, 0.05, (v) => v.toFixed(2) + 'x'), select('Cursor trail', 'cursorTrailStyle', W.Cursor.STYLES, () => { s.cursorTrail = s.cursorTrailStyle !== 'none'; save(); })]],
        ['input', 'input', 'keyboard', () => [keybind('Left key', 'keyLeft'), keybind('Right key', 'keyRight'), check('Mouse buttons', 'Lets you hit notes with mouse clicks.', 'mouseButtons')]],
        ['editor', 'editor', 'edit', () => [select('Default beat snap', 'editorBeatDivisor', [[1, '1/1'], [2, '1/2'], [3, '1/3'], [4, '1/4'], [6, '1/6'], [8, '1/8'], [12, '1/12'], [16, '1/16']]), select('Default grid size', 'editorGridSize', [[4, 'Tiny (4 px)'], [8, 'Small (8 px)'], [16, 'Medium (16 px)'], [32, 'Large (32 px)']])]],
        ['data', 'maintenance', 'database', () => [button('Removed songs', (s.removedSets || []).length ? `${s.removedSets.length} official song${s.removedSets.length === 1 ? '' : 's'} removed from Play.` : 'Songs you remove from Play can be brought back here.', 'Bring back', '', () => W.App.restoreRemoved()), button('Scores and profile', 'Erases every local score and your level.', 'Erase all', 'red', async () => { if (await W.App.confirm('Erase scores?', 'Every local score and your profile will be deleted. This cannot be undone.')) { Object.keys(localStorage).filter(k => k.startsWith('wosu.scores') || k === 'wosu.profile').forEach(k => localStorage.removeItem(k)); W.App.updateUser(); W.App.toast('Scores erased', 'ok'); } }), button('Default values', 'Your maps and scores are not touched.', 'Reset settings', 'ghost', () => { Object.assign(s, S.defaults); save(); this.build(); W.App.toast('Settings reset', 'ok'); })]]
      ];
      const strip = el('nav', { class: 'os-strip os-side', 'aria-label': 'Sections' });
      const list = el('div', { class: 'os-scroll' });
      const search = el('input', { type: 'search', class: 'os-search', placeholder: 'type to search', value: this.query, 'aria-label': 'Search settings' });
      const none = el('p', { class: 'os-none hidden' });
      this.sections = [];
      for (const [id, title, icon, fn] of SECTIONS) {
        const sec = el('section', { class: 'os-sec', id: 'os-' + id }, el('h3', { class: 'os-h' }, el('span', { class: 'os-hic' }, W.icon(icon, 20)), title), ...fn());
        list.append(sec); this.sections.push(sec);
        const b = el('button', { class: 'os-sbtn', 'data-sec': id }, W.icon(icon, 18), el('span', { class: 'os-sname' }, title), el('small', { class: 'os-scount', 'aria-label': 'settings in this section' }, String(U.$$('.os-item', sec).length))); b.addEventListener('click', () => { list.scrollTo({ top: sec.offsetTop - list.offsetTop - 8, behavior: 'smooth' }); A.play('menuclick', 0.5); }); strip.append(b);
      }
      list.append(none);
      const filter = () => { const q = this.query.trim().toLowerCase(); let any = false; for (const sec of this.sections) { let shown = 0; U.$$('.os-item', sec).forEach(it => { const v = !q || it.dataset.search.includes(q) || sec.querySelector('.os-h').textContent.includes(q); it.classList.toggle('hidden', !v); if (v) shown++; }); sec.classList.toggle('hidden', !shown); if (shown) any = true; const sb = strip.querySelector('[data-sec="' + sec.id.slice(3) + '"]'); if (sb) { sb.querySelector('.os-scount').textContent = String(shown); sb.classList.toggle('empty', !shown); } } none.textContent = `No setting matches “${this.query}”.`; none.classList.toggle('hidden', any); };
      search.addEventListener('input', () => { this.query = search.value; filter(); });
      const spy = () => { let cur = this.sections[0]; for (const sec of this.sections) if (!sec.classList.contains('hidden') && sec.offsetTop - list.offsetTop - 40 <= list.scrollTop) cur = sec; U.$$('.os-sbtn', strip).forEach(b => b.classList.toggle('on', 'os-' + b.dataset.sec === cur.id)); };
      list.addEventListener('scroll', spy);
      strip.prepend(el('div', { class: 'os-stitle' }, el('b', {}, 'Options'), el('small', {}, 'Change the way wosu! behaves')), el('label', { class: 'os-sfind' }, W.icon('search', 15), search));
      root.append(el('div', { class: 'os-shell' }, strip, el('div', { class: 'os-panel' }, list)));
      filter(); requestAnimationFrame(spy);
    },
    preview() {
      const c = el('canvas', { class: 'os-preview', width: 440, height: 120 }); const s = S.settings; const pts = []; let mouse = null;
      c.addEventListener('mousemove', (e) => { const r = c.getBoundingClientRect(); mouse = { x: (e.clientX - r.left) * c.width / r.width, y: (e.clientY - r.top) * c.height / r.height }; });
      c.addEventListener('mouseleave', () => mouse = null);
      const loop = (t) => { if (!c.isConnected) return; const ctx = c.getContext('2d'); ctx.clearRect(0, 0, c.width, c.height); const p = mouse || { x: c.width / 2 + Math.sin(t / 520) * 170, y: c.height / 2 + Math.sin(t / 260) * 36 }; pts.push({ x: p.x, y: p.y, t }); const style = W.Cursor.style(s); W.Cursor.prune(pts, t, style); const size = 15 * (s.cursorSize || 1); W.Cursor.trail(ctx, pts, t, style, s.cursorColor, size); W.Cursor.draw(ctx, p.x, p.y, size, false, s.cursorColor); this.raf = requestAnimationFrame(loop); };
      this.raf = requestAnimationFrame(loop);
      const wrap = el('div', { class: 'os-pwrap' }, c, el('small', {}, 'Hover the preview to try it with your mouse.')); wrap.dataset.search = 'preview cursor trail colour'; wrap.classList.add('os-item'); return wrap;
    },
    stopPreview() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = null; }
  };

  UI.Help = {
    CTX: { play: ['Gameplay', '#ff66aa'], select: ['Song select', '#4c9ee0'], editor: ['Editor', '#ffc24c'], menu: ['Main menu', '#b06cff'] },
    filter: null,
    actions() {
      const s = S.settings, L = (s.keyLeft || 'z').toUpperCase(), R = (s.keyRight || 'x').toUpperCase();
      const A = {};
      const add = (k, ctx, text) => { (A[k] = A[k] || []).push([ctx, text]); };
      add(L, 'play', 'Hit (left key)'); add(R, 'play', 'Hit (right key)');
      add('Esc', 'play', 'Pause'); add('Esc', 'select', 'Back to the main menu'); add('Esc', 'editor', 'Deselect, then leave the editor');
      add('`', 'play', 'Retry'); add('Space', 'play', 'Skip the intro'); add('Space', 'editor', 'Play / pause the song'); add('Space', 'menu', 'Pause the music');
      add('Enter', 'select', 'Play the selected map'); add('Enter', 'menu', 'Open the highlighted item');
      add('F1', 'select', 'Mods'); add('F1', 'editor', 'Editor shortcuts'); add('F2', 'select', 'Random song'); add('F3', 'select', 'Options'); add('Delete', 'select', 'Remove the song from your library'); add('F5', 'editor', 'Test play');
      add('↑', 'select', 'Previous song'); add('↓', 'select', 'Next song'); add('←', 'select', 'Previous difficulty'); add('→', 'select', 'Next difficulty');
      add('↑', 'editor', 'Finer beat snap'); add('↓', 'editor', 'Coarser beat snap'); add('←', 'editor', 'Step back one tick'); add('→', 'editor', 'Step forward one tick');
      add('↑', 'menu', 'Previous item'); add('↓', 'menu', 'Next item');
      add('1', 'editor', 'Select tool'); add('2', 'editor', 'Circle tool'); add('3', 'editor', 'Slider tool'); add('4', 'editor', 'Spinner tool');
      add('Q', 'editor', 'New combo'); add('W', 'editor', 'Whistle'); add('E', 'editor', 'Finish'); add('R', 'editor', 'Clap'); add('G', 'editor', 'Next grid size'); add('T', 'editor', 'Tap BPM (Timing)');
      add('P', 'menu', 'Play'); add('W', 'menu', 'Workshop'); add('E', 'menu', 'Edit'); add('O', 'menu', 'Options');
      add('Back', 'editor', 'Delete the selection');
      add('Ctrl', 'play', 'Ctrl + R: retry'); add('Ctrl', 'menu', 'Ctrl + O: options (anywhere)'); add('Ctrl', 'editor', 'Ctrl + Z / Y: undo, redo · Ctrl + S: save · Ctrl + C / V / X: copy, paste, cut · Ctrl + H / J: flip · Ctrl + R: rotate · Ctrl + B: bookmark');
      add('Alt', 'editor', 'Alt + wheel: distance spacing');
      return A;
    },
    open() {
      this.close(); const A = this.actions(); const self = this;
      const ov = el('div', { id: 'overlay-help', class: 'hp-overlay', role: 'dialog', 'aria-label': 'Keys and shortcuts' });
      const detail = el('div', { class: 'hp-detail', 'aria-live': 'polite' });
      const keyEls = [];
      const show = (k) => {
        detail.innerHTML = ''; const list = (A[k] || []).filter(([c]) => !self.filter || c === self.filter);
        detail.append(el('span', { class: 'hp-cap' }, k));
        const body = el('div', { class: 'hp-dlist' });
        if (!list.length) body.append(el('span', { class: 'hp-none' }, A[k] ? 'Nothing in this context.' : 'This key does nothing in wosu!.'));
        list.forEach(([c, t]) => body.append(el('div', { class: 'hp-act' }, el('span', { class: 'hp-chip', style: { background: this.CTX[c][1] } }, this.CTX[c][0]), el('span', {}, t))));
        detail.append(body);
        keyEls.forEach(b => b.classList.toggle('sel', b.dataset.k === k));
      };
      const paint = () => keyEls.forEach(b => { const list = (A[b.dataset.k] || []).filter(([c]) => !self.filter || c === self.filter); const cols = [...new Set(list.map(([c]) => this.CTX[c][1]))]; b.classList.toggle('hot', cols.length > 0); b.style.background = !cols.length ? '' : cols.length === 1 ? cols[0] : `linear-gradient(135deg, ${cols.map((c, i) => `${c} ${i / cols.length * 100}% ${(i + 1) / cols.length * 100}%`).join(', ')})`; });
      const key = (k, w = 64) => { const b = el('button', { class: 'hp-key', 'data-k': k, style: { width: w + 'px' }, 'aria-label': k }, k); b.addEventListener('mouseenter', () => show(k)); b.addEventListener('focus', () => show(k)); b.addEventListener('click', () => show(k)); keyEls.push(b); return b; };
      const row = (keys) => el('div', { class: 'hp-row' }, ...keys.map(k => Array.isArray(k) ? key(k[0], k[1]) : key(k)));
      const kb = el('div', { class: 'hp-kb' },
        row(['Esc', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12']),
        row(['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', ['Back', 112]]),
        row([['Tab', 96], 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', ['\\', 80]]),
        row([['Caps', 112], 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", ['Enter', 136]]),
        row([['Shift', 144], 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', ['Shift', 176]]),
        row([['Ctrl', 96], ['Alt', 80], ['Space', 464], ['Alt', 80], '←', '↑', '↓', '→']));
      const legend = el('div', { class: 'hp-legend', role: 'group', 'aria-label': 'Show keys for' });
      const lbtn = (id, label, col) => { const b = el('button', { class: 'hp-lg' + (self.filter === id ? ' on' : ''), 'aria-pressed': String(self.filter === id) }, col ? el('i', { style: { background: col } }) : null, label); b.addEventListener('click', () => { self.filter = id; U.$$('.hp-lg', legend).forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); paint(); const cur = keyEls.find(k => k.classList.contains('sel')); show(cur ? cur.dataset.k : (S.settings.keyLeft || 'z').toUpperCase()); }); return b; };
      legend.append(lbtn(null, 'All'), ...Object.entries(this.CTX).map(([id, [l, c]]) => lbtn(id, l, c)));
      const close = el('button', { class: 'hp-close', 'aria-label': 'Close' }, W.icon('x', 18)); close.addEventListener('click', () => this.close());
      const toOptions = el('button', { class: 'hp-link' }, 'Change your hit keys in Options'); toOptions.addEventListener('click', () => { this.close(); W.App.openSettings(); });
      const box = el('section', { class: 'hp-box' },
        el('div', { class: 'hp-head' }, el('div', {}, el('h2', {}, 'Keys'), el('p', {}, 'Coloured keys do something. Hover or focus a key to see what.')), legend, close),
        kb, el('div', { class: 'hp-foot' }, detail, toOptions));
      ov.append(box); document.body.append(ov);
      ov.addEventListener('mousedown', (e) => { if (e.target === ov) this.close(); });
      this._key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); } };
      window.addEventListener('keydown', this._key, true);
      paint(); show((S.settings.keyLeft || 'z').toUpperCase());
      W.Audio.play('menuclick', 0.6); setTimeout(() => close.focus(), 30);
    },
    close() { const ov = document.getElementById('overlay-help'); if (ov) ov.remove(); if (this._key) window.removeEventListener('keydown', this._key, true); this._key = null; }
  };
  W.UI = UI;
})(window.WOSU);
