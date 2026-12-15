// WOSU! - player profiles: picture, banner, colours, outline and a tile grid. One record per player in the
// WebSim database ('wosu_profile_v1'); only its author can change it. Everything read back is cleaned first.
(function (W) {
  const U = W.U, C = W.Cloud, WS = W.WS; const el = U.el;
  const COL = 'wosu_profile_v1';
  const GRADES = ['XH', 'X', 'SH', 'S', 'A', 'B', 'C', 'D'];
  const str = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  const num = (v, min, max, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
  const colour = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
  const lower = (s) => String(s || '').toLowerCase();
  // tile sizes: columns x rows on a 4-column grid of half-height rows
  const SIZES = {
    small: { c: 1, r: 2, label: 'Small', desc: 'One square' },
    wide: { c: 2, r: 2, label: 'Wide', desc: 'Two squares side by side' },
    long: { c: 3, r: 2, label: 'Long', desc: 'Three squares side by side' },
    full: { c: 4, r: 2, label: 'Full width', desc: 'The whole row' },
    strip: { c: 4, r: 1, label: 'Strip', desc: 'Whole row, half height' },
    bar: { c: 2, r: 1, label: 'Bar', desc: 'Two squares wide, half height' },
    tall: { c: 1, r: 4, label: 'Tall', desc: 'One square wide, two high' },
    big: { c: 2, r: 4, label: 'Big', desc: 'Two by two squares' }
  };
  const PR = {
    COL, GRADES, SIZES,
    defaults() { return { avatarUrl: null, bannerUrl: null, bg: '#15111d', accent: '#ff66aa', ring: true, comments: true, tiles: [{ t: 'stats', size: 'wide' }] }; },
    // images may come from the WebSim uploader, a local test upload, an https link, or an official song cover in this site
    media(u) { if (typeof u !== 'string') return null; if (C.safeUrl(u)) return u; return /^songs\/[A-Za-z0-9_-]+\/[A-Za-z0-9%._\-()!~*']+$/.test(u) ? u : null; },
    src(u) { return C.safeUrl(u) ? C.url(u) : Promise.resolve(this.media(u)); }, // turns any allowed image link into something an <img> can show
    cleanTile(d) {
      if (!d || typeof d !== 'object') return null; const size = SIZES[d.size] ? d.size : (d.w === 2 ? 'wide' : 'small'); // older tiles only had w: 1 or 2
      if (d.t === 'stats') return { t: 'stats', size };
      if (d.t === 'map') { const id = str(d.id, 60); return id ? { t: 'map', size, id } : null; }
      if (d.t === 'gif') { const url = C.safeUrl(d.url) ? d.url : null; return url ? { t: 'gif', size, url } : null; }
      if (d.t === 'rank') { const title = str(d.title, 120); if (!title) return null; return { t: 'rank', size, title, artist: str(d.artist, 120), version: str(d.version, 60), grade: GRADES.includes(d.grade) ? d.grade : 'D', score: Math.round(num(d.score, 0, 1e10)), acc: num(d.acc, 0, 1), cover: this.media(d.cover) }; }
      return null;
    },
    clean(r) {
      const d = this.defaults(); if (!r) return d;
      return { avatarUrl: this.media(r.avatarUrl), bannerUrl: this.media(r.bannerUrl), bg: colour(r.bg, d.bg), accent: colour(r.accent, d.accent), ring: r.ring !== false, comments: r.comments !== false, tiles: Array.isArray(r.tiles) ? r.tiles.slice(0, 24).map(t => this.cleanTile(t)).filter(Boolean) : d.tiles };
    },
    records(user) { return C.col(COL).list().filter(r => r && lower(r.username) === lower(user)).sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)); },
    get(user) { return Object.assign(this.clean(this.records(user)[0]), { username: user }); },
    async save(p) {
      const data = this.clean(p); const mine = this.records(C.me()).find(r => C.isMine(r));
      if (mine) await C.col(COL).update(mine.id, data); else await C.col(COL).create(data);
      this._cache = {}; return data;
    },
    async uploadMedia(file) {
      if (!file || !/^image\/(gif|png|jpeg|webp)$/.test(file.type)) throw new Error('choose a GIF, PNG, JPG or WebP image');
      if (file.size > 8 * 1024 * 1024) throw new Error('this image is larger than 8 MB');
      return C.upload(file);
    },
    // the picture shown for a player: their own upload, else their WebSim picture, else their first letter
    avatarUrl(user, p) { if (p && p.avatarUrl) return p.avatarUrl; return C.mode === 'websim' && user ? 'https://images.websim.com/avatar/' + encodeURIComponent(user) : null; },
    avatarEl(user, size = 22, opts = {}) {
      const p = opts.profile || this.get(user); const name = String(user || '?');
      let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
      const node = el('span', { class: 'pf-av', style: { width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.46) + 'px', background: `hsl(${h} 70% 62%)` }, 'aria-hidden': 'true' }, (name[0] || '?').toUpperCase());
      if (opts.ring && p.ring) node.style.boxShadow = `0 0 0 ${Math.max(2, Math.round(size / 24))}px ${p.accent}`;
      const url = opts.letterOnly ? null : this.avatarUrl(name, p);
      if (url) this.src(url).then(u => { if (!u) return; const img = el('img', { alt: '', loading: 'lazy', decoding: 'async' }); img.addEventListener('error', () => img.remove()); img.addEventListener('load', () => node.classList.add('has-img')); img.src = u; node.append(img); });
      return node;
    },
    // totals over everything a player uploaded to the Workshop
    totals(user) {
      const maps = WS.maps().filter(m => lower(m.username) === lower(user)); let views = 0, plays = 0, first = 0;
      for (const m of maps) { const s = WS.stats('ws:' + m.id); views += s.views; plays += s.plays; if (!first || m.created < first) first = m.created; }
      return { maps, views, plays, first };
    },
    subscribe(cb) { return C.col(COL).subscribe(cb); }
  };
  W.Prof = PR;
})(window.WOSU);
