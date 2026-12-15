// WOSU! - comments on player profiles. One record per comment; its author is set by WebSim and only the author can delete it.
// The owner of a profile cannot delete someone else's record, so they hide it with a record of their own.
(function (W) {
  const U = W.U, C = W.Cloud, PR = W.Prof, el = U.el; const ic = (n, s = 16) => W.icon(n, s);
  const COL = 'wosu_comment_v1', HIDE = 'wosu_comment_hide_v1', MAX = 500, PAGE = 10, WAIT = 10000;
  const lower = (s) => String(s || '').toLowerCase();
  const clean = (v) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX);
  const ago = (t) => { const d = (Date.now() - t) / 1000; if (!t) return ''; if (d < 60) return 'just now'; if (d < 3600) return Math.floor(d / 60) + ' min ago'; if (d < 86400) return Math.floor(d / 3600) + ' h ago'; if (d < 172800) return 'yesterday'; if (d < 2592000) return Math.floor(d / 86400) + ' days ago'; return new Date(t).toLocaleDateString(); };
  const CM = {
    MAX, last: 0,
    allowed(user) { return PR.get(user).comments; },
    list(user) {
      const gone = new Set(C.col(HIDE).list().filter(r => r && r.commentId && (lower(r.username) === lower(user) || (C.mode === 'websim' && C.trustedModerator(r)))).map(r => String(r.commentId)));
      return C.col(COL).list().filter(r => r && r.id && lower(r.profile) === lower(user) && !gone.has(String(r.id))).map(r => ({ id: String(r.id), username: String(r.username || 'player').slice(0, 40), text: clean(r.text), created: Date.parse(r.created_at) || 0 })).filter(r => r.text).sort((a, b) => b.created - a.created);
    },
    async post(user, text) {
      const t = clean(text); if (!t) throw new Error('write something first'); if (!this.allowed(user)) throw new Error(`@${user} does not accept comments`);
      const left = this.last + WAIT - Date.now(); if (left > 0) throw new Error(`wait ${Math.ceil(left / 1000)} s before the next comment`);
      await C.col(COL).create({ profile: String(user), text: t }); this.last = Date.now();
    },
    canRemove(user, c) { return C.isMine(c) || lower(user) === lower(C.me()) || C.isOwner; },
    async remove(user, c) { if (C.isMine(c)) await C.col(COL).remove(c.id); else await C.col(HIDE).create({ commentId: c.id, profile: String(user) }); },
    subscribe(cb) { const offs = [COL, HIDE].map(n => C.col(n).subscribe(cb)); return () => offs.forEach(f => f && f()); },

    // ---------- the section under the tiles. `keep` remembers the draft when the page is drawn again ----------
    section(user, keep) {
      const own = lower(user) === lower(C.me()), on = this.allowed(user); const box = el('section', { class: 'pc', 'aria-label': 'Comments' }); const title = el('h2', {}, 'Comments'); const list = el('div', { class: 'pc-list' });
      const head = el('div', { class: 'pc-head' }, title, el('span', { class: 'grow' })); box.append(head);
      if (own) {
        const sw = el('button', { class: 'pf-toggle' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(on) }, el('span', { class: 'pf-knob' }), 'Let players comment');
        sw.addEventListener('click', async () => { sw.disabled = true; try { await PR.save(Object.assign(PR.get(user), { comments: !on })); W.App.toast(on ? 'Comments are off. Nobody can see or write them.' : 'Comments are on', 'ok'); if (W.UI.Profile) W.UI.Profile.live(); } catch (e) { sw.disabled = false; W.App.toast('Could not change it: ' + e.message, 'err'); } }); head.append(sw);
      }
      if (!on) { box.append(el('p', { class: 'pc-none' }, own ? 'Comments are off on your profile. The ones you received come back if you turn them on.' : `@${user} does not accept comments.`)); box.paint = () => { }; return box; }
      const err = el('p', { class: 'pc-err', role: 'alert' }), left = el('span', { class: 'pc-left' }), send = el('button', { class: 'pf-btn pink' }, 'Post comment');
      const area = el('textarea', { class: 'pc-area', rows: 3, maxlength: MAX, placeholder: own ? 'Write on your own profile…' : `Say something to @${user}…`, 'aria-label': 'Your comment' }); area.value = keep.text || '';
      const sync = () => { keep.text = area.value; const n = MAX - area.value.length; left.textContent = n <= 100 ? `${n} left` : ''; send.disabled = !area.value.trim(); }; sync();
      const go = async () => { if (send.disabled) return; send.disabled = true; err.textContent = ''; try { await this.post(user, area.value); area.value = ''; keep.n = PAGE; W.Audio.play('menuclick', 0.6); box.paint(); } catch (e) { err.textContent = 'Not posted: ' + e.message + '.'; } sync(); };
      area.addEventListener('input', () => { err.textContent = ''; sync(); }); area.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); go(); } }); send.addEventListener('click', go);
      box.append(el('div', { class: 'pc-form' }, PR.avatarEl(C.me(), 40), el('div', { class: 'pc-write' }, area, el('div', { class: 'pc-foot' }, err, el('span', { class: 'grow' }), left, send))), list);
      box.paint = () => {
        const all = this.list(user), n = keep.n || PAGE; title.textContent = all.length ? `Comments (${all.length})` : 'Comments'; list.innerHTML = '';
        if (!all.length) list.append(el('p', { class: 'pc-none' }, own ? 'Nobody has written here yet.' : 'No comments yet. Write the first one.'));
        for (const c of all.slice(0, n)) {
          const open = () => W.App.show('profile', { user: c.username }); const name = el('button', { class: 'pf-link strong', title: `Open @${c.username}'s profile` }, '@' + c.username); name.addEventListener('click', open);
          let del = null; if (this.canRemove(user, c)) { del = el('button', { class: 'pc-del', 'aria-label': `Delete the comment of @${c.username}`, title: 'Delete' }, ic('trash', 16)); del.addEventListener('click', async () => { if (!(await W.App.confirm('Delete this comment?', 'It disappears for everyone. This cannot be undone.'))) return; try { await this.remove(user, c); box.paint(); } catch (e) { W.App.toast('Could not delete it: ' + e.message, 'err'); } }); }
          list.append(el('article', { class: 'pc-item' }, PR.avatarEl(c.username, 40), el('div', { class: 'pc-body' }, el('div', { class: 'pc-who' }, name, el('span', {}, ago(c.created))), el('p', {}, c.text)), del)); // text nodes only: never inserted as HTML
        }
        if (all.length > n) { const more = el('button', { class: 'pf-btn' }, `Show ${Math.min(PAGE, all.length - n)} more`); more.addEventListener('click', () => { keep.n = n + PAGE; box.paint(); }); list.append(more); }
      };
      box.paint(); return box;
    }
  };
  W.Comments = CM;
})(window.WOSU);
