// WOSU! - osu! storyboard parser & canvas renderer (Sprite / Animation, M MX MY S V R F C P, loops)
(function (W) {
  const U = W.U;
  const ORIGINS = { TopLeft: [0, 0], TopCentre: [0.5, 0], TopRight: [1, 0], CentreLeft: [0, 0.5], Centre: [0.5, 0.5], CentreRight: [1, 0.5], BottomLeft: [0, 1], BottomCentre: [0.5, 1], BottomRight: [1, 1], Custom: [0.5, 0.5] };
  const LAYERS = { Background: 0, Fail: 1, Pass: 2, Foreground: 3, Overlay: 4 };
  class Storyboard {
    constructor(resolver) { this.resolver = resolver; this.sprites = []; this.images = {}; this.tintCache = new Map(); this.tintKeys = []; this.canvas = null; this.widescreen = true; }
    static parse(lines, resolver) {
      const sb = new Storyboard(resolver); let cur = null; let loop = null; const vars = {};
      const expand = (s) => s.replace(/\$\w+/g, (m) => vars[m] !== undefined ? vars[m] : m);
      let section = 'Events';
      for (let raw of lines) {
        if (!raw || raw.startsWith('//')) continue;
        const sm = /^\[(\w+)\]/.exec(raw); if (sm) { section = sm[1]; continue; }
        if (section === 'Variables') { const i = raw.indexOf('='); if (i > 0) vars[raw.slice(0, i).trim()] = raw.slice(i + 1).trim(); continue; }
        if (section !== 'Events') continue;
        const line = expand(raw);
        if (line[0] === ' ' || line[0] === '_') {
          if (!cur) continue;
          const depth = line[1] === ' ' || line[1] === '_' ? 2 : 1; const parts = line.trim().split(',');
          const type = parts[0];
          if (type === 'L') { loop = { start: parseFloat(parts[1]), count: Math.max(1, parseInt(parts[2]) || 1), commands: [] }; cur.loops.push(loop); continue; }
          if (type === 'T') { loop = null; continue; } // triggers unsupported
          const cmd = Storyboard.parseCommand(parts); if (!cmd) continue;
          if (depth === 2 && loop) loop.commands.push(cmd); else { loop = null; cur.commands.push(cmd); }
          continue;
        }
        loop = null; const p = W.Parser.splitCsv(line); const kind = p[0];
        if (kind === 'Sprite' || kind === 'Animation' || kind === '4' || kind === '6') {
          const isAnim = kind === 'Animation' || kind === '6';
          cur = { layer: LAYERS[p[1]] ?? (parseInt(p[1]) || 0), origin: ORIGINS[p[2]] || ORIGINS[parseInt(p[2])] || [0.5, 0.5], path: p[3].replace(/^"|"$/g, '').replace(/\\/g, '/'), x: parseFloat(p[4]) || 0, y: parseFloat(p[5]) || 0, commands: [], loops: [], anim: null };
          if (isAnim) cur.anim = { frameCount: Math.max(1, parseInt(p[6]) || 1), frameDelay: parseFloat(p[7]) || 100, loopType: (p[8] || 'LoopForever').trim() };
          sb.sprites.push(cur);
        } else cur = null;
      }
      sb.finalize(); return sb;
    }
    static parseCommand(parts) {
      const type = parts[0]; const easing = parseInt(parts[1]) || 0; const start = parseFloat(parts[2]); let end = parts[3] === '' || parts[3] === undefined ? start : parseFloat(parts[3]); if (isNaN(end)) end = start;
      const nums = parts.slice(4).map(parseFloat);
      const cmd = { type, easing, start, end };
      switch (type) {
        case 'F': case 'S': case 'R': case 'MX': case 'MY': cmd.from = [nums[0]]; cmd.to = [nums.length > 1 && !isNaN(nums[1]) ? nums[1] : nums[0]]; break;
        case 'M': case 'V': cmd.from = [nums[0], nums[1]]; cmd.to = nums.length >= 4 ? [nums[2], nums[3]] : [nums[0], nums[1]]; break;
        case 'C': cmd.from = [nums[0], nums[1], nums[2]]; cmd.to = nums.length >= 6 ? [nums[3], nums[4], nums[5]] : [nums[0], nums[1], nums[2]]; break;
        case 'P': cmd.param = parts[4]; break;
        default: return null;
      }
      return cmd;
    }
    finalize() {
      let total = 0;
      for (const s of this.sprites) {
        // expand loops
        for (const lp of s.loops) {
          if (!lp.commands.length) continue; const iterEnd = Math.max(...lp.commands.map(c => c.end)); const iterDur = Math.max(1, iterEnd);
          const count = Math.min(lp.count, Math.ceil(200000 / Math.max(1, lp.commands.length)));
          for (let i = 0; i < count; i++) { const off = lp.start + i * iterDur; for (const c of lp.commands) s.commands.push(Object.assign({}, c, { start: c.start + off, end: c.end + off })); if (total++ > 400000) break; }
        }
        s.byType = {};
        for (const c of s.commands) { (s.byType[c.type] = s.byType[c.type] || []).push(c); }
        for (const k in s.byType) s.byType[k].sort((a, b) => a.start - b.start);
        s.start = s.commands.length ? Math.min(...s.commands.map(c => c.start)) : 0; s.end = s.commands.length ? Math.max(...s.commands.map(c => c.end)) : 0;
        if (!s.commands.length) { s.start = 0; s.end = -1; }
        s.hasFade = !!s.byType.F;
      }
      this.sprites.sort((a, b) => a.start - b.start);
      this.layers = [[], [], [], [], []]; this.sprites.forEach((s, i) => { s.order = i; });
    }
    reset() { this.active = []; this.nextIdx = 0; this.lastTime = -Infinity; this.preload(); }
    // load and decode every image before play: decoding a big picture the first time it shows up froze the game
    preload() {
      if (this._preloaded) return; this._preloaded = true;
      for (const s of this.sprites) { if (s.anim) { for (let f = 0; f < s.anim.frameCount; f++) this.getImage(s.path, f); } else this.getImage(s.path); }
    }
    getImage(path, frame) {
      let p = path; if (frame !== undefined) { const dot = p.lastIndexOf('.'); p = dot > 0 ? p.slice(0, dot) + frame + p.slice(dot) : p + frame; }
      let img = this.images[p]; if (img) return img;
      img = new Image(); img._ok = false; img.decoding = 'async'; img.onload = () => { if (img.decode) img.decode().then(() => { img._ok = true; }, () => { img._ok = true; }); else img._ok = true; }; img.onerror = () => { img._fail = true; };
      const url = this.resolver(p); if (url) img.src = url; else img._fail = true; this.images[p] = img; return img;
    }
    valueAt(cmds, t, dflt) {
      if (!cmds) return dflt;
      // before first: first.from; during: eased; after last: last.to
      let v = null;
      for (let i = 0; i < cmds.length; i++) {
        const c = cmds[i];
        if (t < c.start) { if (v === null) v = c.from; break; }
        if (t <= c.end) { const dur = c.end - c.start; const tt = dur > 0 ? (U.sbEase[c.easing] || U.ease.linear)(U.clamp((t - c.start) / dur, 0, 1)) : 1; v = c.from.map((f, k) => f + (c.to[k] - f) * tt); if (i + 1 < cmds.length && cmds[i + 1].start <= t && cmds[i + 1].start === c.end) continue; break; }
        v = c.to;
      }
      return v === null ? dflt : v;
    }
    paramAt(cmds, t) { const r = { H: false, V: false, A: false }; if (!cmds) return r; for (const c of cmds) { if (t < c.start) break; if (c.start === c.end ? t >= c.start : (t >= c.start && t <= c.end)) r[c.param] = true; } return r; }
    render(time, state = 'pass') {
      const canvas = this.canvas; if (!canvas) return; const ctx = canvas.getContext('2d'); const w = canvas.width, h = canvas.height; if (!w || !h) return;
      if (time < this.lastTime - 10) this.reset(); this.lastTime = time;
      let changed = false;
      while (this.nextIdx < this.sprites.length && this.sprites[this.nextIdx].start <= time) { this.active.push(this.sprites[this.nextIdx]); this.nextIdx++; changed = true; }
      let n = 0; for (const s of this.active) if (s.end >= time) this.active[n++] = s; if (n !== this.active.length) { this.active.length = n; changed = true; }
      if (changed) this.active.sort((a, b) => a.layer - b.layer || a.order - b.order); // sorted only when the set changes
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
      const scale = h / 480; const offX = (w - 640 * scale) / 2;
      const list = this.active;
      for (const s of list) {
        if ((s.layer === 1 && state !== 'fail') || (s.layer === 2 && state !== 'pass')) continue;
        const alpha = this.valueAt(s.byType.F, time, [1])[0]; if (alpha <= 0.001) continue;
        let x = s.x, y = s.y; const m = s.byType.M ? this.valueAt(s.byType.M, time, null) : null; if (m) { x = m[0]; y = m[1]; }
        if (s.byType.MX) x = this.valueAt(s.byType.MX, time, [x])[0]; if (s.byType.MY) y = this.valueAt(s.byType.MY, time, [y])[0];
        let sx = 1, sy = 1; if (s.byType.V) { const v = this.valueAt(s.byType.V, time, [1, 1]); sx = v[0]; sy = v[1]; } else if (s.byType.S) { sx = sy = this.valueAt(s.byType.S, time, [1])[0]; }
        const rot = this.valueAt(s.byType.R, time, [0])[0]; const col = this.valueAt(s.byType.C, time, [255, 255, 255]); const prm = this.paramAt(s.byType.P, time);
        let img; if (s.anim) { let f = Math.floor((time - s.start) / s.anim.frameDelay); if (f < 0) f = 0; if (s.anim.loopType === 'LoopOnce') f = Math.min(f, s.anim.frameCount - 1); else f = f % s.anim.frameCount; img = this.getImage(s.path, f); } else img = this.getImage(s.path);
        if (!img._ok) continue;
        let drawImg = img; if (col[0] < 250 || col[1] < 250 || col[2] < 250) drawImg = this.tinted(img, col, s.path);
        ctx.save(); ctx.globalAlpha = U.clamp(alpha, 0, 1); if (prm.A) ctx.globalCompositeOperation = 'lighter';
        ctx.translate(offX + x * scale, y * scale); ctx.rotate(rot); ctx.scale(sx * scale * (prm.H ? -1 : 1), sy * scale * (prm.V ? -1 : 1));
        ctx.drawImage(drawImg, -img.width * s.origin[0], -img.height * s.origin[1]);
        ctx.restore();
      }
    }
    tinted(img, col, key) {
      // A colour that fades used to make a new full-size copy of the picture almost every frame (up to 300 of them):
      // huge memory churn and long garbage-collection pauses. Colours are now rounded to 16 steps, and the cache is
      // capped by total pixels instead of by count.
      const q = (v) => Math.min(255, Math.round(v / 16) * 16);
      const r = q(col[0]), g = q(col[1]), b = q(col[2]); const k = key + '|' + r + ',' + g + ',' + b;
      let c = this.tintCache.get(k); if (c) return c;
      c = document.createElement('canvas'); c.width = Math.max(1, img.width); c.height = Math.max(1, img.height); const cx = c.getContext('2d');
      cx.drawImage(img, 0, 0); cx.globalCompositeOperation = 'multiply'; cx.fillStyle = `rgb(${r},${g},${b})`; cx.fillRect(0, 0, c.width, c.height); cx.globalCompositeOperation = 'destination-in'; cx.drawImage(img, 0, 0);
      const px = c.width * c.height; this.tintPixels = (this.tintPixels || 0) + px;
      this.tintCache.set(k, c); this.tintKeys.push(k);
      while (this.tintPixels > 24e6 && this.tintKeys.length > 1) { const old = this.tintKeys.shift(); const oc = this.tintCache.get(old); if (oc) { this.tintPixels -= oc.width * oc.height; oc.width = oc.height = 0; } this.tintCache.delete(old); }
      return c;
    }
  }
  W.Storyboard = Storyboard;
})(window.WOSU);
