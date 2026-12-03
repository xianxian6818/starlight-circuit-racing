// audio.js — 全合成音效：引擎轰鸣、漂移噪声、提示音，无任何外部音频文件。
// 全部用 WebAudio 现场合成，离线可玩，静音按钮随时可关。

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let noiseNode = null;
  let noiseGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      // 漂移噪声：循环白噪声 + 带通
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      noiseNode = ctx.createBufferSource();
      noiseNode.buffer = buffer;
      noiseNode.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1200;
      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noiseNode.connect(band).connect(noiseGain).connect(ctx.destination);
      noiseNode.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, duration, type = 'sine', volume = 0.18) {
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch { /* 静默失败 */ }
  }

  return {
    unlock() { if (ensure() && ctx.state === 'suspended') ctx.resume(); },
    setMuted(m) {
      muted = m;
      if (engineGain) engineGain.gain.value = 0;
      if (noiseGain) noiseGain.gain.value = 0;
    },
    isMuted() { return muted; },
    // 每帧调用：引擎音高跟速度走，漂移时出噪声。
    update(speedRatio, drifting, racing) {
      if (!ctx || muted) return;
      const target = racing ? 0.05 + speedRatio * 0.06 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      if (engineOsc) engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165, ctx.currentTime, 0.08);
      if (noiseGain) noiseGain.gain.setTargetAtTime(drifting ? 0.09 : 0, ctx.currentTime, 0.05);
    },
    countdownBeep(final) { beep(final ? 880 : 440, final ? 0.45 : 0.18, 'square', 0.15); },
    checkpointBeep() { beep(660, 0.12, 'sine', 0.12); },
    lapBeep() { beep(523, 0.15, 'sine', 0.15); setTimeout(() => beep(784, 0.22, 'sine', 0.15), 140); },
    crashBeep() { beep(140, 0.2, 'sawtooth', 0.16); },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.3, 'triangle', 0.18), i * 160));
    },
  };
}
