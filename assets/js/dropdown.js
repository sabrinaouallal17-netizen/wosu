// WOSU! - one dropdown component for the whole game ("large touch" style):
// - W.Dropdown.menu(anchor, items)  action menus (right click, "+" menus)
// - every <select> is upgraded automatically to the same look (the native element stays, hidden, and still fires 'change')
(function (W) {
  const U = W.U, el = U.el;
  const D = {
    cur: null,
    close() { if (!this.cur) return; const c = this.cur; this.cur = null; c.panel.remove(); window.removeEventListener('keydown', c.onKey, true); document.removeEventListener('mousedown', c.onDown, true); window.removeEventListener('resize', c.onResize); if (c.trigger) { c.trigger.setAttribute('aria-expanded', 'false'); c.trigger.classList.remove('open'); } if (c.onClose) c.onClose(); },
    // anchor: an element, a DOMRect, or {x, y}. items: { label, desc, icon, tone, danger, checked, disabled, key, act } | '-' | { head }
    menu(anchor, items, opts = {}) {
      this.close(); const role = opts.listbox ? 'listbox' : 'menu';
      const panel = el('div', { class: 'dd-panel' + (opts.compact ? ' compact' : ''), role }); const rows = [];
      for (const it of items) {
        if (!it) continue;
        if (it === '-') { panel.append(el('div', { class: 'dd-sep', role: 'separator' })); continue; }
        if (it.head) { panel.append(el('div', { class: 'dd-head' }, it.head)); continue; }
        const rich = !!(it.icon || it.desc);
        const row = el('button', { class: 'dd-row' + (rich ? ' rich' : '') + (it.checked ? ' checked' : '') + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : ''), role: opts.listbox ? 'option' : 'menuitem', tabindex: '-1' }); if (opts.listbox) row.setAttribute('aria-selected', String(!!it.checked));
        if (it.icon) row.append(el('span', { class: 'dd-ic ' + (it.danger ? 'red' : (it.tone || 'pink')) }, W.icon(it.icon, 18)));
        row.append(el('span', { class: 'dd-txt' }, el('b', {}, it.label), it.desc ? el('small', {}, it.desc) : null));
        if (it.key) row.append(el('span', { class: 'dd-key' }, it.key));
        if (it.checked) row.append(el('span', { class: 'dd-check' }, W.icon('check', 18)));
        if (!it.disabled) { row.addEventListener('click', (e) => { e.stopPropagation(); this.close(); if (W.Audio) W.Audio.play('menuclick', 0.6); it.act && it.act(); }); row.addEventListener('mouseenter', () => this.setActive(rows.indexOf(row))); rows.push(row); }
        panel.append(row);
      }
      document.body.append(panel);
      // position: below the anchor (or at the point), flipped up when there is no room
      let r; if (anchor instanceof Element) r = anchor.getBoundingClientRect(); else if (anchor && anchor.width !== undefined) r = anchor; else r = { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0 };
      const pw = Math.max(panel.offsetWidth, opts.minWidth || 0, anchor instanceof Element && opts.matchWidth ? r.width : 0); panel.style.minWidth = pw + 'px';
      const ph = Math.min(panel.offsetHeight, innerHeight - 24); panel.style.maxHeight = (innerHeight - 24) + 'px';
      let x = U.clamp(r.left, 12, innerWidth - pw - 12), y = r.bottom + 8; if (y + ph > innerHeight - 12) y = Math.max(12, r.top - ph - 8);
      panel.style.left = x + 'px'; panel.style.top = y + 'px';
      const c = { panel, rows, active: -1, trigger: opts.trigger || null, onClose: opts.onClose };
      c.onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); if (c.trigger) c.trigger.focus(); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); this.setActive(c.active + (e.key === 'ArrowDown' ? 1 : -1)); }
        else if (e.key === 'Enter' || e.key === ' ') { if (c.active >= 0) { e.preventDefault(); e.stopPropagation(); c.rows[c.active].click(); } }
        else if (e.key === 'Tab') this.close();
      };
      c.onDown = (e) => { if (!panel.contains(e.target) && !(c.trigger && c.trigger.contains(e.target))) this.close(); };
      c.onResize = () => this.close();
      window.addEventListener('keydown', c.onKey, true); document.addEventListener('mousedown', c.onDown, true); window.addEventListener('resize', c.onResize);
      this.cur = c; const start = rows.findIndex(rw => rw.classList.contains('checked')); this.setActive(start >= 0 ? start : (opts.focusFirst ? 0 : -1));
      if (c.trigger) { c.trigger.setAttribute('aria-expanded', 'true'); c.trigger.classList.add('open'); }
      return panel;
    },
    setActive(i) { const c = this.cur; if (!c || !c.rows.length) return; if (i < 0) { c.active = -1; c.rows.forEach(r => r.classList.remove('active')); return; } c.active = (i + c.rows.length) % c.rows.length; c.rows.forEach((r, k) => r.classList.toggle('active', k === c.active)); c.rows[c.active].scrollIntoView({ block: 'nearest' }); },
    // ---- <select> upgrade ----
    enhance(sel) {
      if (sel.dataset.dd || sel.multiple || sel.closest('.dd-panel')) return; sel.dataset.dd = '1';
      const label = el('span', { class: 'dd-tlabel' });
      const trig = el('button', { type: 'button', class: 'dd-trigger', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': sel.getAttribute('aria-label') || '' }, label, W.icon('chevron', 16));
      const sync = () => { const o = sel.options[sel.selectedIndex]; label.textContent = o ? o.textContent : ''; trig.disabled = sel.disabled; };
      const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      try { Object.defineProperty(sel, 'value', { configurable: true, get() { return proto.get.call(this); }, set(v) { proto.set.call(this, v); sync(); } }); } catch (e) { }
      sel.addEventListener('change', sync);
      trig.addEventListener('click', (e) => {
        e.stopPropagation(); if (this.cur && this.cur.trigger === trig) { this.close(); return; }
        const items = [...sel.options].map(o => ({ label: o.textContent, checked: o.value === sel.value, disabled: o.disabled, act: () => { if (sel.value !== o.value) { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); } } }));
        this.menu(trig, items, { listbox: true, trigger: trig, matchWidth: true });
      });
      sel.classList.add('dd-native'); sel.after(trig); sync();
    },
    scan(root) { (root.querySelectorAll ? root.querySelectorAll('select') : []).forEach(s => this.enhance(s)); if (root.tagName === 'SELECT') this.enhance(root); },
    init() {
      this.scan(document.body);
      new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) this.scan(n); }).observe(document.body, { childList: true, subtree: true });
    }
  };
  W.Dropdown = D;
  window.addEventListener('DOMContentLoaded', () => D.init());
})(window.WOSU);
