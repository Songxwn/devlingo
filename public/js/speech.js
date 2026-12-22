// Text-to-speech, speech recognition and tiny synthesized sound effects.
// Everything runs in the browser: no API keys, no audio downloads.
import { clamp } from './utils.js';

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
let cachedVoices = [];
let voicesCallback = null;
let speakTimer = null;

export function isSpeechSupported() {
  return Boolean(synth && typeof SpeechSynthesisUtterance !== 'undefined');
}

function readVoices() {
  try {
    const list = synth.getVoices() || [];
    if (list.length) {
      cachedVoices = list;
      if (typeof voicesCallback === 'function') voicesCallback(getEnglishVoices());
    }
  } catch (err) {
    // Some embedded browsers throw when reading voices before a user gesture.
  }
}

export function initSpeech(onVoicesChanged) {
  if (typeof onVoicesChanged === 'function') voicesCallback = onVoicesChanged;
  if (!synth) return;
  readVoices();
  if (typeof synth.addEventListener === 'function') {
    if (!synth.__devlingoBound) {
      synth.addEventListener('voiceschanged', readVoices);
      synth.__devlingoBound = true;
    }
  } else {
    synth.onvoiceschanged = readVoices;
  }
  [120, 400, 1000, 2200].forEach((ms) => setTimeout(readVoices, ms));
}

export function refreshVoices() {
  if (synth) readVoices();
  return getEnglishVoices();
}

export function getEnglishVoices() {
  const list = cachedVoices.filter((v) => /^en([-_]|$)/i.test(v.lang || ''));
  const score = (v) => {
    let s = 0;
    if (/google/i.test(v.name)) s += 4;
    if (/natural|online/i.test(v.name)) s += 3;
    if (/samantha|aria|jenny|guy|daniel|serena|ryan|libby|sonia|ava|allison|alex/i.test(v.name)) s += 2;
    if (v.default) s += 1;
    return s;
  };
  return list.sort((a, b) => {
    const langCmp = String(a.lang).localeCompare(String(b.lang));
    if (langCmp !== 0) return langCmp;
    return score(b) - score(a) || String(a.name).localeCompare(String(b.name));
  });
}

export function pickVoice(settings = {}) {
  if (!synth) return null;
  if (!cachedVoices.length) readVoices();
  const english = cachedVoices.filter((v) => /^en([-_]|$)/i.test(v.lang || ''));
  if (!english.length) return null;
  if (settings.voiceURI) {
    const exact = english.find((v) => v.voiceURI === settings.voiceURI);
    if (exact) return exact;
  }
  const target = String(settings.accent || 'en-US').toLowerCase();
  const sameAccent = english.filter((v) => String(v.lang || '').toLowerCase().replace('_', '-').startsWith(target));
  const pool = sameAccent.length ? sameAccent : english;
  const preferred = pool.find((v) => /google|natural|online|aria|jenny|guy|samantha|daniel|serena|ryan|libby|sonia|ava/i.test(v.name));
  return preferred || pool.find((v) => v.default) || pool[0] || null;
}

export function speak(text, options = {}) {
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined' || !text) return false;
  if (speakTimer) clearTimeout(speakTimer);
  try { synth.cancel(); } catch (err) { /* noop */ }
  const opts = { ...options };
  speakTimer = setTimeout(() => {
    speakTimer = null;
    try {
      const utterance = new SpeechSynthesisUtterance(String(text));
      const voice = pickVoice(opts);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang || opts.accent || 'en-US';
      } else {
        utterance.lang = opts.accent === 'en-GB' ? 'en-GB' : 'en-US';
      }
      const rate = Number(opts.rate);
      utterance.rate = clamp(Number.isFinite(rate) && rate > 0 ? rate : 0.9, 0.5, 1.4);
      utterance.pitch = 1;
      utterance.volume = 1;
      if (synth.paused) synth.resume();
      synth.speak(utterance);
    } catch (err) {
      console.warn('[DevLingo] speech synthesis error', err);
    }
  }, 35);
  return true;
}

export function stopSpeaking() {
  if (speakTimer) {
    clearTimeout(speakTimer);
    speakTimer = null;
  }
  if (!synth) return;
  try { synth.cancel(); } catch (err) { /* noop */ }
}

export function isRecognitionSupported() {
  return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function createRecognizer(lang = 'en-US') {
  if (typeof window === 'undefined') return null;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return null;
  const recognizer = new Recognition();
  recognizer.lang = lang || 'en-US';
  recognizer.interimResults = true;
  recognizer.continuous = false;
  recognizer.maxAlternatives = 3;
  return recognizer;
}

// --- Tiny WebAudio sound effects -------------------------------------------------------------
let audioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) {
    try { audioCtx = new AC(); } catch (err) { return null; }
  }
  return audioCtx;
}

function tone(ctx, freq, offset, duration, type = 'sine', volume = 0.07, endFreq = null) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + offset;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.04);
}

const SFX = {
  correct: [[659.25, 0, 0.1, 'sine', 0.07], [880, 0.08, 0.2, 'sine', 0.07]],
  wrong: [[233.08, 0, 0.16, 'triangle', 0.06], [196, 0.12, 0.24, 'triangle', 0.055]],
  complete: [[523.25, 0, 0.2, 'sine', 0.075], [659.25, 0.1, 0.22, 'sine', 0.075], [783.99, 0.2, 0.24, 'sine', 0.075], [1046.5, 0.32, 0.42, 'sine', 0.085]],
  goal: [[783.99, 0, 0.16, 'sine', 0.07], [1046.5, 0.13, 0.32, 'sine', 0.08]],
  tap: [[740, 0, 0.05, 'sine', 0.028]],
};

export function playSfx(kind, enabled = true) {
  if (!enabled) return;
  const pattern = SFX[kind];
  if (!pattern) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
    }
    pattern.forEach(([freq, offset, duration, type, volume]) => tone(ctx, freq, offset, duration, type, volume));
  } catch (err) {
    // Sound is a nice-to-have; never break learning because audio is unavailable.
  }
}
