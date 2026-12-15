// WOSU! - utilities
window.WOSU = window.WOSU || {};
(function (W) {
  const U = {};
  U.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  U.fmtTime = (ms, withMs = false) => {
    const neg = ms < 0; ms = Math.abs(ms);
    const s = Math.floor(ms / 1000), m = Math.floor(s / 60);
    const base = `${neg ? '-' : ''}${m}:${String(s % 60).padStart(2, '0')}`;
    return withMs ? `${base}:${String(Math.floor(ms % 1000)).padStart(3, '0')}` : base;
  };
  U.fmtNum = (n) => Math.round(n).toLocaleString('en-US');
  U.pad = (n, w) => String(n).padStart(w, '0');
  U.rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  U.darken = (c, f) => [c[0] * f | 0, c[1] * f | 0, c[2] * f | 0];
  U.lighten = (c, f) => [U.clamp(c[0] + (255 - c[0]) * f, 0, 255) | 0, U.clamp(c[1] + (255 - c[1]) * f, 0, 255) | 0, U.clamp(c[2] + (255 - c[2]) * f, 0, 255) | 0];
  U.hexToRgb = (h) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 102, 170]; };
  U.rgbToHex = (c) => '#' + c.map(v => U.clamp(v | 0, 0, 255).toString(16).padStart(2, '0')).join('');
  U.uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  U.hash = (str) => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(16); };
  U.el = (tag, attrs = {}, ...children) => {
    const e = document.createElement(tag);
    for (const k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'style' && typeof attrs[k] === 'object') Object.assign(e.style, attrs[k]);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (attrs[k] !== undefined && attrs[k] !== null && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return e;
  };
  U.$ = (sel, root = document) => root.querySelector(sel);
  U.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  U.escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Easings (osu!/storyboard compatible subset)
  const E = U.ease = {
    linear: t => t, out: t => 1 - (1 - t) * (1 - t), in: t => t * t,
    inQuad: t => t * t, outQuad: t => 1 - (1 - t) * (1 - t), inOutQuad: t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
    inCubic: t => t * t * t, outCubic: t => 1 - Math.pow(1 - t, 3), inOutCubic: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
    inQuart: t => t ** 4, outQuart: t => 1 - Math.pow(1 - t, 4), inOutQuart: t => t < .5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2,
    inQuint: t => t ** 5, outQuint: t => 1 - Math.pow(1 - t, 5), inOutQuint: t => t < .5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2,
    inSine: t => 1 - Math.cos(t * Math.PI / 2), outSine: t => Math.sin(t * Math.PI / 2), inOutSine: t => -(Math.cos(Math.PI * t) - 1) / 2,
    inExpo: t => t === 0 ? 0 : Math.pow(2, 10 * t - 10), outExpo: t => t === 1 ? 1 : 1 - Math.pow(2, -10 * t), inOutExpo: t => t === 0 ? 0 : t === 1 ? 1 : t < .5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,
    inCirc: t => 1 - Math.sqrt(1 - t * t), outCirc: t => Math.sqrt(1 - Math.pow(t - 1, 2)), inOutCirc: t => t < .5 ? (1 - Math.sqrt(1 - Math.pow(2 * t, 2))) / 2 : (Math.sqrt(1 - Math.pow(-2 * t + 2, 2)) + 1) / 2,
    inElastic: t => t === 0 ? 0 : t === 1 ? 1 : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * (2 * Math.PI / 3)),
    outElastic: t => t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
    outElasticHalf: t => t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((0.5 * t * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
    outElasticQuarter: t => t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((0.25 * t * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
    inOutElastic: t => t === 0 ? 0 : t === 1 ? 1 : t < .5 ? -(Math.pow(2, 20 * t - 10) * Math.sin((20 * t - 11.125) * (2 * Math.PI / 4.5))) / 2 : (Math.pow(2, -20 * t + 10) * Math.sin((20 * t - 11.125) * (2 * Math.PI / 4.5))) / 2 + 1,
    inBack: t => 2.70158 * t * t * t - 1.70158 * t * t, outBack: t => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
    inOutBack: t => t < .5 ? (Math.pow(2 * t, 2) * ((2.5949095 + 1) * 2 * t - 2.5949095)) / 2 : (Math.pow(2 * t - 2, 2) * ((2.5949095 + 1) * (t * 2 - 2) + 2.5949095) + 2) / 2,
    outBounce: t => { const n1 = 7.5625, d1 = 2.75; if (t < 1 / d1) return n1 * t * t; if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + .75; if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + .9375; return n1 * (t -= 2.625 / d1) * t + .984375; },
  };
  E.inBounce = t => 1 - E.outBounce(1 - t); E.inOutBounce = t => t < .5 ? (1 - E.outBounce(1 - 2 * t)) / 2 : (1 + E.outBounce(2 * t - 1)) / 2;
  // storyboard easing ids
  U.sbEase = [E.linear, E.out, E.in, E.inQuad, E.outQuad, E.inOutQuad, E.inCubic, E.outCubic, E.inOutCubic, E.inQuart, E.outQuart, E.inOutQuart, E.inQuint, E.outQuint, E.inOutQuint, E.inSine, E.outSine, E.inOutSine, E.inExpo, E.outExpo, E.inOutExpo, E.inCirc, E.outCirc, E.inOutCirc, E.inElastic, E.outElastic, E.outElasticHalf, E.outElasticQuarter, E.inOutElastic, E.inBack, E.outBack, E.inOutBack, E.inBounce, E.outBounce, E.inOutBounce];

  // ---------- Geometry for slider paths ----------
  const G = U.geom = {};
  G.bezier = (pts, step) => {
    // de Casteljau subdivision; returns array of points
    const n = pts.length; if (n === 1) return [pts[0]];
    if (n === 2) return [pts[0], pts[1]];
    const out = []; const count = Math.max(2, Math.ceil(G.polyLength(pts) / step) + 2);
    for (let i = 0; i <= count; i++) { out.push(G.bezierAt(pts, i / count)); }
    return out;
  };
  G.bezierAt = (pts, t) => {
    let p = pts.map(q => ({ x: q.x, y: q.y }));
    for (let k = p.length - 1; k > 0; k--) for (let i = 0; i < k; i++) { p[i] = { x: p[i].x + (p[i + 1].x - p[i].x) * t, y: p[i].y + (p[i + 1].y - p[i].y) * t }; }
    return p[0];
  };
  G.polyLength = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += U.dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y); return l; };
  G.catmull = (pts, step) => {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || { x: p2.x * 2 - p1.x, y: p2.y * 2 - p1.y };
      const segLen = U.dist(p1.x, p1.y, p2.x, p2.y); const count = Math.max(2, Math.ceil(segLen / step));
      for (let j = 0; j < count; j++) {
        const t = j / count, t2 = t * t, t3 = t2 * t;
        out.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
        });
      }
    }
    out.push(pts[pts.length - 1]); return out;
  };
  G.circularArc = (a, b, c, step) => {
    // perfect circle through 3 points; returns null if collinear
    const aSq = (b.x - c.x) ** 2 + (b.y - c.y) ** 2, bSq = (a.x - c.x) ** 2 + (a.y - c.y) ** 2, cSq = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    if (Math.abs(aSq) < 1e-3 || Math.abs(bSq) < 1e-3 || Math.abs(cSq) < 1e-3) return null;
    const s = aSq * (bSq + cSq - aSq), t = bSq * (aSq + cSq - bSq), u = cSq * (aSq + bSq - cSq); const sum = s + t + u;
    if (Math.abs(sum) < 1e-3) return null;
    const cx = (s * a.x + t * b.x + u * c.x) / sum, cy = (s * a.y + t * b.y + u * c.y) / sum;
    const r = U.dist(cx, cy, a.x, a.y);
    let thetaStart = Math.atan2(a.y - cy, a.x - cx), thetaEnd = Math.atan2(c.y - cy, c.x - cx);
    while (thetaEnd < thetaStart) thetaEnd += Math.PI * 2;
    let dir = 1, range = thetaEnd - thetaStart;
    const orthoAtoC = { x: c.y - a.y, y: -(c.x - a.x) }; // which side of a-c the middle point is on: the arc must pass through it
    if (orthoAtoC.x * (b.x - a.x) + orthoAtoC.y * (b.y - a.y) < 0) { dir = -1; range = Math.PI * 2 - range; }
    const count = Math.max(2, Math.ceil(r * range / step) + 1); const out = [];
    for (let i = 0; i <= count; i++) { const th = thetaStart + dir * range * i / count; out.push({ x: cx + r * Math.cos(th), y: cy + r * Math.sin(th) }); }
    return out;
  };
  // Build full path from control points: segments split on duplicated anchors (red points)
  G.buildPath = (curveType, points, targetLength) => {
    const step = 4;
    let path = [];
    if (points.length < 2) return { points: points.slice(), length: 0, cum: [0] };
    if (curveType === 'C') path = G.catmull(points, step);
    else if (curveType === 'P' && points.length === 3) { path = G.circularArc(points[0], points[1], points[2], step) || G.bezier(points, step); }
    else if (curveType === 'L') { path = points.slice(); }
    else { // B (and fallbacks): split on repeated points
      let seg = [points[0]];
      for (let i = 1; i < points.length; i++) {
        const p = points[i], q = points[i - 1];
        if (p.x === q.x && p.y === q.y) { path.push(...G.bezier(seg, step)); seg = [p]; }
        else seg.push(p);
      }
      if (seg.length) path.push(...G.bezier(seg, step));
    }
    // dedupe consecutive identical points
    const clean = [path[0]]; for (let i = 1; i < path.length; i++) { const p = path[i], q = clean[clean.length - 1]; if (Math.abs(p.x - q.x) > 1e-6 || Math.abs(p.y - q.y) > 1e-6) clean.push(p); }
    path = clean;
    // cumulative lengths
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + U.dist(path[i - 1].x, path[i - 1].y, path[i].x, path[i].y));
    let total = cum[cum.length - 1];
    if (targetLength && targetLength > 0 && total > 0) {
      if (targetLength < total) { // cut
        let i = 1; while (i < cum.length && cum[i] < targetLength) i++;
        const t = (targetLength - cum[i - 1]) / (cum[i] - cum[i - 1]);
        const np = { x: U.lerp(path[i - 1].x, path[i].x, t), y: U.lerp(path[i - 1].y, path[i].y, t) };
        path = path.slice(0, i).concat([np]); cum.length = i; cum.push(targetLength); total = targetLength;
      } else if (targetLength > total && path.length >= 2) { // extend last segment
        const a = path[path.length - 2], b = path[path.length - 1]; const d = U.dist(a.x, a.y, b.x, b.y) || 1;
        const ext = targetLength - total; path[path.length - 1] = { x: b.x + (b.x - a.x) / d * ext, y: b.y + (b.y - a.y) / d * ext }; cum[cum.length - 1] = targetLength; total = targetLength;
      }
    }
    return { points: path, length: total, cum };
  };
  G.pathAt = (path, d) => { // position at distance d
    const { points, cum } = path; if (points.length === 0) return { x: 0, y: 0 }; if (points.length === 1 || d <= 0) return points[0];
    if (d >= path.length) return points[points.length - 1];
    let lo = 0, hi = cum.length - 1; while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
    const t = (cum[hi] - cum[lo]) > 0 ? (d - cum[lo]) / (cum[hi] - cum[lo]) : 0;
    return { x: U.lerp(points[lo].x, points[hi].x, t), y: U.lerp(points[lo].y, points[hi].y, t) };
  };
  W.U = U;
})(window.WOSU);
