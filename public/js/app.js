// DevLingo single-page app: shell, routing, home path, review, vocabulary notebook and profile.
import { icon } from './icons.js';
import {
  initData, levels, units, getLesson, getUnit, getLevel, getLevelIndex,
  getGlossaryForUnit, getDailyPhrase, getStatsSummary, getPracticePool,
  getActiveLesson, isLessonUnlocked, getLessonsForLevel,
} from './curriculum.js';
import * as store from './store.js';
import {
  initSpeech, refreshVoices, getEnglishVoices, isSpeechSupported, speak, stopSpeaking, playSfx,
} from './speech.js';
import { LessonSession } from './lesson.js';
import {
  esc, formatDuration, formatNumber, getExerciseAnswer, getExerciseAnswerZh, truncate, shuffle, prefersReducedMotion,
} from './utils.js';

const appEl = document.getElementById('app');
const REVIEW_PAYLOAD_KEY = 'devlingo:review-session';

let shell = null;
let mainEl = null;
let sidebarNav = null;
let sidebarFoot = null;
let mobileHeaderEl = null;
let tabbarEl = null;
let currentSession = null;
let currentCleanup = null;
let activeDialog = null;
let toastCounter = 0;

const ui = {
  vocabFilter: 'all',
  vocabQuery: '',
};

const NAV_ITEMS = [
  { path: '/', label: '学习路径', short: '学习', icon: 'compass' },
  { path: '/review', label: '复习站', short: '复习', icon: 'repeat', badge: 'due' },
  { path: '/vocab', label: '词库', short: '词库', icon: 'book' },
  { path: '/pet', label: '鲸鱼娘小屋', short: '小屋', icon: 'heart' },
  { path: '/profile', label: '我的', short: '我的', icon: 'user' },
];

const TYPE_LABELS = {
  choice: '选择题',
  fill: '完成句子',
  wordbank: '中译英',
  dictation: '听力听写',
  speak: '口语跟读',
  match: '词汇配对',
};

// 鲸鱼娘的台词：点击气泡会切换台词并朗读英文。
const MASCOT_LINES = {
  home: [
    { en: "Let's level up together!", zh: '今天也一起升级吧！' },
    { en: 'Small steps every day.', zh: '每天进步一点点。' },
    { en: 'One quick lesson first?', zh: '先来一节短课热热身？' },
    { en: 'Stay curious, read the logs.', zh: '保持好奇，先看日志。' },
  ],
  review: [
    { en: "Let's make it stick!", zh: '把易错点记牢吧！' },
    { en: 'Review now, remember longer.', zh: '现在复习，记得更久。' },
    { en: 'One card at a time. You got this!', zh: '一题一题来，你可以的！' },
  ],
  'review-empty': [
    { en: 'All clear! Want a quick practice?', zh: '复习清空啦，来组随机巩固？' },
    { en: 'A little practice keeps it sharp.', zh: '练一练，保持手感。' },
  ],
};

function mascotLineHTML(line) {
  return `<span class="mascot-line-en">${esc(line.en)} ${icon('volume', 12)}</span><span class="mascot-line-zh">${esc(line.zh)}</span>`;
}

function mascotBubbleHTML(mood, lineIndex = 0, extraClass = '') {
  const lines = MASCOT_LINES[mood] || MASCOT_LINES.home;
  const line = lines[((lineIndex % lines.length) + lines.length) % lines.length];
  return `<button class="mascot-bubble${extraClass ? ` ${extraClass}` : ''}" type="button" data-action="mascot-talk" data-mood="${esc(mood)}" data-line="${lineIndex}" aria-label="听鲸鱼娘说话：${esc(line.en)}">${mascotLineHTML(line)}</button>`;
}

// 鲸鱼娘小屋：互动状态、台词与照顾动作。
const PET_STATES = {
  idle: {
    id: 'idle', name: '安静陪伴', desc: '默认状态，温柔地看着你',
    img: '/img/pet/idle.webp',
    en: "I'm right here with you. Let's learn something together.", zh: '我就在这里陪着你，一起学点东西吧。',
  },
  happy: {
    id: 'happy', name: '开心', desc: '心情很好，冒出爱心和音符',
    img: '/img/pet/happy.webp',
    en: 'I am so happy today! Being with you makes everything better.', zh: '今天好开心！有你在我身边，什么都变好了。',
  },
  think: {
    id: 'think', name: '认真思考', desc: '思考问题时的专注小表情',
    img: '/img/pet/think.webp',
    en: 'Hmm, let me think about this for a second...', zh: '唔…让我认真想一想…',
  },
  eat: {
    id: 'eat', name: '干饭时间', desc: '喂食小鱼饭团后出现',
    img: '/img/pet/eat.webp',
    en: 'Mmm, the fish rice ball is delicious! Thank you for the treat.', zh: '啊呜——小鱼饭团好好吃！谢谢投喂。',
  },
  clean: {
    id: 'clean', name: '打扫小屋', desc: '拿起小扫帚清理泡泡和灰尘',
    img: '/img/pet/clean.webp',
    en: 'Bubbles, bubbles! I love making our little room sparkle.', zh: '泡泡泡泡！我最喜欢把小屋打扫得亮晶晶啦。',
  },
  pinch: {
    id: 'pinch', name: '被捏脸', desc: '脸颊被软软地捏住啦',
    img: '/img/pet/pinch.webp',
    en: 'Hey, my cheeks are not mochi... okay, maybe just a little. Hehe.', zh: '唔…我的脸不是年糕啦…好吧，就一点点。嘿嘿。',
  },
  pat: {
    id: 'pat', name: '摸摸头', desc: '被摸头后一脸幸福',
    img: '/img/pet/pat.webp',
    en: 'Hehe, your head pats recharge me completely.', zh: '嘿嘿，摸摸头能量已经充满啦。',
  },
  sleepy: {
    id: 'sleepy', name: '困困', desc: '深夜或疲惫时打瞌睡',
    img: '/img/pet/sleepy.webp',
    en: "Yawn... I'm a little sleepy. Wake me up if you need me.", zh: '哈欠…我有一点困了，需要我的时候就叫醒我哦。',
  },
};

const PET_ACTION_UI = {
  feed: { state: 'eat', fx: ['🍙', '🐟', '💙', '✨'], sfx: 'correct' },
  clean: { state: 'clean', fx: ['🫧', '🧹', '✨', '💙'], sfx: 'tap' },
  pinch: { state: 'pinch', fx: ['👉', '💢', '💗', '✨'], sfx: 'tap' },
  pat: { state: 'pat', fx: ['💗', '✨', '🥰', '💙'], sfx: 'correct' },
};

const PET_STAT_LABELS = { fullness: '饱食度', cleanliness: '清洁度', mood: '心情', bond: '亲密度' };
const PET_STATE_ORDER = ['idle', 'happy', 'think', 'eat', 'clean', 'pinch', 'pat', 'sleepy'];

let petRevertTimer = null;

function clearPetTimer() {
  if (petRevertTimer) {
    clearTimeout(petRevertTimer);
    petRevertTimer = null;
  }
}

const ACHIEVEMENTS = [
  { id: 'first', title: '初次登场', desc: '完成第一节课', icon: 'rocket', test: (s) => s.completedCount >= 1 },
  { id: 'five', title: '渐入佳境', desc: '完成 5 节课', icon: 'layers', test: (s) => s.completedCount >= 5 },
  { id: 'streak3', title: '三日连胜', desc: '连续学习 3 天', icon: 'flame', test: (s) => s.bestStreak >= 3 },
  { id: 'streak7', title: '一周不断', desc: '连续学习 7 天', icon: 'calendar', test: (s) => s.bestStreak >= 7 },
  { id: 'words', title: '词汇新芽', desc: '在课程中学到 25 个词', icon: 'book', test: (s) => s.wordsLearned >= 25 },
  { id: 'perfect', title: '满分选手', desc: '满分完成 3 节课', icon: 'star', test: (s) => s.perfectLessons >= 3 },
  { id: 'review', title: '复习达人', desc: '完成 20 道复习题', icon: 'repeat', test: (s) => s.reviewsDone >= 20 },
  { id: 'speak', title: '开口是金', desc: '完成 10 次跟读练习', icon: 'mic', test: (s) => s.speakDone >= 10 },
  { id: 'xp500', title: '五百 XP', desc: '累计获得 500 XP', icon: 'bolt', test: (s) => s.xp >= 500 },
  { id: 'b2', title: '进阶工程师', desc: '完成任意一节 B2 课程', icon: 'trophy', test: (s) => s.b2Done },
  { id: 'c1', title: '高阶沟通者', desc: '完成任意一节 C1 课程', icon: 'crown', test: (s) => s.c1Done },
  { id: 'meetings', title: '会议掌控者', desc: '完成「技术沟通会议」全部 3 节课', icon: 'presentation', test: (s) => s.c1MeetingsDone >= 3 },
];

// --- Small utilities --------------------------------------------------------------------------
function normalizePath(pathname) {
  const raw = String(pathname || '/').replace(/\/+$/, '');
  return raw || '/';
}

function closeAnyDialog(result) {
  if (!activeDialog) return;
  const dialog = activeDialog;
  activeDialog = null;
  try { dialog.close(result); } catch (err) { /* noop */ }
}

function formatDueDate(key) {
  const diff = store.daysBetweenKeys(store.dateKey(), key);
  if (diff <= 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  const d = store.parseDateKey(key);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

function weekdayLabel(weekday, isToday) {
  return isToday ? '今天' : `周${'日一二三四五六'[weekday]}`;
}

// The level the learner is currently working on (active lesson), independent from the starting point.
function getCurrentLevelInfo(state) {
  const active = getActiveLesson(state.progress);
  if (active) {
    const current = getLevel(active.level);
    if (current) return current;
  }
  for (let i = levels.length - 1; i >= 0; i -= 1) {
    const level = levels[i];
    const hasTaught = getLessonsForLevel(level.id).some((l) => state.progress[l.id]?.completed && !state.progress[l.id]?.testedOut);
    if (hasTaught) return level;
  }
  return getLevel(state.startLevel) || levels[0] || { id: 'A1', name: '入门' };
}

function showToast(message, tone = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  toastCounter += 1;
  el.className = `toast toast-${tone}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `${icon(tone === 'error' ? 'info' : 'check-circle', 18)}<span>${esc(message)}</span>`;
  root.appendChild(el);
  while (root.children.length > 3) root.removeChild(root.firstElementChild);
  requestAnimationFrame(() => el.classList.add('is-show'));
  setTimeout(() => {
    el.classList.remove('is-show');
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

function sayText(text, slow = false) {
  if (!text) return;
  if (!isSpeechSupported()) {
    showToast('当前浏览器不支持语音朗读，建议使用 Chrome、Edge 或 Safari。', 'error');
    return;
  }
  const s = store.getState().settings;
  const rate = slow ? Math.max(0.55, s.rate * 0.72) : s.rate;
  const ok = speak(text, { rate, accent: s.accent, voiceURI: s.voiceURI });
  if (!ok) showToast('语音朗读启动失败，请再试一次。', 'error');
}

// --- Dialogs ----------------------------------------------------------------------------------
function openDialog(html, options = {}) {
  closeAnyDialog('replaced');
  const dialog = document.createElement('dialog');
  dialog.className = `dialog${options.className ? ` ${options.className}` : ''}`;
  dialog.innerHTML = `<div class="dialog-card">${html}</div>`;
  if (dialog.querySelector('#dialog-title')) dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close('cancel');
  });
  dialog.addEventListener('close', () => {
    if (activeDialog === dialog) activeDialog = null;
    document.documentElement.classList.remove('dialog-open');
    dialog.remove();
    if (typeof options.onClose === 'function') options.onClose(dialog.returnValue || '');
  });
  document.body.appendChild(dialog);
  activeDialog = dialog;
  document.documentElement.classList.add('dialog-open');
  dialog.showModal();
  return dialog;
}

function confirmDialog({ title, message, confirmLabel = '确认', cancelLabel = '取消', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
      if (dialog.open) dialog.close(value ? 'confirm' : 'cancel');
    };
    const dialog = openDialog(`
      <div class="dialog-head dialog-confirm-head">
        <span class="confirm-icon${danger ? ' is-danger' : ''}">${icon(danger ? 'info' : 'check-circle', 24)}</span>
        <div>
          <h2 id="dialog-title">${esc(title)}</h2>
          <p>${esc(message)}</p>
        </div>
      </div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" id="dlg-cancel" type="button">${esc(cancelLabel)}</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'} btn-lg" id="dlg-confirm" type="button">${esc(confirmLabel)}</button>
      </div>`, { className: 'dialog-confirm' });
    dialog.querySelector('#dlg-cancel').addEventListener('click', () => finish(false));
    dialog.querySelector('#dlg-confirm').addEventListener('click', () => finish(true));
    dialog.addEventListener('close', () => finish(false));
  });
}

// --- Boot & shell -----------------------------------------------------------------------------
async function boot() {
  try {
    const response = await fetch('/data/curriculum.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`课程数据加载失败（HTTP ${response.status}）`);
    const raw = await response.json();
    initData(raw);
    store.initStore();
    initSpeech(handleVoicesChanged);
    renderShell();
    bindGlobalEvents();
    window.addEventListener('popstate', handlePopState);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    renderRoute();
    registerServiceWorker();
  } catch (err) {
    console.error(err);
    showFatal(err);
  }
}

function showFatal(err) {
  appEl.innerHTML = `
    <div class="fatal-screen">
      <img class="empty-mascot" src="/img/pet/think.webp" alt="鲸鱼娘在思考" width="190" height="243">
      <span class="eyebrow">CONNECTION LOST · 连接中断</span>
      <h1>课程加载失败</h1>
      <p class="mascot-whisper">鲸鱼娘：课程数据没加载出来，检查一下网络，我们再试一次吧。</p>
      <p>${esc(err && err.message ? err.message : '请检查网络连接后重试。')}</p>
      <button class="btn btn-primary btn-lg" type="button" onclick="location.reload()">${icon('refresh', 18)} 重新加载</button>
    </div>`;
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('[DevLingo] Service worker registration skipped:', err);
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

function renderShell() {
  appEl.innerHTML = `
    <div class="app-shell" id="shell">
      <aside class="sidebar" aria-label="侧边导航">
        <div class="sidebar-glow" aria-hidden="true"></div>
        <a class="brand brand-side" href="/" data-link aria-label="DevLingo 首页">
          <span class="brand-mark" aria-hidden="true">&gt;_</span>
          <span class="brand-copy"><strong>Dev<span>Lingo</span></strong><small>工程师英语</small></span>
        </a>
        <nav class="side-nav" id="side-nav" aria-label="主导航"></nav>
        <div class="side-spacer"></div>
        <div class="side-tip">
          <span class="eyebrow eyebrow-light">ENGINEER'S MINDSET · 工程师心态</span>
          <button class="side-quote" type="button" data-action="say" data-say="Aim to be understood, not perfect." aria-label="朗读英文格言">
            <span class="side-quote-en">“Aim to be understood, not perfect.”</span>${icon('volume', 14)}
          </button>
          <span>先让对方听懂，再追求完美。</span>
        </div>
        <div class="side-foot" id="side-foot"></div>
      </aside>
      <div class="app-main">
        <header class="mobile-header" id="mobile-header"></header>
        <main class="main" id="main" tabindex="-1"></main>
      </div>
      <nav class="tabbar" id="tabbar" aria-label="底部导航"></nav>
    </div>`;
  shell = document.getElementById('shell');
  mainEl = document.getElementById('main');
  sidebarNav = document.getElementById('side-nav');
  sidebarFoot = document.getElementById('side-foot');
  mobileHeaderEl = document.getElementById('mobile-header');
  tabbarEl = document.getElementById('tabbar');
}

function updateChrome(activePath) {
  const state = store.getState();
  const daily = store.getDailyInfo();
  const due = store.getDueCount();
  const level = getCurrentLevelInfo(state);

  sidebarNav.innerHTML = NAV_ITEMS.map((item) => {
    const active = item.path === activePath;
    const badge = item.badge === 'due' && due > 0 ? `<span class="nav-badge">${due > 99 ? '99+' : due}</span>` : '';
    return `<a class="side-link${active ? ' is-active' : ''}" href="${item.path}" data-link${active ? ' aria-current="page"' : ''}>
      ${icon(item.icon, 20)}<span>${item.label}</span>${badge}
    </a>`;
  }).join('');

  const initial = esc(String(state.name || '工').trim().slice(0, 1).toUpperCase());
  sidebarFoot.innerHTML = `
    <a class="side-user" href="/profile" data-link aria-label="查看我的资料">
      <span class="avatar avatar-sm">${initial}</span>
      <span class="side-user-copy"><strong>${esc(state.name)}</strong><small>${esc(level.id)} ${esc(level.name)} · 当前</small></span>
      ${icon('chevron-right', 16)}
    </a>`;

  mobileHeaderEl.innerHTML = `
    <a class="brand brand-mobile" href="/" data-link aria-label="DevLingo 首页">
      <span class="brand-mark" aria-hidden="true">&gt;_</span>
      <strong>Dev<span>Lingo</span></strong>
    </a>
    <div class="mobile-stats">
      <span class="stat-chip stat-streak" title="连续学习天数">${icon('flame', 16)} ${daily.streak}</span>
      <span class="stat-chip stat-gem" title="宝石">${icon('gem', 16)} ${formatNumber(daily.gems)}</span>
    </div>`;

  tabbarEl.innerHTML = NAV_ITEMS.map((item) => {
    const active = item.path === activePath;
    const badge = item.badge === 'due' && due > 0 ? `<span class="tab-badge">${due > 99 ? '99+' : due}</span>` : '';
    return `<a class="tab-link${active ? ' is-active' : ''}" href="${item.path}" data-link${active ? ' aria-current="page"' : ''}>
      <span class="tab-icon">${icon(item.icon, 22)}${badge}</span>
      <span>${item.short}</span>
    </a>`;
  }).join('');
}

// --- Routing ----------------------------------------------------------------------------------
function navigate(path, options = {}) {
  const target = path || '/';
  if (options.replace) history.replaceState({}, '', target);
  else history.pushState({}, '', target);
  renderRoute();
}

function renderRoute() {
  if (!mainEl) return;
  closeAnyDialog('route');
  clearPetTimer();
  if (currentCleanup) {
    try { currentCleanup(); } catch (err) { /* noop */ }
    currentCleanup = null;
  }
  const path = normalizePath(location.pathname);

  if (path.startsWith('/lesson/')) {
    const id = decodeURIComponent(path.slice('/lesson/'.length));
    startLessonRoute(id);
    return;
  }
  if (path === '/review/session') {
    startReviewSessionRoute();
    return;
  }

  if (currentSession) {
    currentSession.destroy();
    currentSession = null;
  }
  stopSpeaking();
  document.body.classList.remove('in-lesson');
  shell.classList.remove('is-focus');
  store.settleDaily();
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });

  if (path === '/') {
    renderHome();
    updateChrome('/');
    document.title = '学习路径 · DevLingo';
  } else if (path === '/review') {
    renderReview();
    updateChrome('/review');
    document.title = '复习站 · DevLingo';
  } else if (path === '/vocab') {
    renderVocab();
    updateChrome('/vocab');
    document.title = '词库 · DevLingo';
  } else if (path === '/pet') {
    renderPet();
    updateChrome('/pet');
    document.title = '鲸鱼娘小屋 · DevLingo';
  } else if (path === '/profile') {
    renderProfile();
    updateChrome('/profile');
    document.title = '我的 · DevLingo';
  } else {
    renderNotFound();
    updateChrome('');
    document.title = '页面未找到 · DevLingo';
  }
}

function handlePopState() {
  if (currentSession && !currentSession.finished) {
    const leave = window.confirm('要退出本次练习吗？当前进度不会保存。');
    if (!leave) {
      history.pushState({}, '', currentSession.path);
      return;
    }
  }
  if (currentSession) {
    currentSession.destroy();
    currentSession = null;
  }
  renderRoute();
}

function handleVisibilityChange() {
  if (document.hidden || currentSession) return;
  if (store.settleDaily()) renderRoute();
}

// --- Session wiring ---------------------------------------------------------------------------
function saveReviewPayload(payload) {
  try { sessionStorage.setItem(REVIEW_PAYLOAD_KEY, JSON.stringify(payload)); } catch (err) { /* noop */ }
}

function readReviewPayload() {
  try {
    const raw = sessionStorage.getItem(REVIEW_PAYLOAD_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

function clearReviewPayload() {
  try { sessionStorage.removeItem(REVIEW_PAYLOAD_KEY); } catch (err) { /* noop */ }
}

function startLessonRoute(id) {
  if (currentSession) {
    currentSession.destroy();
    currentSession = null;
  }
  const lesson = getLesson(id);
  if (!lesson) {
    history.replaceState({}, '', '/');
    renderRoute();
    showToast('没有找到这节课，已返回学习路径。', 'error');
    return;
  }
  const state = store.getState();
  if (!isLessonUnlocked(id, state.progress)) {
    history.replaceState({}, '', '/');
    renderRoute();
    showToast('先完成前面的课程，才能解锁这一课。');
    return;
  }
  enterSession({
    mode: 'normal',
    lessonId: id,
    items: lesson.exercises.map((_, index) => ({ lessonId: id, index })),
    path: `/lesson/${id}`,
    returnPath: '/',
  });
}

function enterSession({ mode, lessonId = null, items, path, returnPath }) {
  if (currentSession) {
    currentSession.destroy();
    currentSession = null;
  }
  closeAnyDialog('session');
  stopSpeaking();
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  if (normalizePath(location.pathname) !== normalizePath(path)) {
    history.replaceState({}, '', path);
  }
  document.body.classList.add('in-lesson');
  shell.classList.add('is-focus');
  currentSession = new LessonSession({
    root: mainEl,
    mode,
    lessonId,
    items,
    onExit: () => leaveSession(returnPath, true),
    onRequestExit: () => confirmDialog({
      title: '要退出本次练习吗？',
      message: '当前进度不会保存。做错的题仍会保留在复习计划中，之后可以重新开始。',
      confirmLabel: '退出练习',
      cancelLabel: '继续学习',
      danger: true,
    }),
    onNavigate: (target) => leaveSession(target, false),
    onRetry: () => {
      if (currentSession) {
        currentSession.destroy();
        currentSession = null;
      }
      renderRoute();
    },
    onComplete: () => {
      // The chrome is refreshed when the learner leaves the result screen.
    },
  });
  currentSession.path = path;
}

function leaveSession(target, replace = false) {
  if (currentSession) {
    currentSession.destroy();
    currentSession = null;
  }
  document.body.classList.remove('in-lesson');
  shell.classList.remove('is-focus');
  if (normalizePath(location.pathname) === '/review/session') clearReviewPayload();
  navigate(target || '/', { replace });
}

function startReviewSessionRoute() {
  if (currentSession) {
    currentSession.destroy();
    currentSession = null;
  }
  const payload = readReviewPayload();
  if (!payload || !Array.isArray(payload.items) || !payload.items.length) {
    history.replaceState({}, '', '/review');
    renderRoute();
    showToast('复习会话已失效，请重新开始。');
    return;
  }
  const items = payload.items
    .map((it) => ({ lessonId: it.lessonId, index: Number(it.index), key: it.key }))
    .filter((it) => {
      const lesson = getLesson(it.lessonId);
      return lesson && lesson.exercises[it.index];
    });
  if (!items.length) {
    clearReviewPayload();
    history.replaceState({}, '', '/review');
    renderRoute();
    return;
  }
  const mode = payload.mode === 'practice' ? 'practice' : 'review';
  enterSession({ mode, lessonId: null, items, path: '/review/session', returnPath: '/review' });
}

// --- Global events & actions ------------------------------------------------------------------
function bindGlobalEvents() {
  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('input', handleDocumentInput);
  document.addEventListener('change', handleDocumentChange);
  document.addEventListener('devlingo:toast', (event) => showToast(event.detail || ''));
}

function handleDocumentClick(event) {
  const target = event.target;
  if (!target || !(target instanceof Element)) return;

  // Click on the dialog backdrop closes it.
  const dialog = target.closest('dialog');
  if (dialog && target === dialog) {
    dialog.close('cancel');
    return;
  }

  const link = target.closest('a[data-link]');
  if (link && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && link.target !== '_blank') {
    event.preventDefault();
    const href = link.getAttribute('href') || '/';
    if (activeDialog) closeAnyDialog('link');
    navigate(href);
    return;
  }

  const actionEl = target.closest('[data-action]');
  if (actionEl) {
    event.preventDefault();
    handleAction(actionEl, event);
  }
}

function handleDocumentInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === 'vocab-search') {
    ui.vocabQuery = target.value || '';
    renderVocabList();
  } else if (target.id === 'rate-range') {
    const value = Number(target.value);
    store.updateSettings({ rate: value });
    const label = document.getElementById('rate-value');
    if (label) label.textContent = `${value.toFixed(2)}×`;
  }
}

async function handleDocumentChange(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === 'voice-select') {
    store.updateSettings({ voiceURI: target.value || '' });
    showToast(target.value ? '已切换朗读语音，试听一下效果吧。' : '将按口音自动选择朗读语音。', 'success');
    sayText('Hi! This is how I sound. Ready to get started?');
  } else if (target.id === 'import-file') {
    const file = target.files && target.files[0];
    target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('备份文件过大（上限 2 MB）。', 'error');
      return;
    }
    try {
      const text = await file.text();
      const raw = JSON.parse(text);
      store.importState(raw);
      closeAnyDialog('imported');
      showToast('备份导入成功，学习进度已恢复。', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      showToast(err && err.message ? err.message : '导入失败，请检查备份文件。', 'error');
    }
  }
}

function handleVoicesChanged() {
  const select = document.getElementById('voice-select');
  if (!select) return;
  const current = store.getState().settings.voiceURI;
  select.innerHTML = voiceOptionsHTML(current);
  select.value = voicesContain(current) ? current : '';
}

function voicesContain(uri) {
  if (!uri) return false;
  return getEnglishVoices().some((v) => v.voiceURI === uri);
}

function handleAction(el, event) {
  const action = el.dataset.action;
  switch (action) {
    case 'open-lesson':
      openLessonPreview(el.dataset.lesson);
      break;
    case 'open-guide':
      openUnitGuide(el.dataset.unit);
      break;
    case 'open-placement':
      openPlacementDialog();
      break;
    case 'close-dialog':
      closeAnyDialog('dismiss');
      break;
    case 'start-lesson': {
      const id = el.dataset.lesson;
      closeAnyDialog('start');
      if (id) navigate(`/lesson/${id}`);
      break;
    }
    case 'say':
      sayText(el.dataset.say || '', false);
      break;
    case 'say-slow':
      sayText(el.dataset.say || '', true);
      break;
    case 'mascot-talk': {
      const mood = el.dataset.mood || 'home';
      const lines = MASCOT_LINES[mood] || MASCOT_LINES.home;
      const next = (Number(el.dataset.line || 0) + 1) % lines.length;
      el.dataset.line = String(next);
      el.innerHTML = mascotLineHTML(lines[next]);
      el.setAttribute('aria-label', `听鲸鱼娘说话：${lines[next].en}`);
      el.classList.remove('is-pop');
      void el.offsetWidth;
      el.classList.add('is-pop');
      const art = el.closest('.hero-art') || el.closest('.page-head-art');
      if (art) {
        art.classList.remove('is-talking');
        void art.offsetWidth;
        art.classList.add('is-talking');
        setTimeout(() => art.classList.remove('is-talking'), 760);
      }
      sayText(lines[next].en, false);
      break;
    }
    case 'pet-care':
      performPetCare(el.dataset.care || '');
      break;
    case 'pet-preview':
      previewPetState(el.dataset.state || 'idle');
      break;
    case 'vocab-filter':
      ui.vocabFilter = el.dataset.filter || 'all';
      refreshVocab();
      break;
    case 'vocab-clear':
      ui.vocabFilter = 'all';
      ui.vocabQuery = '';
      refreshVocab();
      break;
    case 'vocab-mastered': {
      const term = el.dataset.term || '';
      const entry = store.toggleVocabMastered(term);
      if (entry && entry.mastered) showToast(`已掌握「${term}」`, 'success');
      refreshVocab();
      break;
    }
    case 'vocab-favorite': {
      store.toggleVocabFavorite(el.dataset.term || '');
      refreshVocab();
      break;
    }
    case 'custom-mastered': {
      const word = store.toggleCustomWordFlag(el.dataset.id || '', 'mastered');
      if (word && word.mastered) showToast(`已掌握「${word.term}」`, 'success');
      refreshVocab();
      break;
    }
    case 'custom-favorite':
      store.toggleCustomWordFlag(el.dataset.id || '', 'favorite');
      refreshVocab();
      break;
    case 'delete-custom-word':
      confirmDialog({
        title: '删除这个生词？',
        message: '删除后无法恢复，课程词汇不受影响。',
        confirmLabel: '删除生词',
        cancelLabel: '保留',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        store.deleteCustomWord(el.dataset.id || '');
        refreshVocab();
        showToast('生词已删除。');
      });
      break;
    case 'open-add-word':
      openAddWordDialog();
      break;
    case 'start-review':
      startReviewNow();
      break;
    case 'start-practice':
      startPracticeNow();
      break;
    case 'set-goal': {
      const goal = Number(el.dataset.goal);
      if (store.setDailyGoal(goal)) {
        rerenderKeepScroll(renderProfile);
        updateChrome('/profile');
        showToast(`每日目标已更新为 ${goal} XP。`, 'success');
      }
      break;
    }
    case 'set-accent': {
      const accent = el.dataset.accent;
      if (accent === 'en-US' || accent === 'en-GB') {
        store.updateSettings({ accent });
        rerenderKeepScroll(renderProfile);
        showToast(accent === 'en-GB' ? '已切换为英音示范与语音识别。' : '已切换为美音示范与语音识别。', 'success');
      }
      break;
    }
    case 'toggle-setting': {
      const key = el.dataset.key;
      if (key !== 'autoPlay' && key !== 'sfx') break;
      const next = !store.getState().settings[key];
      store.updateSettings({ [key]: next });
      el.classList.toggle('is-on', next);
      el.setAttribute('aria-checked', next ? 'true' : 'false');
      if (key === 'sfx' && next) playSfx('correct', true);
      break;
    }
    case 'refresh-voices': {
      const voices = refreshVoices();
      rerenderKeepScroll(renderProfile);
      showToast(voices.length ? `已刷新，找到 ${voices.length} 个英语语音。` : '暂未获取到英语语音，将使用系统默认语音朗读。');
      break;
    }
    case 'test-voice':
      sayText('Hello! This is how your English voice sounds. Ready to get started?');
      break;
    case 'edit-name':
      openEditNameDialog();
      break;
    case 'export-data':
      exportData();
      break;
    case 'import-data': {
      const input = document.getElementById('import-file');
      if (input) input.click();
      break;
    }
    case 'reset-data':
      confirmDialog({
        title: '重置全部学习数据？',
        message: '这会清空课程进度、XP、连续天数、词库、复习计划与设置，且无法撤销。建议先导出备份。',
        confirmLabel: '确认重置',
        cancelLabel: '再想想',
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        store.resetAll();
        ui.vocabFilter = 'all';
        ui.vocabQuery = '';
        navigate('/', { replace: true });
        showToast('学习数据已重置，可以重新开始了。');
      });
      break;
    default:
      break;
  }
}

function rerenderKeepScroll(fn) {
  const y = window.scrollY;
  fn();
  window.scrollTo(0, y);
}

// =============================================================================================
// WHALE GIRL'S ROOM · 鲸鱼娘互动小屋
// =============================================================================================
function petDefaultState() {
  const hour = new Date().getHours();
  return hour >= 23 || hour < 6 ? 'sleepy' : 'idle';
}

// Default state or a need-aware idle line when one of the stats is low.
function petIdleStateInfo(pet) {
  if (petDefaultState() === 'sleepy') return PET_STATES.sleepy;
  if (pet.fullness <= 28) {
    return {
      ...PET_STATES.idle,
      en: "I'm a little hungry... could I have a fish rice ball?",
      zh: '我有一点饿了…可以吃个小鱼饭团吗？',
    };
  }
  if (pet.cleanliness <= 28) {
    return {
      ...PET_STATES.idle,
      en: 'Everything feels a little dusty. Shall we clean up?',
      zh: '感觉灰扑扑的…我们打扫一下好不好？',
    };
  }
  if (pet.mood <= 38) {
    return {
      ...PET_STATES.idle,
      en: 'I could really use a little pat right now.',
      zh: '我现在好想被摸摸头呀。',
    };
  }
  return PET_STATES.idle;
}

function petBannerHTML(pet) {
  let title = '鲸鱼娘在等你来玩';
  let prompt = '喂食、打扫、捏捏脸、摸摸头，解锁鲸鱼娘的更多表情与可爱反应。';
  const avatar = '/img/pet/avatar.png';
  if (pet.fullness < 35) {
    title = '鲸鱼娘饿得肚子咕咕叫';
    prompt = '她的小鱼饭团已经准备好啦，去小屋喂她吃饭吧！';
  } else if (pet.cleanliness < 35) {
    title = '鲸鱼娘想打扫小屋';
    prompt = '地上有好多小灰尘，拿起扫帚和她一起把房间变亮晶晶吧。';
  } else if (pet.mood < 45) {
    title = '鲸鱼娘想要一个摸摸头';
    prompt = '摸摸头或者轻轻捏捏脸，鲸鱼娘的心情就会好起来。';
  }
  return `
    <section class="pet-banner" aria-label="鲸鱼娘小屋入口">
      <div class="pet-banner-art">
        <span class="pet-banner-ring" aria-hidden="true"></span>
        <img src="${avatar}" alt="" width="76" height="76">
        <span class="pet-banner-heart" aria-hidden="true">${icon('heart', 14)}</span>
      </div>
      <div class="pet-banner-copy">
        <span class="eyebrow eyebrow-light">WHALE GIRL'S ROOM · 鲸鱼娘的小屋</span>
        <h2>${esc(title)}</h2>
        <p>${esc(prompt)}</p>
        <div class="pet-banner-stats">
          <span class="pet-mini-stat"><b>${icon('fish', 14)} 饱食</b><i><em style="width:${pet.fullness}%"></em></i><strong>${pet.fullness}</strong></span>
          <span class="pet-mini-stat"><b>${icon('sparkles', 14)} 清洁</b><i><em style="width:${pet.cleanliness}%"></em></i><strong>${pet.cleanliness}</strong></span>
          <span class="pet-mini-stat"><b>${icon('heart', 14)} 亲密度</b><strong>Lv.${pet.level}</strong></span>
        </div>
      </div>
      <a class="btn btn-lime pet-banner-btn" href="/pet" data-link>进入小屋 ${icon('arrow-right', 18)}</a>
    </section>`;
}

function petStatHTML(key, pet) {
  const icons = { fullness: 'fish', cleanliness: 'broom', mood: 'smile' };
  const labels = { fullness: '饱食度', cleanliness: '清洁度', mood: '心情' };
  const value = pet[key];
  return `
    <div class="pet-stat pet-stat-${key}${value < 30 ? ' is-low' : ''}" data-stat="${key}">
      <div class="pet-stat-head">
        <span class="pet-stat-label">${icon(icons[key], 15)} ${labels[key]}</span>
        <strong id="pet-val-${key}">${value}</strong>
      </div>
      <div class="pet-stat-bar"><i id="pet-bar-${key}" style="width:${value}%"></i></div>
    </div>`;
}

function renderPet() {
  clearPetTimer();
  currentCleanup = clearPetTimer;
  const pet = store.getPetInfo();
  const defaultId = petDefaultState();
  const initialId = defaultId === 'sleepy' ? 'sleepy' : 'idle';
  const line = petIdleStateInfo(pet);
  const bubbles = Array.from({ length: 12 }, (_, i) => (
    `<i style="--x:${(i * 37 + 8) % 94}%;--s:${8 + ((i * 7) % 22)}px;--d:${(7 + ((i * 1.9) % 7)).toFixed(1)}s;--delay:-${((i * 2.3) % 11).toFixed(1)}s;--o:${(0.22 + (i % 4) * 0.12).toFixed(2)}"></i>`
  )).join('');
  const actions = [
    { id: 'feed', icon: 'fish', title: '喂食', sub: '小鱼饭团 +24 饱食' },
    { id: 'clean', icon: 'broom', title: '打扫', sub: '泡泡清洁 +28 清洁' },
    { id: 'pinch', icon: 'hand', title: '捏捏脸', sub: '软乎乎 +3 亲密度' },
    { id: 'pat', icon: 'heart', title: '摸摸头', sub: '治愈 +10 心情' },
  ];

  mainEl.innerHTML = `
    <div class="page pet-page">
      <header class="page-head pet-head">
        <div>
          <span class="eyebrow">WHALE GIRL'S ROOM · 鲸鱼娘的小屋</span>
          <h1>鲸鱼娘的小屋</h1>
          <p>喂食、打扫、捏捏脸、摸摸头，解锁鲸鱼娘的各种表情与互动反应，慢慢提升亲密度。</p>
        </div>
        <div class="pet-head-badges">
          <span class="pet-bond-badge">${icon('heart', 16)} 亲密度 <strong id="pet-bond-val">${pet.bond}</strong></span>
          <span class="pet-level-badge" id="pet-level-val">Lv.${pet.level}</span>
        </div>
      </header>

      <div class="pet-layout">
        <section class="pet-stage card" id="pet-stage" data-mood="${initialId}" aria-label="鲸鱼娘互动舞台">
          <div class="pet-ocean" aria-hidden="true">${bubbles}</div>
          <button class="pet-speech mascot-bubble" id="pet-speech" type="button" data-action="say" data-say="${esc(line.en)}" aria-label="听鲸鱼娘说话：${esc(line.en)}" title="点击朗读英文">
            ${mascotLineHTML(line)}
          </button>
          <div class="pet-figure-wrap">
            <span class="pet-halo" aria-hidden="true"></span>
            <img id="pet-figure" class="pet-figure" src="${PET_STATES[initialId].img}" alt="鲸鱼娘 · ${PET_STATES[initialId].name}" width="640" height="820">
            <div class="pet-fx" id="pet-fx" aria-hidden="true"></div>
          </div>
          <div class="pet-nameplate">
            <strong>鲸鱼娘</strong>
            <span id="pet-bond-progress">Lv.${pet.level} · 距离下一级还差 ${pet.nextLevelAt} 点亲密度</span>
          </div>
        </section>

        <aside class="pet-care card" aria-label="照顾鲸鱼娘">
          <div class="card-head">
            <h3>${icon('heart', 18)} 照顾鲸鱼娘</h3>
            <span class="card-note">每次互动增加亲密度</span>
          </div>
          <div class="pet-stats">
            ${petStatHTML('fullness', pet)}
            ${petStatHTML('cleanliness', pet)}
            ${petStatHTML('mood', pet)}
          </div>
          <div class="pet-actions">
            ${actions.map((a) => `
              <button class="pet-action pet-action-${a.id}" type="button" data-action="pet-care" data-care="${a.id}">
                <span class="pet-action-icon">${icon(a.icon, 24)}</span>
                <span class="pet-action-copy"><strong>${a.title}</strong><small>${a.sub}</small></span>
              </button>`).join('')}
          </div>
          <p class="pet-tip">${icon('lightbulb', 14)} 鲸鱼娘会随着时间慢慢饿、变脏、心情下降；常来小屋看看她，互动还会升级亲密度等级。</p>
          <div class="pet-care-counts">
            <span>${icon('fish', 14)} 喂食 <b id="pet-count-feed">${pet.counts.feed}</b> 次</span>
            <span>${icon('broom', 14)} 打扫 <b id="pet-count-clean">${pet.counts.clean}</b> 次</span>
            <span>${icon('hand', 14)} 捏脸 <b id="pet-count-pinch">${pet.counts.pinch}</b> 次</span>
            <span>${icon('heart', 14)} 摸头 <b id="pet-count-pat">${pet.counts.pat}</b> 次</span>
          </div>
        </aside>
      </div>

      <section class="pet-gallery-sec">
        <div class="section-head">
          <div>
            <span class="eyebrow">EXPRESSIONS & INTERACTIONS</span>
            <h2>表情与互动图鉴</h2>
          </div>
          <span class="count-pill">${PET_STATE_ORDER.length} 种状态</span>
        </div>
        <div class="pet-gallery">
          ${PET_STATE_ORDER.map((id) => {
            const st = PET_STATES[id];
            return `
              <button class="pet-card${id === initialId ? ' is-active' : ''}" type="button" data-action="pet-preview" data-state="${id}">
                <span class="pet-card-img"><img src="${st.img}" alt="鲸鱼娘 · ${esc(st.name)}" loading="lazy" width="320" height="410"></span>
                <span class="pet-card-copy"><strong>${st.name}</strong><small>${st.desc}</small></span>
              </button>`;
          }).join('')}
        </div>
      </section>
    </div>`;
}

function updatePetStatsDom(pet) {
  ['fullness', 'cleanliness', 'mood'].forEach((key) => {
    const bar = document.getElementById(`pet-bar-${key}`);
    const val = document.getElementById(`pet-val-${key}`);
    const box = document.querySelector(`.pet-stat[data-stat="${key}"]`);
    if (bar) bar.style.width = `${pet[key]}%`;
    if (val) val.textContent = String(pet[key]);
    if (box) box.classList.toggle('is-low', pet[key] < 30);
  });
  const bond = document.getElementById('pet-bond-val');
  const level = document.getElementById('pet-level-val');
  const progress = document.getElementById('pet-bond-progress');
  if (bond) bond.textContent = String(pet.bond);
  if (level) level.textContent = `Lv.${pet.level}`;
  if (progress) progress.textContent = `Lv.${pet.level} · 距离下一级还差 ${pet.nextLevelAt} 点亲密度`;
  ['feed', 'clean', 'pinch', 'pat'].forEach((key) => {
    const el = document.getElementById(`pet-count-${key}`);
    if (el) el.textContent = String(pet.counts[key]);
  });
}

function setPetStage(stateId, line) {
  const st = PET_STATES[stateId] || PET_STATES.idle;
  const useLine = line || st;
  const stage = document.getElementById('pet-stage');
  const figure = document.getElementById('pet-figure');
  const speech = document.getElementById('pet-speech');
  if (!stage || !figure) return;
  figure.src = st.img;
  figure.alt = `鲸鱼娘 · ${st.name}`;
  figure.classList.remove('is-switching');
  void figure.offsetWidth;
  figure.classList.add('is-switching');
  if (speech) {
    speech.dataset.say = useLine.en;
    speech.setAttribute('aria-label', `听鲸鱼娘说话：${useLine.en}`);
    speech.innerHTML = mascotLineHTML(useLine);
    speech.classList.remove('is-pop');
    void speech.offsetWidth;
    speech.classList.add('is-pop');
  }
  stage.dataset.mood = stateId;
  stage.classList.remove('is-reacting');
  void stage.offsetWidth;
  stage.classList.add('is-reacting');
  document.querySelectorAll('.pet-gallery .pet-card').forEach((card) => {
    card.classList.toggle('is-active', card.dataset.state === stateId);
  });
}

function showPetFx(items) {
  const layer = document.getElementById('pet-fx');
  if (!layer) return;
  items.forEach((text, i) => {
    const el = document.createElement('span');
    const isGain = /^[+＋]/.test(text);
    el.className = `pet-fx-item${isGain ? ' is-gain' : ''}`;
    el.textContent = text;
    el.style.left = `${32 + ((i * 17 + Math.random() * 14) % 42)}%`;
    el.style.top = '46%';
    el.style.setProperty('--fx-x', `${Math.round((Math.random() * 2 - 1) * 90)}px`);
    el.style.animationDelay = `${(i * 0.07).toFixed(2)}s`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1900);
  });
}

function returnPetToIdle() {
  if (normalizePath(location.pathname) !== '/pet' || !document.getElementById('pet-stage')) return;
  const latest = store.getPetInfo();
  setPetStage(petDefaultState() === 'sleepy' ? 'sleepy' : 'idle', petIdleStateInfo(latest));
}

function performPetCare(action) {
  const cfg = PET_ACTION_UI[action];
  if (!cfg) return;
  const result = store.carePet(action);
  if (!result) return;
  const info = result.info;
  const st = PET_STATES[cfg.state];
  const gainTexts = Object.keys(result.gain)
    .filter((key) => result.gain[key] > 0)
    .map((key) => `+${result.gain[key]} ${PET_STAT_LABELS[key] || key}`);
  if (normalizePath(location.pathname) !== '/pet' || !document.getElementById('pet-stage')) return;
  updatePetStatsDom(info);
  setPetStage(cfg.state, st);
  showPetFx([...cfg.fx, ...gainTexts, ...(result.leveledUp ? [`Lv.${info.level} 升级啦`] : [])]);
  playSfx(cfg.sfx, store.getState().settings.sfx);
  sayText(st.en, false);
  clearPetTimer();
  petRevertTimer = setTimeout(() => {
    petRevertTimer = null;
    returnPetToIdle();
  }, 3400);
}

function previewPetState(stateId) {
  const st = PET_STATES[stateId];
  const stage = document.getElementById('pet-stage');
  if (!st || !stage) return;
  clearPetTimer();
  setPetStage(stateId, st);
  playSfx('tap', store.getState().settings.sfx);
  stage.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
  petRevertTimer = setTimeout(() => {
    petRevertTimer = null;
    returnPetToIdle();
  }, 5200);
}

// =============================================================================================
// HOME / LEARNING PATH
// =============================================================================================
function renderHome() {
  const state = store.getState();
  const active = getActiveLesson(state.progress);
  const daily = store.getDailyInfo();
  const due = store.getDueCount();
  const phrase = getDailyPhrase();
  const summary = getStatsSummary();
  const pet = store.getPetInfo();

  mainEl.innerHTML = `
    <div class="page home-page">
      ${heroHTML(active, daily, state)}
      ${petBannerHTML(pet)}
      <div class="home-grid">
        <div class="home-main">
          <div class="section-head">
            <div>
              <span class="eyebrow">LEARNING PATH</span>
              <h2>学习路径</h2>
            </div>
            <button class="link-btn" type="button" data-action="open-placement">${icon('sliders', 16)} 调整学习起点</button>
          </div>
          <div class="units">
            ${units.map((u) => unitHTML(u, active, state)).join('')}
          </div>
          <footer class="home-foot">
            <span>${icon('terminal', 16)} DevLingo · 写给工程师的英语进阶课</span>
            <span>${summary.totalLessons} 节课 · ${summary.totalExercises} 道练习 · 约 ${summary.totalMinutes} 分钟 · ${levels.length} 个级别</span>
          </footer>
        </div>
        <aside class="home-rail" aria-label="今日概览">
          ${goalCardHTML(daily, state)}
          ${reviewCardHTML(due, active)}
          ${phraseCardHTML(phrase)}
        </aside>
      </div>
    </div>`;

  const activeNow = getActiveLesson(store.getState().progress);
  if (activeNow && activeNow.unitNumber >= 2) {
    setTimeout(() => {
      if (currentSession || normalizePath(location.pathname) !== '/') return;
      const node = mainEl.querySelector('.path-node.is-current');
      if (node) {
        const behavior = prefersReducedMotion() || activeNow.unitNumber >= 5 ? 'auto' : 'smooth';
        node.scrollIntoView({ behavior, block: 'center' });
      }
    }, 260);
  }
}

function heroHTML(active, daily, state) {
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 5 ? '夜深了' : hour < 11 ? '早上好' : hour < 13 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
  const dateLabel = `${now.getMonth() + 1}月${now.getDate()}日 · 周${'日一二三四五六'[now.getDay()]}`;
  const level = getCurrentLevelInfo(state);
  const stats = store.getStats();

  let eyebrow;
  let title;
  let lead;
  let cta;
  let secondary;
  if (active) {
    const unit = getUnit(active.unitId);
    eyebrow = `${dateLabel} · ${level.id} ${level.name}`;
    title = `${greeting}，${esc(state.name)}。<br><span class="hero-em">把英语练成你的技术栈。</span>`;
    lead = `下一课：<strong>${esc(active.title)}</strong> · 第 ${unit.number} 单元 · 约 ${active.minutes} 分钟`;
    cta = `<a class="btn btn-lime btn-lg" href="/lesson/${active.id}" data-link>${stats.completedCount === 0 && stats.testedOutCount === 0 ? '开始第一课' : '继续学习'} ${icon('arrow-right', 18)}</a>`;
    secondary = `<a class="hero-link" href="/review" data-link>${icon('repeat', 16)} ${stats.dueCount > 0 ? `复习站 · ${stats.dueCount} 题待巩固` : '复习站'}</a>`;
  } else {
    eyebrow = `${dateLabel} · 全部课程已通关`;
    title = `所有课程已通关。<br><span class="hero-em">让表达保持手感。</span>`;
    lead = `${stats.totalLessons} 节课已经全部完成。去复习站巩固，或随机练一组保持状态。`;
    cta = `<a class="btn btn-lime btn-lg" href="/review" data-link>去复习站 ${icon('arrow-right', 18)}</a>`;
    secondary = `<a class="hero-link" href="/vocab" data-link>${icon('book', 16)} 翻翻词库</a>`;
  }

  const completedPct = stats.totalLessons ? Math.round((stats.completedCount / stats.totalLessons) * 100) : 0;
  return `
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-copy">
        <span class="eyebrow eyebrow-light">${esc(eyebrow)}</span>
        <h1 id="hero-title">${title}</h1>
        <p class="hero-lead">${lead}</p>
        <div class="hero-actions">
          ${cta}
          ${secondary}
        </div>
        <div class="hero-progress">
          <span class="hero-progress-label">${icon('check-circle', 15)} 已完成 ${stats.completedCount} / ${stats.totalLessons} 课${stats.testedOutCount ? ` · 已通过 ${stats.testedOutCount} 课` : ''}<b class="hero-progress-pct">${completedPct}%</b></span>
          <span class="hero-progress-bar"><i style="width:${completedPct}%"></i></span>
        </div>
      </div>
      <div class="hero-art">
        <div class="hero-blob" aria-hidden="true"></div>
        <span class="hero-orbit hero-orbit-a" aria-hidden="true"></span>
        <span class="hero-orbit hero-orbit-b" aria-hidden="true"></span>
        ${mascotBubbleHTML('home', 0, 'hero-bubble')}
        <img class="hero-mascot" src="/img/pet/idle.webp" alt="鲸鱼娘，DevLingo 的二次元学习搭子" width="330" height="423">
        <span class="hero-nameplate" aria-hidden="true">鲸鱼娘<small>你的二次元学习搭子</small></span>
        <span class="float-chip chip-a" aria-hidden="true"><span class="live-dot"></span> ping · 延迟 12 ms</span>
        <span class="float-chip chip-b" aria-hidden="true">${icon('check-circle', 15)} LGTM · 可以合并</span>
      </div>
    </section>`;
}

function unitHTML(unit, active, state) {
  const doneCount = unit.lessons.filter((l) => state.progress[l.id]?.completed && !state.progress[l.id]?.testedOut).length;
  const total = unit.lessons.length;
  const unitDone = unit.lessons.every((l) => state.progress[l.id]?.completed);
  const nodes = unit.lessons.map((lesson, idx) => {
    const p = state.progress[lesson.id];
    const done = Boolean(p?.completed);
    const isActive = Boolean(active && active.id === lesson.id);
    const stateClass = done ? 'is-done' : (isActive ? 'is-current' : 'is-locked');
    const status = done
      ? (p.testedOut ? '已通过' : `最佳 ${Math.round((Number(p.bestScore) || 0) * 100)}%`)
      : (isActive ? '进行中' : '未解锁');
    const iconName = done ? 'check' : (isActive ? 'play' : 'lock');
    const offset = idx % 3;
    return `
      <div class="path-node ${stateClass} offset-${offset}">
        ${isActive ? '<span class="node-bubble">现在学</span>' : ''}
        <button class="node-btn" type="button" data-action="open-lesson" data-lesson="${lesson.id}" aria-label="第 ${idx + 1} 课 ${esc(lesson.title)}，${status}">
          ${icon(iconName, isActive ? 30 : 26)}
        </button>
        <div class="node-info">
          <span class="node-title">${idx + 1}. ${esc(lesson.title)}</span>
          <span class="node-status">${status}</span>
        </div>
      </div>`;
  }).join('');

  return `
    <section class="unit${unitDone ? ' is-unit-done' : ''}" id="unit-${unit.id}" style="--unit-color:${unit.color};--unit-tint:${unit.tint}">
      <header class="unit-head">
        <span class="unit-ghost" aria-hidden="true">${String(unit.number).padStart(2, '0')}</span>
        <div class="unit-head-copy">
          <div class="unit-kicker">
            <span>第 ${unit.number} 单元</span>
            <span class="level-badge">${unit.level}</span>
            <span class="unit-progress-text">${doneCount}/${total} 已完成</span>
            <span class="unit-mini-progress" aria-hidden="true"><i style="width:${total ? Math.round((doneCount / total) * 100) : 0}%"></i></span>
          </div>
          <h3 class="unit-title">${esc(unit.title)}<span class="unit-title-en">${esc(unit.titleEn)}<button class="title-say" type="button" data-action="say" data-say="${esc(unit.titleEn)}" aria-label="朗读 ${esc(unit.titleEn)}" title="朗读英文标题">${icon('volume', 13)}</button></span></h3>
          <p class="unit-desc">${esc(unit.description)}</p>
        </div>
        <button class="btn btn-guide" type="button" data-action="open-guide" data-unit="${unit.id}">${icon('book', 17)} 单元指南</button>
      </header>
      <div class="unit-meta">
        <span>${icon('clock', 15)} 约 ${unit.minutes} 分钟</span>
        <span>${icon('layers', 15)} ${unit.lessons.length} 节课</span>
        <span>${icon('target', 15)} ${esc(unit.focus)}</span>
      </div>
      <div class="unit-path" aria-label="${esc(unit.title)} 课程路径">${nodes}</div>
    </section>`;
}

function goalCardHTML(daily, state) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dash = (circumference * daily.pct) / 100;
  const goalMeta = store.DAILY_GOALS.find((g) => g.xp === daily.goal);
  return `
    <section class="card goal-card${daily.met ? ' is-met' : ''}" aria-label="今日目标">
      <div class="card-head">
        <h3>${icon('target', 18)} 今日目标</h3>
        <a class="card-link" href="/profile" data-link>调整${goalMeta ? ` · ${goalMeta.label}` : ''}</a>
      </div>
      <div class="goal-ring-wrap">
        <svg class="goal-ring" viewBox="0 0 110 110" role="img" aria-label="今日目标完成 ${daily.pct}%">
          <defs>
            <linearGradient id="goalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#0c845a"></stop>
              <stop offset="55%" stop-color="#1fc795"></stop>
              <stop offset="100%" stop-color="#c8f36b"></stop>
            </linearGradient>
          </defs>
          <circle class="goal-ring-track" cx="55" cy="55" r="${radius}"></circle>
          <circle class="goal-ring-fill" cx="55" cy="55" r="${radius}" stroke-dasharray="${dash.toFixed(1)} ${circumference.toFixed(1)}"></circle>
        </svg>
        <div class="goal-ring-center"><strong>${daily.xp}</strong><span>/ ${daily.goal} XP</span></div>
      </div>
      <p class="goal-msg">${daily.met ? '今日目标已达成，太棒了！' : `再获得 <strong>${daily.remaining} XP</strong> 达成今日目标`}</p>
      <div class="goal-mini-stats">
        <div><span class="mini-icon is-flame">${icon('flame', 16)}</span><strong>${daily.streak}</strong><small>连续天数</small></div>
        <div><span class="mini-icon is-gem">${icon('gem', 16)}</span><strong>${formatNumber(daily.gems)}</strong><small>宝石</small></div>
      </div>
    </section>`;
}

function reviewCardHTML(due, active) {
  const body = due > 0
    ? `<div class="review-count"><strong>${due}</strong><span>道题等待巩固</span></div>
       <p class="card-desc">按遗忘曲线安排，先清空到期复习，记得更牢。</p>
       <a class="btn btn-secondary btn-block" href="/review" data-link>${icon('repeat', 16)} 开始复习</a>`
    : `<div class="review-empty-icon">${icon('check-circle', 28)}</div>
       <p class="review-empty-title">${active ? '暂时没有到期复习' : '所有课程已完成'}</p>
       <p class="card-desc">完成新课后，重点题会自动排进复习计划。</p>
       <a class="link-btn" href="/review" data-link>查看复习计划 ${icon('arrow-right', 14)}</a>`;
  return `
    <section class="card review-card" aria-label="今日复习">
      <div class="card-head"><h3>${icon('repeat', 18)} 今日复习</h3></div>
      ${body}
    </section>`;
}

function phraseCardHTML(phrase) {
  if (!phrase) return '';
  return `
    <section class="card phrase-card" aria-label="每日一句">
      <div class="card-head">
        <h3><span class="eyebrow">DAILY PHRASE</span> 每日一句</h3>
        <span class="scene-tag">${esc(phrase.scene)}</span>
      </div>
      <button class="phrase-en" type="button" data-action="say" data-say="${esc(phrase.en)}" aria-label="朗读每日一句英文" title="点击听发音">${esc(phrase.en)}</button>
      <p class="phrase-zh">${esc(phrase.zh)}</p>
      <div class="phrase-actions">
        <button class="icon-btn icon-btn-soft" type="button" data-action="say" data-say="${esc(phrase.en)}" aria-label="朗读每日一句">${icon('volume', 18)}</button>
        <button class="link-btn" type="button" data-action="say-slow" data-say="${esc(phrase.en)}">慢速</button>
        <span>点击喇叭听发音</span>
      </div>
    </section>`;
}

// --- Lesson preview & unit guide -------------------------------------------------------------
function openLessonPreview(lessonId) {
  const lesson = getLesson(lessonId);
  if (!lesson) {
    showToast('没有找到这节课。', 'error');
    return;
  }
  const state = store.getState();
  const p = state.progress[lesson.id];
  const done = Boolean(p?.completed);
  const unlocked = isLessonUnlocked(lesson.id, state.progress);
  const unit = getUnit(lesson.unitId);
  const unitLessonIndex = unit.lessons.findIndex((l) => l.id === lesson.id) + 1;

  let body;
  if (unlocked) {
    const badge = done
      ? `${icon('star', 15)} ${p.testedOut ? '已通过' : `最佳 ${Math.round((Number(p.bestScore) || 0) * 100)}%`}`
      : '';
    body = `
      <div class="dialog-top" style="--unit-color:${unit.color};--unit-tint:${unit.tint}">
        <span class="dialog-icon">${icon(lesson.icon, 26)}</span>
        <div>
          <span class="eyebrow">第 ${unit.number} 单元 · 第 ${unitLessonIndex} 课 · ${unit.level}</span>
          <h2 id="dialog-title">${esc(lesson.title)}</h2>
          <p class="dialog-en">${esc(lesson.titleEn)}<button class="title-say title-say-dark" type="button" data-action="say" data-say="${esc(lesson.titleEn)}" aria-label="朗读 ${esc(lesson.titleEn)}" title="朗读英文标题">${icon('volume', 13)}</button></p>
        </div>
      </div>
      <p class="dialog-goal">${esc(lesson.goal)}</p>
      <div class="meta-chips">
        <span>${icon('clock', 15)} 约 ${lesson.minutes} 分钟</span>
        <span>${icon('bolt', 15)} +${done && !p.testedOut ? 5 : 10}–15 XP</span>
        <span>${icon('layers', 15)} ${lesson.exercises.length} 道练习</span>
        ${badge ? `<span>${badge}</span>` : ''}
      </div>
      <div class="dialog-vocab">
        <span class="dialog-label">本课核心词汇</span>
        <div class="mini-vocab-list">
          ${lesson.vocab.map((v) => `
            <button class="mini-vocab" type="button" data-action="say" data-say="${esc(v.term)}">
              ${icon('volume', 14)}
              <span><strong>${esc(v.term)}</strong><small>${esc(v.meaning)}</small></span>
            </button>`).join('')}
        </div>
      </div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" data-action="close-dialog">取消</button>
        <button class="btn btn-primary btn-lg" type="button" data-action="start-lesson" data-lesson="${lesson.id}">
          ${icon(done ? 'repeat' : 'play', 18)} ${done ? '再练一次' : (p ? '复习本课' : '开始学习')}
        </button>
      </div>`;
  } else {
    const active = getActiveLesson(state.progress);
    body = `
      <div class="dialog-top dialog-locked">
        <span class="dialog-icon">${icon('lock', 26)}</span>
        <div>
          <span class="eyebrow">尚未解锁</span>
          <h2 id="dialog-title">${esc(lesson.title)}</h2>
          <p class="dialog-en">先完成前面的课程，再回来解锁这一课。</p>
        </div>
      </div>
      <p class="dialog-goal">学习路径会按顺序逐步解锁。${active ? `当前需要先完成「${esc(active.title)}」。` : ''}</p>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" data-action="close-dialog">知道了</button>
        ${active ? `<button class="btn btn-primary btn-lg" type="button" data-action="start-lesson" data-lesson="${active.id}">${icon('play', 18)} 去学当前课程</button>` : ''}
      </div>`;
  }
  openDialog(body, { className: 'dialog-lesson' });
}

function openUnitGuide(unitId) {
  const unit = getUnit(unitId);
  if (!unit) return;
  const vocab = getGlossaryForUnit(unitId);
  openDialog(`
    <div class="dialog-top" style="--unit-color:${unit.color};--unit-tint:${unit.tint}">
      <span class="dialog-icon">${icon(unit.icon, 26)}</span>
      <div>
        <span class="eyebrow">第 ${unit.number} 单元 · ${unit.level}</span>
        <h2 id="dialog-title">${esc(unit.title)}</h2>
        <p class="dialog-en">${esc(unit.titleEn)}<button class="title-say title-say-dark" type="button" data-action="say" data-say="${esc(unit.titleEn)}" aria-label="朗读 ${esc(unit.titleEn)}" title="朗读英文标题">${icon('volume', 13)}</button></p>
      </div>
    </div>
    <div class="guide-section">
      <span class="dialog-label">学完你能做到</span>
      <ul class="guide-goals">
        ${unit.goals.map((g) => `<li>${icon('check-circle', 18)}<span>${esc(g)}</span></li>`).join('')}
      </ul>
    </div>
    <div class="guide-section">
      <span class="dialog-label">本单元课程</span>
      <div class="guide-lessons">
        ${unit.lessons.map((l, i) => `
          <button class="guide-lesson" type="button" data-action="open-lesson" data-lesson="${l.id}">
            <span class="guide-lesson-num">${String(i + 1).padStart(2, '0')}</span>
            <span class="guide-lesson-copy"><strong>${esc(l.title)}</strong><small>${esc(l.goal)}</small></span>
            ${icon('chevron-right', 18)}
          </button>`).join('')}
      </div>
    </div>
    <div class="guide-section">
      <span class="dialog-label">核心词汇与表达 · ${vocab.length}</span>
      <div class="guide-vocab">
        ${vocab.map((v) => `
          <button class="guide-word" type="button" data-action="say" data-say="${esc(v.term)}">
            ${icon('volume', 15)}
            <span><strong>${esc(v.term)}</strong><em>${esc(v.meaning)}</em></span>
          </button>`).join('')}
      </div>
    </div>
    <div class="dialog-actions">
      <button class="btn btn-primary btn-lg btn-block" type="button" data-action="close-dialog">知道了，开始学习</button>
    </div>`, { className: 'dialog-guide' });
}

function openPlacementDialog() {
  const state = store.getState();
  const currentIdx = Math.max(0, getLevelIndex(state.startLevel));
  const options = levels.map((level, idx) => {
    const disabled = idx < currentIdx;
    const checked = idx === currentIdx;
    let note = '';
    if (idx > currentIdx) {
      note = `将从 ${levels[idx - 1].id} 之后开始，较低级别会标记为「已通过」（不计 XP、不收集词汇）。`;
    } else if (disabled) {
      note = '这个级别已经通过，无需重选；如需从头开始，请重置学习数据。';
    }
    return `
      <label class="placement-option${disabled ? ' is-disabled' : ''}">
        <input type="radio" name="placement-level" value="${level.id}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}>
        <span class="placement-radio" aria-hidden="true"></span>
        <span class="placement-body">
          <span class="placement-title">
            <strong>${level.id} ${esc(level.name)}</strong>
            <em>${esc(level.title)}</em>
            ${disabled ? '<span class="placement-tag">已通过</span>' : checked ? '<span class="placement-tag is-current">当前起点</span>' : ''}
          </span>
          <span class="placement-desc">${esc(level.desc)}</span>
          ${note ? `<span class="placement-note">${esc(note)}</span>` : ''}
        </span>
      </label>`;
  }).join('');

  const dialog = openDialog(`
    <div class="dialog-head">
      <span class="eyebrow">PLACEMENT</span>
      <h2 id="dialog-title">调整学习起点</h2>
      <p>有基础的工程师可以直接从适合的级别开始。较低级别的课程会被标记为「已通过」，不计入 XP，也不会收集词汇。</p>
    </div>
    <form id="placement-form" novalidate>
      <div class="placement-list" role="radiogroup" aria-label="选择学习起点">${options}</div>
      <p class="form-error" id="placement-error" hidden></p>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" data-action="close-dialog">取消</button>
        <button class="btn btn-primary btn-lg" type="submit">${icon('sliders', 18)} 确认起点</button>
      </div>
    </form>`, { className: 'dialog-placement' });

  const form = dialog.querySelector('#placement-form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const levelId = String(data.get('placement-level') || '');
    const result = store.completePlacement(levelId);
    const errorEl = form.querySelector('#placement-error');
    if (!result.ok) {
      errorEl.textContent = result.message || '无法调整学习起点。';
      errorEl.hidden = false;
      return;
    }
    closeAnyDialog('placement');
    showToast(result.message || '学习起点已更新。', 'success');
    if (normalizePath(location.pathname) === '/') {
      renderRoute();
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    } else {
      navigate('/');
    }
  });
}

// =============================================================================================
// REVIEW
// =============================================================================================
function renderReview() {
  const state = store.getState();
  const dueItems = store.getDueItems();
  const dueCount = dueItems.length;
  const upcoming = store.getUpcomingReview(21);
  const weak = store.getWeakItems(5);
  const stats = store.getStats();
  const hasPractice = getPracticePool(state.progress).length > 0;

  const heroTitle = dueCount > 0
    ? `<span class="big-num">${dueCount}</span> 道题等你巩固`
    : (hasPractice ? '今日复习已清空' : '复习计划待开启');
  const heroText = dueCount > 0
    ? '优先复习到期内容，每组最多 12 题。答对会拉长下次复习间隔，答错则很快再见。'
    : (hasPractice
      ? '没有到期的题目了。来一组随机巩固保持表达手感，或去学习路径继续新课。'
      : '完成第一节课后，重点题会自动排进这里。现在先去学习路径开始吧。');
  const heroButtons = dueCount > 0
    ? `<button class="btn btn-lime btn-lg" type="button" data-action="start-review">${icon('repeat', 18)} 开始复习 · ${Math.min(dueCount, 12)} 题</button>
       ${hasPractice ? `<button class="btn btn-ghost-light btn-lg" type="button" data-action="start-practice">${icon('sparkles', 18)} 随机巩固</button>` : ''}`
    : (hasPractice
      ? `<button class="btn btn-lime btn-lg" type="button" data-action="start-practice">${icon('sparkles', 18)} 随机巩固</button>
         <a class="btn btn-ghost-light btn-lg" href="/" data-link>继续学习 ${icon('arrow-right', 18)}</a>`
      : `<a class="btn btn-lime btn-lg" href="/" data-link>去学习路径 ${icon('arrow-right', 18)}</a>`);

  const weakHtml = weak.length
    ? `<div class="weak-list">
        ${weak.map((item) => {
          const answer = getExerciseAnswer(item.exercise);
          const answerZh = getExerciseAnswerZh(item.exercise);
          return `
            <div class="weak-item">
              <span class="weak-type">${TYPE_LABELS[item.exercise.type] || '练习'}</span>
              <div class="weak-body">
                <p class="weak-en">${esc(truncate(answer, 84))}</p>
                ${answerZh ? `<p class="weak-zh">${esc(truncate(answerZh, 96))}</p>` : ''}
                <p class="weak-meta">${esc(item.lesson.title)} · 错误 ${item.wrongCount} 次</p>
              </div>
              <button class="icon-btn icon-btn-soft" type="button" data-action="say" data-say="${esc(answer)}" aria-label="朗读">${icon('volume', 17)}</button>
            </div>`;
        }).join('')}
      </div>`
    : `<div class="empty-inline">
        <span class="empty-icon">${icon('check-circle', 26)}</span>
        <p><strong>还没有易错记录</strong><span>做错的题会自动出现在这里，连续答对两次后自动移出。</span></p>
      </div>`;

  const planHtml = upcoming.length
    ? `<ul class="plan-list">
        ${upcoming.slice(0, 6).map((g) => {
          const width = Math.max(12, Math.round((g.count / Math.max(1, upcoming[0].count)) * 100));
          return `<li><span class="plan-date">${esc(formatDueDate(g.dateKey))}</span><span class="plan-bar"><i style="width:${width}%"></i></span><strong>${g.count} 题</strong></li>`;
        }).join('')}
      </ul>`
    : `<div class="empty-inline">
        <span class="empty-icon">${icon('calendar', 26)}</span>
        <p><strong>暂无后续安排</strong><span>${hasPractice ? '完成一次复习后，这里会出现下一次到期时间。' : '完成课程后，重点题会在第二天进入复习计划。'}</span></p>
      </div>`;

  mainEl.innerHTML = `
    <div class="page review-page">
      <header class="page-head">
        <div>
          <span class="eyebrow">SMART REVIEW</span>
          <h1>复习站</h1>
          <p>基于遗忘曲线，把易错表达练到条件反射。</p>
        </div>
        <div class="page-head-art">
          ${mascotBubbleHTML(dueCount > 0 ? 'review' : 'review-empty', 0, 'review-bubble')}
          <img class="page-head-mascot" src="/img/pet/think.webp" alt="鲸鱼娘正在思考复习计划" width="118" height="151">
        </div>
      </header>
      <section class="review-hero">
        <div class="review-hero-copy">
          <span class="eyebrow eyebrow-light">TODAY'S QUEUE</span>
          <h2>${heroTitle}</h2>
          <p>${esc(heroText)}</p>
          <div class="review-hero-actions">${heroButtons}</div>
        </div>
        <div class="review-hero-foot">
          <div><strong>${stats.reviewsDone}</strong><span>累计复习</span></div>
          <div><strong>${stats.reviewsDone ? `${Math.round(stats.reviewAccuracy * 100)}%` : '—'}</strong><span>复习正确率</span></div>
          <div><strong>${stats.dueCount}</strong><span>当前待复习</span></div>
        </div>
      </section>
      <div class="review-grid">
        <section class="card weak-card">
          <div class="card-head">
            <h3>${icon('target', 18)} 最近易错</h3>
            <span class="count-pill">${weak.length}</span>
          </div>
          ${weakHtml}
        </section>
        <section class="card plan-card">
          <div class="card-head">
            <h3>${icon('calendar', 18)} 复习计划</h3>
            <span class="card-note">间隔 1 → 3 → 7 → 14 → 30 天</span>
          </div>
          ${planHtml}
          <p class="plan-tip">${icon('lightbulb', 15)} 小提示：复习时答错的题会在 10 分钟后再次到期。</p>
        </section>
      </div>
    </div>`;
}

function startReviewNow() {
  const due = store.getDueItems().slice(0, 12);
  if (!due.length) {
    showToast('目前没有到期的复习题。');
    renderRoute();
    return;
  }
  const payload = {
    mode: 'review',
    items: due.map((item) => ({ lessonId: item.lessonId, index: item.index, key: item.key })),
    createdAt: Date.now(),
  };
  saveReviewPayload(payload);
  navigate('/review/session');
}

function startPracticeNow() {
  const pool = getPracticePool(store.getState().progress);
  if (!pool.length) {
    showToast('先完成至少一节课，才能随机巩固。');
    return;
  }
  const items = shuffle(pool).slice(0, Math.min(8, pool.length));
  saveReviewPayload({ mode: 'practice', items, createdAt: Date.now() });
  navigate('/review/session');
}

// =============================================================================================
// VOCABULARY NOTEBOOK
// =============================================================================================
function vocabStatusAndFavorite(item) {
  if (item.type === 'custom') {
    return { status: item.mastered ? 'mastered' : 'learning', favorite: Boolean(item.favorite) };
  }
  const meta = store.getVocabEntry(item.key) || {};
  return {
    status: meta.mastered ? 'mastered' : (meta.learned ? 'learning' : 'todo'),
    favorite: Boolean(meta.favorite),
  };
}

function vocabMatches(item, filter, query) {
  const { status, favorite } = vocabStatusAndFavorite(item);
  if (filter === 'learning' && status !== 'learning') return false;
  if (filter === 'mastered' && status !== 'mastered') return false;
  if (filter === 'favorite' && !favorite) return false;
  if (!query) return true;
  const haystack = [item.term, item.meaning, item.example || '', item.exampleZh || ''].join(' ').toLowerCase();
  return haystack.includes(query);
}

function buildVocabItems() {
  const glossaryItems = [];
  units.forEach((unit) => {
    getGlossaryForUnit(unit.id).forEach((v) => glossaryItems.push({ type: 'glossary', ...v }));
  });
  const customItems = store.getState().customWords.map((w) => ({ type: 'custom', ...w }));
  return { glossaryItems, customItems };
}

function vocabCounts() {
  const { glossaryItems, customItems } = buildVocabItems();
  const all = glossaryItems.concat(customItems);
  const counts = { all: all.length, learning: 0, mastered: 0, favorite: 0 };
  all.forEach((item) => {
    const { status, favorite } = vocabStatusAndFavorite(item);
    if (status === 'learning') counts.learning += 1;
    if (status === 'mastered') counts.mastered += 1;
    if (favorite) counts.favorite += 1;
  });
  return counts;
}

function renderVocab() {
  mainEl.innerHTML = `
    <div class="page vocab-page">
      <header class="page-head">
        <div>
          <span class="eyebrow">YOUR NOTEBOOK</span>
          <h1>词库</h1>
          <p>课程核心词汇 + 你自己的生词本。点喇叭听发音，标记掌握或收藏。</p>
        </div>
        <button class="btn btn-primary" type="button" data-action="open-add-word">${icon('plus', 18)} 添加生词</button>
      </header>
      <div class="vocab-toolbar">
        <label class="search-box">
          ${icon('search', 18)}
          <input id="vocab-search" type="search" placeholder="搜索英文、中文释义或例句…" value="${esc(ui.vocabQuery)}" autocomplete="off" aria-label="搜索词库">
        </label>
        <div class="filter-chips" id="vocab-filters" role="tablist" aria-label="筛选词库"></div>
      </div>
      <div class="vocab-summary" id="vocab-summary"></div>
      <div id="vocab-list" class="vocab-list"></div>
    </div>`;
  refreshVocab();
}

function refreshVocab() {
  renderVocabChrome();
  renderVocabList();
}

function renderVocabChrome() {
  const filtersEl = document.getElementById('vocab-filters');
  const summaryEl = document.getElementById('vocab-summary');
  if (!filtersEl || !summaryEl) return;
  const counts = vocabCounts();
  const defs = [
    { id: 'all', label: '全部' },
    { id: 'learning', label: '学习中' },
    { id: 'mastered', label: '已掌握' },
    { id: 'favorite', label: '收藏' },
  ];
  filtersEl.innerHTML = defs.map((d) => `
    <button class="filter-chip${ui.vocabFilter === d.id ? ' is-active' : ''}" type="button" role="tab" aria-selected="${ui.vocabFilter === d.id}" data-action="vocab-filter" data-filter="${d.id}">
      ${d.label}<span>${counts[d.id]}</span>
    </button>`).join('');
  const stats = store.getStats();
  summaryEl.innerHTML = `
    <span>${icon('book', 15)} 共 <strong>${counts.all}</strong> 个词 · 课程已学 <strong>${stats.wordsLearned}</strong> 个 · 生词本 <strong>${stats.customWords}</strong> 个</span>
    <span class="vocab-summary-tip">${icon('lightbulb', 15)} 完成课程会自动收集词汇；点「标记掌握」整理你自己的词库。</span>`;
}

function renderVocabList() {
  const listEl = document.getElementById('vocab-list');
  if (!listEl) return;
  const query = ui.vocabQuery.trim().toLowerCase();
  const filter = ui.vocabFilter || 'all';
  const { glossaryItems, customItems } = buildVocabItems();

  const groups = [];
  const customFiltered = customItems.filter((item) => vocabMatches(item, filter, query));
  if (customFiltered.length) {
    groups.push({ title: '我的生词本', note: `${customFiltered.length} 个词`, color: '#0F766E', tint: '#E6F7F1', items: customFiltered });
  }
  units.forEach((unit) => {
    const items = glossaryItems.filter((item) => item.unitId === unit.id && vocabMatches(item, filter, query));
    if (items.length) {
      groups.push({
        title: `第 ${unit.number} 单元 · ${unit.title}`,
        note: `${items.length} 个词`,
        color: unit.color,
        tint: unit.tint,
        items,
      });
    }
  });

  if (!groups.length) {
    const filtered = filter !== 'all' || query;
    listEl.innerHTML = `
      <div class="empty-state card">
        <img class="empty-mascot" src="/img/pet/think.webp" alt="鲸鱼娘在思考" width="132" height="169">
        <h3>${filtered ? '没有找到匹配的词' : '词库还是空的'}</h3>
        <p class="mascot-whisper">鲸鱼娘：${filtered ? '没找到匹配的词，换个关键词，或者清除筛选再试试？' : '词库空空的，先去学一课，或者添加自己的生词吧！'}</p>
        ${filtered ? `<button class="btn btn-secondary" type="button" data-action="vocab-clear">${icon('refresh', 16)} 清除筛选</button>` : ''}
      </div>`;
    return;
  }

  listEl.innerHTML = groups.map((group) => `
    <section class="vocab-group">
      <div class="vocab-group-head" style="--unit-color:${group.color};--unit-tint:${group.tint}">
        <span class="vocab-group-dot" aria-hidden="true"></span>
        <h3>${esc(group.title)}</h3>
        <span>${group.note}</span>
      </div>
      <div class="vocab-grid">${group.items.map(vocabCardHTML).join('')}</div>
    </section>`).join('');
  syncVocabFilterChrome();
}

function syncVocabFilterChrome() {
  const filtersEl = document.getElementById('vocab-filters');
  if (!filtersEl) return;
  filtersEl.querySelectorAll('.filter-chip').forEach((btn) => {
    const active = btn.dataset.filter === ui.vocabFilter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const search = document.getElementById('vocab-search');
  if (search && search.value !== ui.vocabQuery) search.value = ui.vocabQuery;
}

function vocabCardHTML(item) {
  const isCustom = item.type === 'custom';
  const { status, favorite } = vocabStatusAndFavorite(item);
  const statusLabel = { todo: '待学习', learning: '学习中', mastered: '已掌握' }[status] || '待学习';
  const targetAttrs = isCustom
    ? `data-id="${esc(item.id)}"`
    : `data-term="${esc(item.key)}"`;
  const actMastered = isCustom ? 'custom-mastered' : 'vocab-mastered';
  const actFavorite = isCustom ? 'custom-favorite' : 'vocab-favorite';

  return `
    <article class="vocab-card status-${status}">
      <div class="vocab-card-top">
        <span class="vocab-status status-${status}">${statusLabel}</span>
        <div class="vocab-icon-actions">
          <button class="icon-btn icon-btn-sm${favorite ? ' is-active' : ''}" type="button" data-action="${actFavorite}" ${targetAttrs} aria-label="${favorite ? '取消收藏' : '收藏'}" aria-pressed="${favorite}">${icon('star', 16)}</button>
          ${isCustom ? `<button class="icon-btn icon-btn-sm is-danger" type="button" data-action="delete-custom-word" data-id="${esc(item.id)}" aria-label="删除生词">${icon('trash', 16)}</button>` : ''}
        </div>
      </div>
      <div class="vocab-term-row">
        <h4 class="vocab-term">${esc(item.term)}</h4>
        ${item.ipa ? `<span class="vocab-ipa">${esc(item.ipa)}</span>` : ''}
        ${item.pos ? `<span class="vocab-pos">${esc(item.pos)}</span>` : ''}
        <button class="icon-btn icon-btn-soft vocab-say" type="button" data-action="say" data-say="${esc(item.term)}" aria-label="朗读 ${esc(item.term)}">${icon('volume', 17)}</button>
      </div>
      <p class="vocab-meaning">${esc(item.meaning)}</p>
      ${item.example ? `
        <div class="vocab-example-row">
          <p class="vocab-example">${esc(item.example)}</p>
          <button class="icon-btn icon-btn-soft vocab-example-say" type="button" data-action="say" data-say="${esc(item.example)}" aria-label="朗读例句" title="朗读例句">${icon('volume', 15)}</button>
        </div>` : ''}
      ${item.exampleZh ? `<p class="vocab-example-zh">${esc(item.exampleZh)}</p>` : ''}
      <div class="vocab-card-foot">
        <span class="vocab-source">${isCustom ? '我的生词本' : esc(item.lessonTitle)}</span>
        <button class="vocab-master-btn${status === 'mastered' ? ' is-on' : ''}" type="button" data-action="${actMastered}" ${targetAttrs} aria-pressed="${status === 'mastered'}">
          ${icon(status === 'mastered' ? 'check-circle' : 'circle', 16)} ${status === 'mastered' ? '已掌握' : '标记掌握'}
        </button>
      </div>
    </article>`;
}

function openAddWordDialog() {
  const dialog = openDialog(`
    <div class="dialog-head">
      <span class="eyebrow">NEW WORD</span>
      <h2 id="dialog-title">添加生词</h2>
      <p>把工作中遇到的词记下来，和课程词汇一起积累。</p>
    </div>
    <form id="add-word-form" class="form-stack" novalidate>
      <label class="field">
        <span>英文单词或短语 <em>*</em></span>
        <input name="term" type="text" maxlength="60" placeholder="例如：troubleshoot" autocomplete="off" required>
      </label>
      <label class="field">
        <span>中文释义 <em>*</em></span>
        <input name="meaning" type="text" maxlength="80" placeholder="例如：排查；排障" autocomplete="off" required>
      </label>
      <label class="field">
        <span>英文例句 <small>可选</small></span>
        <textarea name="example" rows="2" maxlength="200" placeholder="Let's troubleshoot the issue together."></textarea>
      </label>
      <label class="field">
        <span>例句中文翻译 <small>可选，建议填写</small></span>
        <textarea name="exampleZh" rows="2" maxlength="200" placeholder="让我们一起排查这个问题。"></textarea>
      </label>
      <p class="form-error" id="add-word-error" hidden></p>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" data-action="close-dialog">取消</button>
        <button class="btn btn-primary btn-lg" type="submit">${icon('plus', 18)} 保存生词</button>
      </div>
    </form>`, { className: 'dialog-form' });

  const form = dialog.querySelector('#add-word-form');
  setTimeout(() => {
    const input = form.querySelector('[name="term"]');
    if (input) input.focus();
  }, 60);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const res = store.addCustomWord({
      term: String(data.get('term') || ''),
      meaning: String(data.get('meaning') || ''),
      example: String(data.get('example') || ''),
      exampleZh: String(data.get('exampleZh') || ''),
    });
    const errEl = form.querySelector('#add-word-error');
    if (!res.ok) {
      errEl.textContent = res.message || '保存失败，请检查输入。';
      errEl.hidden = false;
      return;
    }
    closeAnyDialog('saved');
    ui.vocabFilter = 'all';
    ui.vocabQuery = '';
    renderVocab();
    updateChrome('/vocab');
    showToast(`已添加生词「${res.word.term}」`, 'success');
  });
}

// =============================================================================================
// PROFILE
// =============================================================================================
function voiceOptionsHTML(selectedURI) {
  const voices = getEnglishVoices();
  const exists = selectedURI && voices.some((v) => v.voiceURI === selectedURI);
  let html = `<option value=""${exists ? '' : ' selected'}>自动选择（按口音匹配系统语音）</option>`;
  voices.forEach((v) => {
    html += `<option value="${esc(v.voiceURI)}"${exists && v.voiceURI === selectedURI ? ' selected' : ''}>${esc(v.name)} · ${esc(v.lang)}</option>`;
  });
  return html;
}

function getAchievements(stats) {
  return ACHIEVEMENTS.map((a) => ({ id: a.id, title: a.title, desc: a.desc, icon: a.icon, unlocked: Boolean(a.test(stats)) }));
}

function statCardHTML(iconName, label, value, sub, tone) {
  return `
    <div class="stat-card tone-${tone}">
      <span class="stat-card-icon">${icon(iconName, 22)}</span>
      <div class="stat-card-copy">
        <span class="stat-card-label">${label}</span>
        <strong>${value}</strong>
        <small>${sub}</small>
      </div>
    </div>`;
}

function switchHTML(key, title, desc, on) {
  return `
    <div class="setting-row">
      <div><strong>${title}</strong><span>${desc}</span></div>
      <button class="switch${on ? ' is-on' : ''}" type="button" role="switch" aria-checked="${on}" aria-label="${title}" data-action="toggle-setting" data-key="${key}"><span class="switch-knob"></span></button>
    </div>`;
}

function renderProfile() {
  const state = store.getState();
  const stats = store.getStats();
  const week = store.getWeekSeries(7);
  const achievements = getAchievements(stats);
  const unlockedAch = achievements.filter((a) => a.unlocked).length;
  const summary = getStatsSummary();
  const settings = state.settings;
  const joinedDays = Math.max(1, Math.floor((Date.now() - state.createdAt) / store.DAY_MS) + 1);
  const startLevel = getLevel(state.startLevel) || levels[0] || { id: 'A1', name: '入门', desc: '' };
  const currentLevel = getCurrentLevelInfo(state);
  const initial = esc(String(state.name || '工').trim().slice(0, 1).toUpperCase());
  const maxXp = Math.max(10, ...week.map((d) => d.xp));
  const weekXp = week.reduce((sum, d) => sum + d.xp, 0);
  const weekMinutes = week.reduce((sum, d) => sum + d.minutes, 0);
  const weekLessons = week.reduce((sum, d) => sum + d.lessons, 0);
  const speechOk = isSpeechSupported();

  mainEl.innerHTML = `
    <div class="page profile-page">
      <header class="profile-header">
        <span class="avatar avatar-lg" aria-hidden="true">${initial}</span>
        <div class="profile-id">
          <span class="eyebrow">MY PROFILE</span>
          <h1>${esc(state.name)}</h1>
          <p>加入第 ${joinedDays} 天 · 当前级别 <span class="level-badge">${currentLevel.id} ${esc(currentLevel.name)}</span></p>
        </div>
        <button class="btn btn-ghost" type="button" data-action="edit-name">${icon('edit', 16)} 编辑昵称</button>
      </header>

      <section class="stats-grid" aria-label="学习统计">
        ${statCardHTML('bolt', '累计 XP', formatNumber(stats.xp), '每次练习都在累积', 'xp')}
        ${statCardHTML('flame', '连续学习', `${stats.streak} 天`, `最长 ${stats.bestStreak} 天`, 'flame')}
        ${statCardHTML('check-circle', '完成课程', `${stats.completedCount} / ${stats.totalLessons}`, stats.testedOutCount ? `另有 ${stats.testedOutCount} 节已通过` : '按顺序稳步推进', 'green')}
        ${statCardHTML('book', '积累词汇', `${stats.wordsLearned} 个`, `已掌握 ${stats.masteredWords} 个`, 'blue')}
      </section>

      <div class="profile-grid">
        <section class="card chart-card">
          <div class="card-head">
            <h3>${icon('chart', 18)} 近 7 天学习</h3>
            <span class="card-note">本周 ${formatNumber(weekXp)} XP</span>
          </div>
          <div class="week-chart" role="img" aria-label="近 7 天 XP 柱状图，本周共 ${weekXp} XP">
            ${week.map((d) => `
              <div class="week-col${d.isToday ? ' is-today' : ''}">
                <span class="week-xp">${d.xp ? d.xp : ''}</span>
                <div class="week-bar-track"><i style="height:${d.xp ? Math.max(10, Math.round((d.xp / maxXp) * 100)) : 4}%"></i></div>
                <span class="week-label">${weekdayLabel(d.weekday, d.isToday)}</span>
              </div>`).join('')}
          </div>
          <div class="chart-foot">
            <span>${icon('clock', 15)} 本周学习 ${weekMinutes} 分钟</span>
            <span>${icon('check-circle', 15)} 完成 ${weekLessons} 次练习</span>
          </div>
        </section>

        <section class="card start-card">
          <span class="eyebrow">STARTING POINT</span>
          <h3>当前起点：${startLevel.id} ${esc(startLevel.name)}</h3>
          <p class="start-title">${esc(startLevel.title || '')}</p>
          <p class="start-desc">${esc(startLevel.desc || '')}</p>
          <p class="muted">已有基础？可以直接跳到更高的起点，较低级别会被标记为「已通过」。</p>
          <button class="btn btn-secondary" type="button" data-action="open-placement">${icon('sliders', 16)} 调整学习起点</button>
        </section>
      </div>

      <section class="ach-section">
        <div class="section-head">
          <div>
            <span class="eyebrow">ACHIEVEMENTS</span>
            <h2>成就徽章</h2>
          </div>
          <span class="count-pill">${unlockedAch} / ${achievements.length}</span>
        </div>
        <div class="ach-grid">
          ${achievements.map((ach) => `
            <div class="ach-card${ach.unlocked ? ' is-unlocked' : ''}">
              <span class="ach-icon">${icon(ach.icon, 24)}</span>
              <div class="ach-copy"><strong>${ach.title}</strong><span>${ach.desc}</span></div>
              ${ach.unlocked ? `<span class="ach-check" aria-label="已解锁">${icon('check', 14)}</span>` : ''}
            </div>`).join('')}
        </div>
      </section>

      <div class="profile-grid settings-grid">
        <section class="card settings-card">
          <div class="card-head"><h3>${icon('settings', 18)} 学习设置</h3></div>

          <div class="setting-row">
            <div><strong>每日目标</strong><span>选择一个能长期坚持的节奏</span></div>
            <div class="segmented" role="group" aria-label="每日目标">
              ${store.DAILY_GOALS.map((g) => `
                <button type="button" class="${state.dailyGoalXp === g.xp ? 'is-active' : ''}" data-action="set-goal" data-goal="${g.xp}" aria-pressed="${state.dailyGoalXp === g.xp}">
                  <strong>${g.xp} XP</strong><small>${g.label}</small>
                </button>`).join('')}
            </div>
          </div>

          <div class="setting-row">
            <div><strong>英语口音</strong><span>影响示范朗读与语音识别语言</span></div>
            <div class="segmented segmented-2" role="group" aria-label="英语口音">
              <button type="button" class="${settings.accent === 'en-US' ? 'is-active' : ''}" data-action="set-accent" data-accent="en-US" aria-pressed="${settings.accent === 'en-US'}"><strong>美音</strong><small>en-US</small></button>
              <button type="button" class="${settings.accent === 'en-GB' ? 'is-active' : ''}" data-action="set-accent" data-accent="en-GB" aria-pressed="${settings.accent === 'en-GB'}"><strong>英音</strong><small>en-GB</small></button>
            </div>
          </div>

          <div class="setting-row">
            <div><strong>朗读语速</strong><span>按自己的节奏调整示范音频</span></div>
            <div class="range-wrap">
              <input id="rate-range" type="range" min="0.7" max="1.1" step="0.05" value="${Number(settings.rate).toFixed(2)}" aria-label="朗读语速">
              <span id="rate-value">${Number(settings.rate).toFixed(2)}×</span>
            </div>
          </div>

          <div class="setting-row">
            <div><strong>系统语音</strong><span>默认按口音自动挑选，也可手动指定</span></div>
            <div class="voice-picker">
              <select id="voice-select" aria-label="选择朗读语音">${voiceOptionsHTML(settings.voiceURI)}</select>
              <button class="icon-btn icon-btn-soft" type="button" data-action="refresh-voices" aria-label="刷新语音列表" title="刷新语音列表">${icon('refresh', 17)}</button>
            </div>
          </div>

          <div class="setting-row">
            <div><strong>试听当前语音</strong><span>${speechOk ? '朗读一句英文，确认音色和语速' : '当前浏览器不支持语音朗读'}</span></div>
            <button class="btn btn-soft" type="button" data-action="test-voice"${speechOk ? '' : ' disabled'}>${icon('volume', 17)} 试听</button>
          </div>

          ${switchHTML('autoPlay', '听力题自动播放', '进入听力题和跟读题时自动播放示范。', settings.autoPlay)}
          ${switchHTML('sfx', '提示音与触感反馈', '答对、答错和完成课程时的轻量音效。', settings.sfx)}
        </section>

        <section class="card data-card">
          <div class="card-head"><h3>${icon('server', 18)} 数据与备份</h3></div>
          <p class="muted">学习进度只保存在当前浏览器（localStorage），不会上传服务器。换设备或清理浏览器前，记得先导出备份。</p>
          <div class="data-actions">
            <button class="btn btn-secondary" type="button" data-action="export-data">${icon('download', 17)} 导出学习数据</button>
            <button class="btn btn-secondary" type="button" data-action="import-data">${icon('upload', 17)} 导入备份</button>
          </div>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
          <hr class="divider">
          <div class="about-row">
            <div><strong>DevLingo</strong><span>v2.0.0 · ${summary.totalLessons} 节课 · ${summary.totalExercises} 道练习 · 鲸鱼娘小屋互动</span></div>
            <a class="link-btn" href="https://github.com/Songxwn/devlingo" target="_blank" rel="noopener noreferrer">${icon('external', 15)} GitHub</a>
          </div>
          <p class="muted small">运行在 Cloudflare Workers，支持安装为 PWA，并可在离线时继续打开已缓存的内容。</p>
          <button class="btn btn-danger-ghost" type="button" data-action="reset-data">${icon('trash', 17)} 重置学习数据</button>
        </section>
      </div>
    </div>`;
}

function openEditNameDialog() {
  const dialog = openDialog(`
    <div class="dialog-head">
      <span class="eyebrow">DISPLAY NAME</span>
      <h2 id="dialog-title">编辑昵称</h2>
      <p>只保存在本机，会显示在首页问候语里。</p>
    </div>
    <form id="edit-name-form" class="form-stack" novalidate>
      <label class="field">
        <span>昵称</span>
        <input name="name" type="text" maxlength="20" value="${esc(store.getState().name)}" required autocomplete="off" placeholder="例如：林工">
      </label>
      <p class="form-error" id="edit-name-error" hidden></p>
      <div class="dialog-actions">
        <button class="btn btn-ghost" type="button" data-action="close-dialog">取消</button>
        <button class="btn btn-primary btn-lg" type="submit">保存</button>
      </div>
    </form>`, { className: 'dialog-form' });

  const form = dialog.querySelector('#edit-name-form');
  const input = form.querySelector('[name="name"]');
  setTimeout(() => { if (input) input.focus(); }, 60);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = String(new FormData(form).get('name') || '').trim();
    const errEl = form.querySelector('#edit-name-error');
    if (!value) {
      errEl.textContent = '昵称不能为空。';
      errEl.hidden = false;
      return;
    }
    store.setName(value);
    closeAnyDialog('saved');
    rerenderKeepScroll(renderProfile);
    updateChrome('/profile');
    showToast('昵称已更新。', 'success');
  });
}

function exportData() {
  try {
    const data = store.exportState();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `devlingo-backup-${store.dateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('已导出学习数据备份。', 'success');
  } catch (err) {
    showToast('导出失败，请检查浏览器下载权限。', 'error');
  }
}

// =============================================================================================
// NOT FOUND
// =============================================================================================
function renderNotFound() {
  mainEl.innerHTML = `
    <div class="page notfound-page">
      <div class="card empty-state">
        <img class="empty-mascot" src="/img/pet/think.webp" alt="鲸鱼娘在思考" width="176" height="226">
        <span class="eyebrow">404 · WRONG TURN · 走错机房</span>
        <h1>这里好像走错机房了</h1>
        <p class="mascot-whisper">鲸鱼娘：这个地址不在课程地图里，我带你回学习路径吧。</p>
        <a class="btn btn-primary btn-lg" href="/" data-link>${icon('home', 18)} 返回学习路径</a>
      </div>
    </div>`;
}

boot();
