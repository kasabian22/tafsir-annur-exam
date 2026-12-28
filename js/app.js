(function () {
  'use strict';

  var A = window.ArabicUtils;
  var S = window.ExamStorage;
  var E = window.QuizEngine;
  var RC = window.ResultCard;

  var TYPE_LABELS = {
    mcq: 'اختيار من متعدد',
    tf: 'صح وخطأ',
    fill: 'أكمل بكلمة'
  };

  var state = {
    session: null,
    shareTarget: null,
    pendingDraftAction: null,
    filter: 'all',
    stopwatchTimer: null,
    stopwatchHidden: false,
    activeHistoryScope: null,
    toastTimer: null
  };

  function el(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRichText(text) {
    var safe = escapeHtml(text);
    // Highlight Quranic segments wrapped in ﴿...﴾ using Amiri font
    return safe.replace(/﴿([^﴾]+)﴾/g, '<span class="quran-inline">﴿$1﴾</span>');
  }

  function showToast(msg) {
    var toast = el('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 2800);
  }

  // =========================================================================
  // Dark Mode Toggle (Modern Web Guidance compliant 2-state meta override)
  // =========================================================================
  function getSystemScheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function getMetaSchemeEl() {
    return document.querySelector('meta[name="color-scheme"]');
  }

  function getRenderedScheme() {
    var meta = getMetaSchemeEl();
    var c = meta ? meta.content : 'light dark';
    if (c === 'dark' || c === 'light') return c;
    return getSystemScheme();
  }

  function applyStoredTheme() {
    var meta = getMetaSchemeEl();
    if (!meta) return;
    try {
      var saved = localStorage.getItem('color-scheme');
      meta.content = saved === 'light' || saved === 'dark' ? saved : 'light dark';
    } catch (e) {
      meta.content = 'light dark';
    }
  }

  function toggleTheme() {
    var current = getRenderedScheme();
    var target = current === 'dark' ? 'light' : 'dark';
    var sys = getSystemScheme();
    var meta = getMetaSchemeEl();
    if (target === sys) {
      try { localStorage.removeItem('color-scheme'); } catch (e) {}
      if (meta) meta.content = 'light dark';
    } else {
      try { localStorage.setItem('color-scheme', target); } catch (e) {}
      if (meta) meta.content = target;
    }
  }

  window.addEventListener('storage', function (e) {
    if (e.key === 'color-scheme') applyStoredTheme();
  });

  // =========================================================================
  // Dialog Helpers & closedby="any" Safari fallback
  // =========================================================================
  function setupDialogs() {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      var outside = function (e, dialog) {
        var r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach(function (dialog) {
        var pressedOutside = false;
        dialog.addEventListener('pointerdown', function (e) {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener('pointerup', function (e) {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      });
    }

    document.querySelectorAll('[data-close-dialog]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var d = el(btn.getAttribute('data-close-dialog'));
        if (d && d.open) d.close();
      });
    });

    // Confirm submit dialog returnValue handling
    var confirmDlg = el('dialog-confirm-submit');
    if (confirmDlg) {
      confirmDlg.addEventListener('close', function () {
        var val = confirmDlg.returnValue;
        confirmDlg.returnValue = '';
        if (val === 'submit') {
          finalizeSubmission();
        }
      });
    }

    // Confirm discard / restart draft dialog returnValue handling
    var draftDlg = el('dialog-confirm-draft');
    if (draftDlg) {
      draftDlg.addEventListener('close', function () {
        var val = draftDlg.returnValue;
        draftDlg.returnValue = '';
        var pending = state.pendingDraftAction;
        state.pendingDraftAction = null;
        if (val === 'confirm' && pending) {
          executePendingDraftAction(pending);
        }
      });
    }
  }

  // =========================================================================
  // Stopwatch
  // =========================================================================
  function updateStopwatchUI() {
    var display = el('stopwatch-display');
    if (!display || !state.session) return;
    if (state.stopwatchHidden) {
      display.textContent = 'مخفي';
    } else {
      display.textContent = A.formatDurationArabic(state.session.elapsedSeconds);
    }
  }

  function startStopwatch() {
    stopStopwatch();
    updateStopwatchUI();
    state.stopwatchTimer = setInterval(function () {
      if (!state.session || state.session.submitted) {
        stopStopwatch();
        return;
      }
      state.session.elapsedSeconds++;
      updateStopwatchUI();
      if (state.session.elapsedSeconds % 5 === 0) {
        persistCurrentDraft();
      }
    }, 1000);
  }

  function stopStopwatch() {
    if (state.stopwatchTimer) {
      clearInterval(state.stopwatchTimer);
      state.stopwatchTimer = null;
    }
  }

  function countDraftAnswers(draft) {
    if (!draft || !Array.isArray(draft.questionOrder) || !draft.answers) return 0;
    var qMap = E.getQuestionIndexMap();
    var count = 0;
    draft.questionOrder.forEach(function (qid) {
      var entry = qMap[qid];
      if (entry && E.isAnswered(entry.question, draft.answers[qid])) {
        count++;
      }
    });
    return count;
  }

  function hasSessionProgress(session) {
    if (!session) return false;
    if (Array.isArray(session.flagged) && session.flagged.length > 0) return true;
    var qMap = E.getQuestionIndexMap();
    var order = Array.isArray(session.questionOrder) ? session.questionOrder : [];
    var answers = session.answers || {};
    for (var i = 0; i < order.length; i++) {
      var qid = order[i];
      var entry = qMap[qid];
      if (entry && E.isAnswered(entry.question, answers[qid])) {
        return true;
      }
    }
    return false;
  }

  function formatDraftProgressSummary(answered, flagged) {
    if (answered > 0 && flagged > 0) {
      return A.toArabicDigits(answered) + ' إجابة و' + A.toArabicDigits(flagged) + ' علامة مراجعة';
    }
    if (answered > 0) {
      return A.toArabicDigits(answered) + ' إجابة';
    }
    return A.toArabicDigits(flagged) + ' سؤال مُعلَّم للمراجعة';
  }

  function getActiveMistakesGrouped() {
    var rawIds = S.getMistakesBank();
    var qMap = E.getQuestionIndexMap();
    var allIds = [];
    var byGroupMap = {};
    rawIds.forEach(function (qid) {
      var entry = qMap[qid];
      if (!entry) return;
      allIds.push(qid);
      var gid = entry.group.id;
      if (!byGroupMap[gid]) {
        byGroupMap[gid] = { group: entry.group, ids: [] };
      }
      byGroupMap[gid].ids.push(qid);
    });
    var byGroup = Object.keys(byGroupMap)
      .map(function (k) { return byGroupMap[k]; })
      .sort(function (a, b) { return a.group.id - b.group.id; });
    return { allIds: allIds, byGroup: byGroup };
  }

  function updateMistakesStartLabel() {
    var startBtn = el('btn-start-mistakes-bank');
    if (!startBtn) return;
    var labelEl = startBtn.querySelector('span:last-child');
    if (!labelEl) return;
    var mistakes = getActiveMistakesGrouped();
    var scope = getSelectedRadioValue('mistakes-scope', 'all');
    var count = mistakes.allIds.length;
    if (scope !== 'all') {
      var gid = Number(String(scope).replace('group-', ''));
      var found = mistakes.byGroup.find(function (b) { return b.group.id === gid; });
      count = found ? found.ids.length : 0;
    }
    labelEl.textContent = count > 0
      ? 'ابدأ اختبار الأخطاء (' + A.toArabicDigits(count) + ')'
      : 'ابدأ اختبار الأخطاء';
  }

  function renderMistakesDraftBox() {
    var box = el('mistakes-draft-box');
    if (!box) return;
    var draft = S.getDraft('mistakes-bank');
    if (!draft) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    var answeredCnt = countDraftAnswers(draft);
    box.hidden = false;
    box.innerHTML =
      '<div class="group-status-row">' +
        '<span>جلسة اختبار أخطاء محفوظة قيد الحل</span>' +
        '<span class="tabular-nums">' + A.toArabicDigits(answeredCnt) + ' / ' + A.toArabicDigits(draft.questionOrder.length) + '</span>' +
      '</div>' +
      '<div class="group-status-footer">' +
        '<span class="group-status-meta">' + (draft.mode === 'training' ? 'وضع التدريب الفوري' : 'وضع الاختبار الرسمي') + '</span>' +
        '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-mistakes-draft="resume">استكمال</button>' +
          '<button type="button" class="btn-draft-discard" data-mistakes-draft="discard">' +
            '<span class="material-symbols-outlined" aria-hidden="true">close</span>' +
            '<span>إلغاء الجلسة</span>' +
          '</button>' +
        '</div>' +
      '</div>';
  }

  function openMistakesBankDialog() {
    var mistakes = getActiveMistakesGrouped();
    if (!mistakes.allIds.length) return;

    var defaultMode = S.getDefaultMode();
    document.querySelectorAll('input[name="mistakes-mode"]').forEach(function (r) {
      r.checked = r.value === defaultMode;
    });
    document.querySelectorAll('input[name="mistakes-order"]').forEach(function (r) {
      r.checked = r.value === 'shuffled';
    });

    var chipsWrap = el('mistakes-scope-chips');
    var chipsHtml = '';
    if (mistakes.byGroup.length === 1) {
      var single = mistakes.byGroup[0];
      chipsHtml =
        '<label class="seg-option">' +
          '<input type="radio" name="mistakes-scope" value="group-' + single.group.id + '" checked>' +
          '<span>المجموعة ' + A.toArabicDigits(single.group.id) + ' (' + A.toArabicDigits(single.ids.length) + ')</span>' +
        '</label>';
    } else {
      chipsHtml =
        '<label class="seg-option">' +
          '<input type="radio" name="mistakes-scope" value="all" checked>' +
          '<span>كل الأخطاء (' + A.toArabicDigits(mistakes.allIds.length) + ')</span>' +
        '</label>' +
        mistakes.byGroup.map(function (item) {
          return (
            '<label class="seg-option">' +
              '<input type="radio" name="mistakes-scope" value="group-' + item.group.id + '">' +
              '<span>المجموعة ' + A.toArabicDigits(item.group.id) + ' (' + A.toArabicDigits(item.ids.length) + ')</span>' +
            '</label>'
          );
        }).join('');
    }
    chipsWrap.innerHTML = chipsHtml;

    renderMistakesDraftBox();
    updateMistakesStartLabel();

    var dlg = el('dialog-mistakes-bank');
    if (dlg && !dlg.open) dlg.showModal();
  }

  function executePendingDraftAction(actionObj) {
    if (!actionObj) return;
    if (actionObj.type === 'discard-group' || actionObj.type === 'discard-full') {
      S.clearDraft(actionObj.scopeKey);
      renderHomeDashboard();
      showToast('تم إلغاء الجلسة المحفوظة دون المساس بنتائجك السابقة');
    } else if (actionObj.type === 'discard-mistakes') {
      S.clearDraft('mistakes-bank');
      renderMistakesDraftBox();
      renderHomeDashboard();
      showToast('تم إلغاء جلسة اختبار الأخطاء المحفوظة');
    } else if (actionObj.type === 'clear-mistakes-bank') {
      S.clearMistakesBank();
      var mDlg = el('dialog-mistakes-bank');
      if (mDlg && mDlg.open) mDlg.close();
      renderHomeDashboard();
      showToast('تم مسح قائمة الأخطاء المتراكمة');
    } else if (actionObj.type === 'restart-group') {
      S.clearDraft(actionObj.scopeKey);
      var session = E.createSession({
        scopeKey: actionObj.scopeKey,
        mode: S.getDefaultMode(),
        order: 'sequential'
      });
      if (session) showExamView(session);
    } else if (actionObj.type === 'restart-full') {
      var order = getSelectedRadioValue('full-order', 'sequential');
      var count = getSelectedRadioValue('full-count', 'all');
      var mode = getSelectedRadioValue('full-mode', 'exam');
      S.clearDraft('full-surah');
      var fullSession = E.createSession({
        scopeKey: 'full-surah',
        order: order,
        countSetting: count,
        mode: mode
      });
      if (fullSession) showExamView(fullSession);
    } else if (actionObj.type === 'restart-mistakes') {
      var mistakes = getActiveMistakesGrouped();
      var scope = actionObj.scope || getSelectedRadioValue('mistakes-scope', 'all');
      var mMode = actionObj.mode || getSelectedRadioValue('mistakes-mode', 'training');
      var mOrder = actionObj.order || getSelectedRadioValue('mistakes-order', 'shuffled');
      var pickedIds = mistakes.allIds;
      var customTitle = 'اختبار الأخطاء المتراكمة';
      var customSubtitle = 'مراجعة الأخطاء السابقة من المجموعات والاختبار الشامل';

      if (scope !== 'all') {
        var gid = Number(String(scope).replace('group-', ''));
        var grpObj = mistakes.byGroup.find(function (b) { return b.group.id === gid; });
        if (!grpObj) return;
        pickedIds = grpObj.ids;
        customTitle = 'مراجعة أخطاء المجموعة ' + A.toArabicDigits(gid);
        customSubtitle = grpObj.group.ayahRangeLabel + ' • ' + grpObj.group.title;
      }

      if (!pickedIds.length) return;
      S.clearDraft('mistakes-bank');
      var mDlgClose = el('dialog-mistakes-bank');
      if (mDlgClose && mDlgClose.open) mDlgClose.close();
      var mSession = E.createSession({
        scopeKey: 'mistakes-bank',
        customTitle: customTitle,
        customSubtitle: customSubtitle,
        mode: mMode,
        order: mOrder,
        isMistakesRetry: true,
        questionIds: pickedIds
      });
      if (mSession) showExamView(mSession);
    }
  }

  function requestDraftAction(actionObj) {
    if (!actionObj) return;

    var titleEl = el('confirm-draft-title');
    var msgEl = el('confirm-draft-message');
    var okBtn = el('btn-confirm-draft-ok');
    var dlg = el('dialog-confirm-draft');

    if (actionObj.type === 'clear-mistakes-bank') {
      var mCount = getActiveMistakesGrouped().allIds.length;
      if (!mCount) return;
      state.pendingDraftAction = actionObj;
      titleEl.textContent = 'مسح قائمة الأخطاء';
      msgEl.textContent = 'سيتم مسح جميع الأسئلة من قائمة الأخطاء المتراكمة (' + A.toArabicDigits(mCount) + ' سؤالًا). هل تريد المتابعة؟';
      okBtn.textContent = 'مسح القائمة';
      okBtn.className = 'btn btn-danger';
      if (dlg && !dlg.open) dlg.showModal();
      return;
    }

    var draft = S.getDraft(actionObj.scopeKey);
    var answered = draft ? countDraftAnswers(draft) : 0;
    var flagged = draft && Array.isArray(draft.flagged) ? draft.flagged.length : 0;

    if (!draft || (answered === 0 && flagged === 0)) {
      executePendingDraftAction(actionObj);
      return;
    }

    state.pendingDraftAction = actionObj;
    var progressSummary = formatDraftProgressSummary(answered, flagged);

    if (actionObj.type === 'discard-group' || actionObj.type === 'discard-full' || actionObj.type === 'discard-mistakes') {
      titleEl.textContent = 'إلغاء الجلسة المحفوظة';
      msgEl.textContent = 'لديك ' + progressSummary + ' في هذه الجلسة قيد الحل. هل تريد إلغاء الجلسة وحذف إجاباتها غير المُسلَّمة؟';
      okBtn.textContent = 'إلغاء الجلسة';
      okBtn.className = 'btn btn-danger';
    } else {
      titleEl.textContent = 'بدء اختبار جديد';
      msgEl.textContent = 'لديك جلسة محفوظة قيد الحل تحتوي على ' + progressSummary + '. بدء اختبار جديد سيلغي الجلسة الحالية غير المُسلَّمة.';
      okBtn.textContent = 'بدء اختبار جديد';
      okBtn.className = 'btn btn-primary';
    }

    if (dlg && !dlg.open) dlg.showModal();
  }

  function persistCurrentDraft() {
    var s = state.session;
    if (!s || s.submitted) return;
    if (!hasSessionProgress(s)) {
      S.clearDraft(s.scopeKey);
      return;
    }
    S.saveDraft(s.scopeKey, {
      title: s.title,
      subtitle: s.subtitle,
      mode: s.mode,
      order: s.order,
      isMistakesRetry: s.isMistakesRetry,
      countSetting: s.countSetting,
      questionOrder: s.questionOrder,
      optionOrders: s.optionOrders,
      answers: s.answers,
      checked: s.checked,
      flagged: s.flagged,
      elapsedSeconds: s.elapsedSeconds
    });
  }

  // =========================================================================
  // View Switching
  // =========================================================================
  function showHomeView() {
    stopStopwatch();
    if (state.session && !state.session.submitted) {
      persistCurrentDraft();
    }
    state.session = null;
    state.filter = 'all';
    el('view-exam').hidden = true;
    el('view-home').hidden = false;
    renderHomeDashboard();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function showExamView(session) {
    state.session = session;
    state.filter = 'all';
    el('view-home').hidden = true;
    el('view-exam').hidden = false;

    el('exam-title').textContent = session.title;
    el('exam-subtitle').textContent = session.subtitle;

    // Mobile short title & scrolling context strip
    var shortTitle = session.scopeKey === 'full-surah'
      ? 'الاختبار الشامل'
      : (session.scopeKey === 'mistakes-bank'
          ? 'اختبار الأخطاء'
          : 'المجموعة ' + A.toArabicDigits(session.scopeKey.replace('group-', '')) + ' • ' + session.subtitle.replace(/^الآيات\s+/, ''));
    if (el('exam-short-title')) el('exam-short-title').textContent = shortTitle;
    if (el('exam-mobile-full-title')) el('exam-mobile-full-title').textContent = session.title;
    if (el('exam-mobile-ayah-range')) el('exam-mobile-ayah-range').textContent = session.subtitle;

    var modePill = el('exam-mode-pill');
    var mobileModePill = el('exam-mobile-mode-pill');
    var modeCls = session.mode === 'training' ? 'pill pill-mode-training' : 'pill pill-mode-exam';
    var modeText = session.mode === 'training' ? 'وضع التدريب الفوري' : 'وضع الاختبار الرسمي';
    modePill.className = modeCls;
    modePill.textContent = modeText;
    if (mobileModePill) {
      mobileModePill.className = modeCls;
      mobileModePill.textContent = modeText;
    }

    // Verses accordion
    var acc = el('verses-accordion');
    if (session.versesText) {
      acc.hidden = false;
      acc.open = false;
      el('verses-summary-title').textContent = 'عرض نص آيات المجموعة';
      el('verses-summary-meta').textContent = session.subtitle;
      el('verses-body').innerHTML = renderVersesHtml(session.versesText);
    } else {
      acc.hidden = true;
    }

    renderExamAll();
    if (!session.submitted) {
      startStopwatch();
    } else {
      stopStopwatch();
      updateStopwatchUI();
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function renderVersesHtml(rawText) {
    var safe = escapeHtml(rawText);
    return safe.replace(/\((\d+|[٠-٩]+)\)/g, function (_, num) {
      return '<span class="ayah-num">﴿' + A.toArabicDigits(A.toAsciiDigits(num)) + '﴾</span>';
    });
  }

  // =========================================================================
  // Home Dashboard Rendering
  // =========================================================================
  function getSelectedRadioValue(name, fallback) {
    var checked = document.querySelector('input[name="' + name + '"]:checked');
    return checked ? checked.value : fallback;
  }

  function renderHomeDashboard() {
    var groups = E.getAllGroups();
    var allQs = E.getAllQuestions();
    var savedName = S.getStudentName();
    var studentInput = el('home-student-name');
    if (studentInput) studentInput.value = savedName;
    var mobileStudentInput = el('mobile-student-name');
    if (mobileStudentInput) mobileStudentInput.value = savedName;

    var defaultMode = S.getDefaultMode();
    document.querySelectorAll('input[name="group-default-mode"]').forEach(function (r) {
      r.checked = r.value === defaultMode;
    });

    // Global stats
    var completedCount = 0;
    var bestSum = 0;
    groups.forEach(function (g) {
      var best = S.getBestAttempt('group-' + g.id);
      if (best) {
        completedCount++;
        bestSum += best.percentage;
      }
    });
    el('stat-completed-groups').textContent = A.toArabicDigits(completedCount) + ' / ' + A.toArabicDigits(groups.length);
    el('stat-avg-score').textContent = completedCount > 0
      ? A.toArabicDigits(Math.round(bestSum / completedCount)) + '٪'
      : '—';
    el('stat-total-questions').textContent = A.toArabicDigits(allQs.length);

    // 4th Interactive Stat Card: Global Mistakes Bank
    var mistakes = getActiveMistakesGrouped();
    var mCount = mistakes.allIds.length;
    var mistakesCard = el('stat-mistakes-card');
    var statsStrip = el('stats-strip');
    if (mistakesCard) {
      mistakesCard.hidden = mCount === 0;
      el('stat-mistakes-count').textContent = A.toArabicDigits(mCount);
    }
    if (statsStrip) {
      statsStrip.classList.toggle('has-mistakes', mCount > 0);
    }

    // Full Surah status
    var fullDraft = S.getDraft('full-surah');
    var fullHistory = S.getHistory('full-surah');
    var fullBest = S.getBestAttempt('full-surah');
    var fullFirst = S.getFirstOfficialAttempt('full-surah');
    el('btn-resume-full').hidden = !fullDraft;
    if (el('btn-discard-full')) el('btn-discard-full').hidden = !fullDraft;
    el('btn-history-full').hidden = fullHistory.length === 0;

    var startFullLabel = el('btn-start-full').querySelector('span:last-child');
    if (startFullLabel) {
      startFullLabel.textContent = fullDraft ? 'اختبار شامل جديد' : 'ابدأ الاختبار الشامل';
    }

    var fullStatusWrap = el('full-surah-status-wrap');
    var fullStatusPills = [];
    if (fullBest) {
      var firstHtml = fullFirst
        ? ' • الأولى: ' + A.toArabicDigits(fullFirst.percentage) + '٪'
        : '';
      fullStatusPills.push(
        '<span class="pill pill-verified">' +
        'أفضل نتيجة: ' + A.toArabicDigits(fullBest.percentage) + '٪' + firstHtml +
        '</span>'
      );
    }
    if (fullDraft) {
      var ansCnt = countDraftAnswers(fullDraft);
      fullStatusPills.push(
        '<span class="pill pill-ayah">قيد الحل: ' + A.toArabicDigits(ansCnt) + ' / ' + A.toArabicDigits(fullDraft.questionOrder.length) + '</span>'
      );
    }
    fullStatusWrap.innerHTML = fullStatusPills.join('');

    // Group Cards
    var grid = el('groups-grid');
    grid.innerHTML = groups.map(function (g) {
      var scopeKey = 'group-' + g.id;
      var counts = E.countByType(g.questions);
      var draft = S.getDraft(scopeKey);
      var best = S.getBestAttempt(scopeKey);
      var first = S.getFirstOfficialAttempt(scopeKey);
      var totalOfficial = S.getTotalOfficialCount(scopeKey);
      var histLen = S.getHistory(scopeKey).length;

      var statusHtml = '';
      if (draft) {
        var answeredCnt = countDraftAnswers(draft);
        statusHtml +=
          '<div class="group-status-box has-draft">' +
            '<div class="group-status-row">' +
              '<span>جلسة محفوظة قيد الحل</span>' +
              '<span class="tabular-nums">' + A.toArabicDigits(answeredCnt) + ' / ' + A.toArabicDigits(draft.questionOrder.length) + '</span>' +
            '</div>' +
            '<div class="group-status-footer">' +
              '<span class="group-status-meta">' +
                (draft.mode === 'training' ? 'وضع التدريب الفوري' : 'وضع الاختبار الرسمي') +
                (best ? ' • أفضل نتيجة سابقة: ' + A.toArabicDigits(best.score) + '/' + A.toArabicDigits(best.total) + ' (' + A.toArabicDigits(best.percentage) + '٪)' : '') +
              '</span>' +
              '<button type="button" class="btn-draft-discard" data-action="discard-group" data-group-id="' + g.id + '" title="إلغاء الجلسة المحفوظة دون المساس بنتائجك السابقة">' +
                '<span class="material-symbols-outlined" aria-hidden="true">close</span>' +
                '<span>إلغاء الجلسة</span>' +
              '</button>' +
            '</div>' +
          '</div>';
      } else if (best) {
        var firstInfo = first
          ? 'المحاولة الأولى: ' + A.toArabicDigits(first.score) + '/' + A.toArabicDigits(first.total) + ' (' + A.toArabicDigits(first.percentage) + '٪)'
          : '';
        statusHtml +=
          '<div class="group-status-box has-best">' +
            '<div class="group-status-row">' +
              '<span>أفضل نتيجة</span>' +
              '<span class="tabular-nums">' + A.toArabicDigits(best.score) + ' / ' + A.toArabicDigits(best.total) + ' (' + A.toArabicDigits(best.percentage) + '٪)</span>' +
            '</div>' +
            '<span class="group-status-meta">' +
              firstInfo +
              (totalOfficial > 0 ? ' • المحاولات: ' + A.toArabicDigits(totalOfficial) : '') +
            '</span>' +
          '</div>';
      } else {
        statusHtml +=
          '<div class="group-status-box">' +
            '<div class="group-status-row"><span>لم تُختبر بعد</span><span class="tabular-nums">' + A.toArabicDigits(counts.total) + ' سؤالًا</span></div>' +
            '<span class="group-status-meta">المحاولة الأولى تُوثَّق تلقائيًا عند التسليم</span>' +
          '</div>';
      }

      var primaryBtn = draft
        ? '<button type="button" class="btn btn-secondary" data-action="resume-group" data-group-id="' + g.id + '"><span class="material-symbols-outlined" aria-hidden="true">play_circle</span><span>استكمال</span></button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-action="start-group" data-group-id="' + g.id + '" title="بدء اختبار جديد">اختبار جديد</button>'
        : '<button type="button" class="btn btn-primary" data-action="start-group" data-group-id="' + g.id + '"><span class="material-symbols-outlined" aria-hidden="true">play_arrow</span><span>' + (best ? 'إعادة الاختبار' : 'ابدأ الاختبار') + '</span></button>';

      var histBtn = histLen > 0
        ? '<button type="button" class="btn btn-outline btn-sm" data-action="history-group" data-group-id="' + g.id + '" title="سجل المحاولات" aria-label="سجل محاولات المجموعة ' + A.toArabicDigits(g.id) + '"><span class="material-symbols-outlined" aria-hidden="true">history</span><span>السجل</span></button>'
        : '';

      return (
        '<article class="group-card' + (best ? ' is-completed' : '') + '">' +
          '<div class="group-card-top">' +
            '<span class="group-num-badge">المجموعة ' + A.toArabicDigits(g.id) + '</span>' +
            '<span class="pill pill-ayah">' + escapeHtml(g.ayahRangeLabel) + '</span>' +
          '</div>' +
          '<h3 class="group-card-title">' + escapeHtml(g.title) + '</h3>' +
          '<p class="group-card-desc">' + escapeHtml(g.description) + '</p>' +
          '<div class="group-type-row">' +
            '<span class="type-chip">اختياري: ' + A.toArabicDigits(counts.mcq) + '</span>' +
            '<span class="type-chip">صح/خطأ: ' + A.toArabicDigits(counts.tf) + '</span>' +
            '<span class="type-chip">أكمل: ' + A.toArabicDigits(counts.fill) + '</span>' +
          '</div>' +
          statusHtml +
          '<div class="group-card-actions">' + primaryBtn + histBtn + '</div>' +
        '</article>'
      );
    }).join('');
  }

  // =========================================================================
  // Exam Rendering
  // =========================================================================
  function getSessionStats() {
    var s = state.session;
    var qMap = E.getQuestionIndexMap();
    var answered = 0;
    var correct = 0;
    var wrong = 0;
    s.questionOrder.forEach(function (qid) {
      var entry = qMap[qid];
      if (!entry) return;
      var q = entry.question;
      if (E.isAnswered(q, s.answers[qid])) answered++;
      if (s.submitted || (s.mode === 'training' && s.checked[qid])) {
        var ev = E.evaluateQuestion(q, s.answers[qid]);
        if (ev.correct) correct++;
        else wrong++;
      }
    });
    return {
      total: s.questionOrder.length,
      answered: answered,
      correct: correct,
      wrong: wrong,
      flagged: s.flagged.length
    };
  }

  function renderFilterButtonsHtml(stats) {
    var s = state.session;
    var buttons = [
      { key: 'all', label: 'الكل' },
      { key: 'mcq', label: 'اختياري' },
      { key: 'tf', label: 'صح وخطأ' },
      { key: 'fill', label: 'أكمل' }
    ];
    if (stats.flagged > 0 || state.filter === 'flagged') {
      buttons.push({ key: 'flagged', label: 'للمراجعة (' + A.toArabicDigits(stats.flagged) + ')' });
    }
    if (s.submitted && stats.wrong > 0) {
      buttons.push({ key: 'wrong', label: 'الخاطئة (' + A.toArabicDigits(stats.wrong) + ')' });
    }
    return buttons.map(function (b) {
      return '<button type="button" class="filter-btn' + (state.filter === b.key ? ' is-active' : '') + '" data-filter="' + b.key + '">' + b.label + '</button>';
    }).join('');
  }

  function getNextGroupId() {
    var s = state.session;
    if (!s || s.scopeKey.indexOf('group-') !== 0) return null;
    var gid = Number(s.scopeKey.replace('group-', ''));
    if (gid >= 1 && gid < E.getAllGroups().length) return gid + 1;
    return null;
  }

  function buildSidebarContentHtml(stats) {
    var s = state.session;
    var qMap = E.getQuestionIndexMap();

    var tilesHtml = s.questionOrder.map(function (qid, idx) {
      var entry = qMap[qid];
      if (!entry) return '';
      var q = entry.question;
      var cls = 'map-tile';
      if (s.submitted || (s.mode === 'training' && s.checked[qid])) {
        var ev = E.evaluateQuestion(q, s.answers[qid]);
        cls += ev.correct ? ' state-correct' : ' state-wrong';
      } else if (s.flagged.indexOf(qid) !== -1) {
        cls += ' state-flagged';
      } else if (E.isAnswered(q, s.answers[qid])) {
        cls += ' state-answered';
      }
      return (
        '<a href="#q-' + escapeHtml(qid) + '" class="' + cls + '" data-map-qid="' + escapeHtml(qid) + '" data-type="' + q.type + '" title="سؤال ' + A.toArabicDigits(idx + 1) + ' • ' + TYPE_LABELS[q.type] + '">' +
          '<span class="tabular-nums">' + A.toArabicDigits(idx + 1) + '</span>' +
          '<span class="tile-dot" aria-hidden="true"></span>' +
        '</a>'
      );
    }).join('');

    var legendHtml = s.submitted
      ? '<span class="legend-item"><span class="legend-dot answered"></span> صحيحة</span>' +
        '<span class="legend-item"><span class="legend-dot wrong"></span> خاطئة</span>' +
        '<span class="legend-item"><span class="legend-dot flagged"></span> للمراجعة</span>'
      : '<span class="legend-item"><span class="legend-dot answered"></span> مجاب</span>' +
        '<span class="legend-item"><span class="legend-dot flagged"></span> للمراجعة</span>' +
        '<span class="legend-item"><span class="legend-dot"></span> لم يُحل</span>';

    var footerHtml = '';
    if (!s.submitted) {
      footerHtml =
        '<button type="button" class="btn btn-primary btn-block" data-action="request-submit">' +
          '<span class="material-symbols-outlined" aria-hidden="true">send</span>' +
          '<span>تسليم الاختبار النهائي</span>' +
        '</button>';
    } else {
      var att = s.resultAttempt;
      var verify = S.getVerificationInfo(att, s.scopeKey);
      var needsReview = att.percentage < 70;
      var nextGid = getNextGroupId();
      var isMistakesBank = s.scopeKey === 'mistakes-bank';
      var masteryLine = '';
      if (isMistakesBank && s.masterySummary) {
        masteryLine = s.masterySummary.remaining === 0
          ? 'أحسنت! أتقنت جميع أخطائك السابقة'
          : 'أتقنت ' + A.toArabicDigits(s.masterySummary.masteredCount) + ' سؤالًا • المتبقي: ' + A.toArabicDigits(s.masterySummary.remaining);
      }
      footerHtml =
        '<div class="result-summary-card' + (needsReview ? ' needs-review' : '') + '">' +
          '<div class="result-score-big tabular-nums">' + A.toArabicDigits(att.percentage) + '٪</div>' +
          '<div class="result-score-sub tabular-nums">' + A.toArabicDigits(att.score) + ' من ' + A.toArabicDigits(att.total) + ' إجابة صحيحة</div>' +
          '<div class="inline-with-help" style="justify-content:center;"><span class="pill ' + (verify.isFirstVerified ? 'pill-verified' : 'pill-ayah') + '">' + escapeHtml(verify.badge) + '</span>' +
            '<button type="button" class="help-trigger" data-help-topic="verification" aria-expanded="false" aria-label="توضيح: توثيق المحاولة الأولى" title="توضيح"><span class="material-symbols-outlined" aria-hidden="true">help</span></button></div>' +
          (masteryLine ? '<p class="mastery-summary-note">' + escapeHtml(masteryLine) + '</p>' : '') +
          (verify.detail && !isMistakesBank ? '<p class="result-meta-small">' + escapeHtml(verify.detail) + '</p>' : '') +
        '</div>' +
        '<div class="post-actions">' +
          '<button type="button" class="btn btn-primary btn-block" data-action="open-share"><span class="material-symbols-outlined" aria-hidden="true">image</span><span>حفظ / مشاركة بطاقة النتيجة</span></button>' +
          (att.wrongQuestionIds.length > 0
            ? '<button type="button" class="btn btn-secondary btn-block" data-action="retry-mistakes"><span class="material-symbols-outlined" aria-hidden="true">replay</span><span>اختبرني في أخطائي (' + A.toArabicDigits(att.wrongQuestionIds.length) + ')</span></button>'
            : '') +
          (!isMistakesBank
            ? '<button type="button" class="btn btn-outline btn-block" data-action="retry-shuffled"><span class="material-symbols-outlined" aria-hidden="true">shuffle</span><span>إعادة بترتيب عشوائي</span></button>' +
              '<button type="button" class="btn btn-outline btn-block" data-action="open-session-history"><span class="material-symbols-outlined" aria-hidden="true">history</span><span>سجل المحاولات</span></button>'
            : '<button type="button" class="btn btn-outline btn-block" data-action="back-home"><span class="material-symbols-outlined" aria-hidden="true">home</span><span>العودة للرئيسية</span></button>') +
          (nextGid
            ? '<button type="button" class="btn btn-tertiary btn-block" data-action="next-group" data-group-id="' + nextGid + '"><span class="material-symbols-outlined" aria-hidden="true">arrow_back</span><span>المجموعة التالية (' + A.toArabicDigits(nextGid) + ')</span></button>'
            : '') +
        '</div>';
    }

    return (
      '<div class="map-panel-inner">' +
        '<div class="map-header">' +
          '<div class="inline-with-help">' +
            '<h2 class="map-title">خريطة الأسئلة</h2>' +
            '<button type="button" class="help-trigger" data-help-topic="workspace-tools" aria-expanded="false" aria-label="توضيح: خريطة الأسئلة والمؤقت وزر المراجعة" title="توضيح"><span class="material-symbols-outlined" aria-hidden="true">help</span></button>' +
          '</div>' +
          '<span class="map-count tabular-nums">' + A.toArabicDigits(stats.answered) + ' / ' + A.toArabicDigits(stats.total) + ' مجاب</span>' +
        '</div>' +
        '<div class="map-grid">' + tilesHtml + '</div>' +
        '<div class="map-legend">' + legendHtml + '</div>' +
        '<div class="filter-section">' +
          '<span class="filter-label">تصفية العرض:</span>' +
          '<div class="filter-pills">' + renderFilterButtonsHtml(stats) + '</div>' +
        '</div>' +
        footerHtml +
      '</div>'
    );
  }

  function renderResultBanner(stats) {
    var banner = el('stream-result-banner');
    var s = state.session;
    if (!s.submitted || !s.resultAttempt) {
      banner.hidden = true;
      banner.innerHTML = '';
      return;
    }
    var att = s.resultAttempt;
    var verify = S.getVerificationInfo(att, s.scopeKey);
    var nextGid = getNextGroupId();
    var isMistakesBank = s.scopeKey === 'mistakes-bank';
    var bannerMastery = '';
    if (isMistakesBank && s.masterySummary) {
      bannerMastery = s.masterySummary.remaining === 0
        ? 'أحسنت! أتقنت جميع أخطائك السابقة'
        : 'أتقنت ' + A.toArabicDigits(s.masterySummary.masteredCount) + ' سؤالًا • المتبقي في بنك الأخطاء: ' + A.toArabicDigits(s.masterySummary.remaining);
    }
    banner.hidden = false;
    banner.className = 'stream-result-banner' + (att.percentage < 70 ? ' needs-review' : '');
    banner.innerHTML =
      '<div class="stream-result-top">' +
        '<div class="stream-result-score">' +
          '<span class="stream-result-pct tabular-nums">' + A.toArabicDigits(att.percentage) + '٪</span>' +
          '<span class="stream-result-fraction tabular-nums">(' + A.toArabicDigits(att.score) + ' من ' + A.toArabicDigits(att.total) + ' • ' + RC.getGradeLabel(att.percentage) + ')</span>' +
        '</div>' +
        '<div class="inline-with-help"><span class="pill ' + (verify.isFirstVerified ? 'pill-verified' : 'pill-ayah') + '">' + escapeHtml(verify.badge) + '</span>' +
          '<button type="button" class="help-trigger" data-help-topic="verification" aria-expanded="false" aria-label="توضيح: توثيق المحاولة الأولى" title="توضيح"><span class="material-symbols-outlined" aria-hidden="true">help</span></button></div>' +
      '</div>' +
      (bannerMastery ? '<p class="mastery-summary-note">' + escapeHtml(bannerMastery) + '</p>' : '') +
      (verify.detail ? '<p class="brand-subtitle">' + escapeHtml(verify.detail) + ' • الوقت المستغرق: ' + A.formatDurationArabic(att.elapsedSeconds) + '</p>' : '') +
      '<div class="stream-result-actions">' +
        '<button type="button" class="btn btn-primary btn-sm" data-action="open-share"><span class="material-symbols-outlined" aria-hidden="true">image</span><span>بطاقة النتيجة</span></button>' +
        (att.wrongQuestionIds.length > 0
          ? '<button type="button" class="btn btn-secondary btn-sm" data-action="retry-mistakes"><span class="material-symbols-outlined" aria-hidden="true">replay</span><span>أعد أخطائي (' + A.toArabicDigits(att.wrongQuestionIds.length) + ')</span></button>'
          : '') +
        (!isMistakesBank
          ? '<button type="button" class="btn btn-outline btn-sm" data-action="retry-shuffled"><span class="material-symbols-outlined" aria-hidden="true">shuffle</span><span>إعادة عشوائية</span></button>' +
            '<button type="button" class="help-trigger" data-help-topic="retry-options" aria-expanded="false" aria-label="توضيح: اختبرني في أخطائي مقابل إعادة عشوائية" title="الفرق بين خيارات الإعادة"><span class="material-symbols-outlined" aria-hidden="true">help</span></button>'
          : '<button type="button" class="btn btn-outline btn-sm" data-action="back-home"><span class="material-symbols-outlined" aria-hidden="true">home</span><span>العودة للرئيسية</span></button>') +
        (nextGid
          ? '<button type="button" class="btn btn-tertiary btn-sm" data-action="next-group" data-group-id="' + nextGid + '"><span>المجموعة التالية</span><span class="material-symbols-outlined" aria-hidden="true">arrow_back</span></button>'
          : '') +
      '</div>';
  }

  function renderFeedbackHtml(q, userAnswer) {
    var ev = E.evaluateQuestion(q, userAnswer);
    var canonical = E.getCanonicalAnswerText(q);
    var statusText = ev.correct
      ? '✓ إجابة صحيحة'
      : (ev.answered ? '✗ إجابة غير صحيحة' : '— لم تُجب عن هذا السؤال');
    return (
      '<div class="q-feedback ' + (ev.correct ? 'is-correct' : 'is-wrong') + '">' +
        '<div class="feedback-status">' +
          '<span>' + statusText + '</span>' +
        '</div>' +
        (!ev.correct
          ? '<p class="feedback-answer">الإجابة الصحيحة: <strong>' + formatRichText(canonical) + '</strong></p>'
          : (q.type === 'fill' && A.normalizeArabic(userAnswer) !== A.normalizeArabic(q.displayAnswer)
              ? '<p class="feedback-answer">الصيغة النموذجية: <strong>' + formatRichText(canonical) + '</strong></p>'
              : '')) +
        '<p class="feedback-explanation"><span class="feedback-source-tag">من تفسير ابن جزي: </span>' + formatRichText(q.explanation) + '</p>' +
      '</div>'
    );
  }

  function shouldShowFeedback(qid) {
    var s = state.session;
    return s.submitted || (s.mode === 'training' && Boolean(s.checked[qid]));
  }

  function renderQuestionCardHtml(q, group, index) {
    var s = state.session;
    var qid = q.id;
    var userAnswer = s.answers[qid];
    var isFlagged = s.flagged.indexOf(qid) !== -1;
    var showFb = shouldShowFeedback(qid);
    var ev = showFb ? E.evaluateQuestion(q, userAnswer) : null;
    var isLocked = showFb;

    // Defer rendering ONLY below the fold (index >= 4)
    var cardCls = 'q-card' + (index >= 4 ? ' q-card-deferred' : '');
    if (showFb) {
      cardCls += ev.correct ? ' is-correct' : ' is-wrong';
    }

    var pillCls = q.type === 'mcq' ? 'pill-mcq' : (q.type === 'tf' ? 'pill-tf' : 'pill-fill');
    var ayahLabel = (s.scopeKey === 'full-surah' || s.scopeKey === 'mistakes-bank')
      ? 'مجموعة ' + A.toArabicDigits(group.id) + ' • ' + q.ayahRef
      : q.ayahRef;

    var bodyHtml = '';
    if (q.type === 'mcq') {
      var ord = s.optionOrders[qid] || q.options.map(function (_, i) { return i; });
      bodyHtml =
        '<h3 class="q-prompt">' + formatRichText(q.prompt) + '</h3>' +
        '<div class="mcq-options">' +
        ord.map(function (origIdx) {
          var optText = q.options[origIdx];
          var isSelected = Number(userAnswer) === origIdx && typeof userAnswer === 'number';
          var optCls = 'mcq-option';
          if (isLocked) optCls += ' is-locked';
          if (showFb) {
            if (origIdx === q.answer) optCls += ' is-correct-choice';
            else if (isSelected && !ev.correct) optCls += ' is-wrong-choice';
          } else if (isSelected) {
            optCls += ' is-selected';
          }
          return (
            '<label class="' + optCls + '">' +
              '<input type="radio" name="opt_' + escapeHtml(qid) + '" value="' + origIdx + '" data-qid="' + escapeHtml(qid) + '"' +
              (isSelected ? ' checked' : '') + (isLocked ? ' disabled' : '') + '>' +
              '<span class="mcq-option-text">' + formatRichText(optText) + '</span>' +
            '</label>'
          );
        }).join('') +
        '</div>';
    } else if (q.type === 'tf') {
      var trueSel = userAnswer === true;
      var falseSel = userAnswer === false;
      var trueCls = 'tf-btn';
      var falseCls = 'tf-btn';
      if (showFb) {
        if (q.answer === true) trueCls += ' is-correct-choice';
        else if (trueSel) trueCls += ' is-wrong-choice';
        if (q.answer === false) falseCls += ' is-correct-choice';
        else if (falseSel) falseCls += ' is-wrong-choice';
      } else {
        if (trueSel) trueCls += ' is-selected';
        if (falseSel) falseCls += ' is-selected';
      }
      bodyHtml =
        '<h3 class="q-prompt">' + formatRichText(q.prompt) + '</h3>' +
        '<div class="tf-grid">' +
          '<button type="button" class="' + trueCls + '" data-tf-qid="' + escapeHtml(qid) + '" data-val="true"' + (isLocked ? ' disabled' : '') + '>' +
            '<span class="material-symbols-outlined" aria-hidden="true">check_circle</span><span>صح</span>' +
          '</button>' +
          '<button type="button" class="' + falseCls + '" data-tf-qid="' + escapeHtml(qid) + '" data-val="false"' + (isLocked ? ' disabled' : '') + '>' +
            '<span class="material-symbols-outlined" aria-hidden="true">cancel</span><span>خطأ</span>' +
          '</button>' +
        '</div>';
    } else if (q.type === 'fill') {
      var fillVal = typeof userAnswer === 'string' ? userAnswer : '';
      var inpCls = 'fill-input';
      if (showFb) inpCls += ev.correct ? ' is-correct' : ' is-wrong';
      bodyHtml =
        '<p class="fill-line">' +
          formatRichText(q.before || '') +
          '<input type="text" class="' + inpCls + '" data-fill-qid="' + escapeHtml(qid) + '" value="' + escapeHtml(fillVal) + '" placeholder="' + escapeHtml(q.placeholder || 'كلمة واحدة...') + '" autocomplete="off" dir="rtl" aria-label="أكمل الفراغ بكلمة واحدة"' + (isLocked ? ' disabled' : '') + '>' +
          formatRichText(q.after || '') +
        '</p>' +
        '<div class="fill-helper-row">' +
          '<span class="inline-with-help">' +
            '<span>أدخل كلمة واحدة</span>' +
            '<button type="button" class="help-trigger" data-help-topic="fill-grading" aria-expanded="false" aria-label="توضيح: طريقة تصحيح أكمل بكلمة واحدة" title="توضيح"><span class="material-symbols-outlined" aria-hidden="true">help</span></button>' +
          '</span>' +
          (s.mode === 'training' && !isLocked
            ? '<button type="button" class="btn btn-tertiary btn-sm" data-check-fill="' + escapeHtml(qid) + '">تحقق من الإجابة</button>'
            : '') +
        '</div>';
    }

    return (
      '<article id="q-' + escapeHtml(qid) + '" class="' + cardCls + '" data-qid="' + escapeHtml(qid) + '" data-type="' + q.type + '">' +
        '<div class="q-card-header">' +
          '<div class="q-badges">' +
            '<span class="pill ' + pillCls + '">سؤال ' + A.toArabicDigits(index + 1) + ' • ' + TYPE_LABELS[q.type] + '</span>' +
            '<span class="pill pill-ayah">' + escapeHtml(ayahLabel) + '</span>' +
          '</div>' +
          '<button type="button" class="flag-btn' + (isFlagged ? ' is-flagged' : '') + '" data-flag-qid="' + escapeHtml(qid) + '">' +
            '<span class="material-symbols-outlined" aria-hidden="true">flag</span>' +
            '<span>' + (isFlagged ? 'مُعلَّم للمراجعة' : 'مراجعة') + '</span>' +
          '</button>' +
        '</div>' +
        bodyHtml +
        (showFb ? renderFeedbackHtml(q, userAnswer) : '') +
      '</article>'
    );
  }

  function renderQuestionsList() {
    var s = state.session;
    var qMap = E.getQuestionIndexMap();
    var container = el('questions-container');
    var shownCount = 0;

    var html = s.questionOrder.map(function (qid, idx) {
      var entry = qMap[qid];
      if (!entry) return '';
      var q = entry.question;
      var visible = true;
      if (state.filter === 'mcq' || state.filter === 'tf' || state.filter === 'fill') {
        visible = q.type === state.filter;
      } else if (state.filter === 'flagged') {
        visible = s.flagged.indexOf(qid) !== -1;
      } else if (state.filter === 'wrong') {
        visible = shouldShowFeedback(qid) && !E.evaluateQuestion(q, s.answers[qid]).correct;
      }
      if (!visible) return '';
      shownCount++;
      return renderQuestionCardHtml(q, entry.group, idx);
    }).join('');

    if (shownCount === 0) {
      html =
        '<div class="empty-filter-msg">' +
          '<span class="material-symbols-outlined" style="font-size:32px;" aria-hidden="true">filter_alt_off</span>' +
          '<p>لا توجد أسئلة مطابقة للتصفية الحالية.</p>' +
          '<button type="button" class="btn btn-outline btn-sm" data-filter="all">عرض جميع الأسئلة</button>' +
        '</div>';
    }
    container.innerHTML = html;
  }

  function syncChromeAndSidebar() {
    var stats = getSessionStats();
    var pct = stats.total > 0 ? Math.round((stats.answered / stats.total) * 100) : 0;
    el('exam-progress-fill').style.width = pct + '%';

    var sidebarHtml = buildSidebarContentHtml(stats);
    el('desktop-sidebar').innerHTML = sidebarHtml;

    var drawer = el('dialog-map-drawer');
    if (drawer && drawer.open) {
      el('drawer-body').innerHTML = sidebarHtml;
    }

    el('mobile-filter-strip').innerHTML = renderFilterButtonsHtml(stats);
    el('mobile-map-label').textContent =
      'الخريطة (' + A.toArabicDigits(stats.answered) + ' / ' + A.toArabicDigits(stats.total) + ')';

    var mobilePrimary = el('btn-mobile-primary');
    if (state.session.submitted) {
      mobilePrimary.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">image</span><span>البطاقة</span>';
      mobilePrimary.dataset.mode = 'share';
    } else {
      mobilePrimary.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">send</span><span>تسليم</span>';
      mobilePrimary.dataset.mode = 'submit';
    }

    renderResultBanner(stats);
  }

  function renderExamAll() {
    syncChromeAndSidebar();
    renderQuestionsList();
  }

  // Fast single-card refresh (avoids destroying scroll/focus during typing)
  function refreshSingleCard(qid) {
    var s = state.session;
    var qMap = E.getQuestionIndexMap();
    var entry = qMap[qid];
    if (!entry) return;
    var idx = s.questionOrder.indexOf(qid);
    var oldCard = document.getElementById('q-' + qid);
    if (!oldCard) return;
    var tmp = document.createElement('div');
    tmp.innerHTML = renderQuestionCardHtml(entry.question, entry.group, idx);
    oldCard.replaceWith(tmp.firstElementChild);
  }

  // =========================================================================
  // Submission, Retries, Share Dialog, History Dialog
  // =========================================================================
  function requestSubmit() {
    var s = state.session;
    if (!s || s.submitted) return;
    var stats = getSessionStats();
    var unanswered = stats.total - stats.answered;
    if (unanswered > 0) {
      el('confirm-submit-message').textContent =
        'لديك ' + A.toArabicDigits(unanswered) + ' سؤال لم تُجب عنه بعد من أصل ' + A.toArabicDigits(stats.total) +
        '. هل تريد التسليم الآن واحتساب غير المجاب عنه خطأً، أم العودة للمراجعة؟';
      el('dialog-confirm-submit').showModal();
    } else {
      finalizeSubmission();
    }
  }

  function finalizeSubmission() {
    var s = state.session;
    if (!s || s.submitted) return;
    stopStopwatch();

    var graded = E.gradeSession(s);
    var mastery = S.updateMistakesBank(graded.correctQuestionIds, graded.wrongQuestionIds);
    s.masterySummary = mastery;

    var attempt;
    if (s.scopeKey === 'mistakes-bank') {
      attempt = {
        id: 'att_mb_' + Date.now(),
        scopeKey: 'mistakes-bank',
        officialAttemptNumber: null,
        timestamp: new Date().toISOString(),
        score: graded.score,
        total: graded.total,
        percentage: graded.percentage,
        elapsedSeconds: s.elapsedSeconds,
        mode: s.mode,
        order: s.order,
        isMistakesRetry: true,
        wrongQuestionIds: graded.wrongQuestionIds,
        questionCountSetting: 'all'
      };
    } else {
      attempt = S.recordAttempt(s.scopeKey, {
        score: graded.score,
        total: graded.total,
        percentage: graded.percentage,
        elapsedSeconds: s.elapsedSeconds,
        mode: s.mode,
        order: s.order,
        isMistakesRetry: s.isMistakesRetry,
        wrongQuestionIds: graded.wrongQuestionIds,
        questionCountSetting: s.countSetting
      });
    }

    S.clearDraft(s.scopeKey);
    s.submitted = true;
    s.resultAttempt = attempt;
    state.filter = 'all';

    renderExamAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (s.scopeKey === 'mistakes-bank') {
      if (mastery.remaining === 0) {
        showToast('أحسنت! أتقنت جميع أخطائك السابقة');
      } else if (mastery.masteredCount > 0) {
        showToast('أحسنت! أتقنت ' + A.toArabicDigits(mastery.masteredCount) + ' سؤالًا وبقي ' + A.toArabicDigits(mastery.remaining) + ' للمراجعة');
      } else {
        showToast('تم تسليم اختبار الأخطاء وحفظ حالتك بنجاح');
      }
    } else {
      showToast('تم تسليم الاختبار وحفظ النتيجة بنجاح');
    }
  }

  function getScopeMeta(scopeKey) {
    if (scopeKey === 'full-surah') {
      return {
        scopeKey: 'full-surah',
        title: 'الاختبار الشامل لسورة النور',
        subtitle: 'الآيات ١–٦٤ (جميع مجموعات تفسير ابن جزي)'
      };
    }
    if (scopeKey === 'mistakes-bank') {
      return {
        scopeKey: 'mistakes-bank',
        title: state.session && state.session.scopeKey === 'mistakes-bank'
          ? state.session.title
          : 'اختبار الأخطاء المتراكمة',
        subtitle: state.session && state.session.scopeKey === 'mistakes-bank'
          ? state.session.subtitle
          : 'مراجعة الأخطاء السابقة من المجموعات والاختبار الشامل'
      };
    }
    var gid = Number(String(scopeKey || '').replace('group-', ''));
    var g = E.getGroupById(gid);
    if (!g) return null;
    return {
      scopeKey: scopeKey,
      title: 'المجموعة ' + A.toArabicDigits(g.id) + ' — ' + g.title,
      subtitle: g.ayahRangeLabel
    };
  }

  function openShareDialog(target) {
    if (target && target.attempt && target.scopeKey) {
      state.shareTarget = target;
    } else if (state.session && state.session.submitted && state.session.resultAttempt) {
      state.shareTarget = {
        scopeKey: state.session.scopeKey,
        title: state.session.title,
        subtitle: state.session.subtitle,
        attempt: state.session.resultAttempt
      };
    } else {
      return;
    }
    var nameInp = el('share-student-name');
    nameInp.value = S.getStudentName();
    var dlg = el('dialog-share-result');
    if (dlg && !dlg.open) dlg.showModal();
    redrawShareCanvas();
    checkNativeShareSupport();
  }

  function redrawShareCanvas() {
    var target = state.shareTarget;
    if (!target || !target.attempt) return;
    var studentName = S.getStudentName();
    RC.renderResultCard(el('result-card-canvas'), {
      session: target,
      attempt: target.attempt,
      studentName: studentName
    });
  }

  function checkNativeShareSupport() {
    var btn = el('btn-native-share');
    btn.hidden = !(navigator.canShare && typeof File !== 'undefined');
  }

  function downloadResultPng() {
    var target = state.shareTarget;
    var canvas = el('result-card-canvas');
    if (!canvas || !target || !target.attempt) return;
    var attSuffix = target.attempt.officialAttemptNumber ? '-att' + target.attempt.officialAttemptNumber : '';
    var fileName = 'tafsir-annur-' + target.scopeKey + attSuffix + '.png';
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (!blob) return;
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        showToast('تم تحميل بطاقة النتيجة');
      }, 'image/png');
    } else {
      var a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = fileName;
      a.click();
    }
  }

  function nativeShareResultPng() {
    var target = state.shareTarget;
    var canvas = el('result-card-canvas');
    if (!canvas || !canvas.toBlob || !target || !target.attempt) return;
    var attSuffix = target.attempt.officialAttemptNumber ? '-att' + target.attempt.officialAttemptNumber : '';
    var fileName = 'tafsir-annur-' + target.scopeKey + attSuffix + '.png';
    canvas.toBlob(function (blob) {
      if (!blob) return;
      var file = new File([blob], fileName, { type: 'image/png' });
      var text = RC.formatShareText(target, target.attempt, S.getStudentName());
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'نتيجة اختبار تفسير سورة النور', text: text }).catch(function () {});
      } else {
        downloadResultPng();
      }
    }, 'image/png');
  }

  function copyShareText() {
    var target = state.shareTarget;
    if (!target || !target.attempt) return;
    var text = RC.formatShareText(target, target.attempt, S.getStudentName());
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast('تم نسخ التقرير النصي للمشاركة');
      }).catch(function () {
        fallbackCopyText(text);
      });
    } else {
      fallbackCopyText(text);
    }
  }

  function fallbackCopyText(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast('تم نسخ التقرير النصي للمشاركة'); } catch (e) {}
    ta.remove();
  }

  function openHistoryDialog(scopeKey, titleText) {
    state.activeHistoryScope = scopeKey;
    el('history-dialog-title').textContent = 'سجل المحاولات — ' + titleText;
    var history = S.getHistory(scopeKey).slice().reverse();
    var body = el('history-dialog-body');
    var clearBtn = el('btn-clear-scope-history');
    clearBtn.hidden = history.length === 0;

    if (!history.length) {
      body.innerHTML = '<p style="text-align:center; color:var(--on-surface-variant);">لا توجد محاولات مسجّلة بعد.</p>';
    } else {
      body.innerHTML = '<div class="history-list">' + history.map(function (att) {
        var v = S.getVerificationInfo(att, scopeKey);
        var wrongCount = Array.isArray(att.wrongQuestionIds) ? att.wrongQuestionIds.length : 0;
        return (
          '<div class="history-item">' +
            '<div class="history-item-top">' +
              '<span class="history-score tabular-nums">' + A.toArabicDigits(att.score) + ' / ' + A.toArabicDigits(att.total) + ' (' + A.toArabicDigits(att.percentage) + '٪)</span>' +
              '<span class="pill ' + (v.isFirstVerified ? 'pill-verified' : 'pill-ayah') + '">' + escapeHtml(v.badge) + '</span>' +
            '</div>' +
            '<div class="history-meta">' +
              '<span>' + escapeHtml(RC.formatDateArabic(att.timestamp)) + '</span>' +
              '<span>الوقت: ' + A.formatDurationArabic(att.elapsedSeconds) + '</span>' +
              '<span>' + (att.order === 'shuffled' ? 'عشوائي' : 'مرتّب') + '</span>' +
            '</div>' +
            '<div class="history-item-actions">' +
              '<button type="button" class="btn btn-primary btn-sm" data-history-action="share" data-attempt-id="' + escapeHtml(att.id) + '">' +
                '<span class="material-symbols-outlined" aria-hidden="true">share</span>' +
                '<span>مشاركة النتيجة</span>' +
              '</button>' +
              (wrongCount > 0
                ? '<button type="button" class="btn btn-outline btn-sm" data-history-action="retry-mistakes" data-attempt-id="' + escapeHtml(att.id) + '">' +
                    '<span class="material-symbols-outlined" aria-hidden="true">replay</span>' +
                    '<span>اختبرني في أخطائي (' + A.toArabicDigits(wrongCount) + ')</span>' +
                  '</button>'
                : '') +
            '</div>' +
          '</div>'
        );
      }).join('') + '</div>';
    }
    el('dialog-history').showModal();
  }

  // =========================================================================
  // Event Delegation
  // =========================================================================
  function bindEvents() {
    // Theme toggle buttons
    document.querySelectorAll('.js-theme-toggle').forEach(function (btn) {
      btn.addEventListener('click', toggleTheme);
    });

    // Student name sync (home desktop, home mobile & share modal)
    function syncStudentName(rawValue, sourceId) {
      var val = S.setStudentName(rawValue);
      if (sourceId !== 'home-student-name' && el('home-student-name')) el('home-student-name').value = val;
      if (sourceId !== 'mobile-student-name' && el('mobile-student-name')) el('mobile-student-name').value = val;
      if (sourceId !== 'share-student-name' && el('share-student-name')) el('share-student-name').value = val;
      return val;
    }
    el('home-student-name').addEventListener('input', function (e) {
      syncStudentName(e.target.value, 'home-student-name');
    });
    if (el('mobile-student-name')) {
      el('mobile-student-name').addEventListener('input', function (e) {
        syncStudentName(e.target.value, 'mobile-student-name');
      });
    }
    el('share-student-name').addEventListener('input', function (e) {
      syncStudentName(e.target.value, 'share-student-name');
      redrawShareCanvas();
    });

    // Default group mode
    document.querySelectorAll('input[name="group-default-mode"]').forEach(function (r) {
      r.addEventListener('change', function () {
        S.setDefaultMode(r.value);
      });
    });

    // Start / Resume / Discard Full Surah
    el('btn-start-full').addEventListener('click', function () {
      requestDraftAction({ type: 'restart-full', scopeKey: 'full-surah' });
    });

    el('btn-resume-full').addEventListener('click', function () {
      var draft = S.getDraft('full-surah');
      var session = E.restoreSessionFromDraft('full-surah', draft);
      if (session) showExamView(session);
    });

    if (el('btn-discard-full')) {
      el('btn-discard-full').addEventListener('click', function () {
        requestDraftAction({ type: 'discard-full', scopeKey: 'full-surah' });
      });
    }

    el('btn-history-full').addEventListener('click', function () {
      openHistoryDialog('full-surah', 'الاختبار الشامل للسورة');
    });

    // Global Mistakes Bank Stat Card & Dialog Events
    if (el('stat-mistakes-card')) {
      el('stat-mistakes-card').addEventListener('click', openMistakesBankDialog);
    }
    if (el('mistakes-scope-chips')) {
      el('mistakes-scope-chips').addEventListener('change', updateMistakesStartLabel);
    }
    if (el('mistakes-draft-box')) {
      el('mistakes-draft-box').addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-mistakes-draft]');
        if (!btn) return;
        var act = btn.dataset.mistakesDraft;
        if (act === 'resume') {
          var draft = S.getDraft('mistakes-bank');
          var resumed = E.restoreSessionFromDraft('mistakes-bank', draft);
          if (resumed) {
            var mDlg = el('dialog-mistakes-bank');
            if (mDlg && mDlg.open) mDlg.close();
            showExamView(resumed);
          }
        } else if (act === 'discard') {
          requestDraftAction({ type: 'discard-mistakes', scopeKey: 'mistakes-bank' });
        }
      });
    }
    if (el('btn-start-mistakes-bank')) {
      el('btn-start-mistakes-bank').addEventListener('click', function () {
        requestDraftAction({ type: 'restart-mistakes', scopeKey: 'mistakes-bank' });
      });
    }
    if (el('btn-clear-mistakes-bank')) {
      el('btn-clear-mistakes-bank').addEventListener('click', function () {
        requestDraftAction({ type: 'clear-mistakes-bank' });
      });
    }

    // Home Group Card Actions
    el('groups-grid').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-action]');
      if (!btn) return;
      var action = btn.dataset.action;
      var gid = Number(btn.dataset.groupId);
      var scopeKey = 'group-' + gid;
      var group = E.getGroupById(gid);
      if (!group) return;

      if (action === 'start-group') {
        requestDraftAction({ type: 'restart-group', scopeKey: scopeKey, groupId: gid });
      } else if (action === 'discard-group') {
        requestDraftAction({ type: 'discard-group', scopeKey: scopeKey, groupId: gid });
      } else if (action === 'resume-group') {
        var draft = S.getDraft(scopeKey);
        var resumed = E.restoreSessionFromDraft(scopeKey, draft);
        if (resumed) showExamView(resumed);
      } else if (action === 'history-group') {
        openHistoryDialog(scopeKey, 'المجموعة ' + A.toArabicDigits(gid));
      }
    });

    // Exam Header Controls
    el('btn-back-home').addEventListener('click', showHomeView);

    el('btn-toggle-stopwatch').addEventListener('click', function () {
      state.stopwatchHidden = !state.stopwatchHidden;
      var icon = this.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = state.stopwatchHidden ? 'visibility' : 'visibility_off';
      updateStopwatchUI();
    });

    // Mobile bottom bar
    el('btn-open-map-drawer').addEventListener('click', function () {
      var stats = getSessionStats();
      el('drawer-body').innerHTML = buildSidebarContentHtml(stats);
      el('dialog-map-drawer').showModal();
    });

    el('btn-mobile-primary').addEventListener('click', function () {
      if (state.session && state.session.submitted) openShareDialog();
      else requestSubmit();
    });

    // Share dialog actions
    el('btn-download-png').addEventListener('click', downloadResultPng);
    el('btn-native-share').addEventListener('click', nativeShareResultPng);
    el('btn-copy-text').addEventListener('click', copyShareText);

    // Per-attempt actions inside Attempt History Dialog
    el('history-dialog-body').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-history-action]');
      if (!btn || !state.activeHistoryScope) return;
      var attemptId = btn.dataset.attemptId;
      var list = S.getHistory(state.activeHistoryScope);
      var att = list.find(function (item) { return item.id === attemptId; });
      if (!att) return;

      if (btn.dataset.historyAction === 'share') {
        var meta = getScopeMeta(state.activeHistoryScope);
        if (!meta) return;
        openShareDialog({
          scopeKey: meta.scopeKey,
          title: meta.title,
          subtitle: meta.subtitle,
          attempt: att
        });
      } else if (btn.dataset.historyAction === 'retry-mistakes') {
        if (!Array.isArray(att.wrongQuestionIds) || !att.wrongQuestionIds.length) return;
        var retryMode = state.session ? state.session.mode : S.getDefaultMode();
        var retrySession = E.createSession({
          scopeKey: state.activeHistoryScope,
          mode: retryMode,
          order: 'shuffled',
          isMistakesRetry: true,
          questionIds: att.wrongQuestionIds
        });
        if (retrySession) {
          el('dialog-history').close();
          showExamView(retrySession);
        }
      }
    });

    // Clear history for scope
    el('btn-clear-scope-history').addEventListener('click', function () {
      if (!state.activeHistoryScope) return;
      S.clearHistory(state.activeHistoryScope);
      el('dialog-history').close();
      showToast('تم مسح سجل المحاولات لهذه المجموعة');
      if (!el('view-home').hidden) renderHomeDashboard();
    });

    // Delegated clicks inside Exam View & Drawer
    function handleExamActionClick(e) {
      var filterBtn = e.target.closest('[data-filter]');
      if (filterBtn && state.session) {
        state.filter = filterBtn.dataset.filter;
        syncChromeAndSidebar();
        renderQuestionsList();
        return;
      }

      var mapLink = e.target.closest('[data-map-qid]');
      if (mapLink) {
        e.preventDefault();
        var qid = mapLink.dataset.mapQid;
        var drawer = el('dialog-map-drawer');
        if (drawer && drawer.open) drawer.close();
        if (state.filter !== 'all') {
          state.filter = 'all';
          syncChromeAndSidebar();
          renderQuestionsList();
        }
        var target = document.getElementById('q-' + qid);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }

      var actBtn = e.target.closest('[data-action]');
      if (actBtn && state.session) {
        var action = actBtn.dataset.action;
        var drawerEl = el('dialog-map-drawer');
        if (drawerEl && drawerEl.open) drawerEl.close();

        if (action === 'request-submit') {
          requestSubmit();
        } else if (action === 'open-share') {
          openShareDialog();
        } else if (action === 'open-session-history') {
          openHistoryDialog(state.session.scopeKey, state.session.title);
        } else if (action === 'retry-shuffled') {
          var nextShuffled = E.createSession({
            scopeKey: state.session.scopeKey,
            mode: state.session.mode,
            order: 'shuffled',
            countSetting: state.session.countSetting
          });
          if (nextShuffled) showExamView(nextShuffled);
        } else if (action === 'retry-mistakes') {
          var wrongIds = state.session.resultAttempt ? state.session.resultAttempt.wrongQuestionIds : [];
          if (wrongIds.length) {
            var retrySession = E.createSession({
              scopeKey: state.session.scopeKey,
              customTitle: state.session.scopeKey === 'mistakes-bank' ? state.session.title : undefined,
              customSubtitle: state.session.scopeKey === 'mistakes-bank' ? state.session.subtitle : undefined,
              mode: state.session.mode,
              order: 'shuffled',
              isMistakesRetry: true,
              questionIds: wrongIds
            });
            if (retrySession) showExamView(retrySession);
          }
        } else if (action === 'back-home') {
          showHomeView();
        } else if (action === 'next-group') {
          var nextId = Number(actBtn.dataset.groupId);
          var nextSession = E.createSession({
            scopeKey: 'group-' + nextId,
            mode: S.getDefaultMode(),
            order: 'sequential'
          });
          if (nextSession) showExamView(nextSession);
        }
        return;
      }
    }

    el('desktop-sidebar').addEventListener('click', handleExamActionClick);
    el('drawer-body').addEventListener('click', handleExamActionClick);
    el('mobile-filter-strip').addEventListener('click', handleExamActionClick);
    el('stream-result-banner').addEventListener('click', handleExamActionClick);

    // Question stream interactions
    var qContainer = el('questions-container');

    qContainer.addEventListener('click', function (e) {
      if (!state.session) return;

      var clearFilterBtn = e.target.closest('[data-filter]');
      if (clearFilterBtn) {
        state.filter = clearFilterBtn.dataset.filter;
        syncChromeAndSidebar();
        renderQuestionsList();
        return;
      }

      var flagBtn = e.target.closest('[data-flag-qid]');
      if (flagBtn) {
        var fqid = flagBtn.dataset.flagQid;
        var pos = state.session.flagged.indexOf(fqid);
        if (pos === -1) state.session.flagged.push(fqid);
        else state.session.flagged.splice(pos, 1);
        persistCurrentDraft();
        refreshSingleCard(fqid);
        syncChromeAndSidebar();
        return;
      }

      var tfBtn = e.target.closest('[data-tf-qid]');
      if (tfBtn) {
        var tqid = tfBtn.dataset.tfQid;
        if (shouldShowFeedback(tqid)) return;
        state.session.answers[tqid] = tfBtn.dataset.val === 'true';
        if (state.session.mode === 'training') {
          state.session.checked[tqid] = true;
        }
        persistCurrentDraft();
        refreshSingleCard(tqid);
        syncChromeAndSidebar();
        return;
      }

      var checkFillBtn = e.target.closest('[data-check-fill]');
      if (checkFillBtn) {
        var cqid = checkFillBtn.dataset.checkFill;
        if (!String(state.session.answers[cqid] || '').trim()) {
          showToast('اكتب كلمة أولًا قبل التحقق');
          return;
        }
        state.session.checked[cqid] = true;
        persistCurrentDraft();
        refreshSingleCard(cqid);
        syncChromeAndSidebar();
        return;
      }
    });

    qContainer.addEventListener('change', function (e) {
      if (!state.session) return;
      var radio = e.target.closest('input[type="radio"][data-qid]');
      if (radio) {
        var qid = radio.dataset.qid;
        if (shouldShowFeedback(qid)) return;
        state.session.answers[qid] = Number(radio.value);
        if (state.session.mode === 'training') {
          state.session.checked[qid] = true;
        }
        persistCurrentDraft();
        refreshSingleCard(qid);
        syncChromeAndSidebar();
      }
    });

    var lastSingleWordWarn = 0;
    function warnSingleWordOnly() {
      var now = Date.now();
      if (now - lastSingleWordWarn > 1800) {
        lastSingleWordWarn = now;
        showToast('يُسمح بإدخال كلمة واحدة فقط دون مسافات');
      }
    }

    qContainer.addEventListener('beforeinput', function (e) {
      if (!state.session) return;
      var inp = e.target.closest('input[data-fill-qid]');
      if (!inp || shouldShowFeedback(inp.dataset.fillQid)) return;
      if (typeof e.data === 'string' && /^\s+$/.test(e.data)) {
        e.preventDefault();
        warnSingleWordOnly();
      }
    });

    qContainer.addEventListener('input', function (e) {
      if (!state.session) return;
      var inp = e.target.closest('input[data-fill-qid]');
      if (inp) {
        var qid = inp.dataset.fillQid;
        if (shouldShowFeedback(qid)) return;
        if (/\s/.test(inp.value)) {
          var raw = inp.value;
          var trimmed = raw.trim();
          if (/\s/.test(trimmed)) {
            inp.value = trimmed.split(/\s+/)[0];
            warnSingleWordOnly();
          } else {
            inp.value = trimmed;
            if (trimmed === '' && raw.length > 0) {
              warnSingleWordOnly();
            }
          }
        }
        state.session.answers[qid] = inp.value;
        persistCurrentDraft();
        syncChromeAndSidebar();
      }
    });

    qContainer.addEventListener('keydown', function (e) {
      if (!state.session) return;
      var inp = e.target.closest('input[data-fill-qid]');
      if (!inp) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === ' ' || e.code === 'Space' || e.key === 'Spacebar')) {
        if (!shouldShowFeedback(inp.dataset.fillQid)) {
          e.preventDefault();
          warnSingleWordOnly();
        }
        return;
      }
      if (e.key === 'Enter' && state.session.mode === 'training') {
        var qid = inp.dataset.fillQid;
        if (!shouldShowFeedback(qid) && String(state.session.answers[qid] || '').trim()) {
          e.preventDefault();
          state.session.checked[qid] = true;
          persistCurrentDraft();
          refreshSingleCard(qid);
          syncChromeAndSidebar();
        }
      }
    });
  }

  // Initialize
  function init() {
    applyStoredTheme();
    setupDialogs();
    bindEvents();
    renderHomeDashboard();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
