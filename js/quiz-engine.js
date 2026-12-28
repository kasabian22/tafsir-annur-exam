(function (root) {
  'use strict';

  function shuffleArray(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function getAllGroups() {
    var groups = (root.TAFSIR_DATA && root.TAFSIR_DATA.groups) || [];
    return groups.slice().sort(function (a, b) {
      return a.id - b.id;
    });
  }

  function getGroupById(groupId) {
    var groups = getAllGroups();
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].id === groupId) return groups[i];
    }
    return null;
  }

  function getQuestionIndexMap() {
    var map = Object.create(null);
    var groups = getAllGroups();
    groups.forEach(function (g) {
      (g.questions || []).forEach(function (q) {
        map[q.id] = { question: q, group: g };
      });
    });
    return map;
  }

  function getAllQuestions() {
    var out = [];
    getAllGroups().forEach(function (g) {
      (g.questions || []).forEach(function (q) {
        out.push(q);
      });
    });
    return out;
  }

  function buildOptionOrders(questions, shouldShuffleOptions) {
    var orders = Object.create(null);
    questions.forEach(function (q) {
      if (q.type === 'mcq' && Array.isArray(q.options)) {
        var indices = q.options.map(function (_, idx) { return idx; });
        orders[q.id] = shouldShuffleOptions ? shuffleArray(indices) : indices;
      }
    });
    return orders;
  }

  function createSession(opts) {
    var scopeKey = opts.scopeKey; // 'group-1'..'group-9' or 'full-surah'
    var mode = opts.mode === 'training' ? 'training' : 'exam';
    var order = opts.order === 'shuffled' ? 'shuffled' : 'sequential';
    var isMistakesRetry = Boolean(opts.isMistakesRetry);
    var countSetting = opts.countSetting || 'all';
    var title = '';
    var subtitle = '';
    var versesText = '';
    var pool = [];

    if (scopeKey === 'full-surah') {
      title = 'الاختبار الشامل لسورة النور';
      subtitle = 'الآيات ١–٦٤ (جميع مجموعات تفسير ابن جزي)';
      versesText = '';
      pool = getAllQuestions();
    } else if (scopeKey === 'mistakes-bank') {
      title = opts.customTitle || 'اختبار الأخطاء المتراكمة';
      subtitle = opts.customSubtitle || 'مراجعة الأخطاء السابقة من المجموعات والاختبار الشامل';
      versesText = '';
      pool = getAllQuestions();
      isMistakesRetry = true;
    } else {
      var gid = Number(scopeKey.replace('group-', ''));
      var group = getGroupById(gid);
      if (!group) return null;
      title = 'المجموعة ' + root.ArabicUtils.toArabicDigits(group.id) + ' — ' + group.title;
      subtitle = group.ayahRangeLabel;
      versesText = group.versesText || '';
      pool = (group.questions || []).slice();
    }

    if (isMistakesRetry && Array.isArray(opts.questionIds) && opts.questionIds.length) {
      var allowed = new Set(opts.questionIds);
      pool = pool.filter(function (q) { return allowed.has(q.id); });
      if (!pool.length) return null;
    }

    var shouldShuffle = order === 'shuffled';
    if (shouldShuffle) {
      pool = shuffleArray(pool);
    }

    if (scopeKey === 'full-surah' && !isMistakesRetry && countSetting !== 'all') {
      var limit = Number(countSetting);
      if (limit > 0 && pool.length > limit) {
        if (!shouldShuffle) {
          // Evenly sample across the surah in sequential order
          var picked = [];
          var step = pool.length / limit;
          for (var i = 0; i < limit; i++) {
            picked.push(pool[Math.floor(i * step)]);
          }
          pool = picked;
        } else {
          pool = pool.slice(0, limit);
        }
      }
    }

    return {
      scopeKey: scopeKey,
      title: title,
      subtitle: subtitle,
      versesText: versesText,
      mode: mode,
      order: order,
      isMistakesRetry: isMistakesRetry,
      countSetting: countSetting,
      questionOrder: pool.map(function (q) { return q.id; }),
      optionOrders: buildOptionOrders(pool, true),
      answers: {},
      checked: {}, // used in training mode to lock/show feedback per question
      flagged: [],
      elapsedSeconds: 0,
      submitted: false,
      resultAttempt: null
    };
  }

  function restoreSessionFromDraft(scopeKey, draft) {
    if (!draft) return null;
    var qMap = getQuestionIndexMap();
    var validOrder = draft.questionOrder.filter(function (id) { return Boolean(qMap[id]); });
    if (!validOrder.length) return null;

    var title = '';
    var subtitle = '';
    var versesText = '';
    if (scopeKey === 'full-surah') {
      title = 'الاختبار الشامل لسورة النور';
      subtitle = 'الآيات ١–٦٤ (جميع مجموعات تفسير ابن جزي)';
    } else if (scopeKey === 'mistakes-bank') {
      title = draft.title || 'اختبار الأخطاء المتراكمة';
      subtitle = draft.subtitle || 'مراجعة الأخطاء السابقة من المجموعات والاختبار الشامل';
      versesText = '';
    } else {
      var gid = Number(scopeKey.replace('group-', ''));
      var group = getGroupById(gid);
      if (!group) return null;
      title = 'المجموعة ' + root.ArabicUtils.toArabicDigits(group.id) + ' — ' + group.title;
      subtitle = group.ayahRangeLabel;
      versesText = group.versesText || '';
    }

    return {
      scopeKey: scopeKey,
      title: title,
      subtitle: subtitle,
      versesText: versesText,
      mode: draft.mode === 'training' ? 'training' : 'exam',
      order: draft.order === 'shuffled' ? 'shuffled' : 'sequential',
      isMistakesRetry: Boolean(draft.isMistakesRetry),
      countSetting: draft.countSetting || 'all',
      questionOrder: validOrder,
      optionOrders: draft.optionOrders || {},
      answers: draft.answers || {},
      checked: draft.checked || {},
      flagged: Array.isArray(draft.flagged) ? draft.flagged : [],
      elapsedSeconds: Number(draft.elapsedSeconds) || 0,
      submitted: false,
      resultAttempt: null
    };
  }

  function isAnswered(question, answer) {
    if (answer === undefined || answer === null) return false;
    if (question.type === 'mcq') return typeof answer === 'number';
    if (question.type === 'tf') return typeof answer === 'boolean';
    if (question.type === 'fill') return String(answer).trim().length > 0;
    return false;
  }

  function evaluateQuestion(question, answer) {
    if (!isAnswered(question, answer)) {
      return { answered: false, correct: false };
    }
    if (question.type === 'mcq') {
      return { answered: true, correct: Number(answer) === Number(question.answer) };
    }
    if (question.type === 'tf') {
      return { answered: true, correct: Boolean(answer) === Boolean(question.answer) };
    }
    if (question.type === 'fill') {
      return { answered: true, correct: root.ArabicUtils.checkFillAnswer(answer, question) };
    }
    return { answered: false, correct: false };
  }

  function getCanonicalAnswerText(question) {
    if (question.type === 'mcq') {
      return question.options[question.answer] || '';
    }
    if (question.type === 'tf') {
      return question.answer ? 'صح' : 'خطأ';
    }
    if (question.type === 'fill') {
      return question.displayAnswer || '';
    }
    return '';
  }

  function gradeSession(session) {
    var qMap = getQuestionIndexMap();
    var correctCount = 0;
    var correctQuestionIds = [];
    var wrongQuestionIds = [];
    var total = session.questionOrder.length;

    session.questionOrder.forEach(function (qid) {
      var entry = qMap[qid];
      if (!entry) return;
      var res = evaluateQuestion(entry.question, session.answers[qid]);
      if (res.correct) {
        correctCount++;
        correctQuestionIds.push(qid);
      } else {
        wrongQuestionIds.push(qid);
      }
    });

    var percentage = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    return {
      score: correctCount,
      total: total,
      percentage: percentage,
      correctQuestionIds: correctQuestionIds,
      wrongQuestionIds: wrongQuestionIds
    };
  }

  function countByType(questions) {
    var counts = { mcq: 0, tf: 0, fill: 0, total: 0 };
    (questions || []).forEach(function (q) {
      counts.total++;
      if (counts[q.type] !== undefined) counts[q.type]++;
    });
    return counts;
  }

  root.QuizEngine = {
    shuffleArray: shuffleArray,
    getAllGroups: getAllGroups,
    getGroupById: getGroupById,
    getAllQuestions: getAllQuestions,
    getQuestionIndexMap: getQuestionIndexMap,
    createSession: createSession,
    restoreSessionFromDraft: restoreSessionFromDraft,
    isAnswered: isAnswered,
    evaluateQuestion: evaluateQuestion,
    getCanonicalAnswerText: getCanonicalAnswerText,
    gradeSession: gradeSession,
    countByType: countByType
  };
})(window);
