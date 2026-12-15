// WOSU! - osu!-style animated triangles background
(function (W) {
  class Triangles {
    constructor(canvas, opts = {}) { this.c = canvas; this.ctx = canvas.getContext('2d'); this.opts = Object.assign({ count: 24, speed: 1, colour: [255, 102, 170], alpha: 0.12, minSize: 60, maxSize: 260 }, opts); this.tris = []; this.velocity = 1; this.reset(); }
    reset() { this.tris = []; for (let i = 0; i < this.opts.count; i++) this.tris.push(this.spawn(true)); }
    spawn(anywhere) { const s = this.opts.minSize + Math.random() * (this.opts.maxSize - this.opts.minSize); return { x: Math.random(), y: anywhere ? Math.random() * 1.2 : 1 + s / 800, s, v: 0.00015 + Math.random() * 0.00025, shade: 0.7 + Math.random() * 0.6 }; }
    draw(dt) {
      const { c, ctx, opts } = this; const w = c.width, h = c.height; if (!w || !h) return;
      ctx.clearRect(0, 0, w, h);
      for (const t of this.tris) {
        t.y -= t.v * dt * opts.speed * this.velocity * (1 + t.s / 400);
        if (t.y < -t.s / h) Object.assign(t, this.spawn(false));
        const x = t.x * w, y = t.y * h, s = t.s * (h / 768);
        const col = opts.colour.map(v => Math.min(255, v * t.shade) | 0);
        ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${opts.alpha})`;
        ctx.beginPath(); ctx.moveTo(x, y - s * 0.577); ctx.lineTo(x + s / 2, y + s * 0.289); ctx.lineTo(x - s / 2, y + s * 0.289); ctx.closePath(); ctx.fill();
      }
      this.velocity += (1 - this.velocity) * Math.min(1, dt / 300);
    }
    kick(v = 3) { this.velocity = v; }
  }
  W.Triangles = Triangles;
})(window.WOSU);
