// 节拍分析 + 谱面生成（浏览器与 Node 通用，纯函数）
// 输入单声道 PCM，输出 { bpm, beatPeriod, firstBeat, notes:[{t,gold}], sections:[{t,label}] }

function fftMag(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
}

export function analyzeOnsets(samples, sr) {
  const N = 1024;
  const hop = Math.round(sr * 0.01); // 10 ms
  const frames = Math.max(0, Math.floor((samples.length - N) / hop));
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const re = new Float32Array(N), im = new Float32Array(N);
  const bins = N / 2;
  let prev = new Float32Array(bins), cur = new Float32Array(bins);
  const flux = new Float32Array(frames);
  const low = new Float32Array(frames);
  const rms = new Float32Array(frames);
  const lowBin = Math.ceil(150 / (sr / N));
  for (let f = 0; f < frames; f++) {
    const o = f * hop;
    let e = 0;
    for (let i = 0; i < N; i++) {
      const s = samples[o + i];
      re[i] = s * win[i]; im[i] = 0; e += s * s;
    }
    rms[f] = Math.sqrt(e / N);
    fftMag(re, im);
    let fl = 0, lf = 0;
    for (let k = 1; k < bins; k++) {
      const m = Math.log1p(100 * Math.hypot(re[k], im[k]));
      cur[k] = m;
      const d = m - prev[k];
      if (d > 0) { fl += d; if (k <= lowBin) lf += d; }
    }
    flux[f] = fl; low[f] = lf;
    const t = prev; prev = cur; cur = t;
  }
  // 去趋势：减去局部均值
  const norm = (arr) => {
    const out = new Float32Array(arr.length);
    const W = 30;
    let acc = 0;
    const pre = new Float64Array(arr.length + 1);
    for (let i = 0; i < arr.length; i++) pre[i + 1] = pre[i] + arr[i];
    let mx = 1e-9;
    for (let i = 0; i < arr.length; i++) {
      const a = Math.max(0, i - W), b = Math.min(arr.length, i + W + 1);
      acc = (pre[b] - pre[a]) / (b - a);
      out[i] = Math.max(0, arr[i] - acc);
      if (out[i] > mx) mx = out[i];
    }
    for (let i = 0; i < out.length; i++) out[i] /= mx;
    return out;
  };
  return { env: norm(flux), lowEnv: norm(low), rms, fps: sr / hop };
}

function sampleAt(env, x) {
  const i = Math.floor(x);
  if (i < 0 || i + 1 >= env.length) return 0;
  const f = x - i;
  return env[i] * (1 - f) + env[i + 1] * f;
}

function peakNear(env, x, r) {
  let best = 0;
  const a = Math.max(0, Math.floor(x - r)), b = Math.min(env.length - 1, Math.ceil(x + r));
  for (let i = a; i <= b; i++) if (env[i] > best) best = env[i];
  return best;
}

export function buildBeatmap(samples, sr, opts = {}) {
  const { env, lowEnv, rms, fps } = analyzeOnsets(samples, sr);
  const duration = samples.length / sr;

  // 1) 粗略速度：自相关 (90~140 BPM)
  let bestLag = 0, bestVal = -1;
  const minLag = Math.floor(fps * 60 / 140), maxLag = Math.ceil(fps * 60 / 90);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < env.length; i++) s += env[i] * env[i + lag];
    // 轻微偏好 110~118 BPM（本曲约 113）
    const bpm = 60 * fps / lag;
    const w = 1 + 0.15 * Math.exp(-((bpm - 113) ** 2) / 50);
    if (s * w > bestVal) { bestVal = s * w; bestLag = lag; }
  }

  // 2) 精细搜索周期 + 相位：梳状求和
  const T = env.length;
  let best = { score: -1, period: bestLag, phase: 0 };
  for (let p = bestLag - 1.5; p <= bestLag + 1.5; p += 0.01) {
    for (let ph = 0; ph < p; ph += 0.5) {
      let s = 0;
      for (let x = ph; x < T; x += p) s += peakNear(env, x, 1);
      if (s > best.score) best = { score: s, period: p, phase: ph };
    }
  }
  // 相位细调
  for (let ph = best.phase - 1; ph <= best.phase + 1; ph += 0.05) {
    let s = 0;
    for (let x = ph; x < T; x += best.period) s += sampleAt(env, x);
    if (s > best.score2 || best.score2 === undefined) { best.score2 = s; best.phaseFine = ph; }
  }
  const period = best.period / fps;             // 秒
  let phase = (best.phaseFine ?? best.phase) / fps;
  const bpm = 60 / period;

  // 3) 节拍网格
  const beats = [];
  for (let t = phase; t < duration - 0.2; t += period) beats.push(t);

  // 4) 小节起点：选择低频起音最强的偏移
  let downOff = 0, downBest = -1;
  for (let o = 0; o < 4; o++) {
    let s = 0;
    for (let i = o; i < beats.length; i += 4) s += peakNear(lowEnv, beats[i] * fps, 2);
    if (s > downBest) { downBest = s; downOff = o; }
  }

  // 5) 每小节能量 → 段落
  const barE = [];
  for (let i = downOff; i + 4 <= beats.length; i += 4) {
    const a = Math.floor(beats[i] * fps), b = Math.floor(beats[i + 4 > beats.length - 1 ? beats.length - 1 : i + 4] * fps);
    let s = 0, n = 0;
    for (let k = a; k < b; k++) { s += rms[k]; n++; }
    barE.push({ beat: i, t: beats[i], e: n ? s / n : 0 });
  }
  const sorted = barE.map(b => b.e).sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.1)] || 0;
  const hi = sorted[Math.floor(sorted.length * 0.9)] || 1;
  for (const b of barE) b.n = Math.min(1, Math.max(0, (b.e - lo) / (hi - lo + 1e-9)));
  // 3 小节滑动平均，避免段落抖动
  const smooth = barE.map((b, i) => {
    let s = 0, c = 0;
    for (let k = i - 1; k <= i + 1; k++) if (barE[k]) { s += barE[k].n; c++; }
    return s / c;
  });

  let firstLoud = barE.findIndex(b => b.n > 0.35);
  if (firstLoud < 0) firstLoud = 0;
  const labels = barE.map((b, i) => {
    if (i < Math.max(2, firstLoud) && b.t < 20) return '前奏';
    if (b.t > duration - 14) return '尾声';
    if (smooth[i] > 0.7) return '副歌';
    return '主歌';
  });
  // 合并短于 4 小节的段落
  const runs = [];
  labels.forEach((l, i) => {
    if (runs.length && runs[runs.length - 1].label === l) runs[runs.length - 1].len++;
    else runs.push({ label: l, start: i, len: 1 });
  });
  for (let i = 1; i < runs.length; i++) {
    if (runs[i].len < 4 && runs[i].label !== '尾声') { runs[i].label = runs[i - 1].label; }
  }
  const sections = [];
  for (const r of runs) {
    if (!sections.length || sections[sections.length - 1].label !== r.label) sections.push({ t: barE[r.start].t, label: r.label });
  }

  // 6) 谱面
  const notes = [];
  const lead = opts.leadIn ?? 2.0;
  const barOf = (bi) => barE[Math.max(0, Math.min(barE.length - 1, Math.floor((bi - downOff) / 4)))];
  let lastWasEighth = 0;
  for (let i = 0; i < beats.length; i++) {
    const t = beats[i];
    if (t < lead || t > duration - 1.0) continue;
    const bar = barOf(i);
    const n = bar ? bar.n : 0.5;
    const posInBar = ((i - downOff) % 4 + 4) % 4;
    const strength = peakNear(env, t * fps, 2);
    if (strength < 0.04) continue; // 静音
    let place;
    if (n < 0.3) place = posInBar % 2 === 0;
    else place = true;
    if (!place) continue;
    const barIndex = Math.floor((i - downOff) / 4);
    const gold = posInBar === 0 && (n > 0.72 ? barIndex % 2 === 0 : barIndex % 4 === 0);
    notes.push({ t, gold });
    // 副歌里，后半拍有强起音则加八分音符
    if (n > 0.72 && i + 1 < beats.length) {
      const th = t + period / 2;
      const s2 = peakNear(env, th * fps, 1.5);
      if (s2 > 0.33 && lastWasEighth < 1 && posInBar % 2 === 1) {
        notes.push({ t: th, gold: false });
        lastWasEighth++;
      } else lastWasEighth = 0;
    }
  }
  return { bpm, beatPeriod: period, firstBeat: phase, downOff, beats, notes, sections, duration };
}
