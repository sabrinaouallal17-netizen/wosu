// WOSU! - profile page (design 3): banner, picture, totals and a grid of tiles the owner can arrange.
(function (W) {
  const U = W.U, A = W.Audio, S = W.Storage, C = W.Cloud, WS = W.WS, PR = W.Prof; const $ = U.$, el = U.el;
  const ic = (n, s = 16) => W.icon(n, s);
  const lower = (s) => String(s || '').toLowerCase();
  const ago = (t) => { if (!t) return ''; const d = (Date.now() - t) / 1000; if (d < 3600) return 'just now'; if (d < 86400) return Math.floor(d / 3600) + ' h ago'; if (d < 172800) return 'yesterday'; if (d < 2592000) return Math.floor(d / 86400) + ' days ago'; return new Date(t).toLocaleDateString(); };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const TILE_NAMES = { rank: 'Rank on a song', map: 'A map I uploaded', gif: 'GIF or image', stats: 'My stats' };
  const btn = (label, cls, icon, fn, extra = {}) => { const b = el('button', Object.assign({ class: 'pf-btn ' + (cls || '') }, extra), icon ? ic(icon, 16) : null, label); if (fn) b.addEventListener('click', (e) => { e.stopPropagation(); fn(e); }); return b; };
  const pickFile = (accept) => new Promise(res => { const i = el('input', { type: 'file', accept, hidden: true }); i.addEventListener('change', () => { res(i.files[0] || null); i.remove(); }); document.body.append(i); i.click(); });

  const PF = {
    user: null, edit: false, draft: null, back: 'menu',
    enter(opts = {}) {
      const before = this.user; this.user = opts.user || C.me(); if (lower(before) !== lower(this.user) || !this.keep) this.keep = {}; // an unfinished comment stays with its profile
      this.back = opts.from || (W.App.prevScreen && W.App.prevScreen !== 'profile' ? W.App.prevScreen : 'menu'); this.edit = false; this.draft = null;
      W.App.setBackground(null, 1, false, false); this.build(); this.render();
      if (this.unsub) this.unsub(); const offs = [PR.subscribe(() => this.live()), WS.subscribe(() => this.live()), W.Comments.subscribe(() => { if (this.commentsEl && this.commentsEl.isConnected) this.commentsEl.paint(); })]; this.unsub = () => offs.forEach(f => f && f());
    },
    leave() { if (this.unsub) { this.unsub(); this.unsub = null; } this.edit = false; this.draft = null; W.Customize.tab = undefined; W.Customize.clear(); },
    live() { if (W.App.current === 'profile' && !this.edit) this.render(); },
    own() { return lower(this.user) === lower(C.me()); },
    build() {
      const root = $('#screen-profile'); if (root.dataset.built) return; root.dataset.built = '1';
      const home = el('button', { class: 'ssh-home', title: 'Back (Esc)' }, el('span', { class: 'ssh-dot' }), 'Home'); home.addEventListener('click', () => { A.play('menuback', 0.8); W.App.show('menu'); });
      this.crumb = el('span', { class: 'ssh-cur' });
      root.append(el('header', { class: 'ss-head pf-head' }, el('nav', { class: 'ssh-crumbs', 'aria-label': 'You are here' }, home, el('span', { class: 'ssh-sep' }, '/'), el('b', {}, 'Profile'), el('span', { class: 'ssh-sep' }, '/'), this.crumb), el('span', { class: 'grow' })), this.body = el('div', { class: 'pf-body' }));
    },
    key(e) {
      const t = e.target.tagName; if (t === 'INPUT' || t === 'TEXTAREA') { if (e.key === 'Escape') e.target.blur(); return; }
      if (e.key === 'Escape') { if (this.edit) { if (!W.Customize.closePop()) this.cancel(); } else { A.play('menuback', 0.8); W.App.show(this.back === 'profile' ? 'menu' : this.back); } }
    },
    // ---------- page ----------
    render() {
      const own = this.own(); const p = this.edit ? this.draft : PR.get(this.user); const tot = PR.totals(this.user);
      this.crumb.textContent = '@' + this.user; const B = this.body; const typing = document.activeElement && document.activeElement.classList.contains('pc-area') ? document.activeElement.selectionStart : null; const keep = B.scrollTop; B.innerHTML = '';
      B.style.background = p.bg; B.classList.toggle('editing', this.edit);
      const banner = el('div', { class: 'pf-banner' + (p.bannerUrl ? '' : ' empty') }); banner.style.setProperty('--pf-bg', p.bg);
      if (p.bannerUrl) PR.src(p.bannerUrl).then(u => { if (u) banner.style.backgroundImage = `url("${u}")`; });
      const av = PR.avatarEl(this.user, 120, { profile: p, ring: true }); av.classList.add('pf-bigav');
      const statsRow = el('div', { class: 'pf-totals' }, this.total('eye', tot.views, 'views'), this.total('playcount', tot.plays, 'plays'));
      const actions = el('div', { class: 'pf-actions' });
      if (own && !this.edit) actions.append(btn('Edit profile', 'pink', 'edit', () => this.startEdit()));
      if (!own && C.mode === 'websim') actions.append(el('a', { class: 'pf-btn', href: 'https://websim.com/@' + encodeURIComponent(this.user), target: '_blank', rel: 'noopener noreferrer' }, ic('globe', 16), 'WebSim profile'));
      const who = el('div', { class: 'pf-who' }, av, el('div', { class: 'pf-name' }, el('h1', {}, '@' + this.user), el('p', {}, tot.maps.length ? `${plural(tot.maps.length, 'map')} uploaded · first upload ${ago(tot.first)}` : (own ? 'You have not uploaded a map yet' : 'No maps uploaded yet'))), el('span', { class: 'grow' }), statsRow, actions);
      const grid = el('div', { class: 'pf-grid', role: 'list', 'aria-label': 'Profile tiles' }); this.gridEl = grid;
      this.commentsEl = this.edit ? null : W.Comments.section(this.user, this.keep);
      const main = el('div', { class: 'pf-main' }, who, grid, this.commentsEl);
      B.append(banner, el('div', { class: 'pf-wrap' }, main));
      this.renderGrid(); W.Customize.draw(this); B.scrollTop = keep; W.Customize.reposition(); if (typing !== null && this.commentsEl) { const a = this.commentsEl.querySelector('.pc-area'); if (a) { a.focus({ preventScroll: true }); a.setSelectionRange(typing, typing); } }
    },
    total(icon, n, label) { return el('div', { class: 'pf-total' }, el('span', {}, ic(icon, 15), label), el('b', {}, WS.fmt(n))); },
    renderGrid() {
      const p = this.edit ? this.draft : PR.get(this.user); const G = this.gridEl; G.innerHTML = '';
      p.tiles.forEach((t, i) => G.append(this.tile(t, i, p)));
      if (this.edit) { const add = el('button', { class: 'pf-tile pf-add', 'aria-label': 'Add a tile', 'aria-haspopup': 'menu' }, ic('plus', 26), el('b', {}, 'Add a tile'), el('span', {}, 'Rank, map, GIF or stats')); add.addEventListener('click', () => this.addMenu(add)); G.append(add); }
      else if (!p.tiles.length) G.append(el('p', { class: 'pf-empty' }, this.own() ? 'Your grid is empty. Choose “Edit profile” to add tiles.' : 'Nothing here yet.'));
    },
    tile(t, i, p) {
      const sz = PR.SIZES[t.size] || PR.SIZES.small; const node = el('div', { class: `pf-tile t-${t.t} c${sz.c} r${sz.r}`, role: 'listitem', 'data-i': i, 'data-size': t.size });
      if (t.t === 'stats') { const tot = PR.totals(this.user); node.append(el('b', { class: 'pf-tlabel' }, 'Stats'), el('div', { class: 'pf-sgrid' }, ...[['eye', tot.views, 'views'], ['playcount', tot.plays, 'plays'], ['music', tot.maps.length, 'maps']].map(([icn, n, l]) => el('div', {}, el('span', {}, ic(icn, 15), l), el('b', { style: { color: p.accent } }, WS.fmt(n)))))); }
      else if (t.t === 'rank') {
        const cv = el('div', { class: 'pf-cover' }); if (t.cover) PR.src(t.cover).then(u => { if (u) cv.style.backgroundImage = `url("${u}")`; });
        node.append(cv, el('div', { class: 'pf-shade' }), el('span', { class: 'pf-grade g-' + t.grade }, W.UI.gradeText(t.grade)), el('div', { class: 'pf-tinfo' }, el('b', {}, t.title), el('span', {}, `${t.artist ? t.artist + ' · ' : ''}[${t.version}]`), el('span', { class: 'pf-score' }, t.score.toLocaleString('en') + ' · ' + (t.acc * 100).toFixed(2) + '%')));
      } else if (t.t === 'map') {
        const m = WS.get(t.id); const cv = el('div', { class: 'pf-cover' });
        if (m && m.coverUrl) C.url(m.coverUrl).then(u => { if (u) cv.style.backgroundImage = `url("${u}")`; });
        node.append(cv, el('div', { class: 'pf-shade' }), el('div', { class: 'pf-tinfo' }, el('b', {}, m ? m.title : 'Map removed'), el('span', {}, m ? (m.artist || '—') : 'It is no longer in the Workshop'), m ? WS.badge('ws:' + m.id, 'on-tile') : null));
        if (m && !this.edit) { node.classList.add('link'); node.tabIndex = 0; node.setAttribute('aria-label', 'Open ' + m.title); const go = () => W.App.show('workshop', { detailId: m.id }); node.addEventListener('click', go); node.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }); }
      } else if (t.t === 'gif') { const img = el('img', { alt: `Image chosen by @${this.user}`, loading: 'lazy', decoding: 'async' }); img.addEventListener('error', () => { node.classList.add('broken'); img.remove(); }); C.url(t.url).then(u => { if (u) img.src = u; }); node.append(img); }
      if (this.edit) this.editChrome(node, t, i);
      return node;
    },
    // ---------- editing ----------
    startEdit() { this.draft = JSON.parse(JSON.stringify(PR.get(this.user))); this.base = JSON.stringify(this.draft); W.Customize.tab = undefined; this.edit = true; A.play('menuclick', 0.5); this.render(); },
    async cancel() { if (JSON.stringify(this.draft) !== this.base && !(await W.App.confirm('Drop your changes?', 'Your profile goes back to how it was.'))) return; this.edit = false; this.draft = null; this.render(); },
    async save(b) { b.disabled = true; try { await PR.save(this.draft); this.edit = false; this.draft = null; W.App.toast('Profile saved', 'ok'); this.render(); } catch (e) { b.disabled = false; W.App.toast('Could not save: ' + e.message, 'err'); } },
    editChrome(node, t, i) {
      const n = this.draft.tiles.length; node.draggable = true;
      const move = (d) => { const j = i + d; if (j < 0 || j >= n) return; const l = this.draft.tiles; [l[i], l[j]] = [l[j], l[i]]; this.renderGrid(); const f = this.gridEl.querySelector(`[data-i="${j}"] [data-act="${d < 0 ? 'left' : 'right'}"]`); if (f) f.focus(); };
      const tool = (icon, label, act, fn, dis) => { const b = el('button', { class: 'pf-tool', 'aria-label': label, title: label, 'data-act': act }, ic(icon, 15)); if (dis) b.disabled = true; b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b; };
      node.append(el('div', { class: 'pf-chrome' }, el('span', { class: 'pf-grip', 'aria-hidden': 'true' }, '⠿'), el('span', { class: 'pf-kind' }, TILE_NAMES[t.t]), el('span', { class: 'grow' }),
        tool('back', 'Move earlier', 'left', () => move(-1), i === 0), el('span', { class: 'pf-fwd' }, tool('back', 'Move later', 'right', () => move(1), i === n - 1)),
        (() => { const b = tool('grid', 'Size: ' + (PR.SIZES[t.size] || PR.SIZES.small).label, 'size', () => W.Dropdown.menu(b, Object.entries(PR.SIZES).map(([k, s]) => ({ label: s.label, desc: `${s.desc} (${s.c}×${s.r / 2})`, checked: t.size === k, act: () => { t.size = k; this.renderGrid(); const f = this.gridEl.querySelector(`[data-i="${i}"] [data-act="size"]`); if (f) f.focus(); } })))); b.setAttribute('aria-haspopup', 'menu'); return b; })(),
        tool('x', 'Remove this tile', 'remove', () => { this.draft.tiles.splice(i, 1); this.renderGrid(); })));
      node.addEventListener('dragstart', (e) => { this.dragI = i; node.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); });
      node.addEventListener('dragend', () => { node.classList.remove('dragging'); U.$$('.pf-tile.over').forEach(x => x.classList.remove('over')); });
      node.addEventListener('dragover', (e) => { if (this.dragI == null) return; e.preventDefault(); node.classList.add('over'); });
      node.addEventListener('dragleave', () => node.classList.remove('over'));
      node.addEventListener('drop', (e) => { e.preventDefault(); const from = this.dragI; this.dragI = null; if (from == null || from === i) return; const l = this.draft.tiles; const [it] = l.splice(from, 1); l.splice(i, 0, it); this.renderGrid(); });
    },
    addMenu(anchor) {
      if (this.draft.tiles.length >= 24) { W.App.toast('A grid can hold 24 tiles', 'err'); return; }
      W.Dropdown.menu(anchor, [
        { icon: 'trophy', tone: 'yellow', label: 'Rank on a song', desc: 'Show one of your best scores', act: () => this.pickRank() },
        { icon: 'music', tone: 'pink', label: 'A map I uploaded', desc: 'One of your Workshop maps', act: () => this.pickMap() },
        { icon: 'image', tone: 'cyan', label: 'GIF or image', desc: 'From a link or your computer', act: () => this.pickGif() },
        { icon: 'eye', tone: 'violet', label: 'My stats', desc: 'Total views and plays', act: () => this.addTile({ t: 'stats', size: 'wide' }) }
      ]);
    },
    addTile(t) { const c = PR.cleanTile(t); if (!c) return; this.draft.tiles.push(c); this.renderGrid(); A.play('menuclick', 0.5); },
    chooser(title, rows, empty) {
      const list = el('div', { class: 'pf-choose', role: 'list' });
      if (!rows.length) list.append(el('p', { class: 'pf-empty' }, empty));
      rows.forEach(r => { const b = el('button', { class: 'pf-crow', role: 'listitem' }, el('span', { class: 'pf-cthumb', style: { backgroundImage: r.cover ? `url("${r.cover}")` : 'none' } }), el('span', { class: 'grow' }, el('b', {}, r.title), el('small', {}, r.sub)), r.right || null); b.addEventListener('click', () => { W.App.closeDialog(); r.pick(); }); list.append(b); });
      W.App.dialog({ title, body: list, actions: [{ label: 'Cancel', cls: 'ghost' }] });
    },
    pickRank() {
      const rows = [];
      for (const set of W.App.library) for (const map of set.maps) {
        const best = S.getScores(W.App.mapKey(set, map))[0]; if (!best) continue;
        const ws = set.record && set.record.workshop ? WS.get(set.record.workshop.id) : null; const cover = set.source === 'official' ? set.bgUrl : ws ? ws.coverUrl : null;
        rows.push({ score: best.score, title: set.meta.title, sub: `[${map.bm.metadata.Version}] · ${best.score.toLocaleString('en')} · ${(best.accuracy * 100).toFixed(2)}%`, cover: set.bgUrl, right: el('b', { class: 'pf-cgrade g-' + best.grade }, W.UI.gradeText(best.grade)),
          pick: () => this.addTile({ t: 'rank', size: 'small', title: set.meta.title, artist: set.meta.artist, version: map.bm.metadata.Version, grade: best.grade, score: best.score, acc: best.accuracy, cover }) });
      }
      rows.sort((a, b) => b.score - a.score);
      this.chooser('Show a rank', rows, 'Finish a map first (without Autoplay). Your best ranks show up here.');
    },
    pickMap() {
      const rows = WS.maps({ includeHidden: true }).filter(m => C.isMine(m)).map(m => ({ title: m.title, sub: m.artist || '—', cover: null, pick: () => this.addTile({ t: 'map', size: 'small', id: m.id }) }));
      this.chooser('Show one of your maps', rows, 'Upload a map to the Workshop first; then you can show it here.');
    },
    pickGif() {
      const link = el('input', { type: 'url', class: 'pf-input', placeholder: 'https://…/animation.gif', 'aria-label': 'Image link' }); const err = el('p', { class: 'pf-err hidden' });
      const up = btn('Choose from your computer', '', 'upload', async () => { const f = await pickFile('image/gif,image/png,image/jpeg,image/webp'); if (!f) return; W.App.closeDialog(); try { W.App.toast('Uploading ' + f.name + '…'); const url = await PR.uploadMedia(f); this.addTile({ t: 'gif', size: 'small', url }); W.App.toast('Image added. Save your profile to keep it.', 'ok'); } catch (e) { W.App.toast('Could not add it: ' + e.message, 'err'); } });
      W.App.dialog({ title: 'Add a GIF or image', body: el('div', { class: 'pf-gifbox' }, el('label', { class: 'pf-field' }, el('span', {}, 'Paste a link'), link, el('small', {}, 'It must start with https://')), err, el('div', { class: 'pf-or' }, 'or'), up, el('small', { class: 'pf-muted' }, 'GIF, PNG, JPG or WebP, up to 8 MB.')),
        actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Add', cls: 'pink', onClick: () => { const v = link.value.trim(); if (!C.safeUrl(v)) { err.textContent = 'This link does not work here. Use a full https:// link to an image.'; err.classList.remove('hidden'); return false; } this.addTile({ t: 'gif', size: 'small', url: v }); } }] });
    },
    async setImage(key, how) {
      if (how === 'reset') { this.draft[key] = null; this.render(); return; }
      if (how === 'link') {
        const link = el('input', { type: 'url', class: 'pf-input', placeholder: 'https://…/picture.gif', 'aria-label': 'Image link' }); const err = el('p', { class: 'pf-err hidden' });
        W.App.dialog({ title: key === 'bannerUrl' ? 'Banner from a link' : 'Picture from a link', body: el('div', { class: 'pf-gifbox' }, el('label', { class: 'pf-field' }, el('span', {}, 'Paste a link to an image or GIF'), link, el('small', {}, 'It must start with https://')), err),
          actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Use it', cls: 'pink', onClick: () => { const v = link.value.trim(); if (!C.safeUrl(v)) { err.textContent = 'This link does not work here. Use a full https:// link to an image.'; err.classList.remove('hidden'); return false; } this.draft[key] = v; this.render(); } }] });
        return;
      }
      const f = await pickFile('image/gif,image/png,image/jpeg,image/webp'); if (!f) return;
      try { W.App.toast('Uploading ' + f.name + '…'); const url = await PR.uploadMedia(f); if (!this.draft) return; this.draft[key] = url; W.App.toast('Uploaded. Save your profile to keep it.', 'ok'); this.render(); } catch (e) { W.App.toast('Could not upload: ' + e.message, 'err'); }
    }
  };
  W.UI.Profile = PF;
})(window.WOSU);
