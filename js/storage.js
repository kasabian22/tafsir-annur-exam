(function (root) {
  'use strict';

  var PREFIX = 'tafsir_annur_v1_';

  function safeGet(key) {
    try {
      return window.localStorage.getItem(PREFIX + key);
    } catch (e) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      window.localStorage.setItem(PREFIX + key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  function safeRemove(key) {
    try {
      window.localStorage.removeItem(PREFIX + key);
    } catch (e) {}
  }

  function readJSON(key, fallback) {
    var raw = safeGet(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      return safeSet(key, JSON.stringify(value));
    } catch (e) {
      return false;
    }
  }

  function getStudentName() {
    return (safeGet('student_name') || '').trim();
  }

  function setStudentName(name) {
    var cleaned = String(name || '').trim().slice(0, 60);
    if (cleaned) safeSet('student_name', cleaned);
    else safeRemove('student_name');
    return cleaned;
  }

  function getDefaultMode() {
    var m = safeGet('default_mode');
    return m === 'training' ? 'training' : 'exam';
  }

  function setDefaultMode(mode) {
    safeSet('default_mode', mode === 'training' ? 'training' : 'exam');
  }

  function saveDraft(scopeKey, draftObj) {
    if (!scopeKey || !draftObj) return;
    draftObj.updatedAt = new Date().toISOString();
    writeJSON('draft_' + scopeKey, draftObj);
  }

  function getDraft(scopeKey) {
    if (!scopeKey) return null;
    var draft = readJSON('draft_' + scopeKey, null);
    if (!draft || !Array.isArray(draft.questionOrder) || draft.questionOrder.length === 0) {
      return null;
    }
    return draft;
  }

  function clearDraft(scopeKey) {
    if (!scopeKey) return;
    safeRemove('draft_' + scopeKey);
  }

  function getHistory(scopeKey) {
    var list = readJSON('history_' + scopeKey, []);
    return Array.isArray(list) ? list : [];
  }

  function clearHistory(scopeKey) {
    safeRemove('history_' + scopeKey);
  }

  function getOfficialAttempts(history) {
    return (history || []).filter(function (a) {
      return !a.isMistakesRetry;
    });
  }

  function getFirstOfficialAttempt(scopeKey) {
    var history = getHistory(scopeKey);
    var first = history.find(function (a) {
      return !a.isMistakesRetry && a.officialAttemptNumber === 1;
    });
    if (first) return first;
    var nonRetry = getOfficialAttempts(history);
    return nonRetry.length ? nonRetry[0] : null;
  }

  function getBestAttempt(scopeKey) {
    var history = getHistory(scopeKey);
    var pool = getOfficialAttempts(history);
    if (!pool.length) return null;
    return pool.reduce(function (best, cur) {
      if (!best) return cur;
      if (cur.percentage > best.percentage) return cur;
      if (cur.percentage === best.percentage && cur.score > best.score) return cur;
      if (cur.percentage === best.percentage && cur.score === best.score && cur.elapsedSeconds < best.elapsedSeconds) return cur;
      return best;
    }, null);
  }

  function recordAttempt(scopeKey, payload) {
    var history = getHistory(scopeKey);
    var nonRetryCount = getOfficialAttempts(history).length;
    var isMistakesRetry = Boolean(payload.isMistakesRetry);
    var officialAttemptNumber = isMistakesRetry ? null : nonRetryCount + 1;

    var entry = {
      id: 'att_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
      scopeKey: scopeKey,
      officialAttemptNumber: officialAttemptNumber,
      timestamp: new Date().toISOString(),
      score: Number(payload.score) || 0,
      total: Number(payload.total) || 0,
      percentage: Number(payload.percentage) || 0,
      elapsedSeconds: Number(payload.elapsedSeconds) || 0,
      mode: payload.mode === 'training' ? 'training' : 'exam',
      order: payload.order === 'shuffled' ? 'shuffled' : 'sequential',
      isMistakesRetry: isMistakesRetry,
      wrongQuestionIds: Array.isArray(payload.wrongQuestionIds) ? payload.wrongQuestionIds : [],
      questionCountSetting: payload.questionCountSetting || 'all'
    };

    history.push(entry);
    writeJSON('history_' + scopeKey, history);
    return entry;
  }

  function getVerificationInfo(attempt, scopeKey) {
    var A = root.ArabicUtils;
    var n = function (v) { return A ? A.toArabicDigits(v) : String(v); };

    if (!attempt) {
      return { badge: '', detail: '', isFirstVerified: false };
    }
    if (attempt.isMistakesRetry) {
      return {
        badge: 'مراجعة الأخطاء السابقة',
        detail: 'اختبار مخصّص لإتقان الأسئلة التي سبق الخطأ فيها.',
        isFirstVerified: false
      };
    }

    var first = getFirstOfficialAttempt(scopeKey || attempt.scopeKey);
    var attNum = attempt.officialAttemptNumber || 1;

    if (attempt.mode === 'training') {
      var detailT = first && first.id !== attempt.id
        ? 'المحاولة الأولى: ' + n(first.score) + ' من ' + n(first.total) + ' (' + n(first.percentage) + '٪)'
        : 'أُجريت في وضع التدريب الفوري مع التصحيح أثناء الحل.';
      return {
        badge: 'وضع التدريب الفوري • محاولة ' + n(attNum),
        detail: detailT,
        isFirstVerified: false
      };
    }

    if (attNum === 1) {
      return {
        badge: '★ موثّق • المحاولة الأولى',
        detail: 'أول محاولة رسمية مسجّلة على هذا الجهاز.',
        isFirstVerified: true
      };
    }

    var firstModeText = first && first.mode === 'training' ? 'تدريب' : 'رسمي';
    var detail = first
      ? 'نتيجة المحاولة الأولى (' + firstModeText + '): ' + n(first.score) + ' / ' + n(first.total) + ' (' + n(first.percentage) + '٪)'
      : 'إعادة للاختبار بترتيب جديد.';
    return {
      badge: 'المحاولة رقم ' + n(attNum),
      detail: detail,
      isFirstVerified: false
    };
  }

  function getTotalOfficialCount(scopeKey) {
    return getOfficialAttempts(getHistory(scopeKey)).length;
  }

  function seedMistakesBankFromHistory() {
    var bank = new Set();
    var latestByGroup = {};
    var gid;
    for (gid = 1; gid <= 9; gid++) {
      var gHist = getHistory('group-' + gid);
      if (gHist.length) {
        var latest = gHist[gHist.length - 1];
        latestByGroup[gid] = latest;
        if (Array.isArray(latest.wrongQuestionIds)) {
          latest.wrongQuestionIds.forEach(function (qid) {
            if (typeof qid === 'string' && qid) bank.add(qid);
          });
        }
      }
    }

    var fullHist = getHistory('full-surah');
    if (fullHist.length) {
      var latestFull = fullHist[fullHist.length - 1];
      var fullTime = latestFull.timestamp ? new Date(latestFull.timestamp).getTime() : 0;
      if (Array.isArray(latestFull.wrongQuestionIds)) {
        latestFull.wrongQuestionIds.forEach(function (qid) {
          if (typeof qid !== 'string' || !qid) return;
          var m = /^g(\d+)-/.exec(qid);
          if (m) {
            var grpAtt = latestByGroup[Number(m[1])];
            if (grpAtt) {
              var grpTime = grpAtt.timestamp ? new Date(grpAtt.timestamp).getTime() : 0;
              var grpWrongs = Array.isArray(grpAtt.wrongQuestionIds) ? grpAtt.wrongQuestionIds : [];
              if (grpTime > fullTime && grpWrongs.indexOf(qid) === -1) {
                return;
              }
            }
          }
          bank.add(qid);
        });
      }
    }

    var arr = Array.from(bank);
    writeJSON('mistakes_bank', arr);
    return arr;
  }

  function getMistakesBank() {
    if (safeGet('mistakes_bank') === null) {
      return seedMistakesBankFromHistory();
    }
    var list = readJSON('mistakes_bank', []);
    if (!Array.isArray(list)) return [];
    var unique = [];
    var seen = new Set();
    list.forEach(function (qid) {
      if (typeof qid === 'string' && qid && !seen.has(qid)) {
        seen.add(qid);
        unique.push(qid);
      }
    });
    return unique;
  }

  function updateMistakesBank(correctIds, wrongIds) {
    var bank = new Set(getMistakesBank());
    var masteredCount = 0;
    if (Array.isArray(correctIds)) {
      correctIds.forEach(function (qid) {
        if (bank.has(qid)) {
          bank.delete(qid);
          masteredCount++;
        }
      });
    }
    if (Array.isArray(wrongIds)) {
      wrongIds.forEach(function (qid) {
        if (typeof qid === 'string' && qid) {
          bank.add(qid);
        }
      });
    }
    var arr = Array.from(bank);
    writeJSON('mistakes_bank', arr);
    return {
      masteredCount: masteredCount,
      remaining: arr.length,
      ids: arr
    };
  }

  function clearMistakesBank() {
    writeJSON('mistakes_bank', []);
    clearDraft('mistakes-bank');
  }

  root.ExamStorage = {
    getStudentName: getStudentName,
    setStudentName: setStudentName,
    getDefaultMode: getDefaultMode,
    setDefaultMode: setDefaultMode,
    saveDraft: saveDraft,
    getDraft: getDraft,
    clearDraft: clearDraft,
    getHistory: getHistory,
    clearHistory: clearHistory,
    getFirstOfficialAttempt: getFirstOfficialAttempt,
    getBestAttempt: getBestAttempt,
    getTotalOfficialCount: getTotalOfficialCount,
    recordAttempt: recordAttempt,
    getVerificationInfo: getVerificationInfo,
    getMistakesBank: getMistakesBank,
    updateMistakesBank: updateMistakesBank,
    clearMistakesBank: clearMistakesBank
  };
})(window);
