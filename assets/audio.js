// Sistema de áudio sintetizado (Web Audio API — globo, calha, madeira e fanfarra).

export function createBingoAudio() {
  let ctx = null;
  let enabled = true;
  let mode = 'so-giro';
  let lastClackTime = 0;
  let lastSpinUpdate = 0;
  let lastSpinActive = false;
  let lastSpinSpeed = -1;
  let lastSpinBalls = -1;
  let noiseBuffer = null;

  let spinGraphReady = false;
  let spinMasterGain = null;
  let rumbleFilter = null;
  let whirOsc = null;
  let whirGain = null;
  let lfoOsc = null;
  let lfoGain = null;

  function createNoiseBuffer() {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffer = buffer;
  }

  function setupGlobeSpinGraph() {
    if (!ctx || !noiseBuffer || spinGraphReady) return;
    const now = ctx.currentTime;

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'bandpass';
    rumbleFilter.frequency.setValueAtTime(210, now);
    rumbleFilter.Q.setValueAtTime(1.4, now);

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.65, now);

    lfoOsc = ctx.createOscillator();
    lfoOsc.type = 'sine';
    lfoOsc.frequency.setValueAtTime(2.0, now);

    lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(0.28, now);
    lfoOsc.connect(lfoGain);
    lfoGain.connect(rumbleGain.gain);

    whirOsc = ctx.createOscillator();
    whirOsc.type = 'triangle';
    whirOsc.frequency.setValueAtTime(56, now);

    const whirFilter = ctx.createBiquadFilter();
    whirFilter.type = 'lowpass';
    whirFilter.frequency.setValueAtTime(240, now);

    whirGain = ctx.createGain();
    whirGain.gain.setValueAtTime(0.07, now);

    spinMasterGain = ctx.createGain();
    spinMasterGain.gain.setValueAtTime(0.0001, now);

    noiseSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(spinMasterGain);

    whirOsc.connect(whirFilter);
    whirFilter.connect(whirGain);
    whirGain.connect(spinMasterGain);

    spinMasterGain.connect(ctx.destination);

    noiseSrc.start(now);
    whirOsc.start(now);
    lfoOsc.start(now);
    spinGraphReady = true;
  }

  function unlock() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
        createNoiseBuffer();
        setupGlobeSpinGraph();
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function updateGlobeSpin(angularVel, activeBallsCount = 75) {
    if (!spinGraphReady || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const speed = Math.abs(angularVel);

    if (!enabled || speed < 0.45 || activeBallsCount <= 0) {
      if (lastSpinActive) {
        spinMasterGain.gain.setTargetAtTime(0.0001, now, 0.08);
        lastSpinActive = false;
        lastSpinSpeed = 0;
        lastSpinBalls = activeBallsCount;
        lastSpinUpdate = now;
      }
      return;
    }

    if (
      lastSpinActive &&
      now - lastSpinUpdate < 0.06 &&
      Math.abs(speed - lastSpinSpeed) < 0.12 &&
      activeBallsCount === lastSpinBalls
    ) {
      return;
    }

    lastSpinActive = true;
    lastSpinSpeed = speed;
    lastSpinBalls = activeBallsCount;
    lastSpinUpdate = now;

    const speedNorm = Math.min(1, (speed - 0.45) / 5.8);
    const ballFactor = 0.35 + 0.65 * Math.min(1, activeBallsCount / 30);
    const targetGain = speedNorm * 0.14 * ballFactor;

    spinMasterGain.gain.setTargetAtTime(targetGain, now, 0.06);
    rumbleFilter.frequency.setTargetAtTime(170 + speedNorm * 280, now, 0.08);
    whirOsc.frequency.setTargetAtTime(46 + speedNorm * 34, now, 0.08);
    lfoOsc.frequency.setTargetAtTime(Math.max(1.2, (speed / (Math.PI * 2)) * 4), now, 0.08);
  }

  function setEnabled(val) {
    enabled = !!val;
    if (!enabled && spinGraphReady && ctx) {
      lastSpinActive = false;
      spinMasterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
    }
  }

  function setMode(val) {
    mode = val === 'completo' ? 'completo' : 'so-giro';
  }

  function playCrankEngage(isDraw = true) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const clicks = isDraw ? [0, 0.065, 0.13] : [0, 0.075];
    clicks.forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const base = isDraw ? 340 + idx * 95 : 260 + idx * 50;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.045);

      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.06);
    });
  }

  function playBallClack(intensity = 0.5) {
    if (mode !== 'completo' || !enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - lastClackTime < 0.055) return;
    lastClackTime = now;

    const osc = ctx.createOscillator();
    const bodyOsc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'triangle';
    const baseFreq = 300 + Math.random() * 180;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.035);

    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(150 + Math.random() * 60, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(68, now + 0.045);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520 + Math.random() * 260, now);
    filter.Q.setValueAtTime(1.1, now);

    const vol = Math.min(0.16, Math.max(0.02, intensity * 0.12));
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(filter);
    filter.connect(gain);
    bodyOsc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    bodyOsc.start(now);
    osc.stop(now + 0.05);
    bodyOsc.stop(now + 0.05);

    if (noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.playbackRate.value = 0.8 + Math.random() * 0.4;
      const tickFilter = ctx.createBiquadFilter();
      tickFilter.type = 'lowpass';
      tickFilter.frequency.setValueAtTime(1600, now);
      const tickGain = ctx.createGain();
      tickGain.gain.setValueAtTime(vol * 0.5, now);
      tickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      src.connect(tickFilter);
      tickFilter.connect(tickGain);
      tickGain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.03);
    }
  }

  function playHatchClick(isOpening = true) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(isOpening ? 240 : 460, now);
    osc.frequency.exponentialRampToValueAtTime(isOpening ? 560 : 170, now + 0.075);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(980, now);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  function playChuteRoll() {
    if (mode !== 'completo' || !enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.linearRampToValueAtTime(820, now + 0.55);
      filter.Q.setValueAtTime(2.0, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.68);
    }

    const delays = [0.02, 0.15, 0.27, 0.38, 0.48];
    delays.forEach((d, idx) => {
      const t = now + d;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const freq = 270 + idx * 34;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.52, t + 0.065);
      gain.gain.setValueAtTime(0.095, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  function playTrayLand() {
    if (mode !== 'completo' || !enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const bounces = [
      { t: 0.0, f: 165, vol: 0.22 },
      { t: 0.14, f: 150, vol: 0.10 },
      { t: 0.24, f: 140, vol: 0.04 },
    ];
    bounces.forEach((b) => {
      const t = now + b.t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(b.f, t);
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.08);
      gain.gain.setValueAtTime(b.vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.10);
    });
  }

  function playRevealChime() {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.82);
    });
  }

  function playBingoFanfare() {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const seq = [
      { f: 523.25, t: 0.00, d: 0.18 },
      { f: 659.25, t: 0.16, d: 0.18 },
      { f: 783.99, t: 0.32, d: 0.18 },
      { f: 1046.50, t: 0.48, d: 0.75 },
      { f: 783.99, t: 0.48, d: 0.75 },
      { f: 659.25, t: 0.48, d: 0.75 },
    ];
    seq.forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now + n.t);
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(0.09, now + n.t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.05);
    });
  }

  function bindAutoUnlock() {
    const unlockOnce = () => {
      unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce);
  }

  return {
    unlock,
    bindAutoUnlock,
    setEnabled,
    setMode,
    updateGlobeSpin,
    playCrankEngage,
    playBallClack,
    playHatchClick,
    playChuteRoll,
    playTrayLand,
    playRevealChime,
    playBingoFanfare,
  };
}
