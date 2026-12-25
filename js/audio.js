// 音频系统：WebAudio 合成音效 + 背景音乐（AudioBuffer 播放，精确计时）
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.musicBuffer = null;
    this.musicSrc = null;
    this.musicStartAt = 0;
    this.musicPlaying = false;
    this.userOffset = Number(localStorage.getItem('chips_audio_offset_ms') || 0) / 1000;
    this.movieNodes = null;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    const c = this.ctx;
    this.master = c.createGain();
    this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = 0.85; this.music.connect(this.master);
    this.movieBus = c.createGain(); this.movieBus.gain.value = 0.8; this.movieBus.connect(this.master);
    // 白噪声缓冲
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.02);
  }

  // ---------- 电影环境声（第一阶段） ----------
  startMovie() {
    if (!this.ctx || this.movieNodes) return;
    const c = this.ctx, t = c.currentTime;
    const n = {};
    n.noise = c.createBufferSource(); n.noise.buffer = this.noise; n.noise.loop = true;
    n.lp = c.createBiquadFilter(); n.lp.type = 'lowpass'; n.lp.frequency.value = 300; n.lp.Q.value = 0.7;
    n.roar = c.createGain(); n.roar.gain.value = 0.02;
    n.noise.connect(n.lp).connect(n.roar).connect(this.movieBus);
    // 低频轰鸣
    n.osc = c.createOscillator(); n.osc.type = 'sawtooth'; n.osc.frequency.value = 48;
    n.oscLp = c.createBiquadFilter(); n.oscLp.type = 'lowpass'; n.oscLp.frequency.value = 160;
    n.rumble = c.createGain(); n.rumble.gain.value = 0.01;
    n.osc.connect(n.oscLp).connect(n.rumble).connect(this.movieBus);
    // 安静的配乐垫音
    n.pad = c.createGain(); n.pad.gain.value = 0.035; n.pad.connect(this.movieBus);
    n.padOsc = [196, 246.9, 293.7, 392].map((f, i) => {
      const o = c.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = f;
      o.detune.value = (Math.random() - 0.5) * 8;
      o.connect(n.pad); o.start(t); return o;
    });
    n.noise.start(t); n.osc.start(t);
    this.movieNodes = n;
  }

  setMovieVolume(v) {
    const n = this.movieNodes; if (!n) return;
    const t = this.ctx.currentTime;
    n.roar.gain.setTargetAtTime(0.015 + v * v * 0.55, t, 0.05);
    n.lp.frequency.setTargetAtTime(250 + v * 2600, t, 0.08);
    n.rumble.gain.setTargetAtTime(0.01 + v * 0.22, t, 0.06);
    n.osc.frequency.setTargetAtTime(44 + v * 18, t, 0.2);
    n.pad.gain.setTargetAtTime(0.035 * (1 - v * 0.6), t, 0.2);
  }

  stopMovie(fade = 0.15) {
    const n = this.movieNodes; if (!n) return;
    const t = this.ctx.currentTime;
    for (const g of [n.roar, n.rumble, n.pad]) g.gain.setTargetAtTime(0, t, fade);
    setTimeout(() => {
      try { n.noise.stop(); n.osc.stop(); n.padOsc.forEach(o => o.stop()); } catch (e) { /* ignore */ }
    }, fade * 6000);
    this.movieNodes = null;
  }

  // ---------- 音效 ----------
  _noiseBurst({ dur = 0.05, freq = 3000, q = 1.2, gain = 0.3, type = 'bandpass', when = 0, attack = 0.002, sweepTo = null }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t, Math.random() * 1.5, dur + 0.05);
  }

  _tone({ f0 = 200, f1 = 60, dur = 0.15, gain = 0.4, type = 'sine', when = 0 }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t); o.stop(t + dur + 0.02);
  }

  // 塑料袋沙沙声，intensity 0..1
  crinkle(intensity) {
    const k = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < k; i++) {
      this._noiseBurst({
        dur: 0.015 + Math.random() * 0.05,
        freq: 1800 + Math.random() * 6000,
        q: 0.8 + Math.random() * 2,
        gain: 0.05 + intensity * 0.45 * (0.5 + Math.random() * 0.5),
        when: Math.random() * 0.03,
      });
    }
  }

  bagPop() {
    this._noiseBurst({ dur: 0.25, freq: 900, q: 0.6, gain: 0.7, type: 'lowpass' });
    this._tone({ f0: 160, f1: 50, dur: 0.18, gain: 0.5 });
    for (let i = 0; i < 6; i++) this._noiseBurst({ dur: 0.03, freq: 3000 + Math.random() * 4000, q: 2, gain: 0.2, when: 0.05 + i * 0.04 });
  }

  alarm() {
    for (let i = 0; i < 3; i++) {
      this._tone({ f0: 880, f1: 860, dur: 0.16, gain: 0.18, type: 'square', when: i * 0.32 });
      this._tone({ f0: 660, f1: 650, dur: 0.16, gain: 0.18, type: 'square', when: i * 0.32 + 0.16 });
    }
  }

  tsk() { // 啧
    this._noiseBurst({ dur: 0.06, freq: 4500, q: 3, gain: 0.25 });
  }

  swing(strength = 1) {
    this._noiseBurst({ dur: 0.22, freq: 500, q: 1.5, gain: 0.25 * strength, sweepTo: 2600, attack: 0.03 });
  }

  setUserOffsetMs(ms) {
    this.userOffset = ms / 1000;
    try { localStorage.setItem('chips_audio_offset_ms', String(ms)); } catch (e) { /* ignore */ }
  }

  hit(heavy = false, grade = 'GREAT', gold = false) {
    this._tone({ f0: heavy ? 190 : 150, f1: 42, dur: heavy ? 0.34 : 0.15, gain: heavy ? 0.85 : 0.5 });
    this._noiseBurst({ dur: heavy ? 0.28 : 0.065, freq: heavy ? 1400 : 2800, q: 0.9, gain: heavy ? 0.55 : 0.32, type: 'bandpass' });
    // 踩中节拍时的清脆打击乐叠音（贴合 80s 电子鼓拍点）
    if (grade === 'PERFECT') {
      this._noiseBurst({ dur: 0.035, freq: 5200, q: 1.6, gain: 0.22, type: 'highpass' });
      this._tone({ f0: gold ? 1046.5 : 880, f1: gold ? 1568 : 1175, dur: 0.08, gain: gold ? 0.2 : 0.11, type: 'triangle' });
    } else if (grade === 'GREAT') {
      this._tone({ f0: 660, f1: 880, dur: 0.06, gain: 0.08, type: 'triangle' });
    }
    if (heavy) this._noiseBurst({ dur: 0.55, freq: 320, q: 0.5, gain: 0.48, type: 'lowpass', when: 0.02 });
  }

  bump() { this._tone({ f0: 110, f1: 55, dur: 0.08, gain: 0.25 }); }

  miss() { this._tone({ f0: 220, f1: 110, dur: 0.18, gain: 0.15, type: 'triangle' }); }

  banner() {
    this._tone({ f0: 523, f1: 523, dur: 0.12, gain: 0.12, type: 'square' });
    this._tone({ f0: 784, f1: 784, dur: 0.2, gain: 0.12, type: 'square', when: 0.1 });
  }

  // ---------- 背景音乐 ----------
  async loadMusic(url, onProgress) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('音乐加载失败 ' + res.status);
    const total = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    const chunks = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      if (onProgress && total) onProgress(got / total);
    }
    const buf = new Uint8Array(got);
    let o = 0; for (const ch of chunks) { buf.set(ch, o); o += ch.length; }
    this.musicBuffer = await this.ctx.decodeAudioData(buf.buffer);
    return this.musicBuffer;
  }

  playMusic(offset = 0) {
    this.stopMusic();
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.musicBuffer;
    s.connect(this.music);
    const t = c.currentTime + 0.12;
    s.start(t, offset);
    this.musicSrc = s;
    this.musicStartAt = t - offset;
    this.musicPlaying = true;
    s.onended = () => { if (this.musicSrc === s) this.musicPlaying = false; };
  }

  stopMusic() {
    if (this.musicSrc) { try { this.musicSrc.stop(); } catch (e) { /* ignore */ } }
    this.musicSrc = null;
    this.musicPlaying = false;
  }

  latency() {
    const c = this.ctx;
    return (c.outputLatency || 0) + (c.baseLatency || 0);
  }

  // 当前听到的歌曲时间（秒），计入输出延迟与用户校准偏移
  musicTime() {
    if (!this.ctx) return 0;
    return this.ctx.currentTime - this.musicStartAt - this.latency() + this.userOffset;
  }
}
