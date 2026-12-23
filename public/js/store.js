// Local-first learning state: progress, XP, streak, spaced repetition, notebook, settings.
import { getLesson, getUnit, getLowerLevelLessons, getLevelIndex, levels, lessons as allLessons } from './curriculum.js';
import { uid } from './utils.js';

export const STORAGE_KEY = 'devlingo:state:v1';
export const DAY_MS = 86400000;
export const MIN_MS = 60000;
export const REVIEW_INTERVALS = [0, 1, 3, 7, 14, 30, 60];
export const DAILY_GOALS = [
  { xp: 20, label: '轻松', hint: '约 10 分钟' },
  { xp: 30, label: '标准', hint: '约 15 分钟' },
  { xp: 50, label: '冲刺', hint: '约 25 分钟' },
];

export function dateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysKey(key, n) {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function daysBetweenKeys(fromKey, toKey) {
  const from = parseDateKey(fromKey);
  const to = parseDateKey(toKey);
  return Math.round((to - from) / DAY_MS);
}

function blankDaily(date = dateKey()) {
  return { date, xp: 0, lessons: 0, seconds: 0, goalBonus: false };
}

export const PET_CARE = {
  feed: { fullness: 24, mood: 6, bond: 2 },
  clean: { cleanliness: 28, mood: 5, bond: 2 },
  pinch: { mood: 1, bond: 3 },
  pat: { mood: 10, bond: 2 },
};

function defaultPet() {
  return {
    fullness: 72,
    cleanliness: 78,
    mood: 82,
    bond: 0,
    counts: { feed: 0, clean: 0, pinch: 0, pat: 0 },
    lastTick: Date.now(),
    lastCareAt: 0,
  };
}

function clampStat(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, n));
}

function createDefaultState() {
  return {
    version: 1,
    createdAt: Date.now(),
    name: '工程师',
    startLevel: 'A1',
    dailyGoalXp: 30,
    settings: {
      accent: 'en-US',
      voiceURI: '',
      rate: 0.9,
      autoPlay: true,
      sfx: true,
    },
    xp: 0,
    gems: 0,
    streak: 0,
    bestStreak: 0,
    lastActiveDate: null,
    daily: blankDaily(),
    progress: {},
    srs: {},
    vocab: {},
    customWords: [],
    pet: defaultPet(),
    history: {},
    stats: {
      answers: 0,
      correct: 0,
      speakDone: 0,
      reviewsDone: 0,
      reviewCorrect: 0,
      totalSeconds: 0,
    },
  };
}

let state = createDefaultState();
let storageOk = true;

function normalizeState(raw) {
  const base = createDefaultState();
  const today = dateKey();
  const src = raw && typeof raw === 'object' ? raw : {};
  const validLevels = ['A1', 'A2', 'B1', 'B2', 'C1'];
  const next = { ...base, ...src };
  next.version = 1;
  next.name = typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 20) : base.name;
  next.startLevel = validLevels.includes(src.startLevel) ? src.startLevel : 'A1';
  const goal = Number(src.dailyGoalXp);
  next.dailyGoalXp = [20, 30, 50].includes(goal) ? goal : 30;
  const s = src.settings && typeof src.settings === 'object' ? src.settings : {};
  next.settings = {
    accent: s.accent === 'en-GB' ? 'en-GB' : 'en-US',
    voiceURI: typeof s.voiceURI === 'string' ? s.voiceURI : '',
    rate: Number.isFinite(Number(s.rate)) ? Math.min(1.1, Math.max(0.7, Number(s.rate))) : 0.9,
    autoPlay: s.autoPlay !== false,
    sfx: s.sfx !== false,
  };
  ['xp', 'gems', 'streak', 'bestStreak'].forEach((k) => {
    next[k] = Number.isFinite(Number(next[k])) ? Math.max(0, Number(next[k])) : 0;
  });
  next.createdAt = Number.isFinite(Number(src.createdAt)) ? Number(src.createdAt) : base.createdAt;
  next.lastActiveDate = typeof src.lastActiveDate === 'string' ? src.lastActiveDate : null;
  next.daily = { ...blankDaily(today), ...(src.daily && typeof src.daily === 'object' ? src.daily : {}) };
  next.progress = src.progress && typeof src.progress === 'object' && !Array.isArray(src.progress) ? src.progress : {};
  next.srs = src.srs && typeof src.srs === 'object' && !Array.isArray(src.srs) ? src.srs : {};
  next.vocab = src.vocab && typeof src.vocab === 'object' && !Array.isArray(src.vocab) ? src.vocab : {};
  next.customWords = Array.isArray(src.customWords)
    ? src.customWords
      .filter((w) => w && typeof w.term === 'string' && typeof w.meaning === 'string')
      .map((w) => ({
        id: typeof w.id === 'string' ? w.id : uid('cw'),
        term: w.term.slice(0, 60),
        meaning: w.meaning.slice(0, 80),
        example: typeof w.example === 'string' ? w.example.slice(0, 200) : '',
        exampleZh: typeof w.exampleZh === 'string' ? w.exampleZh.slice(0, 200) : '',
        createdAt: Number(w.createdAt) || Date.now(),
        mastered: Boolean(w.mastered),
        favorite: Boolean(w.favorite),
      }))
    : [];
  next.history = src.history && typeof src.history === 'object' && !Array.isArray(src.history) ? src.history : {};
  const petSrc = src.pet && typeof src.pet === 'object' ? src.pet : {};
  const petCounts = petSrc.counts && typeof petSrc.counts === 'object' ? petSrc.counts : {};
  const petDefaults = defaultPet();
  next.pet = {
    fullness: clampStat(petSrc.fullness, petDefaults.fullness),
    cleanliness: clampStat(petSrc.cleanliness, petDefaults.cleanliness),
    mood: clampStat(petSrc.mood, petDefaults.mood),
    bond: Number.isFinite(Number(petSrc.bond)) ? Math.max(0, Math.floor(Number(petSrc.bond))) : 0,
    counts: {
      feed: Math.max(0, Math.floor(Number(petCounts.feed) || 0)),
      clean: Math.max(0, Math.floor(Number(petCounts.clean) || 0)),
      pinch: Math.max(0, Math.floor(Number(petCounts.pinch) || 0)),
      pat: Math.max(0, Math.floor(Number(petCounts.pat) || 0)),
    },
    lastTick: Number.isFinite(Number(petSrc.lastTick)) ? Number(petSrc.lastTick) : petDefaults.lastTick,
    lastCareAt: Number.isFinite(Number(petSrc.lastCareAt)) ? Number(petSrc.lastCareAt) : 0,
  };
  const st = src.stats && typeof src.stats === 'object' ? src.stats : {};
  next.stats = { ...base.stats };
  Object.keys(base.stats).forEach((k) => {
    next.stats[k] = Number.isFinite(Number(st[k])) ? Math.max(0, Number(st[k])) : 0;
  });
  return next;
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    storageOk = true;
    return true;
  } catch (err) {
    storageOk = false;
    return false;
  }
}

export function initStore() {
  let raw = null;
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (text) raw = JSON.parse(text);
  } catch (err) {
    storageOk = false;
  }
  state = normalizeState(raw);
  settleDaily();
  persist();
}

export function isStorageAvailable() {
  return storageOk;
}

export function getState() {
  return state;
}

export function saveState() {
  return persist();
}

export function resetAll() {
  state = createDefaultState();
  persist();
  return state;
}

export function exportState() {
  return state;
}

export function importState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('备份文件不是有效的 JSON 对象。');
  if (raw.version !== 1) throw new Error('备份文件版本不受支持。');
  if (!raw.progress || typeof raw.progress !== 'object' || !raw.settings || typeof raw.settings !== 'object' || !raw.daily || typeof raw.daily !== 'object') {
    throw new Error('备份文件缺少必要字段，可能不是 DevLingo 的备份。');
  }
  state = normalizeState(raw);
  settleDaily();
  persist();
  return state;
}

// Reset the daily counter when a new day starts; break a streak after a missed day.
export function settleDaily() {
  const today = dateKey();
  let changed = false;
  if (!state.daily || state.daily.date !== today) {
    state.daily = blankDaily(today);
    changed = true;
  }
  if (state.lastActiveDate && state.lastActiveDate !== today && state.streak > 0) {
    const gap = daysBetweenKeys(state.lastActiveDate, today);
    if (gap > 1) {
      state.streak = 0;
      changed = true;
    }
  }
  if (changed) persist();
  return changed;
}

// --- Whale girl's room: 鲸鱼娘小屋宠物状态 ---------------------------------------------------
const PET_DECAY = { fullness: 3, cleanliness: 2.2, mood: 1.4 };
const PET_FLOORS = { fullness: 8, cleanliness: 8, mood: 10 };
const PET_TICK_MS = 0.02 * 3600000; // throttle writes: at most one decay tick every ~72s
const PET_STAT_KEYS = ['fullness', 'cleanliness', 'mood'];

function roundStat(value) {
  return Math.round(value * 10) / 10;
}

export function applyPetDecay(now = Date.now()) {
  const pet = state.pet;
  if (!pet) return null;
  const current = Number(now);
  if (!Number.isFinite(current)) return pet;
  const last = Number.isFinite(Number(pet.lastTick)) ? Number(pet.lastTick) : current;
  const elapsed = current - last;
  if (elapsed < 0) {
    pet.lastTick = current;
    return pet;
  }
  if (elapsed < PET_TICK_MS) return pet;
  const hours = elapsed / 3600000;
  PET_STAT_KEYS.forEach((key) => {
    const next = Number(pet[key]) - PET_DECAY[key] * hours;
    pet[key] = roundStat(Math.min(100, Math.max(PET_FLOORS[key], next)));
  });
  pet.lastTick = current;
  persist();
  return pet;
}

function petLevelInfo(bond) {
  let level = 1;
  while (level < 20 && bond >= 5 * level * (level + 1)) level += 1;
  const nextLevelTotal = 5 * level * (level + 1);
  const currentLevelTotal = 5 * (level - 1) * level;
  const span = Math.max(1, nextLevelTotal - currentLevelTotal);
  return {
    level,
    nextLevelAt: Math.max(0, nextLevelTotal - bond),
    levelProgress: Math.round(((bond - currentLevelTotal) / span) * 100),
  };
}

export function getPetInfo(now = Date.now()) {
  const pet = applyPetDecay(now);
  const fullness = Math.round(clampStat(pet.fullness, 0));
  const cleanliness = Math.round(clampStat(pet.cleanliness, 0));
  const mood = Math.round(clampStat(pet.mood, 0));
  const bond = Math.max(0, Math.floor(Number(pet.bond) || 0));
  const counts = pet.counts || {};
  const lvl = petLevelInfo(bond);
  return {
    fullness,
    cleanliness,
    mood,
    bond,
    level: lvl.level,
    nextLevelAt: lvl.nextLevelAt,
    levelProgress: lvl.levelProgress,
    counts: {
      feed: Math.max(0, Math.floor(Number(counts.feed) || 0)),
      clean: Math.max(0, Math.floor(Number(counts.clean) || 0)),
      pinch: Math.max(0, Math.floor(Number(counts.pinch) || 0)),
      pat: Math.max(0, Math.floor(Number(counts.pat) || 0)),
    },
    lastCareAt: Number(pet.lastCareAt) || 0,
    updatedAt: Number(pet.lastTick) || 0,
  };
}

export function carePet(action, now = Date.now()) {
  const care = PET_CARE[action];
  if (!care) return null;
  const current = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  applyPetDecay(current);
  const pet = state.pet;
  const beforeBond = Math.max(0, Math.floor(Number(pet.bond) || 0));
  const beforeLevel = petLevelInfo(beforeBond).level;
  const gain = {};
  PET_STAT_KEYS.forEach((key) => {
    if (!care[key]) return;
    const prev = clampStat(pet[key], 0);
    const next = Math.min(100, prev + care[key]);
    pet[key] = next;
    gain[key] = Math.round(next - prev);
  });
  if (care.bond) {
    pet.bond = beforeBond + care.bond;
    gain.bond = care.bond;
  }
  pet.lastCareAt = current;
  pet.lastTick = current;
  if (pet.counts && Object.prototype.hasOwnProperty.call(pet.counts, action)) {
    pet.counts[action] = (Number(pet.counts[action]) || 0) + 1;
  }
  persist();
  const info = getPetInfo(current);
  return {
    action,
    gain,
    info,
    leveledUp: info.level > beforeLevel,
  };
}

export function getDailyInfo() {
  const info = getDailyProgress();
  return { ...info, streak: state.streak, gems: state.gems };
}

function getDailyProgress() {
  const xp = state.daily.xp || 0;
  const goal = state.dailyGoalXp || 30;
  return {
    xp,
    goal,
    pct: Math.min(100, Math.round((xp / goal) * 100)),
    remaining: Math.max(0, goal - xp),
    met: xp >= goal,
    seconds: state.daily.seconds || 0,
    lessons: state.daily.lessons || 0,
  };
}

export function setDailyGoal(goal) {
  const value = Number(goal);
  if (!DAILY_GOALS.some((g) => g.xp === value)) return false;
  state.dailyGoalXp = value;
  persist();
  return true;
}

export function setName(name) {
  const clean = String(name || '').trim().slice(0, 20);
  if (!clean) return false;
  state.name = clean;
  persist();
  return true;
}

export function updateSettings(patch = {}) {
  if (patch.accent === 'en-US' || patch.accent === 'en-GB') state.settings.accent = patch.accent;
  if (typeof patch.voiceURI === 'string') state.settings.voiceURI = patch.voiceURI;
  if (patch.rate != null && Number.isFinite(Number(patch.rate))) {
    state.settings.rate = Math.min(1.1, Math.max(0.7, Number(patch.rate)));
  }
  if (typeof patch.autoPlay === 'boolean') state.settings.autoPlay = patch.autoPlay;
  if (typeof patch.sfx === 'boolean') state.settings.sfx = patch.sfx;
  persist();
}

// --- Learning answers & spaced repetition ----------------------------------------------------
export function recordAnswer(correct) {
  state.stats.answers = (state.stats.answers || 0) + 1;
  if (correct) state.stats.correct = (state.stats.correct || 0) + 1;
  persist();
}

export function srsKey(lessonId, index) {
  return `${lessonId}:${index}`;
}

function ensureSrsEntry(lessonId, index) {
  const key = srsKey(lessonId, index);
  const now = Date.now();
  if (!state.srs[key]) {
    state.srs[key] = { lessonId, index, box: 0, due: now, addedAt: now, wrongCount: 0, correctCount: 0 };
  }
  return state.srs[key];
}

// A wrong answer inside a lesson enters the review queue immediately.
export function addMistake(lessonId, index) {
  const entry = ensureSrsEntry(lessonId, index);
  const now = Date.now();
  entry.box = 0;
  entry.due = now;
  entry.wrongCount = (entry.wrongCount || 0) + 1;
  entry.lastWrongAt = now;
  persist();
}

// Review answers advance (or reset) the Leitner box; due dates grow 1 → 3 → 7 → 14 → 30 → 60 days.
export function answerReview(key, correct) {
  const entry = state.srs[key];
  if (!entry) return null;
  const now = Date.now();
  if (correct) {
    entry.box = Math.min((entry.box || 0) + 1, REVIEW_INTERVALS.length - 1);
    entry.correctCount = (entry.correctCount || 0) + 1;
    entry.due = now + REVIEW_INTERVALS[entry.box] * DAY_MS;
    entry.lastReviewedAt = now;
    if (entry.box >= 2) entry.wrongCount = 0;
  } else {
    entry.box = 0;
    entry.wrongCount = (entry.wrongCount || 0) + 1;
    entry.due = now + 10 * MIN_MS;
    entry.lastWrongAt = now;
  }
  state.stats.reviewsDone = (state.stats.reviewsDone || 0) + 1;
  if (correct) state.stats.reviewCorrect = (state.stats.reviewCorrect || 0) + 1;
  persist();
  return entry;
}

function resolveSrsItem(key, entry) {
  if (!entry) return null;
  const lesson = getLesson(entry.lessonId);
  if (!lesson) return null;
  const exercise = lesson.exercises[entry.index];
  if (!exercise) return null;
  return {
    key,
    lessonId: entry.lessonId,
    index: entry.index,
    exercise,
    lesson,
    unit: getUnit(lesson.unitId),
    box: entry.box || 0,
    due: entry.due || 0,
    wrongCount: entry.wrongCount || 0,
  };
}

export function getDueItems(now = Date.now()) {
  const items = [];
  Object.keys(state.srs).forEach((key) => {
    const entry = state.srs[key];
    if (entry && entry.due <= now) {
      const item = resolveSrsItem(key, entry);
      if (item) items.push(item);
    }
  });
  return items.sort((a, b) => a.due - b.due);
}

export function getDueCount(now = Date.now()) {
  return getDueItems(now).length;
}

export function getUpcomingReview(days = 21, now = Date.now()) {
  const groups = new Map();
  Object.keys(state.srs).forEach((key) => {
    const entry = state.srs[key];
    if (!entry || entry.due <= now || entry.due > now + days * DAY_MS) return;
    const item = resolveSrsItem(key, entry);
    if (!item) return;
    const dk = dateKey(new Date(entry.due));
    if (!groups.has(dk)) groups.set(dk, { dateKey: dk, count: 0, firstDue: entry.due });
    const g = groups.get(dk);
    g.count += 1;
    g.firstDue = Math.min(g.firstDue, entry.due);
  });
  return Array.from(groups.values()).sort((a, b) => a.firstDue - b.firstDue);
}

export function getWeakItems(limit = 5) {
  const items = [];
  Object.keys(state.srs).forEach((key) => {
    const entry = state.srs[key];
    if (!entry || !(entry.wrongCount > 0)) return;
    const item = resolveSrsItem(key, entry);
    if (item) items.push({ ...item, lastWrongAt: entry.lastWrongAt || 0 });
  });
  return items
    .sort((a, b) => b.wrongCount - a.wrongCount || b.lastWrongAt - a.lastWrongAt)
    .slice(0, limit);
}

// --- Vocabulary notebook ---------------------------------------------------------------------
export function vocabKey(term) {
  return String(term || '').toLowerCase().trim();
}

export function getVocabEntry(term) {
  return state.vocab[vocabKey(term)] || null;
}

export function toggleVocabMastered(term) {
  const key = vocabKey(term);
  if (!key) return null;
  if (!state.vocab[key]) state.vocab[key] = { learned: false, mastered: false, favorite: false };
  const entry = state.vocab[key];
  entry.mastered = !entry.mastered;
  if (entry.mastered) entry.masteredAt = Date.now();
  else delete entry.masteredAt;
  persist();
  return entry;
}

export function toggleVocabFavorite(term) {
  const key = vocabKey(term);
  if (!key) return null;
  if (!state.vocab[key]) state.vocab[key] = { learned: false, mastered: false, favorite: false };
  const entry = state.vocab[key];
  entry.favorite = !entry.favorite;
  persist();
  return entry;
}

export function addCustomWord({ term, meaning, example = '', exampleZh = '' }) {
  const t = String(term || '').trim();
  const m = String(meaning || '').trim();
  const e = String(example || '').trim();
  const ez = String(exampleZh || '').trim();
  if (!t) return { ok: false, message: '请输入英文单词或短语。' };
  if (!m) return { ok: false, message: '请输入中文释义。' };
  if (t.length > 60) return { ok: false, message: '英文内容请控制在 60 个字符以内。' };
  if (m.length > 80) return { ok: false, message: '中文释义请控制在 80 个字符以内。' };
  if (state.customWords.some((w) => w.term.toLowerCase() === t.toLowerCase())) {
    return { ok: false, message: '这个生词已经在你的生词本里了。' };
  }
  const word = {
    id: uid('cw'),
    term: t,
    meaning: m,
    example: e.slice(0, 200),
    exampleZh: ez.slice(0, 200),
    createdAt: Date.now(),
    mastered: false,
    favorite: false,
  };
  state.customWords.unshift(word);
  persist();
  return { ok: true, word };
}

export function deleteCustomWord(id) {
  const before = state.customWords.length;
  state.customWords = state.customWords.filter((w) => w.id !== id);
  persist();
  return state.customWords.length !== before;
}

export function toggleCustomWordFlag(id, flag) {
  if (flag !== 'mastered' && flag !== 'favorite') return null;
  const word = state.customWords.find((w) => w.id === id);
  if (!word) return null;
  word[flag] = !word[flag];
  persist();
  return word;
}

// --- Starting point / placement --------------------------------------------------------------
export function completePlacement(levelId) {
  const currentIdx = getLevelIndex(state.startLevel);
  const targetIdx = getLevelIndex(levelId);
  if (targetIdx < 0) return { ok: false, message: '未知的级别。' };
  if (targetIdx < currentIdx) {
    return { ok: false, message: '学习起点只能向上调整；如需从头开始，请使用「重置学习数据」。' };
  }
  if (targetIdx === currentIdx) {
    return { ok: true, changed: 0, message: '当前已经是这个学习起点。' };
  }
  let changed = 0;
  getLowerLevelLessons(levelId).forEach((lesson) => {
    if (!state.progress[lesson.id]?.completed) {
      state.progress[lesson.id] = {
        completed: true,
        testedOut: true,
        completedAt: Date.now(),
        lastAt: null,
        attempts: 0,
        bestScore: null,
        perfect: false,
      };
      changed += 1;
    }
  });
  state.startLevel = levelId;
  persist();
  const level = levels.find((l) => l.id === levelId);
  return {
    ok: true,
    changed,
    message: changed
      ? `已将较低级别标记为「已通过」，现在从 ${level ? `${level.id} ${level.name}` : levelId} 开始学习。`
      : `学习起点已设为 ${level ? `${level.id} ${level.name}` : levelId}。`,
  };
}

// --- Session completion ----------------------------------------------------------------------
export function completeSession({ mode = 'normal', lessonId = null, firstTryCount = 0, total = 0, durationSec = 0 }) {
  settleDaily();
  const now = Date.now();
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeFirst = Math.min(safeTotal, Math.max(0, Number(firstTryCount) || 0));
  const accuracy = safeTotal > 0 ? safeFirst / safeTotal : 1;
  const perfect = safeTotal > 0 && safeFirst >= safeTotal;
  const seconds = Math.max(0, Math.round(Number(durationSec) || 0));
  const lesson = lessonId ? getLesson(lessonId) : null;
  let newWords = [];
  let firstCompletion = false;

  if (mode === 'normal' && lesson) {
    const prev = state.progress[lesson.id];
    if (!prev?.completed || prev.testedOut) {
      firstCompletion = true;
      state.progress[lesson.id] = {
        completed: true,
        testedOut: false,
        completedAt: now,
        lastAt: now,
        attempts: 1,
        bestScore: accuracy,
        perfect,
      };
      lesson.vocab.forEach((v) => {
        const key = vocabKey(v.term);
        if (!state.vocab[key]) {
          state.vocab[key] = { learned: true, learnedAt: now, lessonId: lesson.id, mastered: false, favorite: false };
          newWords.push(v.term);
        } else {
          state.vocab[key].learned = true;
          if (!state.vocab[key].learnedAt) state.vocab[key].learnedAt = now;
          if (!state.vocab[key].lessonId) state.vocab[key].lessonId = lesson.id;
        }
      });
      // Seed two high-value production exercises into tomorrow's review queue.
      let lastWordbank = -1;
      let speakIndex = -1;
      lesson.exercises.forEach((ex, idx) => {
        if (ex.type === 'wordbank') lastWordbank = idx;
        if (ex.type === 'speak') speakIndex = idx;
      });
      [lastWordbank, speakIndex].forEach((idx) => {
        if (idx < 0) return;
        const key = srsKey(lesson.id, idx);
        if (!state.srs[key]) {
          state.srs[key] = { lessonId: lesson.id, index: idx, box: 0, due: now + DAY_MS, addedAt: now, wrongCount: 0, correctCount: 0 };
        }
      });
    } else {
      prev.attempts = (prev.attempts || 1) + 1;
      prev.lastAt = now;
      prev.bestScore = Math.max(Number(prev.bestScore) || 0, accuracy);
      prev.perfect = Boolean(prev.perfect || perfect);
    }
  }

  let base;
  if (mode === 'normal') base = firstCompletion ? 10 : 5;
  else if (mode === 'review') base = 8;
  else base = 5;
  const bonus = perfect ? 5 : (accuracy >= 0.85 ? 3 : 0);
  const xp = base + bonus;
  let gemsEarned = 2 + (perfect ? 3 : 0) + (mode === 'review' ? 1 : 0);

  state.xp += xp;
  state.gems += gemsEarned;

  const today = dateKey();
  if (!state.daily || state.daily.date !== today) state.daily = blankDaily(today);
  const before = state.daily.xp || 0;
  state.daily.xp = before + xp;
  state.daily.lessons = (state.daily.lessons || 0) + 1;
  state.daily.seconds = (state.daily.seconds || 0) + seconds;
  let goalMet = false;
  let goalBonus = 0;
  if (!state.daily.goalBonus && before < state.dailyGoalXp && state.daily.xp >= state.dailyGoalXp) {
    goalMet = true;
    goalBonus = 10;
    state.gems += goalBonus;
    state.daily.goalBonus = true;
  }

  const h = state.history[today] || { xp: 0, seconds: 0, lessons: 0 };
  h.xp += xp;
  h.seconds += seconds;
  h.lessons += 1;
  state.history[today] = h;
  state.stats.totalSeconds = (state.stats.totalSeconds || 0) + seconds;

  let streakIncreased = false;
  if (state.lastActiveDate !== today) {
    if (state.lastActiveDate && state.streak > 0 && daysBetweenKeys(state.lastActiveDate, today) === 1) {
      state.streak += 1;
    } else {
      state.streak = 1;
    }
    state.lastActiveDate = today;
    streakIncreased = true;
  }
  if (state.streak > (state.bestStreak || 0)) state.bestStreak = state.streak;

  persist();
  return {
    mode,
    lessonId,
    xp,
    baseXp: base,
    bonusXp: bonus,
    gemsEarned,
    goalBonus,
    goalMet,
    accuracy,
    perfect,
    firstTryCount: safeFirst,
    total: safeTotal,
    durationSec: seconds,
    newWords,
    firstCompletion,
    daily: getDailyProgress(),
    dailyGoalXp: state.dailyGoalXp,
    streak: state.streak,
    streakIncreased,
    totalXp: state.xp,
    gems: state.gems,
  };
}

// --- Aggregated stats & charts ---------------------------------------------------------------
export function getStats() {
  const completedTaught = allLessons.filter((l) => state.progress[l.id]?.completed && !state.progress[l.id]?.testedOut);
  const perfectLessons = completedTaught.filter((l) => state.progress[l.id]?.perfect).length;
  const testedOutCount = allLessons.filter((l) => state.progress[l.id]?.completed && state.progress[l.id]?.testedOut).length;
  const vocabEntries = Object.values(state.vocab);
  const wordsLearned = vocabEntries.filter((v) => v && (v.learned || v.mastered)).length;
  const masteredWords = vocabEntries.filter((v) => v && v.mastered).length;
  const favoriteWords = vocabEntries.filter((v) => v && v.favorite).length
    + state.customWords.filter((w) => w.favorite).length;
  const reviewAccuracy = state.stats.reviewsDone > 0 ? state.stats.reviewCorrect / state.stats.reviewsDone : 0;
  return {
    totalLessons: allLessons.length,
    completedCount: completedTaught.length,
    testedOutCount,
    perfectLessons,
    wordsLearned,
    masteredWords,
    favoriteWords,
    customWords: state.customWords.length,
    reviewsDone: state.stats.reviewsDone || 0,
    reviewAccuracy,
    speakDone: state.stats.speakDone || 0,
    answers: state.stats.answers || 0,
    correct: state.stats.correct || 0,
    totalSeconds: state.stats.totalSeconds || 0,
    b2Done: completedTaught.some((l) => l.level === 'B2'),
    c1Done: completedTaught.some((l) => l.level === 'C1'),
    c1MeetingsDone: completedTaught.filter((l) => l.level === 'C1' && l.unitNumber === 9).length,
    dueCount: getDueCount(),
    xp: state.xp,
    gems: state.gems,
    streak: state.streak,
    bestStreak: state.bestStreak,
  };
}

export function getWeekSeries(days = 7, now = new Date()) {
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = dateKey(d);
    const rec = state.history[key] || { xp: 0, seconds: 0, lessons: 0 };
    out.push({
      key,
      weekday: d.getDay(),
      xp: rec.xp || 0,
      minutes: Math.round((rec.seconds || 0) / 60),
      lessons: rec.lessons || 0,
      isToday: i === 0,
    });
  }
  return out;
}
