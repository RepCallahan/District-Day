/* iCalendar (.ics) export: America/Chicago with a VTIMEZONE, importable into Apple Calendar. */
(function (root) {
  'use strict';
  var TZ = 'America/Chicago';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) { return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function fold(line) { // 75 octets max per line, continuation lines start with a space
    var enc = new TextEncoder(), out = [], cur = '', bytes = 0;
    for (var ch of line) {
      var b = enc.encode(ch).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function local(dateStr, minutes) { // 'YYYY-MM-DD' + minutes since midnight (may overflow) -> 'YYYYMMDDTHHMMSS'
    var p = dateStr.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 0, Math.round(minutes), 0));
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + '00';
  }
  var VTZ = [
    'BEGIN:VTIMEZONE', 'TZID:' + TZ, 'X-LIC-LOCATION:' + TZ,
    'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0600', 'TZOFFSETTO:-0500', 'TZNAME:CDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0600', 'TZNAME:CST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD',
    'END:VTIMEZONE'];
  function stamp() { var d = new Date(); return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'; }

  /* events: [{uid, title, desc, loc, start(min), end(min), alarm(min before)|null, cat}] */
  function build(day, events) {
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rep. Callahan Office//District Day Planner demo v1//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:' + esc('District Day ' + day.date), 'X-WR-TIMEZONE:' + TZ].concat(VTZ);
    var ds = stamp();
    events.forEach(function (e) {
      L.push('BEGIN:VEVENT', 'UID:' + e.uid + '@district-day-planner.demo', 'DTSTAMP:' + ds,
        'DTSTART;TZID=' + TZ + ':' + local(day.date, e.start), 'DTEND;TZID=' + TZ + ':' + local(day.date, Math.max(e.end, e.start + 1)),
        'SUMMARY:' + esc(e.title));
      if (e.desc) L.push('DESCRIPTION:' + esc(e.desc));
      if (e.loc) L.push('LOCATION:' + esc(e.loc));
      if (e.cat) L.push('CATEGORIES:' + esc(e.cat));
      L.push('TRANSP:' + (e.cat === 'Meeting' ? 'OPAQUE' : 'OPAQUE'), 'STATUS:CONFIRMED');
      if (e.alarm != null) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(e.title), 'TRIGGER:-PT' + e.alarm + 'M', 'END:VALARM');
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }
  /* strict-ish validator used by the tests (and shown in the app as "ICS check") */
  function validate(text) {
    var errs = [];
    if (text.indexOf('\r\n') < 0 || /[^\r]\n/.test(text)) errs.push('lines must end with CRLF');
    var raw = text.split('\r\n'); if (raw[raw.length - 1] === '') raw.pop();
    var enc = new TextEncoder();
    raw.forEach(function (l, i) { if (enc.encode(l).length > 75) errs.push('line ' + (i + 1) + ' longer than 75 octets'); });
    var lines = []; raw.forEach(function (l) { if (l[0] === ' ' && lines.length) lines[lines.length - 1] += l.slice(1); else lines.push(l); });
    var stack = [], ev = 0, cur = null;
    lines.forEach(function (l) {
      var m = /^(BEGIN|END):(.+)$/.exec(l);
      if (m) {
        if (m[1] === 'BEGIN') { stack.push(m[2]); if (m[2] === 'VEVENT') { cur = {}; ev++; } }
        else { var t = stack.pop(); if (t !== m[2]) errs.push('mismatched END:' + m[2]); if (m[2] === 'VEVENT') { ['UID', 'DTSTAMP', 'DTSTART', 'DTEND', 'SUMMARY'].forEach(function (k) { if (!cur[k]) errs.push('VEVENT missing ' + k); }); if (cur.DTSTART && cur.DTEND && cur.DTEND <= cur.DTSTART) errs.push('DTEND not after DTSTART'); cur = null; } }
      } else if (cur) { var p = /^([A-Z-]+)(;[^:]*)?:(.*)$/.exec(l); if (p) { cur[p[1]] = p[3]; if (p[1] === 'DTSTART' || p[1] === 'DTEND') { if (p[2] !== ';TZID=' + TZ) errs.push(p[1] + ' lacks TZID'); } } }
    });
    if (stack.length) errs.push('unclosed ' + stack.join(','));
    if (lines[0] !== 'BEGIN:VCALENDAR' || lines[lines.length - 1] !== 'END:VCALENDAR') errs.push('not wrapped in VCALENDAR');
    if (!lines.some(function (l) { return l === 'VERSION:2.0'; })) errs.push('missing VERSION');
    if (!lines.some(function (l) { return l === 'TZID:' + TZ; })) errs.push('missing VTIMEZONE');
    return { ok: !errs.length, errors: errs, events: ev };
  }
  root.DDPIcs = { build: build, validate: validate, local: local, TZ: TZ };
})(window);
