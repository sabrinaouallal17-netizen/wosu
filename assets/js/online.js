// WOSU! - WebSim publishing: only the owner (@Miiso) publishes .osz for everyone.
// Everybody else keeps their imports and creations private (IndexedDB, this browser only).
// Security: anyone can write records in a WebSim collection, so readers only trust
// records whose author (username set by WebSim, not by the client) is the owner.
(function (W) {
  const OWNER = 'miiso'; const COLLECTION = 'wosu_beatmap_v1';
  const On = {
    available: false, user: null, isOwner: false, records: [], room: null, ownerName: 'Miiso',
    async init() {
      const ws = window.websim;
      if (!ws || typeof window.WebsimSocket === 'undefined') { this.available = false; this.isOwner = false; return this; }
      try {
        this.room = this.room || new window.WebsimSocket(); if (this.room.initialize) await this.room.initialize();
        this.user = ws.getCurrentUser ? await ws.getCurrentUser() : null;
        let creator = null; try { creator = ws.getCreator ? await ws.getCreator() : null; } catch (e) { }
        const uname = ((this.user && this.user.username) || '').toLowerCase();
        this.ownerNames = new Set([OWNER]); if (creator && creator.username && creator.username.toLowerCase() === OWNER) this.ownerNames.add(creator.username.toLowerCase());
        this.isOwner = this.ownerNames.has(uname);
        this.available = true;
        const col = this.room.collection(COLLECTION);
        if (col.subscribe) col.subscribe(() => this.refresh());
      } catch (e) { console.warn('websim', e); this.available = false; }
      return this;
    },
    col() { return this.room.collection(COLLECTION); },
    trusted(r) { return r && r.username && this.ownerNames && this.ownerNames.has(String(r.username).toLowerCase()) && r.oszUrl; },
    list() { if (!this.available) return []; try { return (this.col().getList() || []).filter(r => this.trusted(r)); } catch (e) { return []; } },
    async refresh() { const recs = this.list(); const known = new Set(this.records.map(r => r.id)); this.records = recs; if (W.App && W.App.syncOnline) W.App.syncOnline(recs.filter(r => !known.has(r.id)), recs); },
    // ---- owner only ----
    async publish(set) {
      if (!this.available) throw new Error('publishing is only available on WebSim');
      if (!this.isOwner) throw new Error('only @Miiso can publish for everyone');
      const blob = await W.App.buildOsz(set);
      const name = `${set.meta.artist} - ${set.meta.title}.osz`.replace(/[\\/:*?"<>|]/g, '_');
      const file = new File([blob], name, { type: 'application/octet-stream' });
      const oszUrl = await window.websim.upload(file);
      let coverUrl = null; try { if (set.bgUrl) { const b = await (await fetch(set.bgUrl)).blob(); coverUrl = await window.websim.upload(new File([b], 'cover.jpg', { type: b.type || 'image/jpeg' })); } } catch (e) { }
      const existing = this.list().find(r => r.setKey === this.setKey(set));
      const data = { setKey: this.setKey(set), title: set.meta.title, artist: set.meta.artist, creator: set.meta.creator, diffs: set.maps.length, oszUrl, coverUrl, size: blob.size, publishedAt: Date.now() };
      if (existing && this.col().update) await this.col().update(existing.id, data); else await this.col().create(data);
      await this.refresh(); return data;
    },
    async unpublish(recordId) { if (!this.isOwner) throw new Error('reserved for @Miiso'); await this.col().delete(recordId); await this.refresh(); },
    setKey(set) { return `${set.meta.artist}|${set.meta.title}`.toLowerCase(); },
    status() { if (!this.available) return { mode: 'local', label: 'Not on WebSim: your maps stay in this browser' }; if (this.isOwner) return { mode: 'owner', label: 'Owner: you can publish for everyone' }; return { mode: 'player', label: 'Your maps and imports are private. Only @Miiso publishes.' }; }
  };
  W.Online = On;
})(window.WOSU);
