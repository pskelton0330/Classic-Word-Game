const SOUND_KEY = 'classic-words-sound';
let enabled = true;
let context = null;
let output = null;
const voices = new Set();

try {
  enabled = localStorage.getItem(SOUND_KEY) !== 'off';
} catch {}

const patterns = {
  place: [
    { frequency: 420, endFrequency: 180, duration: .075, volume: .13, type: 'triangle' },
    { frequency: 1800, endFrequency: 950, duration: .025, volume: .035 }
  ],
  recall: [{ frequency: 310, endFrequency: 150, duration: .09, volume: .09, type: 'triangle' }],
  shuffle: [0, .05, .10, .15].map((delay, index) => ({
    frequency: 320 + index * 65, endFrequency: 160, duration: .055,
    volume: .065, type: 'triangle', delay
  })),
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
  oscillator.connect(envelope);
  envelope.connect(output);
  voices.add(oscillator);
  oscillator.onended = () => {
    oscillator.disconnect();
    envelope.disconnect();
    voices.delete(oscillator);
  };
  oscillator.start(start);
  oscillator.stop(start + duration + .01);
}

export async function playSound(name) {
  if (!enabled || document.hidden || !patterns[name]) return;
  const audio = getContext();
  if (!audio) return;
  try {
    if (audio.state !== 'running') await audio.resume();
    if (!enabled || document.hidden || audio.state !== 'running') return;
    const start = audio.currentTime + .005;
    for (const note of patterns[name]) playNote(audio, start + (note.delay || 0), note);
  } catch {
    // Audio failures leave the game controls responsive.
  }
}
