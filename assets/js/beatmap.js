// WOSU! - beatmap processing: timing, slider paths, stacking, difficulty & star rating
(function (W) {
  const U = W.U, G = U.geom; const B = {};
  B.circleRadius = (cs) => 54.4 - 4.48 * cs;
  B.preempt = (ar) => ar < 5 ? 1200 + 600 * (5 - ar) / 5 : 1200 - 750 * (ar - 5) / 5;
  B.fadeIn = (ar) => ar < 5 ? 800 + 400 * (5 - ar) / 5 : 800 - 500 * (ar - 5) / 5;
  B.hitWindows = (od) => ({ w300: 80 - 6 * od, w100: 140 - 8 * od, w50: 200 - 10 * od, miss: 400 });
  B.arFromPreempt = (p) => p > 1200 ? 5 - (p - 1200) / 600 * 5 : 5 + (1200 - p) / 750 * 5;
  B.odFromW300 = (w) => (80 - w) / 6;
  B.spinsPerSecond = (od) => od < 5 ? 3 + 0.4 * od : 5 + 0.5 * (od - 5);

  B.MODS = {
    EZ: { name: 'Easy', mult: 0.5, excl: ['HR'] }, NF: { name: 'No Fail', mult: 0.5, excl: ['SD', 'PF'] }, HT: { name: 'Half Time', mult: 0.3, excl: ['DT', 'NC'] },
    HR: { name: 'Hard Rock', mult: 1.06, excl: ['EZ'] }, SD: { name: 'Sudden Death', mult: 1.0, excl: ['NF', 'PF'] }, PF: { name: 'Perfect', mult: 1.0, excl: ['NF', 'SD'] },
    DT: { name: 'Double Time', mult: 1.12, excl: ['HT', 'NC'] }, NC: { name: 'Nightcore', mult: 1.12, excl: ['HT', 'DT'] }, HD: { name: 'Hidden', mult: 1.06, excl: [] }, FL: { name: 'Flashlight', mult: 1.12, excl: [] },
    AT: { name: 'Autoplay', mult: 1.0, excl: ['RX'] }, RX: { name: 'Relax', mult: 0, excl: ['AT'] }
  };
  B.modMultiplier = (mods) => mods.reduce((m, k) => m * (B.MODS[k] ? B.MODS[k].mult : 1), 1);
  B.modRate = (mods) => mods.includes('DT') || mods.includes('NC') ? 1.5 : mods.includes('HT') ? 0.75 : 1;
  B.applyMods = (diff, mods) => {
    const d = Object.assign({}, diff);
    if (mods.includes('HR')) { d.CircleSize = Math.min(10, d.CircleSize * 1.3); d.ApproachRate = Math.min(10, d.ApproachRate * 1.4); d.OverallDifficulty = Math.min(10, d.OverallDifficulty * 1.4); d.HPDrainRate = Math.min(10, d.HPDrainRate * 1.4); }
    if (mods.includes('EZ')) { d.CircleSize /= 2; d.ApproachRate /= 2; d.OverallDifficulty /= 2; d.HPDrainRate /= 2; }
    return d;
  };
  // Effective AR/OD after rate change (for display)
  B.effectiveDiff = (diff, mods) => {
    const d = B.applyMods(diff, mods); const rate = B.modRate(mods);
    const ar = B.arFromPreempt(B.preempt(d.ApproachRate) / rate); const od = B.odFromW300(B.hitWindows(d.OverallDifficulty).w300 / rate);
    return Object.assign(d, { ApproachRate: ar, OverallDifficulty: od });
  };

  // ---- timing helpers ----
  B.timingAt = (bm, time) => {
    let tp = null, inh = null;
    for (const t of bm.timingPoints) {
      if (t.time > time + 1e-6) { if (tp || inh) break; else continue; }
      if (t.uninherited) { tp = t; inh = null; } else inh = t;
    }
    if (!tp) tp = bm.timingPoints.find(t => t.uninherited) || { time: 0, beatLength: 500, meter: 4, sampleSet: 0, sampleIndex: 0, volume: 100, effects: 0 };
    const svMult = inh ? U.clamp(-100 / inh.beatLength, 0.1, 10) : 1;
    const eff = inh || tp;
    return { beatLength: tp.beatLength, bpm: 60000 / tp.beatLength, meter: tp.meter, svMult, sampleSet: eff.sampleSet, sampleIndex: eff.sampleIndex, volume: eff.volume, kiai: !!(eff.effects & 1), uninherited: tp, inherited: inh };
  };
  B.bpmRange = (bm) => {
    const u = bm.timingPoints.filter(t => t.uninherited); if (!u.length) return { min: 0, max: 0, common: 0 };
    const bpms = u.map(t => Math.round(60000 / t.beatLength * 10) / 10);
    const end = bm.hitObjects.length ? B.endTime(bm.hitObjects[bm.hitObjects.length - 1]) : 0; const dur = {};
    u.forEach((t, i) => { const next = i + 1 < u.length ? u[i + 1].time : Math.max(end, t.time + 1); const k = bpms[i]; dur[k] = (dur[k] || 0) + (next - t.time); });
    let common = bpms[0], best = -1; for (const k in dur) if (dur[k] > best) { best = dur[k]; common = +k; }
    return { min: Math.min(...bpms), max: Math.max(...bpms), common };
  };
  B.endTime = (o) => o.objType === 'circle' ? o.time : (o.endTime ?? o.time);

  // ---- process: compute slider durations, paths, combos, stacking ----
  B.process = (bm, mods = []) => {
    const diff = B.applyMods(bm.difficulty, mods);
    const radius = B.circleRadius(diff.CircleSize);
    const flipY = mods.includes('HR');
    let combo = 0, colourIndex = -1, comboIndex = -1;
    const colours = bm.colours.length ? bm.colours : [[255, 192, 0], [0, 202, 0], [18, 124, 255], [242, 24, 57]];
    bm.hitObjects.sort((a, b) => a.time - b.time);
    bm.hitObjects.forEach((o, i) => {
      o.index = i; o._rt = {};
      const t = B.timingAt(bm, o.time);
      o.timing = t;
      o.rx = o.x; o.ry = flipY ? 384 - o.y : o.y;
      if (o.objType === 'slider') {
        const pts = flipY ? o.points.map(p => ({ x: p.x, y: 384 - p.y })) : o.points;
        o.path = G.buildPath(o.curveType, pts, o.length);
        const vel = bm.difficulty.SliderMultiplier * 100 * t.svMult / t.beatLength; // px per ms
        o.velocity = vel;
        o.spanDuration = o.length / vel; o.duration = o.spanDuration * o.repeats; o.endTime = o.time + o.duration;
        const tickDist = bm.difficulty.SliderMultiplier * 100 * t.svMult / (bm.difficulty.SliderTickRate || 1);
        const spanTicks = []; for (let d = tickDist; d < o.length - 0.01; d += tickDist) spanTicks.push(d);
        o.spanTicks = spanTicks;
        const endPos = G.pathAt(o.path, o.length); o.endX = endPos.x; o.endY = endPos.y;
        const fin = o.repeats % 2 === 1 ? endPos : o.path.points[0]; o.finalX = fin.x; o.finalY = fin.y;
        o.nested = [];
        for (let r = 0; r < o.repeats; r++) {
          const fwd = r % 2 === 0; const start = o.time + r * o.spanDuration;
          if (r === 0) o.nested.push({ type: 'head', time: start, x: o.path.points[0].x, y: o.path.points[0].y, span: 0 });
          else { const p = fwd ? o.path.points[0] : endPos; o.nested.push({ type: 'repeat', time: start, x: p.x, y: p.y, span: r }); }
          for (const d of spanTicks) { const dd = fwd ? d : o.length - d; const p = G.pathAt(o.path, dd); o.nested.push({ type: 'tick', time: start + d / vel, x: p.x, y: p.y, span: r }); }
        }
        const lastTickTime = Math.max(o.time + o.duration / 2, o.endTime - 36);
        o.nested.push({ type: 'end', time: lastTickTime, x: fin.x, y: fin.y, span: o.repeats - 1 });
        o.nested.sort((a, b) => a.time - b.time);
      } else if (o.objType === 'spinner') { o.duration = o.endTime - o.time; o.rx = 256; o.ry = 192; }
      else { o.endTime = o.time; o.duration = 0; }
      // combo
      if (i === 0 || o.newCombo || o.objType === 'spinner' || (i > 0 && bm.hitObjects[i - 1].objType === 'spinner')) {
        if (!(o.objType === 'spinner' && !o.newCombo && i > 0)) { combo = 0; colourIndex = (colourIndex + 1 + (i === 0 ? 0 : o.comboSkip)) % colours.length; comboIndex++; }
      }
      combo++; o.comboNumber = combo; o.colour = colours[colourIndex < 0 ? 0 : colourIndex]; o.comboIndex = comboIndex; o.stackHeight = 0;
    });
    B.applyStacking(bm, diff, radius);
    const stackOffset = radius / 10;
    for (const o of bm.hitObjects) { const off = o.stackHeight * stackOffset; o.sx = o.rx - off; o.sy = o.ry - off; o.stackOffset = off; }
    bm.processed = { mods, diff, radius, preempt: B.preempt(diff.ApproachRate), fadeIn: B.fadeIn(diff.ApproachRate), windows: B.hitWindows(diff.OverallDifficulty), colours };
    return bm;
  };
  B.applyStacking = (bm, diff, radius) => {
    const objs = bm.hitObjects; const stackLeniency = bm.general.StackLeniency ?? 0.7; const preempt = B.preempt(diff.ApproachRate);
    const stackThreshold = preempt * stackLeniency; const STACK_DIST = 3;
    for (const o of objs) o.stackHeight = 0;
    const pos = (o, end) => end && o.objType === 'slider' ? { x: o.finalX, y: o.finalY } : { x: o.rx, y: o.ry };
    const n = objs.length;
    for (let i = n - 1; i > 0; i--) {
      let nIdx = i; let objectI = objs[nIdx];
      if (objectI.stackHeight !== 0 || objectI.objType === 'spinner') continue;
      if (objectI.objType === 'circle') {
        while (--nIdx >= 0) {
          const objectN = objs[nIdx]; if (objectN.objType === 'spinner') continue;
          if (objectI.time - B.endTime(objectN) > stackThreshold) break;
          const endN = pos(objectN, true), startN = pos(objectN, false), startI = pos(objectI, false);
          if (objectN.objType === 'slider' && U.dist(endN.x, endN.y, startI.x, startI.y) < STACK_DIST) {
            const offset = objectI.stackHeight - objectN.stackHeight + 1;
            for (let j = nIdx + 1; j <= i; j++) { const pj = pos(objs[j], false); if (U.dist(endN.x, endN.y, pj.x, pj.y) < STACK_DIST) objs[j].stackHeight -= offset; }
            break;
          }
          if (U.dist(startN.x, startN.y, startI.x, startI.y) < STACK_DIST) { objectN.stackHeight = objectI.stackHeight + 1; objectI = objectN; }
        }
      } else if (objectI.objType === 'slider') {
        while (--nIdx >= 0) {
          const objectN = objs[nIdx]; if (objectN.objType === 'spinner') continue;
          if (objectI.time - objectN.time > stackThreshold) break;
          const endN = pos(objectN, true), startI = pos(objectI, false);
          if (U.dist(endN.x, endN.y, startI.x, startI.y) < STACK_DIST) { objectN.stackHeight = objectI.stackHeight + 1; objectI = objectN; }
        }
      }
    }
  };

  // ---- max combo & counts ----
  B.stats = (bm) => {
    let circles = 0, sliders = 0, spinners = 0, maxCombo = 0;
    for (const o of bm.hitObjects) { if (o.objType === 'circle') { circles++; maxCombo++; } else if (o.objType === 'slider') { sliders++; maxCombo += o.nested ? o.nested.length : 1; } else if (o.objType === 'spinner') { spinners++; maxCombo++; } }
    const first = bm.hitObjects[0], last = bm.hitObjects[bm.hitObjects.length - 1];
    const length = last ? B.endTime(last) : 0; const drain = last ? B.endTime(last) - first.time - bm.events.breaks.reduce((a, b) => a + (b.end - b.start), 0) : 0;
    return { circles, sliders, spinners, maxCombo, length, drain, objects: bm.hitObjects.length };
  };

  // ---- Star rating (simplified strain model inspired by the osu! difficulty calculator; estimate only) ----
  B.starRating = (bm, mods = []) => {
    const objs = bm.hitObjects.filter(o => o.objType !== 'spinner'); if (objs.length < 2) return { total: 0, aim: 0, speed: 0 };
    const diff = B.applyMods(bm.difficulty, mods); const rate = B.modRate(mods);
    const radius = B.circleRadius(diff.CircleSize); let scaling = 52 / radius; if (radius < 30) scaling *= 1 + Math.min(30 - radius, 5) / 50;
    const aimStrains = [], speedStrains = []; let aim = 0, speed = 0; const SECTION = 400; let sectionEnd = Math.ceil(objs[0].time / rate / SECTION) * SECTION; let aimPeak = 0, speedPeak = 0;
    const posOf = (o) => ({ x: o.sx ?? o.x, y: o.sy ?? o.y });
    for (let i = 1; i < objs.length; i++) {
      const prev = objs[i - 1], cur = objs[i]; const t = cur.time / rate, pt = prev.time / rate;
      const dt = Math.max(25, t - pt);
      const pp = prev.objType === 'slider' ? { x: prev.finalX ?? prev.x, y: prev.finalY ?? prev.y } : posOf(prev); const cp = posOf(cur);
      let d = U.dist(pp.x, pp.y, cp.x, cp.y) * scaling;
      if (prev.objType === 'slider') d += Math.min((prev.length || 0) * scaling * 0.5, 150);
      const aimValue = Math.pow(d, 0.99) / dt * 26.25;
      const speedValue = (1 + Math.min(d, 130) / 125) / dt * 1400 * (dt < 75 ? 0.75 + 0.25 * dt / 75 : 1);
      while (t > sectionEnd) { aimStrains.push(aimPeak); speedStrains.push(speedPeak); aimPeak = aim * Math.pow(0.15, (sectionEnd - pt) / 1000); speedPeak = speed * Math.pow(0.3, (sectionEnd - pt) / 1000); sectionEnd += SECTION; }
      aim = aim * Math.pow(0.15, dt / 1000) + aimValue; speed = speed * Math.pow(0.3, dt / 1000) + speedValue;
      aimPeak = Math.max(aimPeak, aim); speedPeak = Math.max(speedPeak, speed);
    }
    aimStrains.push(aimPeak); speedStrains.push(speedPeak);
    const weighted = (arr) => { arr.sort((a, b) => b - a); let total = 0, w = 1; for (const v of arr) { total += v * w; w *= 0.9; } return total; };
    const aimStars = Math.sqrt(weighted(aimStrains)) * 0.0675, speedStars = Math.sqrt(weighted(speedStrains)) * 0.0675;
    const total = aimStars + speedStars + Math.abs(aimStars - speedStars) / 2;
    return { total: Math.round(total * 100) / 100, aim: aimStars, speed: speedStars };
  };
  B.starColour = (stars) => {
    const stops = [[0.1, '#4290FB'], [1.25, '#4FC0FF'], [2, '#4FFFD5'], [2.5, '#7CFF4F'], [3.3, '#F6F05C'], [4.2, '#FF8068'], [4.9, '#FF4E6F'], [5.8, '#C645B8'], [6.7, '#6563DE'], [7.7, '#18158E'], [9, '#000000']];
    if (stars < stops[0][0]) return '#AAAAAA'; if (stars >= 9) return '#000000';
    for (let i = 0; i < stops.length - 1; i++) { if (stars >= stops[i][0] && stars < stops[i + 1][0]) { const t = (stars - stops[i][0]) / (stops[i + 1][0] - stops[i][0]); const a = U.hexToRgb(stops[i][1]), b = U.hexToRgb(stops[i + 1][1]); return U.rgbToHex([U.lerp(a[0], b[0], t), U.lerp(a[1], b[1], t), U.lerp(a[2], b[2], t)]); } }
    return '#000000';
  };
  B.difficultyName = (stars) => stars < 2 ? 'Easy' : stars < 2.7 ? 'Normal' : stars < 4 ? 'Hard' : stars < 5.3 ? 'Insane' : stars < 6.5 ? 'Expert' : 'Expert+';
  // ---- score helpers ----
  B.difficultyMultiplier = (bm, stats) => { const d = bm.difficulty; const drainSec = Math.max(1, stats.drain / 1000); return Math.round((d.HPDrainRate + d.CircleSize + d.OverallDifficulty + U.clamp(stats.objects / drainSec * 8, 0, 16)) / 38 * 5); };
  B.grade = (c, mods) => {
    const total = c.n300 + c.n100 + c.n50 + c.miss; if (!total) return 'D';
    const r300 = c.n300 / total, r50 = c.n50 / total; const silver = mods.includes('HD') || mods.includes('FL');
    if (c.n300 === total) return silver ? 'XH' : 'X';
    if (r300 > 0.9 && r50 <= 0.01 && c.miss === 0) return silver ? 'SH' : 'S';
    if ((r300 > 0.8 && c.miss === 0) || r300 > 0.9) return 'A';
    if ((r300 > 0.7 && c.miss === 0) || r300 > 0.8) return 'B';
    if (r300 > 0.6) return 'C'; return 'D';
  };
  B.accuracy = (c) => { const total = c.n300 + c.n100 + c.n50 + c.miss; return total ? (300 * c.n300 + 100 * c.n100 + 50 * c.n50) / (300 * total) : 1; };
  B.estimatePP = (stars, acc, combo, maxCombo, misses, objects, mods, od) => {
    if (!stars || !stars.total) return 0;
    const aimS = Math.max(stars.aim, 0.01), spdS = Math.max(stars.speed, 0.01);
    const lenBonus = 0.95 + 0.4 * Math.min(1, objects / 2000) + (objects > 2000 ? Math.log10(objects / 2000) * 0.5 : 0);
    const comboScale = maxCombo > 0 ? Math.min(Math.pow(combo, 0.8) / Math.pow(maxCombo, 0.8), 1) : 1;
    const missPen = misses > 0 ? 0.97 * Math.pow(1 - Math.pow(misses / Math.max(1, objects), 0.775), misses) : 1;
    let aim = Math.pow(5 * Math.max(1, aimS / 0.0675) - 4, 3) / 100000 * lenBonus * comboScale * missPen * (0.5 + acc / 2) * (0.98 + od * od / 2500);
    let spd = Math.pow(5 * Math.max(1, spdS / 0.0675) - 4, 3) / 100000 * lenBonus * comboScale * missPen * (0.95 + od * od / 750) * Math.pow(acc, (14.5 - Math.max(od, 8)) / 2);
    let accPP = Math.pow(1.52163, od) * Math.pow(acc, 24) * 2.83 * Math.min(1.15, Math.pow(objects / 1000, 0.3));
    if (mods.includes('HD')) { aim *= 1.12; spd *= 1.12; accPP *= 1.08; }
    if (mods.includes('FL')) accPP *= 1.02;
    const total = Math.pow(Math.pow(aim, 1.1) + Math.pow(spd, 1.1) + Math.pow(accPP, 1.1), 1 / 1.1) * 1.12 * (mods.includes('NF') ? 0.9 : 1);
    return Math.round(total);
  };
  W.Beatmap = B;
})(window.WOSU);
