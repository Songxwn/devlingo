// Small shared helpers used by every DevLingo module.

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
}

export function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const CONTRACTIONS = {
  "i'm": 'i am', "i've": 'i have', "i'll": 'i will', "i'd": 'i would',
  "you're": 'you are', "you've": 'you have', "you'll": 'you will', "you'd": 'you would',
  "we're": 'we are', "we've": 'we have', "we'll": 'we will', "we'd": 'we would',
  "they're": 'they are', "they've": 'they have', "they'll": 'they will', "they'd": 'they would',
  "he's": 'he is', "she's": 'she is', "it's": 'it is', "that's": 'that is',
  "there's": 'there is', "what's": 'what is', "where's": 'where is', "who's": 'who is',
  "here's": 'here is', "let's": 'let us',
  "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not',
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not',
  "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
  "can't": 'can not', cannot: 'can not', "couldn't": 'could not', "won't": 'will not',
  "wouldn't": 'would not', "shouldn't": 'should not', "mustn't": 'must not',
  "mightn't": 'might not', "needn't": 'need not', "shan't": 'shall not',
};

// Normalize English for answer checking: case, punctuation, curly quotes and common contractions.
export function normEnglish(text) {
  let t = String(text == null ? '' : text)
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
  t = t.replace(/[a-z]+(?:'[a-z]+)?/g, (m) => CONTRACTIONS[m] || m);
  return t.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function sameEnglish(a, b) {
  return normEnglish(a) === normEnglish(b);
}

// Word-level LCS recall: how much of the target sentence was heard in order.
export function speakScore(target, said) {
  const a = normEnglish(target).split(' ').filter(Boolean);
  const b = normEnglish(said).split(' ').filter(Boolean);
  if (!a.length) return 1;
  if (!b.length) return 0;
  const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = 0;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = prev[j];
      if (a[i - 1] === b[j - 1]) prev[j] = diagonal + 1;
      else prev[j] = Math.max(prev[j], prev[j - 1]);
      diagonal = temp;
    }
  }
  return Math.min(1, prev[b.length] / a.length);
}

export const SPEAK_PASS_SCORE = 0.72;

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s} 秒`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} 分 ${r} 秒` : `${m} 分钟`;
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('zh-CN');
}

export function pickOne(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// The canonical English answer / target sentence of an exercise (used in feedback and review lists).
export function getExerciseAnswer(ex) {
  switch (ex.type) {
    case 'choice':
      return ex.options[ex.answer];
    case 'fill':
      return ex.audio || ex.sentence.replace('___', ex.options[ex.answer]);
    case 'wordbank':
      return ex.answer;
    case 'dictation':
      return ex.audio;
    case 'speak':
      return ex.text;
    case 'match':
      return ex.pairs.map((p) => p.en).join(' · ');
    default:
      return '';
  }
}

// Chinese translation of the canonical answer / target sentence.
export function getExerciseAnswerZh(ex) {
  switch (ex.type) {
    case 'choice':
      return (ex.optionZh && ex.optionZh[ex.answer]) || '';
    case 'fill':
      return ex.translationZh || '';
    case 'wordbank':
      return ex.promptZh || '';
    case 'dictation':
      return ex.translationZh || '';
    case 'speak':
      return ex.translationZh || '';
    case 'match':
      return ex.pairs.map((p) => p.zh).join(' · ');
    default:
      return '';
  }
}

export function getOptionZh(ex, index) {
  return ex && ex.optionZh && ex.optionZh[index] ? ex.optionZh[index] : '';
}

export function truncate(text, max = 72) {
  const s = String(text || '');
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
