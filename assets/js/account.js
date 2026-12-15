// WOSU! - account screen: sign in, create an account, forgotten password, new password, account settings.
// It covers the whole window and everything behind it is made inert (no clicks, no keys, no focus), so nothing in
// the game reacts while a player types a password.
(function (W) {
  const U = W.U; const el = U.el; const C = () => W.Cloud;
  const sha1 = async (text) => { const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase(); };

  const Acc = {
    isOpen: false, root: null, view: 'in', _inert: [], captchaToken: null, _captchaId: null,

    // ---------- password rules ----------
    // Long beats complicated: 10+ characters, or 8+ mixing three kinds (lower, upper, digits, symbols).
    strength(pw, name, email) {
      const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(pw)).length; const low = pw.toLowerCase();
      const issues = [];
      if (pw.length < 8) issues.push('at least 8 characters');
      else if (pw.length < 10 && kinds < 3) issues.push('10+ characters, or mix upper case, lower case, digits and symbols');
      if (/^(.)\1+$/.test(pw) || /^(0123|1234|abcd|qwer|azer|pass|mot2|motdepasse|password|wosu|osu)/i.test(pw)) issues.push('not an obvious pattern');
      const nm = String(name || '').toLowerCase(), em = String(email || '').toLowerCase().split('@')[0];
      if ((nm.length >= 3 && low.includes(nm)) || (em.length >= 3 && low.includes(em))) issues.push('not your name or e-mail');
      let score = Math.min(4, Math.floor(pw.length / 4) + kinds - 2); if (issues.length) score = Math.min(score, 1);
      return { ok: !issues.length, score: Math.max(0, score), issues };
    },
    // Checks the password against known leaks without sending it: only the first 5 characters of its SHA-1 hash leave
    // the browser (k-anonymity, haveibeenpwned.com). If the service cannot be reached, the check is skipped.
    async leaked(pw) {
      try {
        const h = await sha1(pw); const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'Add-Padding': 'true' } }); if (!r.ok) return false;
        const rest = h.slice(5); return (await r.text()).split('\n').some(l => { const [suf, n] = l.trim().split(':'); return suf === rest && Number(n) > 0; });
      } catch (e) { return false; }
    },

    // ---------- optional anti-robot check (Cloudflare Turnstile, free) ----------
    captchaKey() { return (W.CONFIG && W.CONFIG.captchaSiteKey) || ''; },
    async captcha(box) {
      this.captchaToken = null; this._captchaId = null; if (!this.captchaKey()) return;
      if (!window.turnstile) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.onload = res; s.onerror = () => rej(new Error('anti-robot check could not load')); document.head.append(s); }).catch(e => W.App.toast(e.message, 'err'));
      if (!window.turnstile || !box.isConnected) return;
      this._captchaId = window.turnstile.render(box, { sitekey: this.captchaKey(), theme: 'dark', callback: (t) => { this.captchaToken = t; }, 'expired-callback': () => { this.captchaToken = null; }, 'error-callback': () => { this.captchaToken = null; } });
    },
    needCaptcha() { if (this.captchaKey() && !this.captchaToken) throw new Error('complete the anti-robot check'); return this.captchaToken || undefined; },
    resetCaptcha() { this.captchaToken = null; if (window.turnstile && this._captchaId !== null) try { window.turnstile.reset(this._captchaId); } catch (e) { } },

    // ---------- screen ----------
    open(view) {
      if (!C().online) { W.App.openSettings(); return; }
      if (!this.root) {
        this.root = el('div', { id: 'account-screen', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'acc-title' });
        this.root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.view !== 'reset') { e.stopPropagation(); this.close(); } });
        document.body.append(this.root);
      }
      if (!this.isOpen) { // everything else stops reacting
        this._inert = [...document.body.children].filter(n => n !== this.root && n.id !== 'cursor' && n.id !== 'cursor-trail' && !n.inert && n.tagName !== 'SCRIPT');
        this._inert.forEach(n => { n.inert = true; n.setAttribute('aria-hidden', 'true'); });
        this._focusBack = document.activeElement; this.isOpen = true; document.body.classList.add('acc-open');
      }
      this.view = view || (C().recovery ? 'reset' : C().signedIn ? 'me' : 'in'); this.render();
    },
    close() {
      if (!this.isOpen) return; this.isOpen = false; this.resetCaptcha();
      this._inert.forEach(n => { n.inert = false; n.removeAttribute('aria-hidden'); }); this._inert = [];
      document.body.classList.remove('acc-open'); if (this.root) { this.root.innerHTML = ''; this.root.remove(); this.root = null; }
      if (this._focusBack && this._focusBack.focus) try { this._focusBack.focus(); } catch (e) { }
    },
    field(label, attrs, extra) {
      const input = el('input', Object.assign({ class: 'acc-input', required: true }, attrs)); const wrap = el('label', { class: 'acc-field' }, el('span', {}, label));
      if (attrs.type === 'password') { const eye = el('button', { type: 'button', class: 'acc-eye', 'aria-label': 'Show password' }, W.icon('eye', 16)); eye.addEventListener('click', () => { const show = input.type === 'password'; input.type = show ? 'text' : 'password'; eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); eye.classList.toggle('on', show); input.focus(); }); wrap.append(el('span', { class: 'acc-pw' }, input, eye)); }
      else wrap.append(input);
      if (extra) wrap.append(extra); return [wrap, input];
    },
    meter(input, nameFn, emailFn) {
      const bar = el('span', { class: 'acc-meter', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i')); const hint = el('small', { class: 'acc-hint', 'aria-live': 'polite' });
      const upd = () => { const v = input.value; const s = this.strength(v, nameFn(), emailFn()); bar.dataset.score = v ? s.score : ''; hint.textContent = !v ? '10+ characters, or 8+ mixing letters, digits and symbols' : s.ok ? (s.score >= 3 ? 'Strong password' : 'OK') : 'Needs: ' + s.issues.join(', '); hint.classList.toggle('bad', !!v && !s.ok); };
      input.addEventListener('input', upd); upd(); return el('span', { class: 'acc-meterbox' }, bar, hint);
    },
    async checkNewPassword(pw, name, email) {
      const s = this.strength(pw, name, email); if (!s.ok) throw new Error('password: ' + s.issues.join(', '));
      if (await this.leaked(pw)) throw new Error('this password appeared in a data leak: choose another one');
    },
    render() {
      const root = this.root; root.innerHTML = ''; const v = this.view; const signedIn = C().signedIn;
      const err = el('p', { class: 'acc-err hidden', role: 'alert' }); const fail = (m) => { err.textContent = m; err.classList.remove('hidden'); };
      const info = (m) => { err.textContent = m; err.classList.remove('hidden'); err.classList.add('ok'); };
      const card = el('div', { class: 'acc-card' }); const titles = { in: 'Sign in', up: 'Create an account', forgot: 'Forgot password', reset: 'Choose a new password', me: 'Your account', pw: 'Change password' };
      const close = el('button', { type: 'button', class: 'acc-close', 'aria-label': 'Close' }, '✕'); close.addEventListener('click', () => this.close());
      card.append(el('div', { class: 'acc-top' }, el('span', { class: 'acc-logo' }, 'wosu!'), v === 'reset' ? null : close), el('h1', { id: 'acc-title' }, titles[v]));
      const link = (label, view) => { const b = el('button', { type: 'button', class: 'acc-link' }, label); b.addEventListener('click', () => { this.view = view; this.render(); }); return b; };
      const busy = (btn, on, label) => { btn.disabled = on; btn.textContent = on ? 'Please wait…' : label; };
      const capBox = el('div', { class: 'acc-captcha' });
      const form = el('form', { class: 'acc-form', novalidate: true });
      const submit = (label) => el('button', { class: 'btn pink acc-go', type: 'submit' }, label);

      if (v === 'me' && signedIn) {
        const u = C().user;
        card.append(el('p', { class: 'acc-who' }, W.Prof ? W.Prof.avatarEl(u.username, 48) : null, el('span', {}, el('b', {}, u.username), C().isOwner ? el('em', { class: 'acc-badge' }, 'admin') : null, el('small', {}, u.email || ''))));
        if (u.banned) card.append(el('p', { class: 'acc-err' }, 'Your account is suspended: you can play, but not publish or comment.'));
        const row = el('div', { class: 'acc-actions' });
        const out = el('button', { class: 'btn pink', type: 'button' }, 'Sign out'); out.addEventListener('click', async () => { await C().signOut(false).catch(() => { }); this.close(); W.App.toast('Signed out', 'ok'); });
        const all = el('button', { class: 'btn ghost', type: 'button' }, 'Sign out on all devices'); all.addEventListener('click', async () => { if (!(await W.App.confirm('Sign out everywhere?', 'Every computer and phone signed in to this account will be signed out.'))) return; await C().signOut(true).catch(e => W.App.toast(e.message, 'err')); this.close(); W.App.toast('Signed out on all devices', 'ok'); });
        row.append(link('Change password', 'pw'), all, out); card.append(row);
      } else if (v === 'in' || v === 'up') {
        const up = v === 'up';
        const [fName, name] = this.field('Player name', { type: 'text', maxlength: 20, minlength: 3, autocomplete: 'username', pattern: '[A-Za-z0-9_\\-]{3,20}', placeholder: '3 to 20 letters, numbers, _ or -' });
        const [fMail, mail] = this.field('E-mail', { type: 'email', maxlength: 254, autocomplete: 'email' });
        const [fPass, pass] = this.field('Password', { type: 'password', maxlength: 72, autocomplete: up ? 'new-password' : 'current-password' });
        if (up) fPass.append(this.meter(pass, () => name.value, () => mail.value));
        const go = submit(up ? 'Create my account' : 'Sign in');
        form.append(...(up ? [fName] : []), fMail, fPass, capBox, err, go);
        if (up) form.append(el('p', { class: 'acc-small' }, 'We only use your e-mail to confirm your account and reset your password.'));
        form.addEventListener('submit', async (e) => {
          e.preventDefault(); err.className = 'acc-err hidden'; busy(go, true);
          try {
            if (!mail.validity.valid || !mail.value.trim()) throw new Error('type a valid e-mail');
            if (up) {
              await this.checkNewPassword(pass.value, name.value, mail.value);
              const r = await C().signUp(mail.value.trim(), pass.value, name.value, this.needCaptcha());
              if (r.needsConfirm) { this.view = 'sent'; this.renderSent('Check your inbox', 'We sent a link to ' + mail.value.trim() + '. Click it to confirm your account, then sign in.'); return; }
            } else { if (!pass.value) throw new Error('type your password'); await C().signIn(mail.value.trim(), pass.value, this.needCaptcha()); }
            pass.value = ''; this.close(); W.App.toast('Welcome, ' + C().me() + '!', 'ok');
          } catch (e2) { fail(e2.message || String(e2)); this.resetCaptcha(); } finally { if (go.isConnected) busy(go, false, up ? 'Create my account' : 'Sign in'); }
        });
        card.append(form, el('div', { class: 'acc-links' }, up ? link('I already have an account', 'in') : link('Create an account', 'up'), up ? null : link('Forgot password?', 'forgot')));
        const left = C().lockLeft(); if (!up && left) fail('too many tries: wait ' + left + ' s');
      } else if (v === 'forgot') {
        const [fMail, mail] = this.field('E-mail of your account', { type: 'email', maxlength: 254, autocomplete: 'email' }); const go = submit('Send me a link');
        form.append(el('p', { class: 'acc-small' }, 'We will send you a link to choose a new password.'), fMail, capBox, err, go);
        form.addEventListener('submit', async (e) => {
          e.preventDefault(); err.className = 'acc-err hidden'; busy(go, true);
          try { if (!mail.validity.valid || !mail.value.trim()) throw new Error('type a valid e-mail'); await C().resetPassword(mail.value.trim(), this.needCaptcha()); this.renderSent('Check your inbox', 'If an account uses ' + mail.value.trim() + ', it will get a link to choose a new password in a few minutes. Look in your spam folder too.'); }
          catch (e2) { fail(e2.message); this.resetCaptcha(); } finally { if (go.isConnected) busy(go, false, 'Send me a link'); }
        });
        card.append(form, el('div', { class: 'acc-links' }, link('Back to sign in', 'in')));
      } else if (v === 'reset' || v === 'pw') {
        const u = C().user || {};
        const [fPass, pass] = this.field('New password', { type: 'password', maxlength: 72, autocomplete: 'new-password' }); fPass.append(this.meter(pass, () => u.username, () => u.email));
        const [fPass2, pass2] = this.field('Type it again', { type: 'password', maxlength: 72, autocomplete: 'new-password' });
        const go = submit('Save my new password');
        form.append(fPass, fPass2, err, go);
        form.addEventListener('submit', async (e) => {
          e.preventDefault(); err.className = 'acc-err hidden'; busy(go, true);
          try {
            if (!C().signedIn) throw new Error('this link has expired: ask for a new one');
            if (pass.value !== pass2.value) throw new Error('the two passwords are different');
            await this.checkNewPassword(pass.value, u.username, u.email); await C().updatePassword(pass.value);
            pass.value = pass2.value = ''; history.replaceState(null, '', location.pathname); this.close(); W.App.toast('Password changed', 'ok');
          } catch (e2) { fail(e2.message); } finally { if (go.isConnected) busy(go, false, 'Save my new password'); }
        });
        card.append(form); if (v === 'pw') card.append(el('div', { class: 'acc-links' }, link('Back', 'me'))); else card.append(el('div', { class: 'acc-links' }, link('Ask for a new link', 'forgot')));
      }
      root.append(el('div', { class: 'acc-bg', 'aria-hidden': 'true' }), card);
      if (capBox.isConnected) this.captcha(capBox);
      const first = card.querySelector('input'); if (first) setTimeout(() => first.focus(), 30);
    },
    renderSent(title, text) {
      const root = this.root; root.innerHTML = ''; const ok = el('button', { class: 'btn pink acc-go', type: 'button' }, 'OK'); ok.addEventListener('click', () => { this.view = 'in'; this.render(); });
      root.append(el('div', { class: 'acc-bg', 'aria-hidden': 'true' }), el('div', { class: 'acc-card' }, el('div', { class: 'acc-top' }, el('span', { class: 'acc-logo' }, 'wosu!')), el('h1', { id: 'acc-title' }, title), el('p', { class: 'acc-small' }, text), ok)); ok.focus();
    }
  };
  W.Account = Acc;
})(window.WOSU);
