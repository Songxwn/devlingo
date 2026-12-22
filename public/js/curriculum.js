// Curriculum index. Data comes from /data/curriculum.json (no build step needed).

export let curriculum = null;
export let levels = [];
export let units = [];
export let lessons = [];
export let dailyPhrases = [];

let lessonMap = new Map();
let unitMap = new Map();
let levelMap = new Map();
let glossary = [];

export function initData(raw) {
  curriculum = raw;
  levels = raw.levels || [];
  units = raw.units || [];
  dailyPhrases = raw.dailyPhrases || [];
  lessonMap = new Map();
  unitMap = new Map();
  levelMap = new Map();
  glossary = [];
  lessons = [];

  levels.forEach((level) => levelMap.set(level.id, level));
  units.forEach((unit) => {
    unitMap.set(unit.id, unit);
    (unit.lessons || []).forEach((lesson) => {
      lesson.unitId = unit.id;
      lesson.level = unit.level;
      lesson.unitNumber = unit.number;
      lesson.unitColor = unit.color;
      lesson.unitTint = unit.tint;
      lesson.order = lessons.length;
      lessons.push(lesson);
      lessonMap.set(lesson.id, lesson);
      (lesson.vocab || []).forEach((v) => {
        glossary.push({
          ...v,
          key: v.term.toLowerCase().trim(),
          lessonId: lesson.id,
          lessonTitle: lesson.title,
          unitId: unit.id,
          unitTitle: unit.title,
          unitNumber: unit.number,
          level: unit.level,
          unitColor: unit.color,
          unitTint: unit.tint,
        });
      });
    });
  });
}

export function getLesson(id) {
  return lessonMap.get(id) || null;
}

export function getUnit(id) {
  return unitMap.get(id) || null;
}

export function getLevel(id) {
  return levelMap.get(id) || null;
}

export function getLevelIndex(id) {
  return levels.findIndex((l) => l.id === id);
}

export function getLevelLabel(id) {
  const level = levelMap.get(id);
  return level ? `${level.id} ${level.name}` : id;
}

export function getGlossary() {
  return glossary;
}

export function getExercise(lessonId, index) {
  const lesson = lessonMap.get(lessonId);
  if (!lesson) return null;
  return lesson.exercises[index] || null;
}

// The first lesson that is not completed yet. Everything before it is done, unless tested out.
export function getActiveLesson(progress = {}) {
  return lessons.find((lesson) => !progress[lesson.id]?.completed) || null;
}

export function isLessonUnlocked(lessonId, progress = {}) {
  if (progress[lessonId]?.completed) return true;
  const active = getActiveLesson(progress);
  return Boolean(active && active.id === lessonId);
}

export function getNextLesson(lessonId) {
  const lesson = lessonMap.get(lessonId);
  if (!lesson) return null;
  return lessons[lesson.order + 1] || null;
}

export function getLessonsForLevel(levelId) {
  return lessons.filter((l) => l.level === levelId);
}

// Lessons that belong to levels below `levelId` (used by the placement / starting-point feature).
export function getLowerLevelLessons(levelId) {
  const target = getLevelIndex(levelId);
  if (target <= 0) return [];
  const lower = new Set(levels.slice(0, target).map((l) => l.id));
  return lessons.filter((l) => lower.has(l.level));
}

export function getGlossaryForUnit(unitId) {
  return glossary.filter((v) => v.unitId === unitId);
}

export function getDailyPhrase(date = new Date()) {
  if (!dailyPhrases.length) return null;
  const start = new Date(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((date - start) / 86400000);
  const index = ((dayOfYear % dailyPhrases.length) + dailyPhrases.length) % dailyPhrases.length;
  return { ...dailyPhrases[index], index };
}

export function getStatsSummary() {
  const totalLessons = lessons.length;
  const totalMinutes = lessons.reduce((sum, l) => sum + (l.minutes || 0), 0);
  const totalVocab = glossary.length;
  const totalExercises = lessons.reduce((sum, l) => sum + ((l.exercises && l.exercises.length) || 0), 0);
  return { totalLessons, totalExercises, totalMinutes, totalVocab, totalUnits: units.length };
}

// Exercises from completed (really studied, not tested-out) lessons for free practice.
export function getPracticePool(progress = {}) {
  const pool = [];
  lessons.forEach((lesson) => {
    const p = progress[lesson.id];
    if (!p?.completed || p.testedOut) return;
    lesson.exercises.forEach((ex, index) => {
      if (ex.type === 'match') return;
      pool.push({ lessonId: lesson.id, index, type: ex.type });
    });
  });
  return pool;
}
