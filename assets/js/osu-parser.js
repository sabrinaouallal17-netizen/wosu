// WOSU! - .osu file parser & serializer (osu file format v14)
(function (W) {
  const P = {};
  const num = (v, d = 0) => { const n = parseFloat(v); return isNaN(n) ? d : n; };
  P.defaultBeatmap = () => ({
    format: 14,
    general: { AudioFilename: '', AudioLeadIn: 0, PreviewTime: -1, Countdown: 0, SampleSet: 'Normal', StackLeniency: 0.7, Mode: 0, LetterboxInBreaks: 0, WidescreenStoryboard: 1, EpilepsyWarning: 0 },
    editor: { Bookmarks: [], DistanceSpacing: 1.0, BeatDivisor: 4, GridSize: 16, TimelineZoom: 1.5 },
    metadata: { Title: '', TitleUnicode: '', Artist: '', ArtistUnicode: '', Creator: '', Version: '', Source: '', Tags: '', BeatmapID: 0, BeatmapSetID: -1 },
    difficulty: { HPDrainRate: 5, CircleSize: 4, OverallDifficulty: 7, ApproachRate: 8, SliderMultiplier: 1.4, SliderTickRate: 1 },
    events: { background: null, video: null, breaks: [], storyboard: [] },
    timingPoints: [],
    colours: [],
    colourExtras: {},
    hitObjects: []
  });
  P.parse = (text, fileName = '') => {
    const bm = P.defaultBeatmap(); bm.fileName = fileName;
    const lines = text.split(/\r?\n/); let section = '';
    const fm = /osu file format v(\d+)/.exec(lines[0] || ''); if (fm) bm.format = parseInt(fm[1]);
    for (let raw of lines) {
      const line = raw.replace(/\s+$/, '');
      if (!line || line.startsWith('//')) { if (section === 'Events' && line.startsWith('//')) continue; else if (!line) continue; }
      const sm = /^\[(\w+)\]$/.exec(line); if (sm) { section = sm[1]; continue; }
      switch (section) {
        case 'General': case 'Editor': case 'Metadata': case 'Difficulty': {
          const idx = line.indexOf(':'); if (idx < 0) break;
          const key = line.slice(0, idx).trim(), val = line.slice(idx + 1).trim();
          const target = bm[section.toLowerCase()];
          if (section === 'Editor' && key === 'Bookmarks') target.Bookmarks = val ? val.split(',').map(v => parseInt(v)).filter(v => !isNaN(v)) : [];
          else if (section === 'Difficulty' || (section === 'Editor') || (section === 'General' && !['AudioFilename', 'SampleSet', 'OverlayPosition', 'SkinPreference'].includes(key))) target[key] = num(val, target[key]);
          else if (section === 'Metadata' && (key === 'BeatmapID' || key === 'BeatmapSetID')) target[key] = parseInt(val) || 0;
          else target[key] = val;
          break;
        }
        case 'Events': {
          if (line.startsWith(' ') || line.startsWith('_')) { bm.events.storyboard.push(line); break; }
          const parts = P.splitCsv(line);
          const t = parts[0];
          if (t === '0' || t === 'Background') bm.events.background = parts[2].replace(/^"|"$/g, '');
          else if (t === '1' || t === 'Video') bm.events.video = { offset: num(parts[1]), file: parts[2].replace(/^"|"$/g, '') };
          else if (t === '2' || t === 'Break') bm.events.breaks.push({ start: num(parts[1]), end: num(parts[2]) });
          else bm.events.storyboard.push(line);
          break;
        }
        case 'TimingPoints': {
          const p = line.split(','); if (p.length < 2) break;
          bm.timingPoints.push({ time: num(p[0]), beatLength: num(p[1], 500), meter: parseInt(p[2]) || 4, sampleSet: parseInt(p[3]) || 0, sampleIndex: parseInt(p[4]) || 0, volume: p[5] !== undefined ? parseInt(p[5]) : 100, uninherited: p[6] !== undefined ? p[6].trim() === '1' : num(p[1]) > 0, effects: parseInt(p[7]) || 0 });
          break;
        }
        case 'Colours': {
          const idx = line.indexOf(':'); if (idx < 0) break;
          const key = line.slice(0, idx).trim(), val = line.slice(idx + 1).trim().split(',').map(v => parseInt(v));
          if (/^Combo\d+$/.test(key)) bm.colours.push(val.slice(0, 3)); else bm.colourExtras[key] = val.slice(0, 3);
          break;
        }
        case 'HitObjects': {
          const o = P.parseHitObject(line); if (o) bm.hitObjects.push(o); break;
        }
      }
    }
    bm.timingPoints.sort((a, b) => a.time - b.time || (b.uninherited ? 1 : 0) - (a.uninherited ? 1 : 0));
    bm.hitObjects.sort((a, b) => a.time - b.time);
    if (!bm.colours.length) bm.colours = [[255, 192, 0], [0, 202, 0], [18, 124, 255], [242, 24, 57]];
    return bm;
  };
  P.splitCsv = (line) => { const out = []; let cur = '', q = false; for (const ch of line) { if (ch === '"') q = !q; if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  P.parseHitObject = (line) => {
    const p = line.split(','); if (p.length < 5) return null;
    const type = parseInt(p[3]);
    const o = { x: num(p[0]), y: num(p[1]), time: num(p[2]), type, newCombo: !!(type & 4), comboSkip: (type >> 4) & 7, hitSound: parseInt(p[4]) || 0, extras: { sampleSet: 0, additionSet: 0, customIndex: 0, volume: 0, filename: '' } };
    let extrasStr = null;
    if (type & 1) { o.objType = 'circle'; extrasStr = p[5]; }
    else if (type & 2) {
      o.objType = 'slider'; const cp = (p[5] || 'L').split('|'); o.curveType = cp[0];
      o.points = [{ x: o.x, y: o.y }].concat(cp.slice(1).map(s => { const [x, y] = s.split(':'); return { x: num(x), y: num(y) }; }));
      o.repeats = Math.max(1, parseInt(p[6]) || 1); o.length = num(p[7]);
      o.edgeSounds = p[8] ? p[8].split('|').map(v => parseInt(v) || 0) : []; o.edgeSets = p[9] ? p[9].split('|').map(s => s.split(':').map(v => parseInt(v) || 0)) : [];
      extrasStr = p[10];
    } else if (type & 8) { o.objType = 'spinner'; o.endTime = num(p[5]); extrasStr = p[6]; }
    else if (type & 128) { o.objType = 'hold'; const q = (p[5] || '').split(':'); o.endTime = num(q[0]); extrasStr = q.slice(1).join(':'); }
    else return null;
    if (extrasStr) { const e = extrasStr.split(':'); o.extras = { sampleSet: parseInt(e[0]) || 0, additionSet: parseInt(e[1]) || 0, customIndex: parseInt(e[2]) || 0, volume: parseInt(e[3]) || 0, filename: e[4] || '' }; }
    return o;
  };
  const f = (v) => { if (typeof v === 'number') { return Number.isInteger(v) ? String(v) : String(+v.toFixed(12)); } return String(v); };
  P.serializeHitObject = (o) => {
    let type = (o.objType === 'circle' ? 1 : o.objType === 'slider' ? 2 : o.objType === 'spinner' ? 8 : 128) | (o.newCombo ? 4 : 0) | ((o.comboSkip & 7) << 4);
    const ex = o.extras || {}; const extras = `${ex.sampleSet | 0}:${ex.additionSet | 0}:${ex.customIndex | 0}:${ex.volume | 0}:${ex.filename || ''}`;
    const base = `${Math.round(o.x)},${Math.round(o.y)},${Math.round(o.time)},${type},${o.hitSound | 0}`;
    if (o.objType === 'circle') return `${base},${extras}`;
    if (o.objType === 'slider') {
      const pts = o.points.slice(1).map(p => `${Math.round(p.x)}:${Math.round(p.y)}`).join('|');
      const es = (o.edgeSounds && o.edgeSounds.length) ? o.edgeSounds.join('|') : Array(o.repeats + 1).fill(0).join('|');
      const esets = (o.edgeSets && o.edgeSets.length) ? o.edgeSets.map(s => s.join(':')).join('|') : Array(o.repeats + 1).fill('0:0').join('|');
      return `${base},${o.curveType}|${pts},${o.repeats},${f(o.length)},${es},${esets},${extras}`;
    }
    if (o.objType === 'spinner') return `${base},${Math.round(o.endTime)},${extras}`;
    return `${base},${Math.round(o.endTime)}:${extras}`;
  };
  P.serialize = (bm) => {
    const L = [];
    L.push('osu file format v14', '');
    L.push('[General]');
    const g = bm.general; L.push(`AudioFilename: ${g.AudioFilename}`, `AudioLeadIn: ${g.AudioLeadIn | 0}`, `PreviewTime: ${g.PreviewTime | 0}`, `Countdown: ${g.Countdown | 0}`, `SampleSet: ${g.SampleSet || 'Normal'}`, `StackLeniency: ${g.StackLeniency}`, `Mode: ${g.Mode | 0}`, `LetterboxInBreaks: ${g.LetterboxInBreaks | 0}`);
    if (g.EpilepsyWarning) L.push('EpilepsyWarning: 1'); L.push(`WidescreenStoryboard: ${g.WidescreenStoryboard | 0}`, '');
    L.push('[Editor]'); const e = bm.editor; if (e.Bookmarks && e.Bookmarks.length) L.push(`Bookmarks: ${e.Bookmarks.join(',')}`); L.push(`DistanceSpacing: ${e.DistanceSpacing}`, `BeatDivisor: ${e.BeatDivisor}`, `GridSize: ${e.GridSize}`, `TimelineZoom: ${e.TimelineZoom}`, '');
    L.push('[Metadata]'); const m = bm.metadata; for (const k of ['Title', 'TitleUnicode', 'Artist', 'ArtistUnicode', 'Creator', 'Version', 'Source', 'Tags', 'BeatmapID', 'BeatmapSetID']) L.push(`${k}:${m[k] ?? ''}`); L.push('');
    L.push('[Difficulty]'); const d = bm.difficulty; for (const k of ['HPDrainRate', 'CircleSize', 'OverallDifficulty', 'ApproachRate', 'SliderMultiplier', 'SliderTickRate']) L.push(`${k}:${f(d[k])}`); L.push('');
    L.push('[Events]', '//Background and Video events');
    if (bm.events.background) L.push(`0,0,"${bm.events.background}",0,0`);
    if (bm.events.video) L.push(`Video,${bm.events.video.offset | 0},"${bm.events.video.file}"`);
    L.push('//Break Periods'); for (const b of bm.events.breaks) L.push(`2,${b.start | 0},${b.end | 0}`);
    L.push('//Storyboard Layer 0 (Background)', '//Storyboard Layer 1 (Fail)', '//Storyboard Layer 2 (Pass)', '//Storyboard Layer 3 (Foreground)', '//Storyboard Layer 4 (Overlay)', '//Storyboard Sound Samples', '');
    L.push('[TimingPoints]'); for (const t of bm.timingPoints) L.push(`${f(t.time)},${f(t.beatLength)},${t.meter},${t.sampleSet},${t.sampleIndex},${t.volume},${t.uninherited ? 1 : 0},${t.effects}`); L.push('', '');
    L.push('[Colours]'); bm.colours.forEach((c, i) => L.push(`Combo${i + 1} : ${c.join(',')}`)); for (const k in bm.colourExtras) L.push(`${k} : ${bm.colourExtras[k].join(',')}`); L.push('');
    L.push('[HitObjects]'); for (const o of bm.hitObjects) L.push(P.serializeHitObject(o)); L.push('');
    return L.join('\n');
  };
  P.clone = (bm) => JSON.parse(JSON.stringify(bm, (k, v) => (k === 'path' || k === '_rt') ? undefined : v));
  W.Parser = P;
})(window.WOSU);
