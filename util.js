// Shared helpers: DOM builder, date math (plain 'YYYY-MM-DD' strings), timezone helpers, toast, icons.
(function () {
  var CS = (window.CS = window.CS || {});

  // 0 = Sunday ... 6 = Saturday. Change to 0 for Sunday-first calendars.
  CS.WEEK_START = 1;

  // Shared app state (populated by app.js; declared here so every module sees the same object).
  CS.state = {
    api: null, me: null, settings: null, profiles: [], profMap: new Map(), teams: [], teamCaps: new Map(),
    month: null, dataMonth: null, monthAgents: [], realMe: null, preview: null, picks: [], byDay: new Map(), dayCaps: new Map(), monthRow: null, status: null,
    view: 'calendar', tok: 0, unsub: null, ready: false
  };

  /* ---------- DOM ---------- */
  CS.$ = function (sel, root) { return (root || document).querySelector(sel); };

  // h('div', {class:'x', on:{click:fn}, dataset:{a:1}, text:'hi'}, child, [children], 'text')
  CS.h = function (tag, props) {
    var el = document.createElement(tag);
    if (props) {
      for (var k in props) {
        var v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'on') for (var ev in v) el.addEventListener(ev, v[ev]);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'text') el.textContent = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  };
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { append(el, x); });
    else el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  CS.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  CS.debounce = function (fn, ms) {
    var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); };
  };
  CS.reducedMotion = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
  CS.animate = function (el, frames, opts) {
    if (CS.reducedMotion() || !el.animate) return null;
    return el.animate(frames, Object.assign({ duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' }, opts));
  };

  /* ---------- Icons (static trusted markup) ---------- */
  var P = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    chevL: '<path d="M14.5 6l-6 6 6 6"/>',
    chevR: '<path d="M9.5 6l6 6-6 6"/>',
    chevD: '<path d="M6 9.5l6 6 6-6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
    logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h10"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    ban: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.2"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M4 8l8 5.5L20 8"/>'
  };
  CS.icon = function (name, size) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', size || 18);
    s.setAttribute('height', size || 18);
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('class', 'icon');
    s.innerHTML = P[name] || '';
    return s;
  };

  /* ---------- Dates: plain strings, local Date(y, m, d) only ---------- */
  var DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MON_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  CS.DAY_LONG = DAY_LONG; CS.DAY_SHORT = DAY_SHORT; CS.MON_LONG = MON_LONG; CS.MON_SHORT = MON_SHORT;

  var pad = function (n) { return String(n).padStart(2, '0'); };
  CS.pad = pad;
  CS.ymd = function (y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }; // m is 1-based
  CS.parse = function (s) { var a = s.split('-'); return { y: +a[0], m: +a[1], d: +a[2] }; };
  CS.toDate = function (s) { var p = CS.parse(s); return new Date(p.y, p.m - 1, p.d); };
  CS.fromDate = function (dt) { return CS.ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); };
  CS.monthOf = function (s) { return s.slice(0, 8) + '01'; };
  CS.addMonths = function (m, n) { var p = CS.parse(m); return CS.fromDate(new Date(p.y, p.m - 1 + n, 1)); };
  CS.addDays = function (s, n) { var p = CS.parse(s); return CS.fromDate(new Date(p.y, p.m - 1, p.d + n)); };
  CS.daysInMonth = function (m) { var p = CS.parse(m); return new Date(p.y, p.m, 0).getDate(); };
  CS.dow = function (s) { return CS.toDate(s).getDay(); };
  CS.monthDays = function (m) {
    var n = CS.daysInMonth(m), p = CS.parse(m), out = [];
    for (var d = 1; d <= n; d++) out.push(CS.ymd(p.y, p.m, d));
    return out;
  };
  CS.weekdayOrder = function () { var o = []; for (var i = 0; i < 7; i++) o.push((CS.WEEK_START + i) % 7); return o; };
  CS.monthTitle = function (m) { var p = CS.parse(m); return MON_LONG[p.m - 1] + ' ' + p.y; };
  CS.monthName = function (m) { return MON_LONG[CS.parse(m).m - 1]; };
  CS.fmtShort = function (s) { var p = CS.parse(s); return DAY_SHORT[CS.dow(s)] + ' ' + p.d + ' ' + MON_SHORT[p.m - 1]; };   // Tue 14 Jan
  CS.fmtLong = function (s) { var p = CS.parse(s); return DAY_LONG[CS.dow(s)] + ' ' + p.d + ' ' + MON_LONG[p.m - 1]; };    // Tuesday 14 January
  CS.fmtDM = function (s) { var p = CS.parse(s); return p.d + ' ' + MON_SHORT[p.m - 1]; };                                   // 14 Jan

  /* ---------- Timezones ---------- */
  function tzParts(date, tz) {
    var f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    var o = {};
    f.formatToParts(date).forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute };
  }
  CS.validTz = function (tz) { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };
  CS.partsInTz = function (iso, tz) {
    try { return tzParts(new Date(iso), tz); } catch (e) { var d = new Date(iso); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes() }; }
  };
  CS.todayIn = function (tz) {
    var p = CS.partsInTz(new Date().toISOString(), tz);
    return CS.ymd(p.y, p.m, p.d);
  };
  // Wall-clock time in a zone -> UTC Date (two correction passes handle DST edges well enough).
  CS.zonedToUtc = function (p, tz) {
    var want = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi), guess = want;
    for (var i = 0; i < 2; i++) {
      var q = tzParts(new Date(guess), tz);
      guess -= Date.UTC(q.y, q.m - 1, q.d, q.h, q.mi) - want;
    }
    return new Date(guess);
  };
  CS.fmtDateTime = function (iso, tz) { // 1 Jan, 00:00
    if (!iso) return '';
    var p = CS.partsInTz(iso, tz);
    return p.d + ' ' + MON_SHORT[p.m - 1] + ', ' + pad(p.h) + ':' + pad(p.mi);
  };
  CS.fmtDayInTz = function (iso, tz) { var p = CS.partsInTz(iso, tz); return p.d + ' ' + MON_SHORT[p.m - 1]; };
  CS.fmtAt = function (iso, tz) { // Thu 25 Dec at 00:00
    var p = CS.partsInTz(iso, tz);
    return CS.fmtShort(CS.ymd(p.y, p.m, p.d)) + ' at ' + pad(p.h) + ':' + pad(p.mi);
  };
  CS.fmtStamp = function (iso, tz) { // Tue 14 Jan, 09:30
    if (!iso) return '';
    var p = CS.partsInTz(iso, tz), s = CS.ymd(p.y, p.m, p.d);
    return CS.fmtShort(s) + ', ' + pad(p.h) + ':' + pad(p.mi);
  };

  /* ---------- People ---------- */
  CS.initials = function (name) {
    var w = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (!w.length) return '?';
    return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
  };
  CS.hue = function (str) {
    var h = 0, s = String(str || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  };
  CS.avatar = function (name, key, cls) {
    return CS.h('span', { class: 'av ' + (cls || ''), style: '--h:' + CS.hue(key || name), title: name, text: CS.initials(name) });
  };

  /* ---------- Toast ---------- */
  CS.toast = function (msg, type) {
    var box = CS.$('#toasts');
    var t = CS.h('div', { class: 'toast ' + (type || 'info'), role: type === 'error' ? 'alert' : 'status' },
      CS.icon(type === 'error' ? 'x' : 'check', 16), CS.h('span', { text: msg }));
    box.appendChild(t);
    // The container is a manual popover so toasts render above an open <dialog> (top layer).
    if (box.showPopover) { try { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } catch (e) {} }
    var kill = function () {
      t.classList.add('out');
      setTimeout(function () { t.remove(); if (!box.children.length && box.hidePopover) { try { box.hidePopover(); } catch (e) {} } }, 220);
    };
    t.addEventListener('click', kill);
    setTimeout(kill, type === 'error' ? 6000 : 3200);
  };

  /* ---------- View registry (filled by calendar.js / admin.js, used by app.js) ---------- */
  CS.views = {};
  CS.registerView = function (name, v) { CS.views[name] = v; };

  /* ---------- Misc ---------- */
  CS.copyText = async function (text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      var ta = CS.h('textarea', { style: 'position:fixed;opacity:0' }); ta.value = text;
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e2) {}
      ta.remove(); return ok;
    }
  };
  CS.download = function (filename, text, mime) {
    var url = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' }));
    var a = CS.h('a', { href: url, download: filename });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  };
  CS.genPassword = function () {
    var chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = '';
    var buf = new Uint32Array(12); crypto.getRandomValues(buf);
    for (var i = 0; i < 12; i++) out += chars[buf[i] % chars.length];
    return out;
  };
  CS.shake = function (el) { CS.animate(el, [{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }], { duration: 380 }); };
  CS.busy = async function (btn, fn) { // inline saving state on a button
    if (btn.disabled) return;
    btn.disabled = true; btn.classList.add('is-busy');
    try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('is-busy'); }
  };
})();
