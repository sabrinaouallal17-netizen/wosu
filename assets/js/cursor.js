// WOSU! - cursor + cursor trail rendering, shared by menus (overlay canvas) and gameplay
(function (W) {
  const U = W.U;
  const LIFE = { dots: 160, line: 230, ribbon: 320, sparkle: 480 };
  const star = (ctx, x, y, R, rot) => { // four-point sparkle
    const r = R * 0.22; ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = rot + i * Math.PI / 4, d = i % 2 ? r : R; ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
    ctx.closePath();
  };
  const hash = (n) => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
  const sprites = new Map(); // cursor shapes that do not rotate, painted once with their glow
  const C = {
    STYLES: [['dots', 'Dots (osu! default)'], ['line', 'Continuous trail'], ['ribbon', 'Ribbon'], ['sparkle', 'Sparkles'], ['none', 'None']],
    CURSORS: [['classic', 'Classic ring'], ['lazer', 'Dot and spinning ring'], ['cross', 'Crosshair'], ['star', 'Sparkle']],
    style(s) { if (s.cursorTrail === false) return 'none'; return s.cursorTrailStyle || 'dots'; },
    rgb(hex) { return U.hexToRgb(hex || '#ff66aa'); },
    // pts: [{x,y,t}] oldest first. Returns the filtered list.
    trail(ctx, pts, now, style, hex, size) {
      if (style === 'none' || pts.length < 2) return;
      const [r, g, b] = C.rgb(hex); const light = U.lighten([r, g, b], 0.35);
      if (style === 'dots') {
        // osu! default: trail sprites laid along the path at regular spacing, fading with age
        const life = LIFE.dots, spacing = Math.max(2, size * 0.32); let acc = 0;
        ctx.save();
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], p = pts[i]; const d = Math.hypot(p.x - a.x, p.y - a.y); if (d === 0) continue;
          for (let s = spacing - acc; s <= d; s += spacing) {
            const f = s / d; const x = a.x + (p.x - a.x) * f, y = a.y + (p.y - a.y) * f, t = a.t + (p.t - a.t) * f;
            const k = 1 - (now - t) / life; if (k <= 0) continue;
            ctx.globalAlpha = k * 0.55; ctx.fillStyle = U.rgb(light); ctx.beginPath(); ctx.arc(x, y, size * 0.42, 0, Math.PI * 2); ctx.fill();
            ctx.globalAlpha = k * 0.35; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, size * 0.08); ctx.stroke();
          }
          acc = (acc + d) % spacing;
        }
        ctx.restore();
      } else if (style === 'ribbon') {
        // a smooth ribbon that thins and fades, with a white core near the cursor
        const life = LIFE.ribbon; ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], p = pts[i]; const k = 1 - (now - p.t) / life; if (k <= 0) continue;
          ctx.globalAlpha = Math.pow(k, 1.4) * 0.9; ctx.strokeStyle = U.rgb([r, g, b]); ctx.lineWidth = Math.max(1, size * 1.15 * k);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        }
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], p = pts[i]; const k = 1 - (now - p.t) / life; if (k <= 0.45) continue;
          ctx.globalAlpha = (k - 0.45) * 1.4; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, size * 0.22 * k);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        }
        ctx.restore();
      } else if (style === 'sparkle') {
        // little stars drop off the path, drift, twinkle and shrink away
        const life = LIFE.sparkle, spacing = Math.max(6, size * 0.9); let acc = 0; ctx.save(); ctx.shadowColor = U.rgb([r, g, b], 0.9); ctx.shadowBlur = size * 0.4;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], p = pts[i]; const d = Math.hypot(p.x - a.x, p.y - a.y); if (d === 0) continue;
          for (let s = spacing - acc; s <= d; s += spacing) {
            const f = s / d; const t = a.t + (p.t - a.t) * f; const age = (now - t) / life; if (age >= 1) continue;
            const seed = Math.round(t * 7); const drift = age * size * 1.6;
            const x = a.x + (p.x - a.x) * f + (hash(seed) - 0.5) * drift * 2, y = a.y + (p.y - a.y) * f + (hash(seed + 1) - 0.5) * drift * 2 + age * size * 0.6;
            const tw = 0.6 + 0.4 * Math.sin(now / 70 + seed); const R = size * (0.55 + hash(seed + 2) * 0.45) * (1 - age) * tw;
            ctx.globalAlpha = (1 - age) * 0.95; ctx.fillStyle = hash(seed + 3) > 0.35 ? '#fff' : U.rgb(light); star(ctx, x, y, R, hash(seed + 4) * Math.PI); ctx.fill();
          }
          acc = (acc + d) % spacing;
        }
        ctx.restore();
      } else {
        // smooth continuous trail (lazer style): tapered glowing ribbon
        const life = LIFE.line; ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.shadowColor = U.rgb([r, g, b], 0.9); ctx.shadowBlur = size * 0.6;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], p = pts[i]; const k = 1 - (now - p.t) / life; if (k <= 0) continue;
          ctx.globalAlpha = k * 0.85; ctx.strokeStyle = U.rgb(light); ctx.lineWidth = Math.max(1, size * 0.9 * k);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        }
        ctx.restore();
      }
    },
    prune(pts, now, style) { const life = LIFE[style] || 160; while (pts.length > 2 && now - pts[0].t > life) pts.shift(); if (pts.length > 400) pts.splice(0, pts.length - 400); return pts; },
    // the cursor itself (canvas version used in gameplay and the Options preview)
    draw(ctx, x, y, size, pressed, hex, kind) {
      kind = kind || (W.Storage && W.Storage.settings.cursorStyle) || 'classic';
      if (kind !== 'classic' && kind !== 'cross') { C.paint(ctx, x, y, size, pressed, hex, kind); return; }
      const q = Math.max(1, ctx.getTransform().a), key = `${kind}|${size.toFixed(2)}|${pressed ? 1 : 0}|${hex}|${q}`; let s = sprites.get(key);
      if (!s) {
        if (sprites.size > 24) sprites.clear(); const px = Math.ceil(size * 2.4 * q); const c = document.createElement('canvas'); c.width = c.height = px * 2;
        const g = c.getContext('2d'); g.setTransform(q, 0, 0, q, px, px); C.paint(g, 0, 0, size, pressed, hex, kind); s = { c, h: px / q }; sprites.set(key, s);
      }
      ctx.drawImage(s.c, x - s.h, y - s.h, s.h * 2, s.h * 2);
    },
    paint(ctx, x, y, size, pressed, hex, kind) {
      const col = C.rgb(hex); const now = performance.now();
      ctx.save(); ctx.translate(x, y);
      if (kind === 'lazer') {
        ctx.rotate(now / 380); ctx.setLineDash([size * 0.5, size * 0.32]); ctx.lineWidth = size * 0.16; ctx.strokeStyle = U.rgb(col);
        ctx.shadowColor = U.rgb(col, 0.8); ctx.shadowBlur = size * 0.3; ctx.beginPath(); ctx.arc(0, 0, size * (pressed ? 0.72 : 1.02), 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]); ctx.shadowBlur = 0; ctx.beginPath(); ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = size * 0.1; ctx.stroke();
      } else if (kind === 'cross') {
        const gap = size * (pressed ? 0.3 : 0.58), len = size * 0.55; ctx.lineCap = 'round'; ctx.lineWidth = size * 0.2; ctx.strokeStyle = '#fff';
        ctx.shadowColor = U.rgb(col, 0.9); ctx.shadowBlur = size * 0.35; ctx.beginPath();
        ctx.moveTo(0, -gap); ctx.lineTo(0, -gap - len); ctx.moveTo(0, gap); ctx.lineTo(0, gap + len); ctx.moveTo(-gap, 0); ctx.lineTo(-gap - len, 0); ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0); ctx.stroke();
        ctx.shadowBlur = 0; ctx.beginPath(); ctx.arc(0, 0, size * 0.17, 0, Math.PI * 2); ctx.fillStyle = U.rgb(col); ctx.fill();
      } else if (kind === 'star') {
        ctx.shadowColor = U.rgb(col, 0.9); ctx.shadowBlur = size * 0.6; star(ctx, 0, 0, size * (pressed ? 1.35 : 1.1), now / 900);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowBlur = 0; ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.14; ctx.strokeStyle = U.rgb(col); ctx.stroke();
      } else {
        const s = pressed ? 1.15 : 1; ctx.scale(s, s);
        ctx.shadowColor = U.rgb(col, 0.8); ctx.shadowBlur = size * 0.5;
        ctx.beginPath(); ctx.arc(0, 0, size, 0, Math.PI * 2); ctx.fillStyle = U.rgb(col, 0.35); ctx.fill();
        ctx.shadowBlur = 0; ctx.lineWidth = size * 0.22; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.lineWidth = size * 0.1; ctx.strokeStyle = U.rgb(col); ctx.beginPath(); ctx.arc(0, 0, size * 0.68, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      }
      ctx.restore();
    },
    // the menu cursor is a DOM element: same four shapes as SVG, coloured with --cur-col
    svg(kind) {
      const c = 'var(--cur-col, #ff66aa)';
      if (kind === 'lazer') return `<svg class="cur-svg" viewBox="0 0 56 56"><g class="cur-spin"><circle class="cur-grow" cx="28" cy="28" r="19" fill="none" stroke="${c}" stroke-width="3.5" stroke-dasharray="10 6"/></g><circle cx="28" cy="28" r="7" fill="#fff" stroke="${c}" stroke-width="2.5"/></svg>`;
      if (kind === 'cross') return `<svg class="cur-svg" viewBox="0 0 56 56"><g class="cur-snap" stroke="#fff" stroke-width="4.5" stroke-linecap="round" style="filter:drop-shadow(0 0 3px ${c})"><path d="M28 7V18M28 38V49M7 28H18M38 28H49"/></g><circle cx="28" cy="28" r="3.8" fill="${c}"/></svg>`;
      if (kind === 'star') return `<svg class="cur-svg" viewBox="0 0 56 56"><g class="cur-spin slow"><path class="cur-grow" d="M28 6C30 22 34 26 50 28C34 30 30 34 28 50C26 34 22 30 6 28C22 26 26 22 28 6z" fill="#fff" stroke="${c}" stroke-width="3" stroke-linejoin="round" style="filter:drop-shadow(0 0 6px ${c})"/></g></svg>`;
      return '<div class="cur-ring"></div>';
    }
  };
  W.Cursor = C;
})(window.WOSU);
