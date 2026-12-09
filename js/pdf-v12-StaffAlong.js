/* pdf-v12-StaffAlong.js - District Day planner v12: copy of pdf-v6-ClerkFormat.js with one addition: "Staff along: <names>"
   (people checked in Who's coming) as a centered italic line under the date on the clerk sheet, and a "Staff along" row after
   "Prepared by" on the staff itinerary. With nobody checked both PDFs are exactly as in v11. pdf-v6-ClerkFormat.js stays in the repo unused.

   pdf-v6-ClerkFormat.js - District Day planner PDFs, v6 "ClerkFormat" (Trello planner v6; replaces js/pdf.js, which stays in the repo unused).
   Copy of js/pdf.js (Trello planner v5) with ONLY the clerk sheet (DDPPdf.build) rewritten to match the
   "Representative Calvin Callahan District Day Agenda" document the office sent to the Assembly Chief Clerk
   before (April 10, 2026). The staff itinerary (buildStaff) is unchanged from v5.
   Needs js/clerk-fonts-logo-v6.js loaded before this file (Times New Roman-metric fonts + gold seal).

   Clerk sheet layout (from the reference .docx, measured on its PDF render):
   - Letter, margins 1" top/bottom, 0.75" left/right. All text black, Times New Roman.
   - Header (0.5" from top): "Around the 35th District Day Agenda", 12 pt, "th" superscript.
   - Footer (0.5" from bottom, right): "#Aroundthe35th", 12 pt.
   - Centered gold "Around the 35th District Days" seal, 158.25 x 140.25 pt, at the top margin.
   - Centered title "Representative Calvin Callahan District Day Agenda", 16 pt bold, underlined.
   - Centered date "Friday, April 10th, 2026", 14 pt italic, ordinal superscript.
   - Optional bold line: staff arrival note.  Optional bold line at end: staff departure note.
   - Agenda lines 12 pt: bold time range "8:30am - 9:30am", tab to 1.5" from the left margin, then
     "Title - Address" in regular. Wrapped lines return to the left margin.
   - Bullets: description (Symbol-style round bullet, text 0.5" in), contact (Courier "o", text 1" in).
   - Blank line between agenda entries. Line pitch 14.9 pt, 8 pt after each paragraph (Word defaults).
   - No "Prepared by", no "Date prepared", no Chief Clerk approval / signature lines (not in the reference).
*/
(function (root) {
  'use strict';

  /* ======================= Clerk sheet (reference format) ======================= */
  var PAGE_W = 612, PAGE_H = 792;
  var LEFT = 54, RIGHT = PAGE_W - 54;           // 0.75" side margins
  var TOP = 72, BOTTOM = PAGE_H - 72;           // 1" top/bottom margins
  var TAB_X = LEFT + 108;                       // default Word tab stop 1.5" from the left margin
  var B1_GLYPH = LEFT + 18, B1_TEXT = LEFT + 36; // bullet level 1: glyph 0.25", text 0.5"
  var B2_GLYPH = LEFT + 54, B2_TEXT = LEFT + 72; // bullet level 2: glyph 0.75", text 1"
  var LINE12 = 14.9;                            // baseline-to-baseline inside one paragraph, 12 pt
  var AFTER = 8;                                // Word default "after" spacing (160 twips)
  var BLANK12 = 14.9;                           // an empty 12 pt paragraph
  var SERIF = 'ClerkSerif', MONO = 'ClerkMono', SYMBOL = 'ClerkSymbol';
  var LOGO_W = 158.25, LOGO_H = 140.25;

  function registerAssets(doc) {
    var A = root.DDPClerkAssets;
    if (!A) return false;
    if (!doc.__clerkFonts) {
      doc.addFileToVFS('ClerkSerif.ttf', A.fonts.serif); doc.addFont('ClerkSerif.ttf', SERIF, 'normal');
      doc.addFileToVFS('ClerkSerif-Bold.ttf', A.fonts.serifBold); doc.addFont('ClerkSerif-Bold.ttf', SERIF, 'bold');
      doc.addFileToVFS('ClerkSerif-Italic.ttf', A.fonts.serifItalic); doc.addFont('ClerkSerif-Italic.ttf', SERIF, 'italic');
      doc.addFileToVFS('ClerkMono.ttf', A.fonts.mono); doc.addFont('ClerkMono.ttf', MONO, 'normal');
      doc.addFileToVFS('ClerkSymbol.ttf', A.fonts.symbol); doc.addFont('ClerkSymbol.ttf', SYMBOL, 'normal');
      doc.__clerkFonts = true;
    }
    return true;
  }

  function logoType(l) { return /^data:image\/jpe?g/i.test(String(l)) ? 'JPEG' : 'PNG'; }
  // "8:30 AM" / "12:30 PM" -> "8:30am" (reference style: lowercase, no space)
  function ampm(t) { return String(t || '').replace(/\s*([AP])M\b/i, function (_, a) { return a.toLowerCase() + 'm'; }).trim(); }
  function rangeText(a, b) { a = ampm(a); b = ampm(b); return b ? a + ' \u2013 ' + b : a; }

  function ordinal(n) {
    var v = n % 100;
    if (v >= 11 && v <= 13) return 'th';
    return { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
  }
  // "Friday, April 10, 2026" -> { pre: "Friday, April 10", ord: "th", post: ", 2026" }
  function splitOrdinal(dateLong) {
    var m = /^(.*?\b)(\d{1,2})(?:st|nd|rd|th)?(,\s*\d{4})\s*$/.exec(String(dateLong || ''));
    if (!m) return { pre: String(dateLong || ''), ord: '', post: '' };
    return { pre: m[1] + m[2], ord: ordinal(+m[2]), post: m[3] };
  }

  function build(day, meetings, opts) {
    var J = root.jspdf.jsPDF, doc = new J({ unit: 'pt', format: 'letter', compress: true });
    opts = opts || {};
    var haveAssets = registerAssets(doc);
    if (!haveAssets) { SERIF = 'times'; MONO = 'courier'; SYMBOL = 'times'; }
    var logo = opts.clerkLogo || (root.DDPClerkAssets && root.DDPClerkAssets.logo) || null;

    function font(style, size) { doc.setFont(SERIF, style); doc.setFontSize(size); doc.setTextColor(0, 0, 0); }

    function headerFooter() {
      // Header: baseline 47.2 pt (0.5" header distance)
      font('normal', 12);
      var x = LEFT, y = 47.2;
      doc.text('Around the 35', x, y); x += doc.getTextWidth('Around the 35');
      doc.setFontSize(7); doc.text('th', x, y - 4.7); x += doc.getTextWidth('th');
      doc.setFontSize(12); doc.text(' District Day Agenda', x, y);
      // Footer, right aligned
      doc.text('#Aroundthe35th', RIGHT, 753.4, { align: 'right' });
    }

    // Mixed bold/regular run layout with wrapping. segs: [{text, bold}] ; the first line starts at
    // LEFT, and a '\t' in the text jumps to TAB_X. Continuation lines start at LEFT.
    function layoutRuns(segs, size) {
      var lines = [[]], cur = lines[0], x = LEFT;
      segs.forEach(function (seg) {
        var parts = String(seg.text || '').split('\t');
        parts.forEach(function (part, pi) {
          if (pi > 0) { x = Math.max(TAB_X, x); }
          var tokens = part.split(/(\s+)/).filter(function (t) { return t !== ''; });
          tokens.forEach(function (tok) {
            font(seg.bold ? 'bold' : 'normal', size);
            var w = doc.getTextWidth(tok);
            if (/^\s+$/.test(tok)) { if (cur.length) { cur.push({ text: tok, bold: seg.bold, x: x }); x += w; } return; }
            if (x + w > RIGHT && cur.length) {
              // drop trailing spaces on the finished line
              while (cur.length && /^\s+$/.test(cur[cur.length - 1].text)) cur.pop();
              cur = []; lines.push(cur); x = LEFT;
            }
            cur.push({ text: tok, bold: seg.bold, x: x }); x += w;
          });
        });
      });
      return lines;
    }
    function drawRuns(lines, baseline, size) {
      lines.forEach(function (ln, i) {
        var y = baseline + i * LINE12;
        ln.forEach(function (r) { font(r.bold ? 'bold' : 'normal', size); doc.text(r.text, r.x, y); });
      });
    }

    doc.setLineHeightFactor(LINE12 / 12); // wrapped lines inside one paragraph: 14.9 pt (jsPDF default 1.15 = 13.8 pt)
    var page = 1, y = 0; // y = baseline of the next line to draw
    function newPage() { doc.addPage(); page++; headerFooter(); y = TOP + 10.7; }

    headerFooter();

    // Seal
    if (logo) { try { doc.addImage(logo, logoType(logo), (PAGE_W - LOGO_W) / 2, TOP - 0.05, LOGO_W, LOGO_H, 'clerkseal', 'NONE'); } catch (e) {} }

    // Title (16 pt bold, underlined) + date (14 pt italic) - measured baselines 256.55 / 274.35
    var titleY = 256.55;
    font('bold', 16);
    var title = 'Representative Calvin Callahan District Day Agenda';
    var tw = doc.getTextWidth(title), tx = (PAGE_W - tw) / 2;
    doc.text(title, tx, titleY);
    doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.9); doc.line(tx, titleY + 1.8, tx + tw + 0.35, titleY + 1.8);

    var dateY = 274.35;
    var d = splitOrdinal(opts.dateLong);
    font('italic', 14);
    var wPre = doc.getTextWidth(d.pre), wOrd, wPost = doc.getTextWidth(d.post);
    doc.setFontSize(8.1); wOrd = d.ord ? doc.getTextWidth(d.ord) : 0;
    var dx = (PAGE_W - (wPre + wOrd + wPost)) / 2;
    doc.setFontSize(14); doc.text(d.pre, dx, dateY);
    if (d.ord) { doc.setFontSize(8.1); doc.text(d.ord, dx + wPre, dateY - 5.55); }
    doc.setFontSize(14); doc.text(d.post, dx + wPre + wOrd, dateY);
    var along = 0;   // v12: "Staff along: ..." under the date (only when someone is checked)
    if (opts.staffAlong) {
      font('italic', 14);
      doc.splitTextToSize('Staff along: ' + opts.staffAlong, PAGE_W - 2 * 72).forEach(function (ln) {
        along += 19.5; doc.text(ln, (PAGE_W - doc.getTextWidth(ln)) / 2, dateY + along);
      });
    }

    // Body starts after: date paragraph, 8 pt after, empty paragraph, 8 pt after.
    // date baseline 274.35 -> staff baseline 320.70 (measured) : 46.35
    y = dateY + 46.35 + along;
    var first = true;
    function blockGap() { // blank line between agenda entries
      if (first) { first = false; return; }
      // measured: 45.8 pt after a normal paragraph, 46.85 pt after a list (bullet) paragraph
      y += LINE12 + AFTER + BLANK12 + AFTER + (lastWasList ? 1.05 : 0);
    }

    var intro = opts.introNote || '', lastWasList = false;
    if (intro) {
      blockGap();
      var il = layoutRuns([{ text: intro, bold: true }], 12);
      if (y + (il.length - 1) * LINE12 > BOTTOM) newPage();
      drawRuns(il, y, 12); y += (il.length - 1) * LINE12; lastWasList = false;
    }

    (meetings || []).forEach(function (m) {
      var segs = [{ text: m.timeRange || rangeText(m.time, m.endTime), bold: true }];
      var body = (m.title || (m.kind === 'break' ? (m.breakType === 'lunch' ? 'Break for Lunch' : 'Break') : 'Meeting'));
      if (m.addr) body += ' - ' + m.addr;
      font('bold', 12);
      var tooWide = LEFT + doc.getTextWidth(segs[0].text) + 6 > TAB_X;
      if (m.sep === 'dash' || tooWide) { segs[0].text += ' \u2013 '; segs.push({ text: body, bold: false }); }
      else segs.push({ text: '\t' + body, bold: false });
      var lines = layoutRuns(segs, 12);
      var bullets = [];
      (m.descBullets || (m.desc ? String(m.desc).split(/\n+/).filter(Boolean) : [])).forEach(function (b) { bullets.push({ lvl: 1, text: b }); });
      if (m.contact) bullets.push({ lvl: 2, text: /^contact:/i.test(m.contact) ? m.contact : 'Contact: ' + m.contact });

      blockGap();
      var need = (lines.length - 1) * LINE12;
      if (y + need > BOTTOM) { newPage(); }
      drawRuns(lines, y, 12); y += need;

      bullets.forEach(function (b, bi) {
        var tx0 = b.lvl === 1 ? B1_TEXT : B2_TEXT;
        font('normal', 12);
        var bl = doc.splitTextToSize(b.text, RIGHT - tx0);
        // heading -> first bullet: 22.9 ; bullet -> bullet: 14.9 (list paragraphs, contextual spacing)
        y += (bi === 0 ? LINE12 + AFTER : LINE12);
        if (y + (bl.length - 1) * LINE12 > BOTTOM) newPage();
        if (b.lvl === 1) { doc.setFont(SYMBOL, 'normal'); doc.setFontSize(12); doc.text('\u2022', B1_GLYPH, y); }
        else { doc.setFont(MONO, 'normal'); doc.setFontSize(12); doc.text('o', B2_GLYPH, y); }
        font('normal', 12); doc.text(bl, tx0, y);
        y += (bl.length - 1) * LINE12;
        lastWasList = true;
      });
      if (!bullets.length) lastWasList = false;
    });
    if (!(meetings || []).length && !intro) { font('normal', 12); doc.text('No meetings entered.', LEFT, y); }

    var outro = opts.outroNote || '';
    if (outro) {
      // empty ListParagraph between last contact and the departure line (measured 38.85 after a bullet, 37.8 otherwise)
      y += LINE12 + BLANK12 + AFTER + (lastWasList ? 1.05 : 0);
      var ol = layoutRuns([{ text: outro, bold: true }], 12);
      if (y > BOTTOM) newPage();
      drawRuns(ol, y, 12);
    }
    return doc;
  }

  /* Staff itinerary PDF, v6 "ClerkFormat": same look as the clerk agenda (Around the 35th gold seal,
     header/footer, Times New Roman, centered underlined title + italic date, bold time + tab, bullets).
     Content is the same staff info as v5: summary (Date, Prepared by, Date prepared, Vehicle, Start,
     Leave start, End, Arrive at end, Totals) and every timeline row (start, drives, charger stops,
     meetings with location/description/wear/duration/arrival/notes, lunch/breaks, end). */
  function buildStaff(day, plan, opts) {
    var J = root.jspdf.jsPDF, doc = new J({ unit: 'pt', format: 'letter', compress: true });
    opts = opts || {};
    registerAssets(doc);
    var logo = opts.clerkLogo || (root.DDPClerkAssets && root.DDPClerkAssets.logo) || null;
    function font(style, size) { doc.setFont(SERIF, style); doc.setFontSize(size); doc.setTextColor(0, 0, 0); }
    doc.setLineHeightFactor(LINE12 / 12);
    function headerFooter() {
      font('normal', 12);
      var x = LEFT, y = 47.2;
      doc.text('Around the 35', x, y); x += doc.getTextWidth('Around the 35');
      doc.setFontSize(7); doc.text('th', x, y - 4.7); x += doc.getTextWidth('th');
      doc.setFontSize(12); doc.text(' District Day Agenda', x, y);
      doc.text('#Aroundthe35th', RIGHT, 753.4, { align: 'right' });
    }
    var y = 0;
    function newPage() { doc.addPage(); headerFooter(); y = TOP + 10.7; }
    function need(h) { if (y + h > BOTTOM) newPage(); }

    // runs with bold/regular segments, optional tab to TAB_X, wrapped; returns lines
    function layout(segs, contX) {
      var lines = [[]], cur = lines[0], x = LEFT, cx = contX || LEFT;
      segs.forEach(function (seg) {
        String(seg.text || '').split('\t').forEach(function (part, pi) {
          if (pi > 0) x = Math.max(TAB_X, x);
          part.split(/(\s+)/).filter(function (t) { return t !== ''; }).forEach(function (tok) {
            font(seg.bold ? 'bold' : 'normal', 12);
            var w = doc.getTextWidth(tok);
            if (/^\s+$/.test(tok)) { if (cur.length) { cur.push({ text: tok, bold: seg.bold, x: x }); x += w; } return; }
            if (x + w > RIGHT && cur.length) { while (cur.length && /^\s+$/.test(cur[cur.length - 1].text)) cur.pop(); cur = []; lines.push(cur); x = cx; }
            cur.push({ text: tok, bold: seg.bold, x: x }); x += w;
          });
        });
      });
      return lines;
    }
    function draw(lines, base) {
      lines.forEach(function (ln, i) { ln.forEach(function (r) { font(r.bold ? 'bold' : 'normal', 12); doc.text(r.text, r.x, base + i * LINE12); }); });
    }
    function bullet(level, text, base) {
      var tx0 = level === 1 ? B1_TEXT : B2_TEXT;
      font('normal', 12);
      var bl = doc.splitTextToSize(String(text), RIGHT - tx0);
      if (level === 1) { doc.setFont(SYMBOL, 'normal'); doc.setFontSize(12); doc.text('\u2022', B1_GLYPH, base); }
      else { doc.setFont(MONO, 'normal'); doc.setFontSize(12); doc.text('o', B2_GLYPH, base); }
      font('normal', 12); doc.text(bl, tx0, base);
      return bl.length;
    }

    headerFooter();
    if (logo) { try { doc.addImage(logo, logoType(logo), (PAGE_W - LOGO_W) / 2, TOP - 0.05, LOGO_W, LOGO_H, 'clerkseal', 'NONE'); } catch (e) {} }

    // Title + date (same positions/styles as the clerk agenda)
    var titleY = 256.55;
    font('bold', 16);
    var title = 'Representative Calvin Callahan District Day \u2013 Staff Itinerary';
    var tw = doc.getTextWidth(title), tx = (PAGE_W - tw) / 2;
    doc.text(title, tx, titleY);
    doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.9); doc.line(tx, titleY + 1.8, tx + tw + 0.35, titleY + 1.8);
    var dateY = 274.35, d = splitOrdinal(opts.dateLong);
    font('italic', 14);
    var wPre = doc.getTextWidth(d.pre), wPost = doc.getTextWidth(d.post);
    doc.setFontSize(8.1); var wOrd = d.ord ? doc.getTextWidth(d.ord) : 0;
    var dx = (PAGE_W - (wPre + wOrd + wPost)) / 2;
    doc.setFontSize(14); doc.text(d.pre, dx, dateY);
    if (d.ord) { doc.setFontSize(8.1); doc.text(d.ord, dx + wPre, dateY - 5.55); }
    doc.setFontSize(14); doc.text(d.post, dx + wPre + wOrd, dateY);

    y = dateY + 46.35;
    var first = true;
    function blockGap() { if (first) { first = false; return; } y += LINE12 + AFTER + BLANK12 + AFTER; }

    // Summary block (staff info from v5), bold label + tab + value, one line pitch apart
    var summary = [
      ['Date', opts.dateLong], ['Prepared by', opts.preparedBy || '________________________'], ['Staff along', opts.staffAlong], ['Date prepared', opts.prepared],   // v12: + Staff along (left out when empty)
      ['Vehicle', opts.vehicle], ['Start', (opts.startLabel || '') + (opts.startAddr ? ' \u2013 ' + opts.startAddr : '')], ['Leave start', ampm2(opts.leaveAt)],
      ['End', (opts.endLabel || '') + (opts.endAddr ? ' \u2013 ' + opts.endAddr : '')], ['Arrive at end', ampm2(opts.arriveEnd)], ['Totals', opts.totals]
    ].filter(function (r) { return r[1]; });
    summary.push(['Note', 'Office use only. This sheet has the full travel plan, including notes, attire and charging stops.']);
    summary.forEach(function (r, i) {
      var lines = layout([{ text: r[0] + ':', bold: true }, { text: '\t' + r[1], bold: false }], TAB_X);
      if (i) y += LINE12;
      need((lines.length - 1) * LINE12);
      draw(lines, y); y += (lines.length - 1) * LINE12;
    });
    first = false;

    (opts.rows || []).forEach(function (r) {
      var kind = r.kind || '';
      var isLunch = (r.title === 'Lunch' || (r.title && r.title.indexOf('Lunch') === 0));
      var tag = kind === 'charge' ? 'CHARGE: ' : (kind === 'break' && !isLunch ? 'BREAK: ' : '');
      var tt = ampm2(r.time);
      font('bold', 12);
      var lines = (LEFT + doc.getTextWidth(tt) + 6 > TAB_X)
        ? layout([{ text: tt + ' \u2013 ', bold: true }, { text: tag + (r.title || ''), bold: false }])
        : layout([{ text: tt, bold: true }, { text: '\t' + tag + (r.title || ''), bold: false }]);
      var body = [];
      (r.lines || []).forEach(function (ln) { if (ln[1]) body.push({ lvl: 1, text: ln[0] ? ln[0] + ': ' + ln[1] : ln[1] }); });
      blockGap();
      need((lines.length - 1) * LINE12 + (body.length ? LINE12 + AFTER : 0));
      draw(lines, y); y += (lines.length - 1) * LINE12;
      body.forEach(function (b, bi) {
        y += (bi === 0 ? LINE12 + AFTER : LINE12);
        need(0);
        var n = bullet(b.lvl, b.text, y);
        y += (n - 1) * LINE12;
      });
    });
    if (!(opts.rows || []).length) { y += LINE12 + AFTER; font('normal', 12); doc.text('No itinerary yet.', LEFT, y); }
    return doc;
  }
  // "8:09 AM" -> "8:09am"; ranges "8:09 AM \u2013 10:55 AM" -> "8:09am \u2013 10:55am"
  function ampm2(t) { return String(t || '').replace(/\s*([AP])M\b/gi, function (_, a) { return a.toLowerCase() + 'm'; }).trim(); }

  root.DDPPdf = { build: build, buildStaff: buildStaff };
})(window);
