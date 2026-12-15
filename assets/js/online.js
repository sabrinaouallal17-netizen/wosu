// WOSU! - official maps: only an admin publishes .osz files that appear in everyone's song list.
// Built on W.Cloud (Supabase + Backblaze). The database only accepts these records from admins, and readers also
// check that the author is an admin before trusting one.
(function (W) {
  const COLLECTION = 'wosu_beatmap_v1';
  const C = () => W.Cloud;
  const On = {
    available: false, isOwner: false, records: [], ownerName: 'an admin',
    async init() {
      this.available = C().online; this.isOwner = C().isOwner;
      if (!this.available) return this;
      C().col(COLLECTION).subscribe(() => this.refresh());
      C().onAuth(() => { this.isOwner = C().isOwner; });
      return this;
    },
    col() { return C().col(COLLECTION); },
    trusted(r) { return r && r.oszUrl && C().trustedModerator(r); },
    list() { if (!this.available) return []; try { return this.col().list().filter(r => this.trusted(r)); } catch (e) { return []; } },
    async refresh() { const recs = this.list(); const known = new Set(this.records.map(r => r.id)); this.records = recs; if (W.App && W.App.syncOnline) W.App.syncOnline(recs.filter(r => !known.has(r.id)), recs); },
    // ---- admins only ----
    async publish(set) {
      if (!this.available) throw new Error('publishing needs the online server');
      if (!C().isOwner) throw new Error('only an admin can publish for everyone');
      const blob = await W.App.buildOsz(set);
      const name = `${set.meta.artist} - ${set.meta.title}.osz`.replace(/[\\/:*?"<>|]/g, '_');
      const oszUrl = await C().upload(new File([blob], name, { type: 'application/octet-stream' }));
      let coverUrl = null; try { if (set.bgUrl) { const b = await (await fetch(set.bgUrl)).blob(); coverUrl = await C().upload(new File([b], 'cover.jpg', { type: b.type || 'image/jpeg' })); } } catch (e) { }
      const existing = this.list().find(r => r.setKey === this.setKey(set) && C().isMine(r));
      const data = { setKey: this.setKey(set), title: set.meta.title, artist: set.meta.artist, creator: set.meta.creator, diffs: set.maps.length, oszUrl, coverUrl, size: blob.size, publishedAt: Date.now() };
      if (existing) { await this.col().update(existing.id, data); for (const u of [existing.oszUrl, existing.coverUrl]) await C().removeFile(u); }
      else await this.col().create(data);
      await this.refresh(); return data;
    },
    async unpublish(recordId) { if (!C().isOwner) throw new Error('reserved for admins'); const r = this.list().find(x => x.id === recordId); await this.col().remove(recordId); if (r && C().isMine(r)) for (const u of [r.oszUrl, r.coverUrl]) await C().removeFile(u); await this.refresh(); },
    setKey(set) { return `${set.meta.artist}|${set.meta.title}`.toLowerCase(); },
    status() {
      if (!this.available) return { mode: 'local', label: 'Offline: your maps stay in this browser' };
      if (C().isOwner) return { mode: 'owner', label: 'Admin: you can publish for everyone' };
      if (!C().signedIn) return { mode: 'player', label: 'Sign in to share your maps in the Workshop' };
      return { mode: 'player', label: 'Your library is private. Share maps in the Workshop.' };
    }
  };
  W.Online = On;
})(window.WOSU);
