// WOSU! - stay in the game: full screen from the first click, mouse kept inside while playing, warning before leaving.
// Browsers only allow full screen and mouse lock after a click or a key, and a page inside a frame (WebSim) can be refused both:
// every request can fail, and the game then behaves as it did without them.
(function (W) {
  const S = {
    x: innerWidth / 2, y: innerHeight / 2, locked: false, again: false, releasing: false, want: false,
    init() {
      const st = () => W.Storage.settings;
      window.addEventListener('mousemove', (e) => { if (!this.locked) { this.x = e.clientX; this.y = e.clientY; } }, true);
      window.addEventListener('pointerdown', (e) => { if (!this.locked) { this.x = e.clientX; this.y = e.clientY; } }, true);
      document.addEventListener('fullscreenchange', () => {
        if (document.fullscreenElement) { this.again = false; if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(['Escape']).catch(() => { }); return; } // Esc pauses the game; holding it leaves full screen
        if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock();
        this.again = !document.hasFocus(); // closed by a file window, not by the player: come back on the next click
      });
      window.addEventListener('pointerup', () => { if (this.again && st().fullscreen) { this.again = false; this.enter(); } }, true);
      document.addEventListener('pointerlockchange', () => {
        this.locked = !!document.pointerLockElement; const mine = this.releasing; this.releasing = false; const g = W.App.game;
        if (!this.locked && !mine && g && g.state === 'playing') g.pause(); // the browser freed the mouse (Esc): pause instead of losing the play
        if (this.locked && !this.want) this.release();
      });
      window.addEventListener('beforeunload', (e) => { const g = W.App.game, Ed = W.Editor; if ((g && ['playing', 'paused'].includes(g.state)) || (Ed && Ed.isActive && Ed.dirty)) { e.preventDefault(); e.returnValue = ''; } });
    },
    available() { return !!(document.fullscreenEnabled && document.documentElement.requestFullscreen); },
    enter() {
      if (!W.Storage.settings.fullscreen || !this.available() || document.fullscreenElement) return;
      if (innerHeight === screen.height && innerWidth === screen.width) return; // already full screen with F11
      const p = document.documentElement.requestFullscreen({ navigationUI: 'hide' }); if (p && p.catch) p.catch(() => { });
    },
    leave() { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); },
    // mouse lock, only while a map is being played by hand
    grab(canvas, retry = true) {
      this.want = true; if (!W.Storage.settings.lockMouse || !canvas.requestPointerLock || document.pointerLockElement) return;
      const fail = () => { if (retry) setTimeout(() => { const g = W.App.game; if (this.want && g && g.state === 'playing') this.grab(canvas, false); }, 1400); }; // Chrome refuses for a second after Esc
      try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(fail); } catch (e) { fail(); }
    },
    release() { this.want = false; if (document.pointerLockElement) { this.releasing = true; document.exitPointerLock(); } }
  };
  W.Screen = S;
})(window.WOSU);
