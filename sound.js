const SOUND_KEY = 'classic-words-sound';
let enabled = true;
let context = null;
let output = null;
const voices = new Set();
const buffers = new Map();

try {
  enabled = localStorage.getItem(SOUND_KEY) !== 'off';
} catch {}

const patterns = {
  place: [{ sample: 'wood', volume: .45 }],
  recall: [{ frequency: 310, endFrequency: 150, duration: .09, volume: .09, type: 'triangle' }],
  shuffle: [
    { sample: 'rattle', volume: .45 },
    ...[
      [0, .19, 1.10], [.032, .24, .91], [.057, .16, 1.20],
      [.101, .23, .98], [.137, .18, 1.15], [.154, .13, .87],
      [.201, .21, 1.05], [.247, .16, 1.22], [.283, .12, .96],
      [.329, .08, 1.12]
    ].map(([delay, volume, rate]) => ({ sample: 'wood', delay, volume, rate }))
  ],
  accepted: [523.25, 659.25, 783.99].map((frequency, index) => ({
    frequency, duration: .19, volume: .075, delay: index * .085
  })),
  invalid: [220, 174.61].map((frequency, index) => ({
    frequency, duration: .12, volume: .075, type: 'triangle', delay: index * .09
  })),
  pass: [{ frequency: 349.23, endFrequency: 261.63, duration: .17, volume: .065 }],
  exchange: [392, 523.25].map((frequency, index) => ({
    frequency, duration: .13, volume: .065, delay: index * .09
  })),
  ready: [392, 587.33].map((frequency, index) => ({
    frequency, duration: .12, volume: .06, delay: index * .08
  })),
  finish: [523.25, 659.25, 783.99, 1046.5].map((frequency, index) => ({
    frequency, duration: .32, volume: .075, delay: index * .13
  }))
};

function getContext() {
  if (!enabled) return null;
  try {
    if (!context || context.state === 'closed') {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext({ latencyHint: 'interactive' });
      buffers.clear();
      output = context.createGain();
      output.gain.value = .6;
      output.connect(context.destination);
    }
    return context;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  const audio = getContext();
  try {
    if (audio && audio.state !== 'running') audio.resume().catch(() => {});
  } catch {}
}

export function isSoundEnabled() {
  return enabled;
}

export function toggleSound() {
  enabled = !enabled;
  try {
    localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
  } catch {}
  if (!enabled) {
    for (const voice of voices) {
      try { voice.stop(); } catch {}
    }
  } else {
    playSound('ready');
  }
  return enabled;
}

function startVoice(source, envelope, start, end) {
  source.connect(envelope);
  envelope.connect(output);
  voices.add(source);
  source.onended = () => {
    source.disconnect();
    envelope.disconnect();
    voices.delete(source);
  };
  source.start(start);
  source.stop(end);
}

function createWoodBuffer(audio) {
  const duration = .145;
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  let lowNoise = 0;
  for (let index = 0; index < samples.length; index++) {
    const time = index / audio.sampleRate;
    const noise = Math.random() * 2 - 1;
    lowNoise += .28 * (noise - lowNoise);
    // Inharmonic, quickly damped resonances give the impact a wooden body.
    const body = .5 * Math.sin(2 * Math.PI * 190 * time) * Math.exp(-time / .026)
      + .28 * Math.sin(2 * Math.PI * 405 * time + .4) * Math.exp(-time / .019)
      + .16 * Math.sin(2 * Math.PI * 760 * time + .9) * Math.exp(-time / .012);
    const contact = .35 * (noise - lowNoise) * Math.exp(-time / .0035)
      + .2 * lowNoise * Math.exp(-time / .013);
    const attack = 1 - Math.exp(-time / .00045);
    const fade = Math.min(1, (duration - time) / .012);
    samples[index] = (body + contact) * attack * fade * .68;
  }
  return buffer;
}

function createRattleBuffer(audio) {
  const duration = .37;
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  let lowNoise = 0;
  let bassNoise = 0;
  for (let index = 0; index < samples.length; index++) {
    const time = index / audio.sampleRate;
    lowNoise += .24 * (Math.random() * 2 - 1 - lowNoise);
    bassNoise += .035 * (lowNoise - bassNoise);
    const flutter = .2 + .8 * Math.abs(Math.sin(2 * Math.PI * 29 * time)
      * Math.sin(2 * Math.PI * 43 * time + .8));
    const fade = Math.min(1, time / .01) * Math.pow(Math.max(0, 1 - time / duration), 1.7);
    samples[index] = (lowNoise - bassNoise) * flutter * fade * .65;
  }
  return buffer;
}

function playSample(audio, start, note) {
  let buffer = buffers.get(note.sample);
  if (!buffer) {
    buffer = note.sample === 'wood' ? createWoodBuffer(audio) : createRattleBuffer(audio);
    buffers.set(note.sample, buffer);
  }
  const source = audio.createBufferSource();
  const envelope = audio.createGain();
  const rate = (note.rate || 1) * (.97 + Math.random() * .06);
  source.buffer = buffer;
  source.playbackRate.value = rate;
  envelope.gain.value = note.volume;
  startVoice(source, envelope, start, start + buffer.duration / rate + .01);
}

function playNote(audio, start, note) {
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  const duration = note.duration;
  oscillator.type = note.type || 'sine';
  oscillator.frequency.setValueAtTime(note.frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(note.endFrequency || note.frequency, start + duration);
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(note.volume, start + .004);
  envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
  startVoice(oscillator, envelope, start, start + duration + .01);
}

export async function playSound(name) {
  if (!enabled || document.hidden || !patterns[name]) return;
  const audio = getContext();
  if (!audio) return;
  try {
    if (audio.state !== 'running') await audio.resume();
    if (!enabled || document.hidden || audio.state !== 'running') return;
    const start = audio.currentTime + .005;
    for (const note of patterns[name]) {
      const onset = start + (note.delay || 0);
      if (note.sample) playSample(audio, onset, note);
      else playNote(audio, onset, note);
    }
  } catch {
    // Audio failures leave the game controls responsive.
  }
}
