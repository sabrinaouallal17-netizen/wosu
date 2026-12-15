// WOSU! - shuffle animations of the song list. 'strips' is the default, the others are a choice in the options ('shuffle').
// Immersive scene: the new cover is drawn behind the interface. Gallery: over it, because its own background is opaque.
(function (W) {
  const U = W.U, A = W.Audio, el = U.el; const $ = U.$;
  const SLICES = 6, OUT = 'cubic-bezier(.2,.8,.2,1)', WIPE = 'cubic-bezier(.5,0,.2,1)';
  const bgOf = (set) => (set && set.bgUrl ? `url("${set.bgUrl}")` : 'none');
  const Sh = {
    STYLES: [['strips', 'Strips'], ['rail', 'Rail run'], ['circle', 'Hit circle'], ['none', 'None']],
    job: null,
    get busy() { return !!this.job && !this.job.settled; }, // settled: the new cover is in place, only the hidden hand-over is left
    // sets: the songs in list order; from, to: sets; head: the title block; list: the element holding the thumbnails; land(): really selects the song
    async run({ sets, from, to, head, list, scene, land }) {
      const under = this.job && this.job.settled && scene && this.job.scene ? this.job.fx.cloneNode(true) : null; // shuffling again at once: the last cover stays behind the new animation
      this.cancel(); const style = W.Storage.settings.shuffle; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (style === 'none' || calm || from === to || document.hidden || !this[style]) { land(); return; }
      const job = this.job = { anims: [], timers: [], over: false, landed: false, scene, head, list };
      if (under) { $('#bg-layer').append(under); job.under = under; } job.fx = el('div', { class: 'sh-fx' + (scene ? '' : ' top'), 'aria-hidden': 'true' }); (scene ? $('#bg-layer') : document.body).append(job.fx);
      job.move = (node, frames, ms, o = {}) => { const a = node.animate(frames, Object.assign({ duration: ms, easing: OUT, fill: 'both' }, o)); job.anims.push(a); return a.finished; };
      job.wait = (ms) => new Promise(r => job.timers.push(setTimeout(r, ms)));
      // the song really changes here, under the drawing that already shows its cover
      job.land = () => { if (job.landed || job.over) return; job.landed = true; this.clearMarks(job); job.selecting = true; land(); job.selecting = false; if (head) job.move(head, [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], 340); };
      job.timers.push(setTimeout(() => { if (this.job === job) { job.land(); this.end(job); } }, 5000)); // never leave the screen covered
      try {
        if (head) job.move(head, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-14px)' }], 160, { easing: 'ease-in' });
        if (to.bgUrl) { const img = new Image(); img.src = to.bgUrl; await Promise.race([img.decode().catch(() => { }), job.wait(500)]); if (job.over) return; } // the cover must be ready before it moves
        if (scene && from) job.fx.append(this.cover(from)); // the old cover stays until the new one hides it
        await this[style](job, { sets, from, to }); if (job.over) return;
        job.land(); job.settled = true; if (scene) await job.wait(760); if (job.over) return; // the page background fades in underneath
        await job.move(job.fx, [{ opacity: 1 }, { opacity: 0 }], 200, { easing: 'linear' });
      } catch (e) { if (!job.over) { console.warn('shuffle', e); job.land(); } }
      this.end(job);
    },
    clearMarks(job) { if (job.list) U.$$('.sh-on', job.list).forEach(n => n.classList.remove('sh-on')); if (job.list) job.list.classList.remove('sh-run'); },
    end(job) { if (job.over) return; job.over = true; job.timers.forEach(clearTimeout); job.anims.forEach(a => { a.finished.catch(() => { }); a.cancel(); }); this.clearMarks(job); job.fx.remove(); if (job.extra) job.extra.remove(); if (job.under) job.under.remove(); if (this.job === job) this.job = null; },
    // the player did something else (picked a song, pressed Play, left the page): drop the animation, keep their choice
    cancel() { if (this.job && !this.job.selecting) this.end(this.job); },
    cover(set, cls = '') { return el('div', { class: 'sh-cover ' + cls, style: { backgroundImage: bgOf(set) } }); },

    // 5. the new cover drops in as six strips
    async strips(job, { to }) {
      const all = []; for (let k = 0; k < SLICES; k++) { const c = this.cover(to); c.style.left = -k * 100 + '%'; c.style.width = SLICES * 100 + '%'; const s = el('div', { class: 'sh-slice', style: { left: `${k * 100 / SLICES}%`, width: `calc(${100 / SLICES}% + 1px)` } }, c); job.fx.append(s); all.push(s); }
      const done = Promise.all(all.map((n, k) => job.move(n, [{ transform: `translateY(${k % 2 ? 101 : -101}%)` }, { transform: 'none' }], 460, { delay: k * 55 })));
      await job.wait(380); if (job.over) return; if (job.scene) job.land(); await done;
    },
    // 4. the highlight races down the song list, slows down and lands
    async rail(job, { sets, to }) {
      const nodes = U.$$('.sc-thumb, .gl-card', job.list).filter(n => n._set), end = nodes.findIndex(n => n._set === to);
      if (end >= 0 && nodes.length > 1) {
        job.list.classList.add('sh-run'); const steps = Math.max(12, Math.min(16, nodes.length * 4)); let last = null;
        for (let i = 1; i <= steps; i++) {
          const n = nodes[(((end - steps + i) % nodes.length) + nodes.length) % nodes.length]; if (last) last.classList.remove('sh-on'); n.classList.add('sh-on'); last = n;
          n.scrollIntoView({ block: 'center', inline: 'nearest' }); job.move(n, [{ transform: job.scene ? 'translateX(8px) scale(1.16)' : 'scale(1.04)' }, { transform: 'none' }], 240, { fill: 'none' }); A.play('hover', 0.7);
          await job.wait(26 + 130 * Math.pow(i / steps, 4)); if (job.over) return;
        }
      }
      const c = this.cover(to), edge = el('div', { class: 'sh-edge' }); job.fx.append(c, edge); if (job.scene) job.land();
      job.move(edge, [{ transform: 'translateX(0)' }, { transform: 'translateX(100vw)' }], 420, { easing: WIPE });
      await job.move(c, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], 420, { easing: WIPE });
    },
    // 2. covers flash inside a hit circle while the approach ring closes, then it bursts open
    async circle(job, { sets, to }) {
      const others = sets.filter(s => s !== to && s.bgUrl); const faces = []; for (let i = 0; i < Math.min(6, others.length); i++) faces.push(others.splice(Math.floor(Math.random() * others.length), 1)[0]); faces.push(to);
      const pics = faces.map(s => this.cover(s, 'sh-face')); const disc = el('div', { class: 'sh-disc' }, ...pics), ring = el('div', { class: 'sh-ring' }); const note = el('div', { class: 'sh-note', 'aria-hidden': 'true' }, disc, ring);
      document.body.append(note); job.extra = note; const gone = () => note.remove(); const face = (i) => pics.forEach((p, k) => { p.style.opacity = k === i ? 1 : 0; });
      try {
        face(0); job.move(disc, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], 200);
        const close = job.move(ring, [{ opacity: 0, transform: 'scale(2.6)' }, { opacity: 1, offset: 0.25 }, { opacity: 1, transform: 'none' }], 1050, { easing: 'linear' }); close.catch(() => { });
        let k = 0; for (const t of [70, 70, 70, 80, 90, 110, 140, 180]) { await job.wait(t); if (job.over) return; k = (k + 1) % pics.length; face(k); A.play('hover', 0.7); }
        face(pics.length - 1); await close; if (job.over) return; A.play('menuhit', 0.7);
        const c = this.cover(to); job.fx.append(c); if (job.scene) job.land();
        job.move(disc, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.5)' }], 260); job.move(ring, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.9)' }], 360);
        await job.move(c, [{ clipPath: 'circle(110px at 50% 42%)' }, { clipPath: 'circle(110vmax at 50% 42%)' }], 420, { easing: 'cubic-bezier(.4,0,.2,1)' });
      } finally { gone(); }
    }
  };
  W.Shuffle = Sh;
})(window.WOSU);
