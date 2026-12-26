(function (root) {
  'use strict';

  function roundRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function wrapCenteredText(ctx, text, x, y, maxWidth, lineHeight) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return y;
    var lines = [];
    var current = words[0];
    for (var i = 1; i < words.length; i++) {
      var test = current + ' ' + words[i];
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
    var curY = y;
    for (var j = 0; j < lines.length; j++) {
      ctx.fillText(lines[j], x, curY);
      curY += lineHeight;
    }
    return curY;
  }

  function drawCornerDiamond(ctx, cx, cy, size, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - size);
    ctx.lineTo(cx + size, cy);
    ctx.lineTo(cx, cy + size);
    ctx.lineTo(cx - size, cy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function formatDateArabic(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleDateString('ar-EG', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } catch (e) {
      return '';
    }
  }

  function getGradeLabel(pct) {
    if (pct >= 95) return 'ممتاز مع مرتبة الشرف';
    if (pct >= 85) return 'ممتاز';
    if (pct >= 75) return 'جيد جدًا';
    if (pct >= 65) return 'جيد';
    if (pct >= 50) return 'مقبول';
    return 'يحتاج إلى مراجعة';
  }

  async function renderResultCard(canvas, opts) {
    if (!canvas) return null;
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) {}
    }

    var A = root.ArabicUtils;
    var S = root.ExamStorage;
    var n = function (v) { return A.toArabicDigits(v); };

    var session = opts.session;
    var attempt = opts.attempt;
    var studentName = (opts.studentName || '').trim();
    var verify = S.getVerificationInfo(attempt, session.scopeKey);

    var W = 1080;
    var H = 1260;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    // Manuscript background gradient
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#FFFDFB');
    bg.addColorStop(0.5, '#FFF8F5');
    bg.addColorStop(1, '#F8EAE1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle soft radial highlight behind score ring
    var rg = ctx.createRadialGradient(W / 2, 540, 20, W / 2, 540, 320);
    rg.addColorStop(0, 'rgba(255, 220, 192, 0.35)');
    rg.addColorStop(1, 'rgba(255, 248, 245, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 200, W, 680);

    // Ornamental double border
    ctx.strokeStyle = '#43271A';
    ctx.lineWidth = 8;
    roundRect(ctx, 34, 34, W - 68, H - 68, 28);
    ctx.stroke();

    ctx.strokeStyle = '#85531F';
    ctx.lineWidth = 2.5;
    roundRect(ctx, 52, 52, W - 104, H - 104, 20);
    ctx.stroke();

    drawCornerDiamond(ctx, 52, 52, 12, '#85531F');
    drawCornerDiamond(ctx, W - 52, 52, 12, '#85531F');
    drawCornerDiamond(ctx, 52, H - 52, 12, '#85531F');
    drawCornerDiamond(ctx, W - 52, H - 52, 12, '#85531F');

    // RTL drawing defaults
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Top ornament & Basmala / Verse
    ctx.fillStyle = '#85531F';
    ctx.font = '700 28px "Amiri", serif';
    ctx.fillText('﴿ وَأَنزَلْنَا فِيهَا آيَاتٍ بَيِّنَاتٍ ﴾', W / 2, 112);

    // Decorative divider line
    ctx.strokeStyle = '#D4C3BC';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(260, 146);
    ctx.lineTo(W - 260, 146);
    ctx.stroke();
    drawCornerDiamond(ctx, W / 2, 146, 6, '#85531F');

    // Main title
    ctx.fillStyle = '#43271A';
    ctx.font = '700 44px "Cairo", "Tajawal", sans-serif';
    ctx.fillText('بطاقة نتيجة اختبار تفسير سورة النور', W / 2, 208);

    ctx.fillStyle = '#6A584F';
    ctx.font = '500 24px "Tajawal", sans-serif';
    ctx.fillText('كتاب «التسهيل لعلوم التنزيل» للإمام ابن جزي الكلبي — طبعة طيبة الخضراء', W / 2, 256);

    // Student Name Plaque (if provided)
    var nextY = 315;
    if (studentName) {
      ctx.fillStyle = '#FAEBE2';
      ctx.strokeStyle = '#D4C3BC';
      ctx.lineWidth = 2;
      roundRect(ctx, 180, 290, W - 360, 68, 34);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#43271A';
      ctx.font = '700 28px "Cairo", "Tajawal", sans-serif';
      ctx.fillText('الممتحِن: ' + studentName, W / 2, 325);
      nextY = 398;
    } else {
      nextY = 342;
    }

    // Group Title & Ayah Range
    ctx.fillStyle = '#211A15';
    ctx.font = '700 32px "Cairo", "Tajawal", sans-serif';
    var afterTitleY = wrapCenteredText(ctx, session.title, W / 2, nextY, W - 180, 44);

    ctx.fillStyle = '#85531F';
    ctx.font = '700 23px "Tajawal", sans-serif';
    ctx.fillText(session.subtitle, W / 2, afterTitleY + 4);

    // Score Ring
    var ringCx = W / 2;
    var ringCy = studentName ? 620 : 590;
    var radius = 128;
    var pct = Math.max(0, Math.min(100, Number(attempt.percentage) || 0));
    var ringColor = pct >= 70 ? '#24321A' : (pct >= 50 ? '#85531F' : '#BA1A1A');

    // Track circle
    ctx.beginPath();
    ctx.arc(ringCx, ringCy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 22;
    ctx.strokeStyle = '#EEE0D7';
    ctx.stroke();

    // Progress arc
    if (pct > 0) {
      ctx.beginPath();
      var startAngle = -Math.PI / 2;
      var endAngle = startAngle + (Math.PI * 2 * (pct / 100));
      ctx.arc(ringCx, ringCy, radius, startAngle, endAngle);
      ctx.lineWidth = 22;
      ctx.lineCap = 'round';
      ctx.strokeStyle = ringColor;
      ctx.stroke();
    }

    // Score text inside ring
    ctx.fillStyle = ringColor;
    ctx.font = '700 72px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(n(pct) + '٪', ringCx, ringCy - 12);

    ctx.fillStyle = '#50443F';
    ctx.font = '700 28px "Tajawal", sans-serif';
    ctx.fillText(n(attempt.score) + ' من ' + n(attempt.total), ringCx, ringCy + 46);

    // Grade label under ring
    ctx.fillStyle = '#43271A';
    ctx.font = '700 28px "Cairo", "Tajawal", sans-serif';
    ctx.fillText('التقدير: ' + getGradeLabel(pct), W / 2, ringCy + radius + 46);

    // Verification Badge Box
    var badgeY = ringCy + radius + 82;
    var badgeBg = verify.isFirstVerified ? '#FFF4D6' : '#FAEBE2';
    var badgeStroke = verify.isFirstVerified ? '#B8860B' : '#85531F';
    var badgeText = verify.isFirstVerified ? '#5E4000' : '#43271A';

    ctx.fillStyle = badgeBg;
    ctx.strokeStyle = badgeStroke;
    ctx.lineWidth = 3;
    roundRect(ctx, 140, badgeY, W - 280, verify.detail ? 98 : 66, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = badgeText;
    ctx.font = '700 30px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(verify.badge, W / 2, badgeY + (verify.detail ? 36 : 33));

    if (verify.detail) {
      ctx.fillStyle = '#50443F';
      ctx.font = '500 22px "Tajawal", sans-serif';
      ctx.fillText(verify.detail, W / 2, badgeY + 72);
    }

    // Metadata 2x2 Grid
    var gridY = badgeY + (verify.detail ? 124 : 92);
    var colW = (W - 190) / 2;
    var rowH = 74;
    var modeLabel = attempt.mode === 'training' ? 'تدريب فوري' : 'اختبار رسمي';
    var orderLabel = attempt.order === 'shuffled' ? 'ترتيب عشوائي' : 'ترتيب السورة';
    var timeLabel = A.formatDurationArabic(attempt.elapsedSeconds);
    var dateLabel = formatDateArabic(attempt.timestamp);

    var cells = [
      { label: 'وضع الحل', value: modeLabel, x: W - 85 - colW, y: gridY },
      { label: 'ترتيب الأسئلة', value: orderLabel, x: 85, y: gridY },
      { label: 'الوقت المستغرق', value: timeLabel, x: W - 85 - colW, y: gridY + rowH + 14 },
      { label: 'تاريخ الإنجاز', value: dateLabel, x: 85, y: gridY + rowH + 14 }
    ];

    cells.forEach(function (c) {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#D4C3BC';
      ctx.lineWidth = 1.5;
      roundRect(ctx, c.x, c.y, colW, rowH, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#82746E';
      ctx.font = '500 18px "Tajawal", sans-serif';
      ctx.fillText(c.label, c.x + colW / 2, c.y + 24);

      ctx.fillStyle = '#211A15';
      ctx.font = '700 23px "Cairo", "Tajawal", sans-serif';
      ctx.fillText(c.value, c.x + colW / 2, c.y + 52);
    });

    // Footer
    ctx.fillStyle = '#6A584F';
    ctx.font = '500 20px "Tajawal", sans-serif';
    ctx.fillText('تم إنشاء البطاقة تلقائيًا عبر صفحة اختبارات تفسير سورة النور', W / 2, H - 88);

    return canvas;
  }

  function formatShareText(session, attempt, studentName) {
    var A = root.ArabicUtils;
    var S = root.ExamStorage;
    var n = function (v) { return A.toArabicDigits(v); };
    var verify = S.getVerificationInfo(attempt, session.scopeKey);
    var lines = [];

    lines.push('📘 *نتيجة اختبار تفسير سورة النور*');
    lines.push('_(التسهيل لعلوم التنزيل — ابن جزي الكلبي)_');
    lines.push('');
    if (studentName) {
      lines.push('👤 الاسم: ' + studentName);
    }
    lines.push('📖 القسم: ' + session.title);
    lines.push('🔢 الآيات: ' + session.subtitle);
    lines.push('✅ الدرجة: *' + n(attempt.score) + ' من ' + n(attempt.total) + ' (' + n(attempt.percentage) + '٪)*');
    lines.push('🏅 التقدير: ' + getGradeLabel(attempt.percentage));
    lines.push('🔖 التوثيق: ' + verify.badge);
    if (verify.detail) {
      lines.push('   (' + verify.detail + ')');
    }
    lines.push('⚙️ الوضع: ' + (attempt.mode === 'training' ? 'تدريب فوري' : 'اختبار رسمي') + ' • ' + (attempt.order === 'shuffled' ? 'ترتيب عشوائي' : 'ترتيب السورة'));
    lines.push('⏱️ الوقت المستغرق: ' + A.formatDurationArabic(attempt.elapsedSeconds));
    lines.push('📅 التاريخ: ' + formatDateArabic(attempt.timestamp));

    return lines.join('\n');
  }

  root.ResultCard = {
    renderResultCard: renderResultCard,
    formatShareText: formatShareText,
    formatDateArabic: formatDateArabic,
    getGradeLabel: getGradeLabel
  };
})(window);
