// WOSU! - persistence: settings & scores (localStorage), user beatmap sets (IndexedDB)
(function (W) {
  const S = {}; const KEY = 'wosu.';
  S.defaults = { customize: 'dock', shuffle: 'strips', fullscreen: true, lockMouse: true, wsCard: 'player', countdown: true, cursorStyle: 'classic', removedSets: [], username: 'Guest', masterVolume: 0.6, effectVolume: 0.7, musicVolume: 0.8, bgDim: 0.7, showVideo: true, showStoryboard: true, cursorSize: 1, cursorTrail: true, cursorTrailStyle: 'dots', selectLayout: 'scene', transitions: true, cursorColor: '#ff66aa', keyLeft: 'z', keyRight: 'x', mouseButtons: true, hitErrorBar: true, keyOverlay: true, snakingSliders: true, hitLighting: true, musicPreview: true, offset: 0, fpsCounter: false, skipIntro: true, showJudgements: true, editorGridSize: 16, editorBeatDivisor: 4 };
  S.settings = Object.assign({}, S.defaults, JSON.parse(localStorage.getItem(KEY + 'settings') || '{}'));
  S.saveSettings = () => localStorage.setItem(KEY + 'settings', JSON.stringify(S.settings));
  S.getScores = (mapKey) => JSON.parse(localStorage.getItem(KEY + 'scores.' + mapKey) || '[]');
  S.addScore = (mapKey, score) => { const list = S.getScores(mapKey); list.push(score); list.sort((a, b) => b.score - a.score); localStorage.setItem(KEY + 'scores.' + mapKey, JSON.stringify(list.slice(0, 50))); return list.findIndex(s => s.id === score.id) + 1; };
  S.getProfile = () => JSON.parse(localStorage.getItem(KEY + 'profile') || '{"plays":0,"totalScore":0,"pp":0,"level":1,"exp":0,"hits":0,"best":{}}');
  S.saveProfile = (p) => localStorage.setItem(KEY + 'profile', JSON.stringify(p));
  // IndexedDB for user beatmaps: {id, meta:{title,artist,creator,...}, files:{name:Blob}, osu:[names], created}
  let dbp = null;
  S.db = () => { if (dbp) return dbp; dbp = new Promise((res, rej) => { const req = indexedDB.open('wosu', 1); req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains('sets')) db.createObjectStore('sets', { keyPath: 'id' }); }; req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); }); return dbp; };
  S.putSet = async (set) => { const db = await S.db(); return new Promise((res, rej) => { const tx = db.transaction('sets', 'readwrite'); tx.objectStore('sets').put(set); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); };
  S.getSet = async (id) => { const db = await S.db(); return new Promise((res, rej) => { const r = db.transaction('sets').objectStore('sets').get(id); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); };
  S.allSets = async () => { const db = await S.db(); return new Promise((res, rej) => { const r = db.transaction('sets').objectStore('sets').getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error); }); };
  S.deleteSet = async (id) => { const db = await S.db(); return new Promise((res, rej) => { const tx = db.transaction('sets', 'readwrite'); tx.objectStore('sets').delete(id); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); };
  W.Storage = S;
})(window.WOSU);
