(function (root) {
  'use strict';

  var HELP_TOPICS = {
    modes: {
      id: 'modes',
      icon: 'fact_check',
      title: 'الاختبار الرسمي مقابل التدريب الفوري',
      points: [
        '<strong>الاختبار الرسمي:</strong> تحل جميع الأسئلة أولًا ثم تضغط «تسليم الاختبار النهائي» لعرض النتيجة والتصحيح وشرح ابن جزي؛ وتُوثّق فيه أول محاولة بشارة «المحاولة الأولى».',
        '<strong>التدريب الفوري:</strong> يعرض التصحيح وشرح ابن جزي فور إجابتك عن كل سؤال لتثبيت الفهم، ولا يمنح شارة «المحاولة الأولى» الرسمية.'
      ]
    },
    verification: {
      id: 'verification',
      icon: 'verified',
      title: 'توثيق «المحاولة الأولى» وسجل المحاولات',
      points: [
        '<strong>★ موثّق • المحاولة الأولى:</strong> شارة تُمنح تلقائيًا لأول محاولة رسمية كاملة للمجموعة أو للسورة.',
        '<strong>المحاولة الثانية فما بعدها:</strong> يظهر رقم المحاولة بوضوح بجانب نتيجة المحاولة الأولى في البطاقة والتقرير النصي للشفافية عند المشاركة.',
        '<strong>الحفظ المحلي:</strong> تُحفظ النتائج والسجل داخل متصفح هذا الجهاز فقط.'
      ]
    },
    'full-surah': {
      id: 'full-surah',
      icon: 'shuffle',
      title: 'ترتيب الأسئلة وحجم الاختبار الشامل',
      points: [
        '<strong>بترتيب السورة:</strong> تُعرض الأسئلة متسلسلة من الآية ١ إلى ٦٤ وفق تقسيم ابن جزي.',
        '<strong>ترتيب عشوائي:</strong> يُخلط ترتيب الأسئلة لمنع الاعتماد على حفظ المواضع.',
        '<strong>خلط الخيارات التلقائي:</strong> تُخلط خيارات «الاختيار من متعدد» الأربعة تلقائيًا في كل محاولة جديدة حتى في وضع «بترتيب السورة».',
        '<strong>عينة ٣٠ أو ٥٠ سؤالًا:</strong> تنتقي أسئلة متوازنة موزعة على جميع مجموعات السورة.'
      ]
    },
    'student-name': {
      id: 'student-name',
      icon: 'badge',
      title: 'اسم الممتحِن (اختياري)',
      points: [
        'كتابة اسمك <strong>اختيارية تمامًا</strong> ويمكنك بدء الاختبار فورًا بدونه.',
        'لا يُرسل الاسم إلى أي خادم، بل يُحفظ محليًا في متصفحك ليُطبع تلقائيًا على <strong>بطاقة النتيجة المصوّرة (PNG)</strong> والتقرير النصي عند المشاركة.'
      ]
    },
    'workspace-tools': {
      id: 'workspace-tools',
      icon: 'grid_view',
      title: 'خريطة الأسئلة، زر «مراجعة»، والمؤقت',
      points: [
        '<strong>خريطة الأسئلة:</strong> تنقلك فورًا لأي سؤال؛ والنقطة الملونة أسفل الرقم تميّز نوعه (بني: اختياري، عنبري: صح وخطأ، أخضر: أكمل).',
        '<strong>زر «مراجعة» (العلَم):</strong> يعلّم السؤال باللون الكهرماني للرجوع إليه قبل التسليم.',
        '<strong>المؤقت التصاعدي:</strong> يحسب الوقت المستغرق فقط ولا يُغلق الامتحان، ويمكن إخفاؤه بزر العين.',
        '<strong>الحفظ التلقائي:</strong> تُحفظ إجاباتك لحظيًا، فلا تضيع إذا أغلقت الصفحة ثم عدت.'
      ]
    },
    'fill-grading': {
      id: 'fill-grading',
      icon: 'spellcheck',
      title: 'طريقة تصحيح «أكمل بكلمة واحدة»',
      points: [
        'أجب بـ <strong>كلمة واحدة فقط</strong> (أو رقم) لإكمال الفراغ.',
        'يتجاوز المحرك الذكي تلقائيًا: التشكيل، فروق الهمزات (أ/إ/آ/ا/ء/ؤ/ئ)، التاء المربوطة والهاء (ة/ه)، الألف المقصورة والياء (ى/ي)، إضافة أو حذف «ال» التعريف، والأرقام العربية أو الإنجليزية (٥٠ / 50 / خمسون).'
      ]
    },
    'retry-options': {
      id: 'retry-options',
      icon: 'replay',
      title: '«اختبرني في أخطائي» مقابل «إعادة عشوائية»',
      points: [
        '<strong>اختبرني في أخطائي:</strong> يُعيد لك الأسئلة التي أخطأت فيها فقط لإتقانها، ولا يُحسب كمحاولة رسمية جديدة ولا يغيّر سجل محاولاتك.',
        '<strong>بطاقة «أخطاء للمراجعة» أعلى الصفحة:</strong> تجمع تلقائيًا كل أخطائك من المجموعات والاختبار الشامل دون تكرار، وتُزيل أي سؤال فور إجابته إجابةً صحيحة عند التسليم، وتختفي تمامًا عند إتقان جميع الأخطاء.',
        '<strong>إعادة بترتيب عشوائي:</strong> يبدأ محاولة جديدة كاملة بترتيب جديد للأسئلة والخيارات، مع بقاء سجل المحاولات السابقة محفوظًا.'
      ]
    }
  };

  var TOPIC_ORDER = [
    'modes',
    'verification',
    'full-surah',
    'student-name',
    'workspace-tools',
    'fill-grading',
    'retry-options'
  ];

  var activeTrigger = null;
  var suppressTrigger = null;
  var suppressAt = 0;
  var initialized = false;
  var polyfillRequested = false;

  function isPopoverOpen(pop) {
    if (!pop) return false;
    try { return pop.matches(':popover-open'); } catch (e) { return false; }
  }

  function ensurePopoverPolyfill() {
    if (polyfillRequested) return;
    if (typeof HTMLElement !== 'undefined' && !Object.hasOwn(HTMLElement.prototype, 'popover')) {
      polyfillRequested = true;
      var script = document.createElement('script');
      script.type = 'module';
      script.src = 'https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js';
      document.head.appendChild(script);
    }
  }

  function renderPopoverContent(topic) {
    var itemsHtml = topic.points.map(function (p) {
      return '<li>' + p + '</li>';
    }).join('');
    return (
      '<div class="help-popover-header">' +
        '<span class="help-popover-title-wrap">' +
          '<span class="material-symbols-outlined help-popover-icon" aria-hidden="true">' + topic.icon + '</span>' +
          '<strong class="help-popover-title">' + topic.title + '</strong>' +
        '</span>' +
        '<button type="button" class="help-popover-close" data-close-help-popover aria-label="إغلاق التوضيح">' +
          '<span class="material-symbols-outlined" aria-hidden="true">close</span>' +
        '</button>' +
      '</div>' +
      '<div class="help-popover-body">' +
        '<ul class="help-popover-list">' + itemsHtml + '</ul>' +
      '</div>' +
      '<div class="help-popover-footer">' +
        '<button type="button" class="help-popover-guide-link js-open-guide">' +
          '<span class="material-symbols-outlined" aria-hidden="true">menu_book</span>' +
          '<span>عرض الدليل الكامل</span>' +
        '</button>' +
      '</div>'
    );
  }

  function renderGuideDialogBody() {
    var container = document.getElementById('guide-dialog-body');
    if (!container) return;
    var cards = TOPIC_ORDER.map(function (key) {
      var topic = HELP_TOPICS[key];
      var items = topic.points.map(function (p) {
        return '<li>' + p + '</li>';
      }).join('');
      return (
        '<section class="guide-card" id="guide-topic-' + topic.id + '">' +
          '<div class="guide-card-head">' +
            '<span class="guide-card-icon" aria-hidden="true">' +
              '<span class="material-symbols-outlined">' + topic.icon + '</span>' +
            '</span>' +
            '<h2 class="guide-card-title">' + topic.title + '</h2>' +
          '</div>' +
          '<ul class="guide-card-list">' + items + '</ul>' +
        '</section>'
      );
    }).join('');
    container.innerHTML = '<div class="guide-grid">' + cards + '</div>';
  }

  function openGuideDialog(focusTopicId) {
    var pop = document.getElementById('help-popover');
    if (pop && typeof pop.hidePopover === 'function') {
      try {
        if (pop.matches(':popover-open')) pop.hidePopover();
      } catch (e) {}
    }
    var dlg = document.getElementById('dialog-guide');
    if (!dlg) return;
    renderGuideDialogBody();
    if (!dlg.open) dlg.showModal();
    if (focusTopicId) {
      var target = document.getElementById('guide-topic-' + focusTopicId);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function closeHelpPopover() {
    var pop = document.getElementById('help-popover');
    if (pop && typeof pop.hidePopover === 'function') {
      try {
        if (pop.matches(':popover-open')) pop.hidePopover();
      } catch (e) {}
    }
    if (activeTrigger) {
      activeTrigger.setAttribute('aria-expanded', 'false');
      activeTrigger = null;
    }
  }

  function showHelpPopover(trigger, topicId) {
    var topic = HELP_TOPICS[topicId];
    if (!topic) return;

    var pop = document.getElementById('help-popover');
    if (!pop || typeof pop.showPopover !== 'function') {
      openGuideDialog(topicId);
      return;
    }

    var isOpen = isPopoverOpen(pop);

    // Clicking the same active trigger toggles it closed
    if (isOpen && activeTrigger === trigger) {
      closeHelpPopover();
      return;
    }

    if (activeTrigger && activeTrigger !== trigger) {
      activeTrigger.setAttribute('aria-expanded', 'false');
    }
    if (isOpen) {
      try { pop.hidePopover(); } catch (e) {}
    }

    pop.innerHTML = renderPopoverContent(topic);
    pop.setAttribute('aria-label', topic.title);
    activeTrigger = trigger;
    trigger.setAttribute('aria-expanded', 'true');

    // Use implicit anchor source when supported (Chrome/Edge/Safari)
    try {
      pop.showPopover({ source: trigger });
    } catch (e) {
      try {
        pop.showPopover();
      } catch (err) {
        openGuideDialog(topicId);
      }
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;
    ensurePopoverPolyfill();
    renderGuideDialogBody();

    var pop = document.getElementById('help-popover');
    if (pop) {
      pop.addEventListener('toggle', function (e) {
        if (e.newState === 'closed' && activeTrigger) {
          activeTrigger.setAttribute('aria-expanded', 'false');
          activeTrigger = null;
        }
      });
    }

    document.addEventListener('pointerdown', function (e) {
      var helpBtn = e.target.closest('[data-help-topic]');
      var pop = document.getElementById('help-popover');
      if (helpBtn && activeTrigger === helpBtn && isPopoverOpen(pop)) {
        suppressTrigger = helpBtn;
        suppressAt = Date.now();
      } else {
        suppressTrigger = null;
      }
    }, true);

    document.addEventListener('pointercancel', function () {
      suppressTrigger = null;
    }, true);

    document.addEventListener('click', function (e) {
      var guideBtn = e.target.closest('.js-open-guide');
      if (guideBtn) {
        e.preventDefault();
        e.stopPropagation();
        openGuideDialog();
        return;
      }

      var closePopBtn = e.target.closest('[data-close-help-popover]');
      if (closePopBtn) {
        e.preventDefault();
        e.stopPropagation();
        closeHelpPopover();
        return;
      }

      var helpBtn = e.target.closest('[data-help-topic]');
      if (helpBtn) {
        e.preventDefault();
        e.stopPropagation();
        if (suppressTrigger === helpBtn && (Date.now() - suppressAt) < 1000) {
          suppressTrigger = null;
          closeHelpPopover();
          return;
        }
        suppressTrigger = null;
        showHelpPopover(helpBtn, helpBtn.getAttribute('data-help-topic'));
      }
    });
  }

  root.ExamHelp = {
    topics: HELP_TOPICS,
    init: init,
    openGuideDialog: openGuideDialog
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
