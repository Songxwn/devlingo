// Lesson engine: Duolingo-style exercise flow with text, listening, dictation and speaking.
import { icon } from './icons.js';
import {
  esc, shuffle, normEnglish, sameEnglish, speakScore, SPEAK_PASS_SCORE,
  formatDuration, getExerciseAnswer, getExerciseAnswerZh, getOptionZh,
  pickOne, prefersReducedMotion,
} from './utils.js';
import { getLesson, getActiveLesson } from './curriculum.js';
import * as store from './store.js';
import { speak, stopSpeaking, createRecognizer, isRecognitionSupported, playSfx } from './speech.js';

const PRAISE = ['回答正确！', '漂亮，就是这样！', '思路很清晰！', '完全正确！'];
const SPEAK_PRAISE = ['说得不错！', '发音很清晰！', '跟读完成！'];

export class LessonSession {
  constructor(options = {}) {
    this.root = options.root;
    this.mode = options.mode || 'normal';
    this.primaryLessonId = options.lessonId || null;
    this.onExit = options.onExit || (() => {});
    this.onNavigate = options.onNavigate || (() => {});
    this.onRetry = options.onRetry || (() => {});
    this.onRequestExit = options.onRequestExit || (() => Promise.resolve(true));
    this.onComplete = options.onComplete || (() => {});

    this.items = (options.items || [])
      .map((item) => {
        const lesson = getLesson(item.lessonId);
        const exercise = lesson ? lesson.exercises[item.index] : null;
        return exercise ? { ...item, lesson, exercise, key: item.key || `${item.lessonId}:${item.index}` } : null;
      })
      .filter(Boolean);

    this.index = 0;
    this.answers = [];
    this.combo = 0;
    this.maxCombo = 0;
    this.answered = false;
    this.correct = false;
    this.hadMistake = false;
    this.answeredLocked = false;
    this.selection = null;
    this.finished = false;
    this.destroyed = false;
    this.exiting = false;
    this.startTime = Date.now();
    this.summary = null;
    this.lastPct = 0;

    // speech / timers
    this.recognition = null;
    this.listening = false;
    this.autoSpeakTimer = null;
    this.speechFinals = [];
    this.speechInterim = '';
    this.speechError = null;

    // word bank state
    this.wbTokens = [];
    this.wbSelected = [];
    this.wbAnswerNorm = '';
    this.wbAltNorm = [];

    // match state
    this.matchMatched = new Set();
    this.matchSelected = null;
    this.matchLocked = false;

    this.beforeUnloadHandler = (event) => {
      if (!this.finished && !this.destroyed) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    this.keyHandler = (event) => this.handleKeydown(event);

    this.mount();
  }

  // --- Setup & teardown ----------------------------------------------------------------------
  mount() {
    this.root.innerHTML = `
      <div class="lesson-screen" id="lesson-screen">
        <header class="lesson-top">
          <div class="lesson-top-inner">
            <button class="icon-btn lesson-close" id="lesson-close" type="button" aria-label="退出本课">${icon('x', 22)}</button>
            <div class="lesson-progress" id="lesson-progress" role="progressbar" aria-label="课程进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
              <div class="lesson-progress-track">
                <div class="lesson-progress-fill" id="lesson-progress-fill"><span class="progress-shine" aria-hidden="true"></span></div>
                <div class="lesson-progress-marks" id="lesson-progress-marks" aria-hidden="true"></div>
              </div>
              <div class="lesson-progress-thumb" id="lesson-progress-thumb" aria-hidden="true">${icon('bolt', 13)}</div>
            </div>
            <div class="lesson-combo" id="lesson-combo"></div>
          </div>
          <div class="lesson-buddy-row" id="lesson-buddy">
            <span class="buddy-avatar"><img id="buddy-img" src="/img/mascot.svg" alt=""></span>
            <span class="buddy-bubble" id="buddy-bubble" role="status" aria-live="polite">先看题，点喇叭听发音～</span>
          </div>
        </header>
        <div class="lesson-stage" id="lesson-stage"></div>
        <footer class="lesson-footer" id="lesson-footer"></footer>
      </div>`;
    this.screen = this.root.querySelector('#lesson-screen');
    this.stage = this.root.querySelector('#lesson-stage');
    this.footer = this.root.querySelector('#lesson-footer');
    this.progressEl = this.root.querySelector('#lesson-progress');
    this.progressFill = this.root.querySelector('#lesson-progress-fill');
    this.progressMarks = this.root.querySelector('#lesson-progress-marks');
    this.progressThumb = this.root.querySelector('#lesson-progress-thumb');
    this.comboEl = this.root.querySelector('#lesson-combo');
    this.buddyEl = this.root.querySelector('#lesson-buddy');
    this.buddyImg = this.root.querySelector('#buddy-img');
    this.buddyBubble = this.root.querySelector('#buddy-bubble');
    this.closeBtn = this.root.querySelector('#lesson-close');
    this.closeBtn.addEventListener('click', () => this.requestExit());
    const total = Math.max(1, this.items.length);
    this.progressMarks.innerHTML = Array.from({ length: Math.max(0, this.items.length - 1) }, (_, i) => (
      `<i style="left:${(((i + 1) / total) * 100).toFixed(2)}%"></i>`
    )).join('');

    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('beforeunload', this.beforeUnloadHandler);
    this.renderExercise();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('beforeunload', this.beforeUnloadHandler);
    this.clearAutoSpeak();
    this.abortRecognition();
    stopSpeaking();
  }

  async requestExit() {
    if (this.destroyed) return;
    if (this.finished) {
      this.onExit();
      return;
    }
    if (this.exiting) return;
    this.exiting = true;
    let leave = false;
    try {
      leave = await this.onRequestExit();
    } finally {
      this.exiting = false;
    }
    if (leave && !this.destroyed) {
      this.destroy();
      this.onExit();
    }
  }

  notify(message) {
    document.dispatchEvent(new CustomEvent('devlingo:toast', { detail: message }));
  }

  // 鲸鱼娘在课程中的实时表情与台词。
  setBuddy(mood, text) {
    if (!this.buddyEl || !this.buddyBubble || !this.buddyImg) return;
    const src = mood === 'cheer' ? '/img/mascot-cheer.svg' : (mood === 'think' ? '/img/mascot-think.svg' : '/img/mascot.svg');
    if (this.buddyImg.getAttribute('src') !== src) this.buddyImg.setAttribute('src', src);
    this.buddyBubble.textContent = text;
    this.buddyEl.classList.remove('is-pop');
    void this.buddyEl.offsetWidth;
    this.buddyEl.classList.add('is-pop');
  }

  buddyHintFor(ex) {
    if (!ex) return '鲸鱼娘陪你一起学！';
    if (ex.type === 'choice' && ex.audioOnly) return '先听录音，再选答案；点击选项也会自动朗读英文！';
    switch (ex.type) {
      case 'choice': return '点击选项就会自动朗读英文，也可以点右侧喇叭重听～';
      case 'fill': return '先读懂句意，点击选项会自动朗读并选中。';
      case 'wordbank': return '点击词块会拼句并朗读单词，拼好后再检查哦。';
      case 'dictation': return '可以反复听、开慢速，写完再检查。';
      case 'speak': return '先听示范，再点麦克风跟读，别怕说错！';
      case 'match': return '先配对 4 组词，点击英文卡片会自动朗读～';
      default: return '鲸鱼娘陪你一起学！';
    }
  }

  // --- Audio helpers -------------------------------------------------------------------------
  clearAutoSpeak() {
    if (this.autoSpeakTimer) {
      clearTimeout(this.autoSpeakTimer);
      this.autoSpeakTimer = null;
    }
  }

  say(text, slow = false, silent = false) {
    if (!text) return false;
    this.clearAutoSpeak();
    if (this.recognition) {
      // Stop an in-flight recognition when the learner asks for the model audio.
      this.abortRecognition();
    }
    const s = store.getState().settings;
    const rate = slow ? Math.max(0.55, s.rate * 0.72) : s.rate;
    const ok = speak(text, { rate, accent: s.accent, voiceURI: s.voiceURI });
    if (!ok && !silent) this.notify('当前浏览器不支持语音朗读，建议使用 Chrome、Edge 或 Safari。');
    return ok;
  }

  scheduleAutoSpeak(text) {
    this.clearAutoSpeak();
    if (!store.getState().settings.autoPlay) return;
    this.autoSpeakTimer = setTimeout(() => {
      this.autoSpeakTimer = null;
      if (this.destroyed || this.answeredLocked) return;
      this.say(text, false, true);
    }, 420);
  }

  bindAudioControls(ex) {
    const play = this.stage.querySelector('#audio-play');
    if (play) play.addEventListener('click', () => this.say(ex.audio));
    const slow = this.stage.querySelector('#audio-slow');
    if (slow) slow.addEventListener('click', () => this.say(ex.audio, true));
  }

  // --- Exercise lifecycle --------------------------------------------------------------------
  updateHeader() {
    if (!this.progressEl || !this.progressFill) return;
    const total = this.items.length || 1;
    const done = this.index + (this.answered ? 1 : 0);
    const pct = Math.max(0, Math.min(100, Math.round((done / total) * 100)));
    this.progressFill.style.width = `${pct}%`;
    this.progressEl.style.setProperty('--p', `${pct}%`);
    this.progressEl.setAttribute('aria-valuenow', String(pct));
    this.progressEl.classList.toggle('is-complete', pct >= 100);
    if (this.progressMarks) {
      this.progressMarks.querySelectorAll('i').forEach((mark, i) => {
        mark.classList.toggle('is-passed', done > i);
      });
    }
    if (this.progressThumb && pct > this.lastPct) {
      this.progressThumb.classList.remove('is-bump');
      void this.progressThumb.offsetWidth;
      this.progressThumb.classList.add('is-bump');
    }
    this.lastPct = Math.max(this.lastPct, pct);
    if (this.combo >= 2) {
      this.comboEl.innerHTML = `<span class="combo-pill${this.combo >= 4 ? ' is-hot' : ''}">${icon('bolt', 14)} ${this.combo} 连对</span>`;
    } else {
      this.comboEl.innerHTML = `<span class="qcount"><b class="qcount-pct">${pct}%</b><span class="qcount-sep">·</span><span class="qcount-num">${Math.min(this.index + 1, total)}/${total}</span></span>`;
    }
  }

  clearStep() {
    this.clearAutoSpeak();
    this.abortRecognition();
    stopSpeaking();
  }

  renderExercise(preserveMistake = false) {
    if (this.destroyed) return;
    if (this.index >= this.items.length) {
      this.finish();
      return;
    }
    this.clearStep();
    if (!preserveMistake) this.hadMistake = false;
    this.answered = false;
    this.correct = false;
    this.answeredLocked = false;
    this.selection = null;
    this.item = this.items[this.index];
    this.exercise = this.item.exercise;
    this.stage.scrollTop = 0;
    this.updateHeader();
    this.setBuddy('happy', this.buddyHintFor(this.exercise));

    const ex = this.exercise;
    switch (ex.type) {
      case 'choice': this.renderChoice(ex); break;
      case 'fill': this.renderFill(ex); break;
      case 'wordbank': this.renderWordbank(ex); break;
      case 'dictation': this.renderDictation(ex); break;
      case 'speak': this.renderSpeak(ex); break;
      case 'match': this.renderMatch(ex); break;
      default: this.notify('遇到了未知题型，已跳过。'); this.next(); break;
    }
  }

  next() {
    if (this.finished || this.destroyed) return;
    this.index += 1;
    this.renderExercise();
  }

  finishExercise(correct) {
    if (this.answeredLocked) return;
    this.answeredLocked = true;
    const ex = this.exercise;
    const item = this.item;
    const isCorrect = Boolean(correct);
    const firstTry = isCorrect && !this.hadMistake;
    this.answered = true;
    this.correct = isCorrect;
    this.answers.push({ correct: isCorrect, firstTry, type: ex.type });
    if (firstTry) {
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
    } else {
      this.combo = 0;
    }
    store.recordAnswer(isCorrect);

    if (this.mode === 'normal' && ex.type !== 'match' && (!isCorrect || !firstTry)) {
      store.addMistake(item.lessonId, item.index);
    }
    if (this.mode === 'review') {
      store.answerReview(item.key, firstTry);
    }
    if (ex.type === 'speak' && isCorrect) {
      const st = store.getState();
      st.stats.speakDone = (st.stats.speakDone || 0) + 1;
      store.saveState();
    }
    // 鲸鱼娘的实时反应
    if (isCorrect && firstTry) {
      if (this.combo >= 4) {
        this.setBuddy('cheer', `${this.combo} 连对！鲸鱼娘已经燃起来了！`);
      } else if (this.combo >= 2) {
        this.setBuddy('cheer', `${this.combo} 连对！鲸鱼娘为你打 call～`);
      } else {
        this.setBuddy('happy', pickOne(['答对啦！鲸鱼娘为你鼓掌～', '漂亮！这个表达拿下了。', '就是这样，继续冲！']));
      }
    } else if (!isCorrect) {
      this.setBuddy('think', pickOne(['没关系，看看解析，下一题再来！', '差一点点，这题鲸鱼娘帮你记进复习站了。', '这题有点狡猾，弄懂它你就升级了！']));
    } else {
      this.setBuddy('happy', '这次读对啦！鲸鱼娘记下你的进步了～');
    }
    const s = store.getState().settings;
    playSfx(isCorrect ? 'correct' : 'wrong', s.sfx);
    if (isCorrect && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(12); } catch (err) { /* noop */ }
    }
    this.updateHeader();
  }

  // --- Footer & feedback ---------------------------------------------------------------------
  neutralFooter(hint, options = {}) {
    this.primaryHandler = options.onClick || null;
    this.secondaryHandler = null;
    this.footer.className = 'lesson-footer is-neutral';
    this.footer.innerHTML = `
      <div class="lesson-footer-inner">
        <div class="footer-hint">${hint}</div>
        ${options.button ? `<button class="btn btn-primary btn-lg" id="lesson-primary" type="button"${options.disabled ? ' disabled' : ''}>${options.button}</button>` : ''}
      </div>`;
    this.primaryBtn = this.footer.querySelector('#lesson-primary');
    if (this.primaryBtn) {
      this.primaryBtn.addEventListener('click', () => {
        if (!this.primaryBtn.disabled) this.handlePrimary();
      });
    }
  }

  setPrimaryDisabled(disabled) {
    if (!this.primaryBtn) return;
    this.primaryBtn.disabled = Boolean(disabled);
  }

  handlePrimary() {
    if (this.destroyed) return;
    if (typeof this.primaryHandler === 'function') this.primaryHandler();
  }

  feedback(options) {
    const correct = Boolean(options.correct);
    this.primaryHandler = options.onPrimary || (() => this.next());
    this.secondaryHandler = options.onSecondary || null;
    this.footer.className = `lesson-footer ${correct ? 'is-correct' : 'is-wrong'}`;
    this.footer.innerHTML = `
      <div class="lesson-footer-inner">
        <div class="feedback" role="status" aria-live="polite">
          <span class="feedback-icon">${icon(correct ? 'check' : 'x', 22)}</span>
          <div class="feedback-copy">
            <div class="feedback-title">${esc(options.title || (correct ? '回答正确！' : '再想想'))}</div>
            ${options.detail ? `<div class="feedback-detail">${esc(options.detail)}</div>` : ''}
            ${options.answerSay ? `
              <div class="feedback-answer">
                <button class="inline-say feedback-say" type="button" data-say="${esc(options.answerSay)}" aria-label="朗读${esc(options.answerLabel || (correct ? '参考答案' : '正确答案'))}">${icon('volume', 16)}</button>
                <div class="feedback-answer-copy">
                  <span class="feedback-answer-label">${esc(options.answerLabel || (correct ? '参考答案' : '正确答案'))}</span>
                  <span class="feedback-answer-en">${esc(options.answerSay).replace(/\n/g, '<br>')}</span>
                  ${options.answerZh ? `<span class="feedback-answer-zh">${esc(options.answerZh)}</span>` : ''}
                </div>
              </div>` : ''}
            ${options.explain ? `<div class="feedback-explain">${icon('lightbulb', 14)}<span>${esc(options.explain)}</span></div>` : ''}
          </div>
        </div>
        <div class="footer-actions">
          ${options.onSecondary ? `<button class="btn btn-ghost-dark" id="lesson-secondary" type="button">${esc(options.secondaryLabel || '跳过')}</button>` : ''}
          <button class="btn btn-primary btn-lg" id="lesson-primary" type="button">${esc(options.primaryLabel || '继续')}</button>
        </div>
      </div>`;
    this.bindSayButtons(this.footer);
    this.primaryBtn = this.footer.querySelector('#lesson-primary');
    this.primaryBtn.addEventListener('click', () => this.handlePrimary());
    const secondary = this.footer.querySelector('#lesson-secondary');
    if (secondary) {
      secondary.addEventListener('click', () => {
        if (typeof this.secondaryHandler === 'function') this.secondaryHandler();
      });
    }
    // Move focus to the primary action so Enter / screen readers continue naturally.
    setTimeout(() => {
      if (!this.destroyed && this.primaryBtn && document.body.contains(this.primaryBtn)) {
        try { this.primaryBtn.focus({ preventScroll: true }); } catch (err) { /* noop */ }
      }
    }, 30);
  }

  primaryLabelForCorrect() {
    return this.index + 1 >= this.items.length ? (this.mode === 'normal' ? '完成课程' : '完成练习') : '继续';
  }

  // Every English word / sentence marked with data-say can be pronounced by clicking its speaker.
  bindSayButtons(scope = this.stage) {
    if (!scope) return;
    scope.querySelectorAll('[data-say]').forEach((btn) => {
      if (btn.dataset.sayBound === '1') return;
      btn.dataset.sayBound = '1';
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (btn.disabled) return;
        this.say(btn.dataset.say || '');
      });
    });
  }

  // One choice / fill option: selectable English card + separate speaker button so it is always playable.
  optionRowHTML(ex, index, options = {}) {
    const key = String.fromCharCode(65 + index);
    const zh = getOptionZh(ex, index);
    const pressed = options.pressed ? ` aria-pressed="${options.pressed === true ? 'true' : options.pressed}"` : '';
    return `
      <div class="option-row" data-row="${index}">
        <button class="option" type="button" data-opt="${index}"${pressed}>
          <span class="option-key">${key}</span>
          <span class="option-copy">
            <span class="option-text">${esc(ex.options[index])}</span>
            ${zh ? `<span class="option-zh">${esc(zh)}</span>` : ''}
          </span>
        </button>
        <button class="option-say" type="button" data-say="${esc(ex.options[index])}" aria-label="朗读选项 ${key}" title="朗读英文">${icon('volume', 18)}</button>
      </div>`;
  }

  // --- Choice (context & listening) ----------------------------------------------------------
  renderChoice(ex) {
    const listening = Boolean(ex.audioOnly);
    const title = listening ? '听录音，选出你听到的句子。' : ex.prompt;
    const sub = listening ? '录音可以反复播放。先听关键词，再对照中文释义选择。' : (ex.promptZh || '');
    const titleClass = `exercise-title${title.length > 58 || String(title).includes('\n') ? ' is-long' : ''}`;
    const promptSay = !listening && ex.promptEn ? ex.promptEn : '';
    const promptSayZh = !listening && ex.promptEn ? (ex.promptEnZh || '') : '';
    this.stage.innerHTML = `
      <div class="exercise">
        <div class="exercise-kicker">${icon(listening ? 'headphones' : 'list', 16)} ${listening ? '听力理解' : '语境选择'}</div>
        <h1 class="${titleClass}">${esc(title).replace(/\n/g, '<br>')}</h1>
        ${sub ? `<p class="exercise-sub">${esc(sub)}</p>` : ''}
        ${promptSay ? `
          <div class="prompt-quote">
            <button class="inline-say" type="button" data-say="${esc(promptSay)}" aria-label="朗读题干中的英文">${icon('volume', 17)}</button>
            <div class="prompt-quote-copy">
              <p class="prompt-quote-en">“${esc(promptSay)}”</p>
              ${promptSayZh ? `<p class="prompt-quote-zh">${esc(promptSayZh)}</p>` : ''}
            </div>
          </div>` : ''}
        ${listening ? `
          <div class="audio-row">
            <button class="audio-hero" id="audio-play" type="button" aria-label="播放录音">
              ${icon('volume', 28)}
              <span class="audio-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
              <span class="audio-hero-label">点击播放录音</span>
            </button>
            <button class="audio-slow-btn" id="audio-slow" type="button" aria-label="慢速播放">${icon('gauge', 16)} 慢速</button>
          </div>` : ''}
        <div class="options" role="group" aria-label="选项">
          ${ex.options.map((opt, i) => this.optionRowHTML(ex, i)).join('')}
        </div>
        <p class="options-tip">${icon('volume', 14)} 点击选项会立刻朗读英文；也可以点右侧喇叭重听。</p>
      </div>`;
    if (listening) {
      this.bindAudioControls(ex);
      this.scheduleAutoSpeak(ex.audio);
    }
    this.bindSayButtons();
    this.stage.querySelectorAll('.option').forEach((btn) => {
      btn.addEventListener('click', () => this.chooseChoice(Number(btn.dataset.opt)));
    });
    this.neutralFooter('点击一个选项作答，也可以按 <kbd>1</kbd>–<kbd>4</kbd> 快速选择。');
  }

  chooseChoice(index) {
    if (this.answered || this.answeredLocked || !this.exercise || this.exercise.type !== 'choice') return;
    const ex = this.exercise;
    if (!Number.isInteger(index) || index < 0 || index >= ex.options.length) return;
    // 点击选项即自动朗读该英文，无需再点喇叭。
    this.say(ex.options[index], false, true);
    const correct = index === ex.answer;
    this.stage.querySelectorAll('.option').forEach((btn, idx) => {
      const row = btn.closest('.option-row');
      btn.disabled = true;
      if (idx === ex.answer) {
        btn.classList.add('is-correct');
        if (row) row.classList.add('is-correct');
      }
      if (idx === index) {
        btn.classList.add('is-picked');
        if (row) row.classList.add('is-picked');
      }
      if (idx === index && !correct) {
        btn.classList.add('is-wrong');
        if (row) row.classList.add('is-wrong');
      }
      if (idx !== index && idx !== ex.answer) {
        btn.classList.add('is-dim');
        if (row) row.classList.add('is-dim');
      }
    });
    const correctOption = ex.options[ex.answer];
    let answerSay = correctOption;
    let answerZh = getOptionZh(ex, ex.answer);
    if (ex.audioOnly) {
      answerSay = ex.audio || correctOption;
    } else if (String(ex.prompt || '').includes('___')) {
      answerSay = String(ex.prompt).replace('___', correctOption);
      answerZh = ex.promptZh || answerZh;
    }
    this.finishExercise(correct);
    this.feedback({
      correct,
      title: correct ? pickOne(PRAISE) : '差一点，再巩固一下',
      answerLabel: correct ? '参考答案' : '正确答案',
      answerSay,
      answerZh,
      explain: ex.explain,
      primaryLabel: this.primaryLabelForCorrect(),
    });
  }

  // --- Fill in the blank ---------------------------------------------------------------------
  renderFill(ex) {
    const sentenceHtml = esc(ex.sentence).replace('___', '<span class="fill-blank" id="fill-blank">____</span>');
    this.selection = null;
    this.stage.innerHTML = `
      <div class="exercise">
        <div class="exercise-kicker">${icon('edit', 16)} 完成句子</div>
        <h1 class="exercise-title exercise-title-md exercise-title-en">${sentenceHtml}</h1>
        <p class="exercise-sub">${esc(ex.translationZh)}</p>
        <div class="options" role="group" aria-label="选项">
          ${ex.options.map((opt, i) => this.optionRowHTML(ex, i, { pressed: 'false' })).join('')}
        </div>
        <p class="options-tip">${icon('volume', 14)} 点击选项会自动朗读单词；选中后点击「检查」查看完整句子和翻译。</p>
      </div>`;
    this.bindSayButtons();
    this.stage.querySelectorAll('.option').forEach((btn) => {
      btn.addEventListener('click', () => this.selectFillOption(Number(btn.dataset.opt)));
    });
    this.neutralFooter('选一个最合适的词填入空格，然后点击 <kbd>检查</kbd>（或按 <kbd>Enter</kbd>）。', {
      button: '检查',
      disabled: true,
      onClick: () => this.checkFill(),
    });
  }

  selectFillOption(index) {
    if (this.answered || this.answeredLocked || !this.exercise || this.exercise.type !== 'fill') return;
    const ex = this.exercise;
    if (!Number.isInteger(index) || index < 0 || index >= ex.options.length) return;
    this.selection = index;
    // 点击选项即自动朗读该单词。
    this.say(ex.options[index], false, true);
    this.stage.querySelectorAll('.option').forEach((btn, idx) => {
      const on = idx === index;
      const row = btn.closest('.option-row');
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (row) row.classList.toggle('is-selected', on);
    });
    const blank = this.stage.querySelector('#fill-blank');
    if (blank) {
      blank.textContent = ex.options[index];
      blank.classList.add('is-filled');
    }
    this.setPrimaryDisabled(false);
  }

  checkFill() {
    if (this.answered || this.answeredLocked || !this.exercise || this.exercise.type !== 'fill') return;
    const ex = this.exercise;
    if (this.selection == null) return;
    const chosen = this.selection;
    const correct = chosen === ex.answer;
    const answerWord = ex.options[ex.answer];
    this.stage.querySelectorAll('.option').forEach((btn, idx) => {
      const row = btn.closest('.option-row');
      btn.disabled = true;
      btn.classList.remove('is-selected');
      btn.setAttribute('aria-pressed', 'false');
      if (row) {
        row.classList.remove('is-selected');
        if (idx === ex.answer) row.classList.add('is-correct');
        if (idx === chosen) row.classList.add('is-picked');
        if (idx === chosen && !correct) row.classList.add('is-wrong');
        if (idx !== chosen && idx !== ex.answer) row.classList.add('is-dim');
      }
      if (idx === ex.answer) btn.classList.add('is-correct');
      if (idx === chosen && !correct) btn.classList.add('is-wrong');
      if (idx === chosen) btn.classList.add('is-picked');
      if (idx !== chosen && idx !== ex.answer) btn.classList.add('is-dim');
    });
    const blank = this.stage.querySelector('#fill-blank');
    if (blank) {
      blank.textContent = answerWord;
      blank.classList.remove('is-filled');
      blank.classList.add(correct ? 'is-correct' : 'is-wrong');
    }
    const displaySentence = ex.sentence.replace('___', answerWord);
    const saySentence = ex.audio || displaySentence;
    this.finishExercise(correct);
    this.feedback({
      correct,
      title: correct ? pickOne(PRAISE) : '这个空应该这样填',
      answerLabel: correct ? '完整句子' : '正确答案',
      answerSay: saySentence,
      answerZh: ex.translationZh,
      explain: ex.explain,
      primaryLabel: this.primaryLabelForCorrect(),
    });
  }

  // --- Word bank (Chinese → English) ---------------------------------------------------------
  renderWordbank(ex) {
    const answerTokens = ex.answer.trim().split(/\s+/);
    const bankTokens = answerTokens.concat(ex.distractors || []);
    this.wbTokens = shuffle(bankTokens.map((text, i) => ({ id: i, text })));
    this.wbSelected = [];
    this.wbAnswerNorm = normEnglish(ex.answer);
    this.wbAltNorm = (ex.alt || []).map((a) => normEnglish(a));

    this.stage.innerHTML = `
      <div class="exercise">
        <div class="exercise-kicker">${icon('languages', 16)} 中译英</div>
        <h1 class="exercise-title exercise-title-zh">${esc(ex.promptZh)}</h1>
        <p class="exercise-sub">用下面的词块，拼出最自然的英文表达。点击词块会同时朗读单词发音。</p>
        <div class="answer-area" id="wb-answer" aria-label="你的答案"></div>
        <div class="bank" id="wb-bank" aria-label="词块"></div>
      </div>`;
    this.wbAnswerEl = this.stage.querySelector('#wb-answer');
    this.wbBankEl = this.stage.querySelector('#wb-bank');
    this.wbAnswerEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-token]');
      if (!btn || this.answered || this.answeredLocked) return;
      this.removeWbToken(Number(btn.dataset.token));
    });
    this.wbBankEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-token]');
      if (!btn || this.answered || this.answeredLocked) return;
      this.addWbToken(Number(btn.dataset.token));
    });
    this.renderWb();
    this.neutralFooter('拼好后点击 <kbd>检查</kbd> 或按 <kbd>Enter</kbd>；按 <kbd>Backspace</kbd> 删除最后一个词块。', {
      button: '检查',
      disabled: true,
      onClick: () => this.checkWordbank(),
    });
  }

  renderWb() {
    const selectedSet = new Set(this.wbSelected);
    if (!this.wbSelected.length) {
      this.wbAnswerEl.innerHTML = '<span class="answer-placeholder">点击下方词块开始拼句</span>';
    } else {
      this.wbAnswerEl.innerHTML = this.wbSelected.map((id) => {
        const token = this.wbTokens.find((t) => t.id === id);
        return `<button class="tile tile-answer" type="button" data-token="${id}">${esc(token ? token.text : '')}</button>`;
      }).join('');
    }
    if (this.answeredLocked) {
      this.wbAnswerEl.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    }
    this.wbBankEl.innerHTML = this.wbTokens.map((token) => {
      const used = selectedSet.has(token.id);
      return `<button class="tile${used ? ' is-used' : ''}" type="button" data-token="${token.id}"${used ? ' tabindex="-1" aria-hidden="true"' : ''}>${esc(token.text)}</button>`;
    }).join('');
    this.setPrimaryDisabled(this.wbSelected.length === 0);
  }

  addWbToken(id) {
    if (this.answered || this.answeredLocked) return;
    if (this.wbSelected.includes(id)) return;
    const token = this.wbTokens.find((t) => t.id === id);
    if (!token) return;
    this.wbSelected.push(id);
    playSfx('tap', store.getState().settings.sfx);
    this.renderWb();
    this.say(token.text, false, true);
  }

  removeWbToken(id) {
    if (this.answered || this.answeredLocked) return;
    const token = this.wbTokens.find((t) => t.id === id);
    const next = this.wbSelected.filter((x) => x !== id);
    if (next.length === this.wbSelected.length) return;
    this.wbSelected = next;
    this.renderWb();
    if (token) this.say(token.text, false, true);
  }

  removeLastToken() {
    if (this.answered || this.answeredLocked) return;
    if (!this.wbSelected.length) return;
    const id = this.wbSelected.pop();
    const token = this.wbTokens.find((t) => t.id === id);
    this.renderWb();
    if (token) this.say(token.text, false, true);
  }

  checkWordbank() {
    if (this.answered || this.answeredLocked || !this.exercise || this.exercise.type !== 'wordbank') return;
    if (!this.wbSelected.length) return;
    const ex = this.exercise;
    const candidate = this.wbSelected.map((id) => {
      const token = this.wbTokens.find((t) => t.id === id);
      return token ? token.text : '';
    }).join(' ');
    const norm = normEnglish(candidate);
    const correct = norm === this.wbAnswerNorm || this.wbAltNorm.includes(norm);
    this.wbAnswerEl.classList.add(correct ? 'is-correct' : 'is-wrong');
    this.wbBankEl.classList.add('is-locked');
    this.finishExercise(correct);
    this.wbAnswerEl.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    this.wbBankEl.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    this.feedback({
      correct,
      title: correct ? pickOne(PRAISE) : '再对照一下语序和用词',
      answerLabel: correct ? '参考句子' : '正确答案',
      answerSay: ex.answer,
      answerZh: ex.promptZh,
      explain: ex.explain,
      primaryLabel: this.primaryLabelForCorrect(),
    });
  }

  // --- Dictation -----------------------------------------------------------------------------
  renderDictation(ex) {
    this.stage.innerHTML = `
      <div class="exercise">
        <div class="exercise-kicker">${icon('headphones', 16)} 听力听写</div>
        <h1 class="exercise-title exercise-title-md">听录音，写出你听到的句子。</h1>
        <p class="exercise-sub">可以反复播放。先听整体，再逐词确认拼写。</p>
        <div class="dictation-player">
          <button class="audio-hero" id="audio-play" type="button" aria-label="播放录音">
            ${icon('volume', 28)}
            <span class="audio-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
            <span class="audio-hero-label">播放录音</span>
          </button>
          <button class="audio-slow-btn" id="audio-slow" type="button" aria-label="慢速播放">${icon('gauge', 16)} 慢速</button>
        </div>
        <input class="dictation-input" id="dictation-input" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="在这里输入你听到的英文…" aria-label="听写答案">
        <div class="dictation-tools">
          <button class="link-btn" id="hint-toggle" type="button" aria-expanded="false">${icon('lightbulb', 16)} 查看提示</button>
          <div class="hint-box" id="hint-box" hidden>
            <p><span>中文</span>${esc(ex.translationZh)}</p>
            <p><span>首字母</span><code>${esc(ex.hint)}</code></p>
          </div>
        </div>
      </div>`;
    this.bindAudioControls(ex);
    const input = this.stage.querySelector('#dictation-input');
    input.addEventListener('input', () => {
      this.setPrimaryDisabled(!input.value.trim());
    });
    const hintToggle = this.stage.querySelector('#hint-toggle');
    const hintBox = this.stage.querySelector('#hint-box');
    hintToggle.addEventListener('click', () => {
      const show = hintBox.hidden;
      hintBox.hidden = !show;
      hintToggle.setAttribute('aria-expanded', show ? 'true' : 'false');
      hintToggle.innerHTML = show ? `${icon('lightbulb', 16)} 收起提示` : `${icon('lightbulb', 16)} 查看提示`;
    });
    this.neutralFooter('先听录音，再输入完整句子；按 <kbd>Enter</kbd> 检查。', {
      button: '检查',
      disabled: true,
      onClick: () => this.checkDictation(),
    });
    this.scheduleAutoSpeak(ex.audio);
  }

  checkDictation() {
    if (this.answered || this.answeredLocked || !this.exercise || this.exercise.type !== 'dictation') return;
    const input = this.stage.querySelector('#dictation-input');
    if (!input) return;
    const value = input.value.trim();
    if (!value) return;
    const ex = this.exercise;
    const correct = sameEnglish(value, ex.audio);
    input.disabled = true;
    input.classList.add(correct ? 'is-correct' : 'is-wrong');
    this.finishExercise(correct);
    this.feedback({
      correct,
      title: correct ? pickOne(PRAISE) : '对照原文再听一遍',
      answerLabel: correct ? '听写原文' : '正确答案',
      answerSay: ex.audio,
      answerZh: ex.translationZh,
      explain: ex.explain,
      primaryLabel: this.primaryLabelForCorrect(),
    });
  }

  // --- Speaking ------------------------------------------------------------------------------
  renderSpeak(ex) {
    this.srSupported = isRecognitionSupported();
    this.recognition = null;
    this.listening = false;
    this.speechFinals = [];
    this.speechInterim = '';
    this.speechError = null;
    const fallbackNote = this.srSupported
      ? `<button class="link-btn mic-fallback" id="speak-self" type="button">无法使用麦克风？点这里完成自评</button>`
      : `<p class="mic-unsupported">${icon('info', 16)} 当前浏览器不支持语音识别，请对照示范朗读，然后点击「我读完了」。</p>`;

    this.stage.innerHTML = `
      <div class="exercise exercise-speak">
        <div class="exercise-kicker">${icon('mic', 16)} 口语跟读</div>
        <h1 class="exercise-title exercise-title-md">听示范，然后大声跟读。</h1>
        <div class="speak-card">
          <p class="speak-en">${esc(ex.text)}</p>
          <p class="speak-zh">${esc(ex.translationZh)}</p>
          <div class="speak-audio-row">
            <button class="btn btn-soft" id="speak-model" type="button">${icon('volume', 18)} 听示范</button>
            <button class="btn btn-soft" id="speak-slow" type="button">${icon('gauge', 18)} 慢速</button>
          </div>
        </div>
        <div class="mic-zone">
          <div class="mic-ring">
            <button class="mic-btn" id="mic-btn" type="button" aria-label="开始跟读"${this.srSupported ? '' : ' disabled'}>${icon('mic', 30)}</button>
          </div>
          <div class="mic-label" id="mic-label">${this.srSupported ? '点击麦克风，开始跟读' : '此浏览器暂不支持语音识别'}</div>
          <div class="mic-transcript" id="mic-transcript" aria-live="polite" hidden></div>
          ${fallbackNote}
        </div>
      </div>`;
    this.stage.querySelector('#speak-model').addEventListener('click', () => this.say(ex.text));
    this.stage.querySelector('#speak-slow').addEventListener('click', () => this.say(ex.text, true));
    const micBtn = this.stage.querySelector('#mic-btn');
    micBtn.addEventListener('click', () => this.startListening());
    const selfBtn = this.stage.querySelector('#speak-self');
    if (selfBtn) selfBtn.addEventListener('click', () => this.selfAssessSpeak());

    if (this.srSupported) {
      this.neutralFooter('先听示范，再点击麦克风跟读。语音识别只用于本次练习评分。');
    } else {
      this.neutralFooter('对照示范朗读后，点击右侧按钮完成自评。', {
        button: '我读完了（自评）',
        onClick: () => this.selfAssessSpeak(),
      });
    }
    this.scheduleAutoSpeak(ex.text);
  }

  abortRecognition() {
    const rec = this.recognition;
    this.recognition = null;
    this.listening = false;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try { rec.abort(); } catch (err) { /* noop */ }
    }
    if (this.stage && this.exercise && this.exercise.type === 'speak') {
      const btnEl = this.stage.querySelector('#mic-btn');
      if (btnEl) {
        btnEl.classList.remove('is-listening');
        btnEl.setAttribute('aria-label', '开始跟读');
      }
      const labelEl = this.stage.querySelector('#mic-label');
      if (labelEl && !this.answeredLocked) labelEl.textContent = '点击麦克风，开始跟读';
    }
  }

  startListening() {
    if (this.listening || this.answeredLocked || !this.exercise || this.exercise.type !== 'speak') return;
    if (!this.srSupported) {
      this.notify('当前浏览器不支持语音识别，请使用 Chrome、Edge 或 Safari，或使用自评。');
      return;
    }
    this.clearAutoSpeak();
    this.clearStep();
    const ex = this.exercise;
    const s = store.getState().settings;
    let rec = null;
    try { rec = createRecognizer(s.accent); } catch (err) { rec = null; }
    if (!rec) {
      this.notify('无法启动语音识别，请再试一次或使用自评。');
      return;
    }
    this.recognition = rec;
    this.listening = true;
    this.speechFinals = [];
    this.speechInterim = '';
    this.speechError = null;

    const btn = this.stage.querySelector('#mic-btn');
    const label = this.stage.querySelector('#mic-label');
    const transcript = this.stage.querySelector('#mic-transcript');
    if (btn) {
      btn.classList.add('is-listening');
      btn.setAttribute('aria-label', '正在听，点击可停止');
    }
    if (label) label.textContent = '正在听… 请自然朗读';
    if (transcript) {
      transcript.hidden = false;
      transcript.textContent = '…';
    }
    this.setBuddy('happy', '我在听，放轻松读出来～');

    rec.onresult = (event) => {
      if (this.recognition !== rec) return;
      let interim = '';
      const finals = [];
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (!result || !result.length) continue;
        if (result.isFinal) {
          const alts = [];
          for (let j = 0; j < Math.min(result.length, 3); j += 1) {
            if (result[j] && result[j].transcript) alts.push(result[j].transcript);
          }
          finals.push({ text: result[0].transcript || '', alts });
        } else {
          interim += (result[0] && result[0].transcript) || '';
        }
      }
      this.speechFinals = finals;
      this.speechInterim = interim;
      const display = `${finals.map((f) => f.text).join(' ')} ${interim}`.trim();
      const t = this.stage.querySelector('#mic-transcript');
      if (t) t.textContent = display || '…';
    };

    rec.onerror = (event) => {
      if (this.recognition !== rec) return;
      this.speechError = (event && event.error) || 'unknown';
    };

    rec.onend = () => {
      if (this.recognition !== rec) return;
      this.recognition = null;
      this.listening = false;
      const btnEl = this.stage.querySelector('#mic-btn');
      if (btnEl) {
        btnEl.classList.remove('is-listening');
        btnEl.setAttribute('aria-label', '开始跟读');
      }
      const idleLabel = this.stage.querySelector('#mic-label');
      if (idleLabel) idleLabel.textContent = '点击麦克风，开始跟读';
      if (this.answeredLocked || this.destroyed) return;
      if (this.speechError) {
        this.handleSpeechError(this.speechError);
        return;
      }
      const finals = this.speechFinals || [];
      let best = '';
      let bestScore = -1;
      finals.forEach((f) => {
        const candidates = f.alts && f.alts.length ? f.alts : [f.text];
        candidates.forEach((candidate) => {
          const sc = speakScore(ex.text, candidate);
          if (sc > bestScore) {
            bestScore = sc;
            best = candidate;
          }
        });
      });
      const heard = (best || finals.map((f) => f.text).join(' ') || this.speechInterim || '').trim();
      if (!heard) {
        const labelEl = this.stage.querySelector('#mic-label');
        const t = this.stage.querySelector('#mic-transcript');
        if (labelEl) labelEl.textContent = '没有听清，再点一次麦克风试试';
        if (t) {
          t.hidden = false;
          t.textContent = '没有听清，请靠近麦克风、放慢一点再读一次。';
        }
        return;
      }
      this.evaluateSpeech(heard);
    };

    try {
      rec.start();
    } catch (err) {
      this.recognition = null;
      this.listening = false;
      if (btn) {
        btn.classList.remove('is-listening');
        btn.setAttribute('aria-label', '开始跟读');
      }
      if (label) label.textContent = '点击麦克风，开始跟读';
      this.notify('语音识别启动失败，请稍后再试，或使用自评。');
    }
  }

  handleSpeechError(code) {
    const messages = {
      'not-allowed': '没有麦克风权限。请在浏览器地址栏允许麦克风访问，或点击下方「完成自评」。',
      'service-not-allowed': '浏览器禁止了语音识别服务，请检查权限设置，或点击下方「完成自评」。',
      'audio-capture': '没有检测到可用的麦克风，请检查设备，或点击下方「完成自评」。',
      network: '语音识别服务暂时无法连接（部分浏览器需要联网），请稍后再试或使用自评。',
      'language-not-supported': '当前语言不支持语音识别，请在「我的」里切换美音 / 英音后再试。',
      'no-speech': '没有听到声音，请靠近麦克风再试一次。',
    };
    const msg = messages[code];
    if (!msg) return;
    const label = this.stage.querySelector('#mic-label');
    const transcript = this.stage.querySelector('#mic-transcript');
    if (label) label.textContent = code === 'no-speech' ? '没有听到声音，再试一次' : '点击麦克风，再试一次';
    if (transcript) {
      transcript.hidden = false;
      transcript.textContent = msg;
    }
    this.notify(msg);
  }

  evaluateSpeech(transcript) {
    if (this.answeredLocked || this.destroyed || !this.exercise || this.exercise.type !== 'speak') return;
    const ex = this.exercise;
    const score = speakScore(ex.text, transcript);
    const pct = Math.round(score * 100);
    const transcriptEl = this.stage.querySelector('#mic-transcript');
    const labelEl = this.stage.querySelector('#mic-label');
    const micBtn = this.stage.querySelector('#mic-btn');
    if (transcriptEl) {
      transcriptEl.hidden = false;
      transcriptEl.innerHTML = `<span class="transcript-label">我听到的</span>“${esc(transcript)}”`;
    }
    if (score >= SPEAK_PASS_SCORE) {
      if (labelEl) labelEl.textContent = '跟读完成，读得不错！';
      if (micBtn) micBtn.disabled = true;
      this.finishExercise(true);
      this.feedback({
        correct: true,
        title: pickOne(SPEAK_PRAISE),
        detail: `识别匹配度 ${pct}%：${transcript}`,
        explain: `发音提示：${ex.tip}`,
        primaryLabel: this.primaryLabelForCorrect(),
      });
    } else {
      this.hadMistake = true;
      this.setBuddy('think', '再试一次，放慢一点，你可以的！');
      if (labelEl) labelEl.textContent = '还差一点，点击「再试一次」继续';
      this.feedback({
        correct: false,
        title: '再试一次，会更顺',
        detail: `识别匹配度 ${pct}%：${transcript}`,
        explain: `发音提示：${ex.tip}`,
        primaryLabel: '再试一次',
        onPrimary: () => {
          if (this.destroyed || this.finished) return;
          this.renderExercise(true);
        },
        secondaryLabel: '仍然继续',
        onSecondary: () => this.forceSkipSpeak(),
      });
    }
  }

  forceSkipSpeak() {
    if (this.answeredLocked || this.destroyed || this.finished) return;
    const ex = this.exercise;
    this.abortRecognition();
    const micBtn = this.stage.querySelector('#mic-btn');
    if (micBtn) micBtn.disabled = true;
    this.finishExercise(false);
    this.feedback({
      correct: false,
      title: '已跳过跟读',
      detail: '没关系，先继续。这道题会进入复习计划，之后再练。',
      explain: `发音提示：${ex.tip}`,
      primaryLabel: this.primaryLabelForCorrect(),
    });
  }

  selfAssessSpeak() {
    if (this.answeredLocked || this.destroyed || this.finished) return;
    const ex = this.exercise;
    this.abortRecognition();
    const micBtn = this.stage.querySelector('#mic-btn');
    if (micBtn) {
      micBtn.disabled = true;
      micBtn.classList.remove('is-listening');
    }
    this.finishExercise(true);
    this.feedback({
      correct: true,
      title: '跟读完成！',
      detail: '已记录为自评完成。下次可以试试用麦克风跟读，让识别帮你打分。',
      explain: `发音提示：${ex.tip}`,
      primaryLabel: this.primaryLabelForCorrect(),
    });
  }

  // --- Match pairs ---------------------------------------------------------------------------
  renderMatch(ex) {
    this.matchMatched = new Set();
    this.matchSelected = null;
    this.matchLocked = false;
    const left = shuffle(ex.pairs.map((p, i) => ({ id: i, text: p.en })));
    const right = shuffle(ex.pairs.map((p, i) => ({ id: i, text: p.zh })));
    this.stage.innerHTML = `
      <div class="exercise">
        <div class="exercise-kicker">${icon('layers', 16)} 词汇配对</div>
        <h1 class="exercise-title exercise-title-md">把英文和中文释义配成一对。</h1>
        <p class="exercise-sub">点击左右两侧的卡片完成配对；点击英文卡片会自动朗读，也可以点旁边的喇叭重听。</p>
        <div class="match-grid">
          <div class="match-col" id="match-left" aria-label="英文">
            ${left.map((item) => `
              <div class="match-card">
                <button class="match-item match-en" type="button" data-side="left" data-pair="${item.id}"><span>${esc(item.text)}</span></button>
                <button class="match-say" type="button" data-say="${esc(item.text)}" aria-label="朗读 ${esc(item.text)}" title="朗读英文">${icon('volume', 16)}</button>
              </div>`).join('')}
          </div>
          <div class="match-col" id="match-right" aria-label="中文">
            ${right.map((item) => `<button class="match-item match-zh" type="button" data-side="right" data-pair="${item.id}"><span>${esc(item.text)}</span></button>`).join('')}
          </div>
        </div>
      </div>`;
    this.bindSayButtons();
    this.stage.querySelectorAll('.match-item').forEach((btn) => {
      btn.addEventListener('click', () => this.handleMatchClick(btn));
    });
    this.neutralFooter('点击左右两侧的卡片进行配对，全部配对完成后自动继续。');
  }

  setMatchSelected(btn, selected) {
    btn.classList.toggle('is-selected', selected);
    const card = btn.closest('.match-card');
    if (card) card.classList.toggle('is-selected', selected);
  }

  handleMatchClick(btn) {
    if (this.answered || this.answeredLocked || this.matchLocked) return;
    const pairId = Number(btn.dataset.pair);
    const side = btn.dataset.side;
    if (this.matchMatched.has(pairId)) return;
    if (side === 'left') {
      const pair = this.exercise.pairs[pairId];
      if (pair) this.say(pair.en, false, true);
    }

    if (!this.matchSelected) {
      this.matchSelected = { btn, pairId, side };
      this.setMatchSelected(btn, true);
      return;
    }
    if (this.matchSelected.btn === btn) {
      this.setMatchSelected(btn, false);
      this.matchSelected = null;
      return;
    }
    if (this.matchSelected.side === side) {
      this.setMatchSelected(this.matchSelected.btn, false);
      this.matchSelected = { btn, pairId, side };
      this.setMatchSelected(btn, true);
      return;
    }

    const first = this.matchSelected;
    this.matchSelected = null;
    this.setMatchSelected(first.btn, false);
    if (first.pairId === pairId) {
      this.matchMatched.add(pairId);
      [first.btn, btn].forEach((el) => {
        el.classList.add('is-matched');
        const card = el.closest('.match-card');
        if (card) card.classList.add('is-matched');
        el.disabled = true;
        el.setAttribute('aria-disabled', 'true');
      });
      playSfx('tap', store.getState().settings.sfx);
      if (this.matchMatched.size === this.exercise.pairs.length) {
        this.finishMatch();
      }
      return;
    }

    // Mismatch: brief shake, then reset. Warm-up pairs don't affect accuracy.
    this.matchLocked = true;
    [first.btn, btn].forEach((el) => {
      el.classList.add('is-wrong');
      const card = el.closest('.match-card');
      if (card) card.classList.add('is-wrong');
    });
    playSfx('wrong', store.getState().settings.sfx);
    setTimeout(() => {
      if (this.destroyed) return;
      [first.btn, btn].forEach((el) => {
        el.classList.remove('is-wrong');
        const card = el.closest('.match-card');
        if (card) card.classList.remove('is-wrong');
      });
      this.matchLocked = false;
    }, 480);
  }

  finishMatch() {
    if (this.answeredLocked) return;
    this.finishExercise(true);
    this.feedback({
      correct: true,
      title: '配对完成！',
      detail: `${this.exercise.pairs.length} 组词汇全部配对成功。`,
      explain: this.exercise.explain || '记住这些词，下一题马上会用到。',
      primaryLabel: this.primaryLabelForCorrect(),
    });
  }

  // --- Keyboard shortcuts --------------------------------------------------------------------
  handleKeydown(event) {
    if (this.destroyed) return;
    if (document.querySelector('dialog[open]')) return;
    if (event.isComposing || event.keyCode === 229) return;
    if (this.finished) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.onExit();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.requestExit();
      return;
    }
    const target = event.target;
    const tag = target && target.tagName ? target.tagName.toUpperCase() : '';
    const editable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable);

    if (event.key === 'Enter') {
      if (tag === 'BUTTON' || tag === 'A') return; // let native button / link activation happen
      if (this.primaryBtn && !this.primaryBtn.disabled) {
        event.preventDefault();
        this.primaryBtn.click();
      }
      return;
    }

    if (/^[1-9]$/.test(event.key) && !editable) {
      const n = Number(event.key) - 1;
      if (this.exercise && this.exercise.type === 'choice' && !this.answered) {
        event.preventDefault();
        this.chooseChoice(n);
      } else if (this.exercise && this.exercise.type === 'fill' && !this.answered) {
        event.preventDefault();
        this.selectFillOption(n);
      }
      return;
    }

    if (event.key === 'Backspace' && !editable) {
      if (this.exercise && this.exercise.type === 'wordbank' && !this.answered) {
        event.preventDefault();
        this.removeLastToken();
      }
    }
  }

  // --- Finish & result -----------------------------------------------------------------------
  finish() {
    if (this.finished || this.destroyed) return;
    this.clearStep();
    this.finished = true;
    this.answered = true;
    this.answeredLocked = true;
    window.removeEventListener('beforeunload', this.beforeUnloadHandler);

    const total = this.items.length;
    const firstTryCount = this.answers.filter((a) => a.firstTry).length;
    const durationSec = Math.max(1, Math.round((Date.now() - this.startTime) / 1000));
    const lessonId = this.mode === 'normal' ? this.primaryLessonId : null;
    const summary = store.completeSession({ mode: this.mode, lessonId, firstTryCount, total, durationSec });
    const active = getActiveLesson(store.getState().progress);
    summary.nextLessonId = active ? active.id : null;
    this.summary = summary;
    this.updateHeader();
    playSfx('complete', store.getState().settings.sfx);
    if (summary.goalMet) {
      setTimeout(() => playSfx('goal', store.getState().settings.sfx), 700);
    }
    this.renderResult();
    this.onComplete(summary);
  }

  renderResult() {
    const s = this.summary;
    const lesson = this.primaryLessonId ? getLesson(this.primaryLessonId) : this.items[0]?.lesson;
    const lessonTitle = lesson ? lesson.title : '本次练习';
    const accPct = Math.round(s.accuracy * 100);
    const mistakes = s.total - s.firstTryCount;
    const mode = this.mode;

    let title;
    let message;
    let primaryLabel;
    let primaryPath;
    if (mode === 'normal') {
      title = s.perfect ? '全对，漂亮！' : '课程完成！';
      message = s.perfect
        ? `「${lessonTitle}」一次全对，状态在线。`
        : `你完成了「${lessonTitle}」，有 ${mistakes} 道题已加入复习计划。`;
      if (s.nextLessonId) {
        primaryLabel = '继续下一课';
        primaryPath = `/lesson/${s.nextLessonId}`;
      } else {
        primaryLabel = '返回学习路径';
        primaryPath = '/';
      }
    } else if (mode === 'review') {
      title = s.perfect ? '复习全对！' : '复习完成！';
      message = s.perfect ? '记忆又牢固了一点，继续保持。' : '薄弱点已经重新排进复习计划，稍后再来巩固。';
      primaryLabel = '返回复习站';
      primaryPath = '/review';
    } else {
      title = s.perfect ? '巩固全对！' : '巩固完成！';
      message = '随机练习让表达保持手感，明天继续。';
      primaryLabel = '返回复习站';
      primaryPath = '/review';
    }

    let mascotSrc = '/img/mascot.svg';
    let bubbleEn = "Great job! Let's keep the streak going!";
    let bubbleZh = '干得漂亮！错题交给复习站，我们继续冲！';
    if (mode === 'normal') {
      if (s.perfect) {
        mascotSrc = '/img/mascot-cheer.svg';
        bubbleEn = 'Perfect score! You nailed it!';
        bubbleZh = '全对！太强啦，鲸鱼娘给你比个心！';
      } else if (s.accuracy < 0.7) {
        mascotSrc = '/img/mascot-think.svg';
        bubbleEn = "Almost there! Let's review the tricky ones together.";
        bubbleZh = '就差一点点！鲸鱼娘陪你一起搞定易错点。';
      }
    } else if (mode === 'review') {
      if (s.perfect) {
        mascotSrc = '/img/mascot-cheer.svg';
        bubbleEn = 'Review complete! Your memory is getting stronger.';
        bubbleZh = '复习全对！记忆又牢固了一点。';
      } else {
        bubbleEn = "Nice review! We'll see those tricky ones again soon.";
        bubbleZh = '复习完成！易错点很快会再见，直到记牢。';
      }
    } else if (s.perfect) {
      mascotSrc = '/img/mascot-cheer.svg';
      bubbleEn = "Practice makes progress. You're on fire!";
      bubbleZh = '巩固全对！保持这个手感！';
    } else {
      bubbleEn = 'Practice makes progress. See you tomorrow!';
      bubbleZh = '保持手感，明天继续！';
    }

    const goalLine = s.goalMet
      ? `今日目标达成，额外获得 ${s.goalBonus} 颗宝石！`
      : (s.daily.met
        ? '今日目标已达成，今天可以再加练一组。'
        : `还差 ${s.daily.remaining} XP 达成今日目标。`);
    const meaningByTerm = new Map(((lesson && lesson.vocab) || []).map((v) => [v.term, v.meaning]));
    const wordsHtml = s.newWords && s.newWords.length
      ? `<div class="result-words">
           <span class="result-words-label">${icon('sparkles', 15)} 本课新词 <small>点击喇叭听发音</small></span>
           <div class="result-words-list">
             ${s.newWords.map((w) => {
               const zh = meaningByTerm.get(w) || '';
               return `<button class="word-chip" type="button" data-say="${esc(w)}" title="朗读 ${esc(w)}">
                 ${icon('volume', 14)}
                 <span class="word-chip-copy"><strong>${esc(w)}</strong>${zh ? `<small>${esc(zh)}</small>` : ''}</span>
               </button>`;
             }).join('')}
           </div>
         </div>`
      : '';
    const noteHtml = mistakes === 0
      ? `<p class="result-note is-ok">${icon('check-circle', 16)} 一次全对，状态在线！</p>`
      : `<p class="result-note">${icon('repeat', 16)} ${mistakes} 道题已加入复习计划，稍后再巩固。</p>`;

    let confetti = '';
    if (!prefersReducedMotion()) {
      const colors = ['#0E9F6E', '#C6F36B', '#FF7A45', '#3B6FF6', '#F4B740', '#E1486B'];
      for (let i = 0; i < 44; i += 1) {
        const x = Math.round((Math.random() * 2 - 1) * 260);
        const delay = (Math.random() * 0.5).toFixed(2);
        const dur = (2.2 + Math.random() * 1.6).toFixed(2);
        const rot = Math.round(Math.random() * 900 - 450);
        const left = Math.round(Math.random() * 100);
        const w = 6 + Math.round(Math.random() * 6);
        const h = 10 + Math.round(Math.random() * 8);
        confetti += `<span class="confetti" style="--x:${x}px;--delay:${delay}s;--dur:${dur}s;--rot:${rot}deg;--color:${colors[i % colors.length]};left:${left}%;width:${w}px;height:${h}px"></span>`;
      }
    }

    this.screen.classList.add('is-result');
    this.screen.innerHTML = `
      <div class="result-screen">
        <div class="confetti-layer" aria-hidden="true">${confetti}</div>
        <div class="result-card view-enter">
          <div class="result-mascot-wrap">
            <span class="result-spark result-spark-a" aria-hidden="true">${icon('sparkles', 26)}</span>
            <span class="result-spark result-spark-b" aria-hidden="true">${icon('star', 22)}</span>
            <img class="result-mascot" src="${mascotSrc}" alt="鲸鱼娘为你庆祝" width="220" height="214">
          </div>
          <button class="result-bubble" type="button" data-say="${esc(bubbleEn)}" aria-label="听鲸鱼娘说话：${esc(bubbleEn)}">
            <span class="mascot-line-en">${esc(bubbleEn)} ${icon('volume', 12)}</span>
            <span class="mascot-line-zh">${esc(bubbleZh)}</span>
          </button>
          <span class="eyebrow">${mode === 'normal' ? 'LESSON COMPLETE · 课程完成' : 'SESSION COMPLETE · 练习完成'}</span>
          <h1 class="result-title">${esc(title)}</h1>
          <p class="result-message">${esc(message)}</p>
          <div class="result-stats">
            <div class="result-ring" style="--p:${accPct}%">
              <div class="result-ring-inner"><strong>${accPct}%</strong><span>正确率</span></div>
            </div>
            <div class="result-stat">
              <span class="result-stat-icon is-xp">${icon('bolt', 20)}</span>
              <strong>+${s.xp}</strong>
              <span>XP</span>
            </div>
            <div class="result-stat">
              <span class="result-stat-icon is-gem">${icon('gem', 20)}</span>
              <strong>+${s.gemsEarned}</strong>
              <span>宝石</span>
            </div>
            <div class="result-stat">
              <span class="result-stat-icon is-time">${icon('clock', 20)}</span>
              <strong>${esc(formatDuration(s.durationSec))}</strong>
              <span>用时</span>
            </div>
          </div>
          <div class="result-goal">
            <div class="result-goal-head">
              <span>今日目标</span>
              <strong>${s.daily.xp} / ${s.dailyGoalXp} XP</strong>
            </div>
            <div class="bar"><div class="bar-fill" style="width:${s.daily.pct}%"></div></div>
            <p>${esc(goalLine)}</p>
          </div>
          ${wordsHtml}
          ${noteHtml}
          <div class="result-actions">
            <button class="btn btn-primary btn-xl" id="result-primary" type="button">${esc(primaryLabel)} ${icon('arrow-right', 18)}</button>
            <div class="result-sub-actions">
              <button class="link-btn" id="result-retry" type="button">${icon('refresh', 15)} 再练一次</button>
              ${primaryPath !== '/' ? `<button class="link-btn" id="result-home" type="button">${icon('home', 15)} 返回学习路径</button>` : ''}
            </div>
          </div>
        </div>
      </div>`;

    const primaryBtn = this.screen.querySelector('#result-primary');
    primaryBtn.addEventListener('click', () => this.onNavigate(primaryPath));
    const retryBtn = this.screen.querySelector('#result-retry');
    retryBtn.addEventListener('click', () => this.onRetry());
    const homeBtn = this.screen.querySelector('#result-home');
    if (homeBtn) homeBtn.addEventListener('click', () => this.onNavigate('/'));
    this.bindSayButtons(this.screen);
    setTimeout(() => {
      if (!this.destroyed && document.body.contains(primaryBtn)) {
        try { primaryBtn.focus({ preventScroll: true }); } catch (err) { /* noop */ }
      }
    }, 60);
  }
}
