// WOSU! - the menu that customizes a profile. Same controls in four layouts, chosen in the options ('customize'):
// a dock at the bottom (default), a panel on the right, buttons placed on the page itself, or a bar at the top.
// It edits PF.draft (js/profile.js); nothing is public until "Save profile".
(function (W) {
  const U = W.U, A = W.Audio, C = W.Cloud, WS = W.WS, PR = W.Prof; const $ = U.$, el = U.el; const ic = (n, s = 18) => W.icon(n, s);
  const SECTIONS = [['pic', 'Picture', 'user'], ['ban', 'Banner', 'image'], ['col', 'Colours', 'drop'], ['til', 'Tiles', 'grid'], ['com', 'Comments', 'comment']];
  const ACCENT = [['#ff66aa', 'Pink'], ['#ffd94a', 'Yellow'], ['#5ce1ff', 'Cyan'], ['#7bd97a', 'Green'], ['#b06cff', 'Violet'], ['#ff4e4e', 'Red'], ['#ffffff', 'White'], ['#ff8c3a', 'Orange']];
  const BG = [['#15111d', 'Plum black'], ['#0f1620', 'Navy'], ['#1a1020', 'Aubergine'], ['#101a14', 'Forest'], ['#1d1410', 'Coffee'], ['#20101a', 'Wine'], ['#121212', 'Black'], ['#1b1b2f', 'Indigo']];
  const CZ = {
    STYLES: [['dock', 'Bottom dock'], ['studio', 'Side studio'], ['place', 'Edit in place'], ['bar', 'Top toolbar']],
    tab: undefined, // open section. undefined: the layout's own start, null: closed by the player
    style() { const k = W.Storage.settings.customize; return this.STYLES.some(s => s[0] === k) ? k : 'dock'; },
    pops() { return ['place', 'bar'].includes(this.style()); }, // sections open as a small window next to their button
    open() { return this.tab === undefined ? (this.pops() ? null : 'col') : this.tab === null && this.style() === 'studio' ? 'col' : this.tab; },

    // ---------- drawing: called each time the profile page is drawn ----------
    clear() { const root = $('#screen-profile'); U.$$('.cz, .cz-chip', root).forEach(n => n.remove()); for (const [k] of this.STYLES) root.classList.remove('cz-' + k); this.pop = null; this.anchor = null; },
    draw(PF) {
      const root = $('#screen-profile'); const had = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.cf : null; const menu = U.$('.cz-scroll', root); const top = menu ? menu.scrollTop : 0;
      this.PF = PF; this.clear(); if (!PF.edit) { this.tab = undefined; return; }
      this.bind(root); const st = this.style(); root.classList.add('cz-' + st); this[st === 'place' ? 'inPlace' : st](root);
      const key = this.open(); if (this.pops() && key) this.openPop(root, key);
      const now = U.$('.cz-scroll', root); if (now) now.scrollTop = top;
      if (had) { const n = root.querySelector(`[data-cf="${CSS.escape(had)}"]`); if (n) n.focus({ preventScroll: true }); } // the page was rebuilt: keep the keyboard where it was
    },
    bind(root) {
      if (this.bound) return; this.bound = true;
      root.addEventListener('pointerdown', (e) => { if (this.pop && !e.target.closest('.cz-pop, [data-sec], .cz-open')) this.closePop(); });
      this.PF.body.addEventListener('scroll', () => this.reposition()); window.addEventListener('resize', () => this.reposition());
    },
    go(key) { const same = this.open() === key; this.tab = same && this.style() !== 'studio' ? null : key; A.play(same ? 'menuback' : 'menuclick', 0.5); this.draw(this.PF); },
    closePop() { if (!this.pop) return false; this.tab = null; this.draw(this.PF); return true; },
    change(fn) { fn(this.PF.draft); this.PF.render(); },

    // ---------- small parts ----------
    btn(label, icon, fn, o = {}) { const b = el('button', { class: 'cz-btn ' + (o.cls || ''), 'data-cf': o.cf || label }, icon ? ic(icon) : null, label); b.addEventListener('click', () => fn(b)); return b; },
    tabs(cls) { return SECTIONS.map(([k, l, i]) => { const on = this.open() === k; const b = el('button', { class: `cz-tab ${cls || ''}${on ? ' on' : ''}`, 'data-sec': k, 'data-cf': 'tab-' + k, 'aria-expanded': String(on) }, ic(i, 20), el('span', {}, l)); b.addEventListener('click', () => this.go(k)); return b; }); },
    ends() { const save = this.btn('Save profile', null, (b) => this.PF.save(b), { cls: 'pink' }); return [this.btn('Cancel', null, () => this.PF.cancel(), { cls: 'bare' }), save]; },
    label(t) { return el('div', { class: 'cz-label' }, t); },
    note(t) { return el('p', { class: 'cz-note' }, t); },
    toggle(key, label) { const on = !!this.PF.draft[key]; const b = el('button', { class: 'cz-switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(on), 'data-cf': 'sw-' + key }, el('span', { class: 'pf-knob' }), label); b.addEventListener('click', () => { A.play('menuclick', 0.5); this.change(d => { d[key] = !d[key]; }); }); return b; },
    dots(key, list, name) {
      const d = this.PF.draft; const wrap = el('div', { class: 'cz-dots', role: 'radiogroup', 'aria-label': name });
      for (const [hex, label] of list) { const on = d[key] === hex; const b = el('button', { class: 'cz-dot' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), 'aria-label': label, title: label, 'data-cf': key + hex, style: { background: hex } }); b.addEventListener('click', () => this.change(x => { x[key] = hex; })); wrap.append(b); }
      const own = !list.some(x => x[0] === d[key]); const pick = el('input', { type: 'color', value: d[key], 'aria-label': `${name}: your own colour`, 'data-cf': key + 'own' }); pick.addEventListener('change', () => this.change(x => { x[key] = pick.value; }));
      wrap.append(el('label', { class: 'cz-dot own' + (own ? ' on' : ''), title: 'Your own colour' }, pick)); return wrap;
    },
    // banners you can take from a song: the official covers and the maps you uploaded
    covers() {
      const list = []; for (const s of W.App.library) if (s.source === 'official' && PR.media(s.bgUrl)) list.push([s.bgUrl, s.meta.title]); for (const m of WS.maps()) if (C.isMine(m) && m.coverUrl) list.push([m.coverUrl, m.title]);
      const wrap = el('div', { class: 'cz-covers' }); const seen = new Set();
      for (const [url, title] of list) { if (seen.has(url)) continue; seen.add(url); const on = this.PF.draft.bannerUrl === url; const b = el('button', { class: 'cz-cover' + (on ? ' on' : ''), 'aria-pressed': String(on), 'aria-label': `Use the cover of ${title}`, title, 'data-cf': 'cv' + url }); PR.src(url).then(u => { if (u) b.style.backgroundImage = `url("${u}")`; }); b.addEventListener('click', () => { A.play('menuclick', 0.5); this.change(d => { d.bannerUrl = url; }); }); wrap.append(b); }
      return seen.size ? [this.label('Or use a song cover'), wrap] : [];
    },
    image(key, remove) { const P = this.PF, d = P.draft; return el('div', { class: 'cz-row' }, this.btn('Upload', 'upload', () => P.setImage(key, 'file'), { cf: key + 'up' }), this.btn('Paste a link', 'link', () => P.setImage(key, 'link'), { cf: key + 'link' }), d[key] ? this.btn(remove, 'restore', () => P.setImage(key, 'reset'), { cf: key + 'reset' }) : null); },
    section(key) {
      const P = this.PF; const box = el('div', { class: 'cz-sec s-' + key }); const add = (fn) => () => { if (P.draft.tiles.length >= 24) { W.App.toast('A grid can hold 24 tiles', 'err'); return; } fn(); };
      if (key === 'pic') box.append(this.image('avatarUrl', C.mode === 'websim' ? 'Use my WebSim picture' : 'Remove it'), this.toggle('ring', 'Outline around my picture'));
      else if (key === 'ban') box.append(this.image('bannerUrl', 'Remove it'), el('div', { class: 'cz-group' }, ...this.covers()));
      else if (key === 'col') box.append(el('div', { class: 'cz-group' }, this.label('Accent'), this.dots('accent', ACCENT, 'Accent')), el('div', { class: 'cz-group' }, this.label('Background'), this.dots('bg', BG, 'Background')));
      else if (key === 'til') box.append(this.note('Add a tile, then drag it on the page. Its own buttons move it, resize it or remove it.'), el('div', { class: 'cz-row' }, this.btn('Song rank', 'trophy', add(() => P.pickRank())), this.btn('My map', 'music', add(() => P.pickMap())), this.btn('GIF or image', 'image', add(() => P.pickGif())), this.btn('My stats', 'eye', add(() => P.addTile({ t: 'stats', size: 'wide' })))));
      else box.append(this.toggle('comments', 'Let players comment'), this.note('When it is off, nobody can see or write comments on your profile.'));
      return box;
    },

    // ---------- the four layouts ----------
    dock(root) {
      const key = this.open(); root.append(el('section', { class: 'cz cz-dockbox', 'aria-label': 'Customize your profile' },
        key ? el('div', { class: 'cz-tray cz-scroll' }, this.section(key)) : null, el('div', { class: 'cz-dockbar' }, el('div', { class: 'cz-tabs' }, ...this.tabs()), el('div', { class: 'cz-ends' }, ...this.ends()))));
    },
    studio(root) {
      const key = this.open(); root.append(el('aside', { class: 'cz cz-side', 'aria-label': 'Customize your profile' }, el('nav', { class: 'cz-siderail' }, ...this.tabs('tall')),
        el('div', { class: 'cz-sidemain' }, el('h2', {}, SECTIONS.find(s => s[0] === key)[1]), el('div', { class: 'cz-scroll' }, this.section(key)), el('div', { class: 'cz-ends' }, ...this.ends()))));
    },
    bar(root) { root.append(el('div', { class: 'cz cz-topbar', role: 'toolbar', 'aria-label': 'Customize your profile' }, el('div', { class: 'cz-tabs' }, ...this.tabs()), el('div', { class: 'cz-ends' }, ...this.ends()))); },
    placeChip(key) { const [k, l] = SECTIONS.find(s => s[0] === key); const on = this.open() === k; const b = el('button', { class: 'cz-chip c-' + k + (on ? ' on' : ''), 'data-sec': k, 'data-cf': 'tab-' + k, 'aria-expanded': String(on) }, ic('edit', 16), l); b.addEventListener('click', (e) => { e.stopPropagation(); this.go(k); }); return b; },
    inPlace(root) {
      const B = this.PF.body; root.append(el('div', { class: 'cz cz-strip' }, el('b', {}, 'Click anything to change it'), el('div', { class: 'cz-ends' }, ...this.ends())), this.placeChip('com'), this.placeChip('col'));
      const banner = U.$('.pf-banner', B), who = U.$('.pf-who', B), av = U.$('.pf-bigav', B); banner.append(this.placeChip('ban')); who.append(this.placeChip('pic')); U.$('.pf-name', who).after(this.placeChip('til'));
      for (const [node, key] of [[banner, 'ban'], [av, 'pic']]) { node.classList.add('cz-open'); node.onclick = () => this.go(key); } // the picture and the banner open their own menu too
    },

    // ---------- small window of "Edit in place" and "Top toolbar" ----------
    openPop(root, key) {
      this.anchor = root.querySelector(`[data-sec="${key}"]`); if (!this.anchor) return;
      this.pop = el('div', { class: 'cz cz-pop cz-scroll p-' + key, role: 'group', 'aria-label': SECTIONS.find(s => s[0] === key)[1] }, this.section(key)); root.append(this.pop); this.reposition();
    },
    reposition() {
      if (!this.pop || !this.anchor) return; const root = $('#screen-profile').getBoundingClientRect(), r = this.anchor.getBoundingClientRect(), p = this.pop; const w = p.offsetWidth, h = p.offsetHeight, strip = U.$('.cz-topbar, .cz-strip'), min = (strip ? strip.getBoundingClientRect().bottom - root.top : 60) + 8;
      const below = r.bottom - root.top + 8, above = r.top - root.top - 8 - h; let top = below + h <= root.height - 12 ? below : above; top = U.clamp(top, min, Math.max(min, root.height - h - 12));
      p.style.top = top + 'px'; p.style.left = U.clamp(r.left - root.left + (r.left - root.left > root.width / 2 ? r.width - w : 0), 12, Math.max(12, root.width - w - 12)) + 'px';
    }
  };
  W.Customize = CZ;
})(window.WOSU);
