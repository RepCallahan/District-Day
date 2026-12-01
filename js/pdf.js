/* Clerk-facing day sheet (PDF) built with bundled jsPDF. By design it contains ONLY, per meeting:
   time, meeting title, description, location. No start/end points, drive times, charger stops, attire, or durations. */
(function (root) {
  'use strict';
  function build(day, meetings, opts) { // meetings: [{time:'9:00 AM', title, desc, addr}]
    var J = root.jspdf.jsPDF, doc = new J({ unit: 'pt', format: 'letter' });
    var W = 612, H = 792, M = 54, y = 0, page = 1, navy = [27, 54, 93], ink = [23, 43, 77], muted = [91, 107, 130], line = [227, 232, 239];
    function header() {
      if (opts.seal) { try { doc.addImage(opts.seal, 'PNG', M, 40, 46, 48); } catch (e) {} }
      doc.setTextColor.apply(doc, navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
      doc.text('Rep. Calvin Callahan', M + 58, 58);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor.apply(doc, muted);
      doc.text('Wisconsin State Assembly \u00b7 35th Assembly District (AD35)', M + 58, 75);
      doc.setDrawColor.apply(doc, navy); doc.setLineWidth(1.2); doc.line(M, 98, W - M, 98);
      y = 122;
    }
    function title() {
      doc.setTextColor.apply(doc, navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
      doc.text('Schedule of District Meetings', M, y); y += 20;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor.apply(doc, ink);
      doc.text('Date: ' + opts.dateLong, M, y); y += 16;
      doc.text('Prepared by: ' + (opts.preparedBy || '________________________'), M, y); y += 16;
      doc.text('Date prepared: ' + opts.prepared, M, y); y += 20;
      doc.setDrawColor.apply(doc, line); doc.setLineWidth(0.8); doc.line(M, y, W - M, y); y += 8;
    }
    function footer() {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor.apply(doc, muted);
      doc.text('Rep. Callahan \u00b7 AD35 \u00b7 District meeting schedule for ' + opts.dateShort, M, H - 30);
      doc.text('Page ' + page, W - M, H - 30, { align: 'right' });
    }
    function newPage() { footer(); doc.addPage(); page++; header(); }
    header(); title();
    var colT = M, colM = M + 72, wM = W - M - colM;
    meetings.forEach(function (m, i) {
      var tl = doc.splitTextToSize(m.title || 'Meeting', wM), dl = m.desc ? doc.splitTextToSize(m.desc, wM) : [], al = m.addr ? doc.splitTextToSize(m.addr, wM - 56) : [];
      var h = 16 * tl.length + (dl.length ? 14 * dl.length + 4 : 0) + (al.length ? 14 * al.length + 4 : 0) + 18;
      if (y + h > H - 70) newPage();
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor.apply(doc, navy); doc.text(m.time, colT, y + 12);
      doc.setFontSize(12); doc.text(tl, colM, y + 12); var yy = y + 12 + 16 * (tl.length - 1);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor.apply(doc, ink);
      if (dl.length) { yy += 17; doc.text(dl, colM, yy); yy += 14 * (dl.length - 1); }
      if (al.length) { yy += 17; doc.setTextColor.apply(doc, muted); doc.text('Location:', colM, yy); doc.setTextColor.apply(doc, ink); doc.text(al, colM + 56, yy); yy += 14 * (al.length - 1); }
      y = yy + 14; doc.setDrawColor.apply(doc, line); doc.line(M, y, W - M, y); y += 10;
    });
    if (!meetings.length) { doc.setTextColor.apply(doc, muted); doc.text('No meetings entered.', M, y + 14); y += 30; }
    // approval block
    if (y > H - 190) newPage();
    y += 18; doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor.apply(doc, navy);
    doc.text("Approval \u2013 Assembly Chief Clerk's Office", M, y); y += 34;
    doc.setDrawColor.apply(doc, ink); doc.setLineWidth(0.8);
    doc.line(M, y, M + 300, y); doc.line(M + 340, y, W - M, y); y += 13;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor.apply(doc, muted);
    doc.text('Approved by (signature and title)', M, y); doc.text('Date', M + 340, y);
    footer();
    return doc;
  }

  /* Staff itinerary PDF: full day sheet staff carry. Includes start/end, leave/arrive,
     drive legs, DC fast charger stops, attire, duration, and per-meeting notes.
     This is a different document from the clerk PDF, which stays meetings-only. */
  function buildStaff(day, plan, opts) {
    var J = root.jspdf.jsPDF, doc = new J({ unit: 'pt', format: 'letter' });
    var W = 612, H = 792, M = 54, y = 0, page = 1, navy = [27, 54, 93], ink = [23, 43, 77], muted = [91, 107, 130], line = [227, 232, 239], green = [4, 120, 87];
    function header() {
      if (opts.seal) { try { doc.addImage(opts.seal, 'PNG', M, 40, 46, 48); } catch (e) {} }
      doc.setTextColor.apply(doc, navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
      doc.text('Rep. Calvin Callahan', M + 58, 58);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor.apply(doc, muted);
      doc.text('Wisconsin State Assembly \u00b7 35th Assembly District (AD35)', M + 58, 75);
      doc.setDrawColor.apply(doc, navy); doc.setLineWidth(1.2); doc.line(M, 98, W - M, 98);
      y = 122;
    }
    function footer() {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor.apply(doc, muted);
      doc.text('Rep. Callahan \u00b7 AD35 \u00b7 Staff itinerary for ' + opts.dateShort + ' \u00b7 Office use only \u2014 not for the Chief Clerk', M, H - 30);
      doc.text('Page ' + page, W - M, H - 30, { align: 'right' });
    }
    function newPage() { footer(); doc.addPage(); page++; header(); }
    function need(hgt) { if (y + hgt > H - 56) newPage(); }
    function wrap(text, width, size) { doc.setFontSize(size || 10.5); return doc.splitTextToSize(String(text || ''), width); }
    header();
    doc.setTextColor.apply(doc, navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
    doc.text('District Day \u2014 Staff itinerary', M, y); y += 16;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor.apply(doc, muted);
    doc.text('Office use only. This sheet has the full travel plan, including notes, attire and charging stops.', M, y); y += 18;
    doc.setFontSize(11); doc.setTextColor.apply(doc, ink);
    [['Date', opts.dateLong], ['Prepared by', opts.preparedBy || '________________________'], ['Date prepared', opts.prepared],
     ['Vehicle', opts.vehicle], ['Start', opts.startLabel + ' \u2014 ' + opts.startAddr], ['Leave start', opts.leaveAt],
     ['End', opts.endLabel + ' \u2014 ' + opts.endAddr], ['Arrive at end', opts.arriveEnd], ['Totals', opts.totals]].forEach(function (row) {
      var val = wrap(row[1], W - M - 130, 11);
      need(14 * val.length + 4);
      doc.setFont('helvetica', 'bold'); doc.setTextColor.apply(doc, muted); doc.setFontSize(10); doc.text(row[0], M, y);
      doc.setFont('helvetica', 'normal'); doc.setTextColor.apply(doc, ink); doc.setFontSize(11); doc.text(val, M + 120, y);
      y += 14 * val.length + 2;
    });
    y += 6; doc.setDrawColor.apply(doc, line); doc.setLineWidth(0.8); doc.line(M, y, W - M, y); y += 14;

    (opts.rows || []).forEach(function (r) {
      var wMain = W - M - 78;
      var titleLines = wrap(r.title, wMain, 12);
      var body = [];
      (r.lines || []).forEach(function (ln) {
        var label = ln[0], text = ln[1]; if (!text) return;
        var wrapped = wrap(text, label ? wMain - 70 : wMain, 10.5);
        body.push({ label: label, lines: wrapped });
      });
      var hgt = 16 * titleLines.length + 16 + body.reduce(function (a, b) { return a + 14 * b.lines.length + 2; }, 0) + 12;
      need(Math.min(hgt, 200));
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor.apply(doc, navy);
      var timeLines = wrap(r.time, 70, 10);
      doc.text(timeLines, M, y + 12);
      var kind = r.kind || '';
      if (kind === 'charge') { doc.setTextColor.apply(doc, green); doc.setFontSize(9); doc.text('CHARGE', M + 78, y + 12); }
      if (kind === 'break') { doc.setTextColor.apply(doc, navy); doc.setFontSize(9); doc.text((r.title === 'Lunch' || (r.title && r.title.indexOf('Lunch') === 0)) ? 'LUNCH' : 'BREAK', M + 78, y + 12); }
      doc.setTextColor.apply(doc, navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
      var tx = (kind === 'charge' || kind === 'break') ? M + 130 : M + 78;
      doc.text(titleLines, tx, y + 12);
      var yy = y + 12 + 16 * Math.max(titleLines.length, timeLines.length) - 4;
      body.forEach(function (b) {
        yy += 14;
        if (yy > H - 56) { y = yy; newPage(); yy = y + 12; }
        if (b.label) {
          doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor.apply(doc, muted);
          doc.text(b.label, M + 78, yy);
          doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor.apply(doc, ink);
          doc.text(b.lines, M + 148, yy);
        } else {
          doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor.apply(doc, ink);
          doc.text(b.lines, M + 78, yy);
        }
        yy += 14 * (b.lines.length - 1);
      });
      y = yy + 12; doc.setDrawColor.apply(doc, line); doc.line(M, y, W - M, y); y += 10;
    });
    if (!(opts.rows || []).length) { doc.setTextColor.apply(doc, muted); doc.text('No itinerary yet.', M, y + 14); }
    footer();
    return doc;
  }
  root.DDPPdf = { build: build, buildStaff: buildStaff };
})(window);
