(function (root) {
  'use strict';

  var ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
  var EXTENDED_INDIC = '۰۱۲۳۴۵۶۷۸۹';

  function toAsciiDigits(str) {
    return String(str).replace(/[٠-٩]/g, function (d) {
      return String(ARABIC_INDIC.indexOf(d));
    }).replace(/[۰-۹]/g, function (d) {
      return String(EXTENDED_INDIC.indexOf(d));
    });
  }

  function toArabicDigits(value) {
    return String(value).replace(/\d/g, function (d) {
      return ARABIC_INDIC[Number(d)];
    });
  }

  function normalizeArabic(input) {
    if (input === null || input === undefined) return '';
    var s = toAsciiDigits(String(input));
    // Remove harakat, tashkeel, dagger alif, Quranic annotation marks, and tatweel
    s = s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
    // Remove common punctuation and ornamental brackets
    s = s.replace(/[.,،؛:!؟"'`´()[\]{}«»﴿﴾\-–—_/\\|]/g, ' ');
    // Normalize alef forms, taa marbuta, alef maqsura, and hamza carriers
    s = s
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي');
    // Collapse whitespace and trim
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  function normalizeArabicHamzaUnified(input) {
    if (input === null || input === undefined) return '';
    var s = toAsciiDigits(String(input));
    // Remove harakat, tashkeel, dagger alif, Quranic annotation marks, and tatweel
    s = s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
    // Remove common punctuation and ornamental brackets
    s = s.replace(/[.,،؛:!؟"'`´()[\]{}«»﴿﴾\-–—_/\\|]/g, ' ');
    // Unify all hamza seats (ء / ؤ / ئ / أ / إ / آ) so grammatical case differences do not fail valid answers
    s = s
      .replace(/[ءؤئأإآ]/g, 'ء')
      .replace(/ٱ/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي');
    // Collapse whitespace and trim
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  function stripAl(norm) {
    if (!norm) return '';
    var parts = norm.split(' ');
    var stripped = parts.map(function (w) {
      if (w.length > 3 && w.indexOf('ال') === 0) {
        return w.slice(2);
      }
      return w;
    });
    return stripped.join(' ');
  }

  function checkFillAnswer(userInput, question) {
    var normUser = normalizeArabic(userInput);
    if (!normUser) return false;

    var strippedUser = stripAl(normUser);
    var hamzaUser = normalizeArabicHamzaUnified(userInput);
    var strippedHamzaUser = stripAl(hamzaUser);

    var candidates = [];
    if (question.displayAnswer) candidates.push(question.displayAnswer);
    if (Array.isArray(question.acceptedAnswers)) {
      for (var i = 0; i < question.acceptedAnswers.length; i++) {
        candidates.push(question.acceptedAnswers[i]);
      }
    }

    for (var j = 0; j < candidates.length; j++) {
      var normCand = normalizeArabic(candidates[j]);
      if (normCand) {
        if (normUser === normCand) return true;
        if (strippedUser && strippedUser === stripAl(normCand)) return true;
      }
      var hamzaCand = normalizeArabicHamzaUnified(candidates[j]);
      if (hamzaCand) {
        if (hamzaUser === hamzaCand) return true;
        if (strippedHamzaUser && strippedHamzaUser === stripAl(hamzaCand)) return true;
      }
    }
    return false;
  }

  function formatDurationArabic(totalSeconds) {
    var sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    var out = h > 0 ? pad(h) + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
    return toArabicDigits(out);
  }

  var api = {
    toAsciiDigits: toAsciiDigits,
    toArabicDigits: toArabicDigits,
    normalizeArabic: normalizeArabic,
    normalizeArabicHamzaUnified: normalizeArabicHamzaUnified,
    stripAl: stripAl,
    checkFillAnswer: checkFillAnswer,
    formatDurationArabic: formatDurationArabic
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.ArabicUtils = api;
})(typeof window !== 'undefined' ? window : globalThis);
