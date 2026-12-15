// WOSU! - Workshop map cards: 'player' for everyone, 'poster' as a choice in the options ('wsCard').
(function (W) {
  const U = W.U, el = U.el, B = W.Beatmap; const ic = (n, s = 16) => W.icon(n, s);
  const range = (m) => (m.minStars === m.maxStars ? m.maxStars.toFixed(1) : `${m.minStars.toFixed(1)}–${m.maxStars.toFixed(1)}`);
  const sorted = (m) => m.diffs.slice().sort((a, b) => a.s - b.s);
  const count = (m) => `${m.diffs.length} ${m.diffs.length === 1 ? 'difficulty' : 'difficulties'}`;
  const starsEl = (m) => el('b', { class: 'wc-stars', title: count(m) }, ic('star', 14), range(m));
  const tip = (d) => `${d.v}, ${d.s.toFixed(2)} stars`;
  const length = (m) => (m.length ? el('span', { class: 'wc-len', title: 'Length' }, ic('clock', 14), U.fmtTime(m.length)) : null);
  const title = (m) => el('b', { class: 'wc-title', title: m.title }, m.title);
  const artist = (m) => el('span', { class: 'wc-artist' }, m.artist || 'Unknown artist');
  const marks = (m, x) => el('span', { class: 'wc-marks' }, m.hasVideo ? el('span', { class: 'wc-mark', title: 'Has a background video' }, ic('video', 14), 'Video') : null, x.inLibrary ? el('span', { class: 'wc-mark have' }, ic('check', 14), 'In library') : null);
  const by = (m, x, size = 20) => x.who(m.username, size, 'wc-by');
  // the whole card opens the map; the other buttons sit above this one
  const hit = (m, x) => { const b = el('button', { class: 'wc-hit', 'aria-label': `Open ${m.title}` }); b.addEventListener('click', x.open); return b; };
  // one segment per difficulty, coloured like everywhere else in the game
  const strip = (m) => el('span', { class: 'wc-strip', role: 'img', 'aria-label': `${count(m)}, ${range(m)} stars` }, ...sorted(m).map(d => el('i', { title: tip(d), style: { background: d.c } })));

  const BUILD = {
    // the artwork is the card
    poster: (m, x) => [x.cover(el('div', { class: 'wc-cover' })), hit(m, x), marks(m, x), x.preview(),
      el('div', { class: 'wc-info' }, title(m), artist(m), el('div', { class: 'wc-row' }, by(m, x), el('span', { class: 'grow' }), starsEl(m)), strip(m))],
    // listen and play without opening the map (the default)
    player: (m, x) => {
      const play = el('button', { class: 'wc-play' }, ic('play', 16), 'Play'); play.addEventListener('click', x.play);
      return [x.cover(el('div', { class: 'wc-cover' })), hit(m, x), marks(m, x),
        el('div', { class: 'wc-info' }, title(m), artist(m), el('div', { class: 'wc-row' }, starsEl(m), length(m), el('span', { class: 'grow' }), by(m, x)), el('div', { class: 'wc-actions' }, play, x.preview('listen')))];
    }
  };

  W.Cards = {
    current() { return BUILD[W.Storage.settings.wsCard] ? W.Storage.settings.wsCard : 'player'; },
    build(design, m, x) { return el('article', { class: 'wc wc-' + design }, ...BUILD[design](m, x)); }
  };
})(window.WOSU);
