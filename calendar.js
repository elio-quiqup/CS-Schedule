// Calendar view (agents and admins): summary card, month grid, day sheet, pick/unpick with optimistic UI.
(function () {
  var CS = window.CS, h = CS.h, $ = CS.$, S = CS.state;

  var root, summaryEl, bannerEl, wrapEl, g, sel, popDay = null;

  /* ---------- Per-day state ---------- */
  // state is the visual state: mine | dim (past) | blocked (cap 0) | full | available.
  // lockMsg (agents only): the date looks normal but cannot be picked right now (window not open, locked in...).
  function info(day, today, w, my) {
    var admin = CS.isAdmin();
    var cap = CS.capFor(day), picks = CS.picksOn(day), n = picks.length, note = (CS.dayCapRow(day, '') || {}).note || '';
    var tm = (S.me && S.me.team) || '', tcap = tm ? CS.teamCapFor(day, tm) : null, tn = tm ? CS.picksOnTeam(day, tm).length : 0;
    var state, reason = '', fullLabel = 'Full', lockMsg = '';
    if (my && my.day === day) state = 'mine';
    else if (day < today) { state = 'dim'; reason = 'This date has passed.'; }
    else if (cap === 0) { state = 'blocked'; reason = 'This date is closed for everyone' + (note ? ': ' + note : '.'); }
    else if (n >= cap) { state = 'full'; reason = 'This date is full.'; }
    else if (tcap != null && tn >= tcap) { state = 'full'; fullLabel = 'Full for ' + tm; reason = 'That date is full for the ' + tm + ' team.'; }
    else state = 'available';
    if (!admin && state === 'available') {
      if (!w) lockMsg = 'Loading';
      else if (!CS.eligible(S.me.id)) lockMsg = "You're not on the list to pick a day off for " + CS.monthName(S.month) + '. Ask your team lead.';
      else if (!w.open) lockMsg = w.kind === 'soon' ? w.text : w.kind === 'locked' ? 'Picking is locked' : 'Picking is closed';
      else if (my && !(S.settings && S.settings.allow_change)) lockMsg = 'Your pick is locked in. Ask your team lead to change it.';
    }
    var left = cap - n; if (!admin && tcap != null) left = Math.min(left, tcap - tn);
    var teams = (admin ? S.teams.map(function (t) { return t.name; }) : tm ? [tm] : []).map(function (t) {
      return { team: t, cap: CS.teamCapFor(day, t), n: CS.picksOnTeam(day, t).length };
    }).filter(function (t) { return t.cap != null; });
    var act = admin || (!lockMsg && (state !== 'dim' || n > 0));
    return { day: day, cap: cap, picks: picks, n: n, note: note, state: state, reason: reason, fullLabel: fullLabel, teams: teams, lockMsg: lockMsg, left: left, act: act };
  }
  var STATE_WORD = { available: 'available', mine: 'your day off', full: 'full', blocked: 'closed for everyone', dim: 'past' };

  /* ---------- Cells (structure built by the shared grid; this only patches content) ---------- */
  // Wider screens give cells room for more avatars.
  function avLimit() { var w = window.innerWidth; return w >= 1700 ? 8 : w >= 1400 ? 6 : w >= 1100 ? 4 : 3; }
  var lastAv = 0;

  function cellInit(c) {
    c.cap = h('span', { class: 'd-cap' }); c.av = h('span', { class: 'd-av' }); c.tag = h('span', { class: 'd-tag' });
    c.team = h('span', { class: 'd-team' }); c.fill = h('i');
    c.el.append(h('span', { class: 'd-top' }, c.num, c.cap), c.av, c.team, h('span', { class: 'd-foot' }, c.tag, h('span', { class: 'd-bar' }, c.fill)));
  }

  function updateCells() {
    var loading = CS.isLoading(), today = CS.today(), w = loading ? null : CS.windowInfo(), my = loading ? null : CS.myPick();
    var names = CS.canSeeNames(), avMax = avLimit();
    g.el.classList.toggle('is-loading', loading);
    wrapEl.classList.toggle('not-eligible', !loading && !CS.isAdmin() && !CS.eligible(S.me.id));
    g.cells.forEach(function (c) {
      if (!c.inMonth) return;
      var el = c.el, base = (c.day === today ? ' is-today' : '') + (el.classList.contains('is-selected') ? ' is-selected' : '');
      if (loading) { el.className = 'day is-skel' + base; el.setAttribute('aria-label', CS.fmtLong(c.day) + ', loading'); el.setAttribute('aria-disabled', 'true'); el.removeAttribute('title'); c.sig = ''; return; }
      var i = info(c.day, today, w, my);
      c.info = i;
      var tsig = i.teams.map(function (t) { return t.team + t.n + '/' + t.cap; }).join();
      var sig = [i.state, i.n, i.cap, i.left, i.fullLabel, tsig, avMax, names ? i.picks.map(function (p) { return p.user_id; }).join() : ''].join('|');
      el.className = 'day is-' + i.state + base + (i.n ? ' has-picks' : '') + (i.lockMsg ? ' is-locked' : '') + (i.act ? ' is-act' : '');
      el.setAttribute('aria-disabled', i.act || i.lockMsg ? 'false' : 'true'); // locked cells stay tappable to explain why
      if (i.lockMsg) el.title = i.lockMsg; else el.removeAttribute('title');
      el.setAttribute('aria-label', CS.fmtLong(c.day) + (c.day === today ? ' (today)' : '') + ', ' + (i.cap === 0 ? 'closed for everyone' : i.n + ' of ' + i.cap + ' taken') + i.teams.map(function (t) { return ', ' + t.team + ' team ' + t.n + ' of ' + t.cap; }).join('') + ', ' + (i.state === 'full' ? i.fullLabel.toLowerCase() : STATE_WORD[i.state]) + (i.lockMsg ? ', ' + i.lockMsg.toLowerCase() : ''));
      if (sig === c.sig) return;
      c.sig = sig;
      c.cap.textContent = i.cap === 0 ? '' : i.state === 'available' ? i.left + ' left' : i.n + '/' + i.cap;
      c.fill.style.setProperty('--p', i.cap ? Math.min(1, i.n / i.cap) : 0);
      CS.clear(c.av);
      if (names) {
        i.picks.slice(0, avMax).forEach(function (p) { c.av.appendChild(CS.avatar(CS.nameOf(p.user_id), p.user_id, 'xs')); });
        if (i.picks.length > avMax) c.av.appendChild(h('span', { class: 'av xs more', text: '+' + (i.picks.length - avMax) }));
      }
      CS.clear(c.team);
      i.teams.forEach(function (t) { c.team.appendChild(h('span', { class: 'tchip' + (t.n >= t.cap ? ' is-full' : ''), text: t.team + ' ' + t.n + '/' + t.cap })); });
      CS.clear(c.tag);
      if (i.state === 'mine') c.tag.append(CS.icon('check', 12), h('span', { text: 'Your day' }));
      else if (i.state === 'full') c.tag.append(h('span', { text: i.fullLabel }));
      else if (i.state === 'blocked') c.tag.append(CS.icon('ban', 12), h('span', { text: 'Closed' }));
      if (popDay === c.day && i.state === 'mine') {
        popDay = null; el.classList.add('pop');
        el.addEventListener('animationend', function () { el.classList.remove('pop'); }, { once: true });
      }
    });
  }

  // Gentle banner when agents cannot pick yet / any more.
  function renderBanner() {
    var w = CS.isLoading() ? null : CS.windowInfo(), st = S.status, tz = CS.tz(), msg = '';
    if (w && !w.open) {
      if (w.kind === 'soon') msg = 'Picking opens ' + CS.fmtAt(st.opens_at, tz);
      else if (w.kind === 'locked') msg = 'Picking is locked by your team lead.';
      else msg = st.closes_at ? 'Picking closed on ' + CS.fmtAt(st.closes_at, tz) : 'Picking is closed for this month.';
      if (CS.isAdmin()) msg += '. This applies to agents; you can still edit capacity.';
      else if (w.kind === 'soon') msg += '. Dates below are for preview only.';
    }
    bannerEl.hidden = !msg;
    if (msg) { CS.clear(bannerEl); bannerEl.append(CS.icon('cal', 16), h('span', { text: msg })); }
  }

  /* ---------- Summary card ---------- */
  var sumKey = '';
  function renderSummary() {
    var my0 = CS.myPick(), w0 = CS.windowInfo();
    var key = [CS.isLoading(), S.month, my0 && my0.day, w0 && w0.text, S.settings && S.settings.allow_change, S.me && S.me.id, CS.eligible(S.me.id), !!S.preview].join('|');
    if (key === sumKey) return; // only rebuild (and replay the pop) when something visible changed
    sumKey = key;
    CS.clear(summaryEl);
    var mname = CS.monthName(S.month);
    if (CS.isLoading()) {
      summaryEl.append(h('div', { class: 'skel tile-skel' }), h('div', { class: 'grow' }, h('div', { class: 'skel line' }), h('div', { class: 'skel line short' })));
      return;
    }
    var my = CS.myPick(), w = CS.windowInfo(), listed = CS.eligible(S.me.id), pv = !!S.preview, canEdit = !!(w && w.open && S.settings.allow_change && listed);
    summaryEl.classList.toggle('is-info', !my && !listed);
    var tile, title, sub, actions = null;
    if (my) {
      var p = CS.parse(my.day);
      tile = h('div', { class: 'date-tile', 'aria-hidden': 'true' }, h('span', { class: 'dt-dow', text: CS.DAY_SHORT[CS.dow(my.day)] }), h('span', { class: 'dt-day', text: p.d }), h('span', { class: 'dt-mon', text: CS.MON_SHORT[p.m - 1] }));
      title = CS.fmtLong(my.day);
      sub = canEdit ? 'Your day off for ' + mname + '. You can still change it while picking is open.' : (w && w.open ? 'Your pick is locked in. Ask your team lead if you need to change it.' : 'Your day off for ' + mname + '.');
      if (canEdit) actions = h('div', { class: 'row gap' },
        h('button', { type: 'button', class: 'btn ghost', text: 'Change', disabled: pv, title: pv ? 'Preview is read-only' : null, on: { click: nudge } }),
        h('button', { type: 'button', class: 'btn ghost danger-text', text: 'Cancel', disabled: pv, title: pv ? 'Preview is read-only' : null, on: { click: cancelMine } }));
    } else if (!listed) {
      tile = h('div', { class: 'date-tile empty info', 'aria-hidden': 'true' }, CS.icon('info', 26));
      title = "You're not on the list to pick a day off for " + mname;
      sub = 'Your team lead chooses who can pick each month. Ask them if you think this is a mistake.';
    } else {
      tile = h('div', { class: 'date-tile empty', 'aria-hidden': 'true' }, CS.icon('cal', 26));
      if (w && w.open) { title = 'Pick 1 day off for ' + mname; sub = 'Choose any open date below' + (S.status.closes_at ? '. Picking closes ' + CS.fmtDayInTz(S.status.closes_at, CS.tz()) + '.' : '.'); }
      else if (w && w.kind === 'soon') { title = 'Picking opens ' + CS.fmtDayInTz(S.status.opens_at, CS.tz()); sub = 'You will be able to pick 1 day off for ' + mname + ' then.'; }
      else { title = 'No day off picked for ' + mname; sub = w && w.kind === 'locked' ? 'Picking is locked. Ask your team lead.' : 'Picking is closed for this month.'; }
    }
    summaryEl.append(tile, h('div', { class: 'grow' }, h('p', { class: 'eyebrow', text: 'Your day off' }), h('h2', { class: 'sum-title', text: title }), h('p', { class: 'muted', text: sub })));
    if (actions) summaryEl.append(actions);
    if (my && S.me) summaryEl.classList.add('has-pick'); else summaryEl.classList.remove('has-pick');
  }

  function nudge() {
    wrapEl.scrollIntoView({ behavior: CS.reducedMotion() ? 'auto' : 'smooth', block: 'center' });
    g.el.classList.remove('nudge'); void g.el.offsetWidth; g.el.classList.add('nudge');
    CS.toast('Tap an open date to move your day off.', 'info');
  }

  /* ---------- Day sheet ---------- */
  function openDay(day) {
    var c = g.cells.find(function (x) { return x.day === day; }); if (!c || !c.info) return;
    var i = c.info, names = CS.canSeeNames(), my = CS.myPick(), moving = my && my.day !== day, wOpen0 = CS.windowInfo() && CS.windowInfo().open;
    var body = h('div', { class: 'stack' });
    body.append(h('div', { class: 'sheet-meta' },
      h('span', { class: 'chip ' + (i.state === 'available' ? 'accent' : i.state === 'mine' ? 'accent solid' : ''), text: i.state === 'mine' ? 'Your day off' : i.state === 'available' ? 'Available' : i.state === 'full' ? i.fullLabel : i.state === 'blocked' ? 'Closed for everyone' : 'Past' }),
      i.cap ? h('span', { class: 'muted', text: i.n + ' of ' + i.cap + ' taken' }) : null));
    if (i.cap) body.append(h('div', { class: 'd-bar big' }, h('i', { style: '--p:' + Math.min(1, i.n / i.cap) })));
    if (i.teams.length) body.append(h('div', { class: 'chips' }, i.teams.map(function (t) { return h('span', { class: 'tchip' + (t.n >= t.cap ? ' is-full' : ''), text: t.team + ' ' + t.n + ' / ' + t.cap }); })));
    if (i.note) body.append(h('p', { class: 'note', text: i.note }));
    if (i.picks.length) {
      body.append(h('div', null, h('p', { class: 'eyebrow', text: i.n === 1 ? 'Already off' : 'Already off (' + i.n + ')' }),
        names ? h('ul', { class: 'people' }, i.picks.map(function (p) {
          var nm = CS.nameOf(p.user_id);
          return h('li', null, CS.avatar(nm, p.user_id), h('span', { text: nm + (S.me && p.user_id === S.me.id ? ' (you)' : '') }));
        })) : h('p', { class: 'muted', text: 'Names are hidden by your team lead.' })));
    } else if (i.state === 'available') body.append(h('p', { class: 'muted', text: 'Nobody has taken this day yet.' }));
    if (i.state === 'available' && !wOpen0) body.append(h('p', { class: 'muted', text: 'Picking is not open for agents right now (' + (CS.windowInfo() ? CS.windowInfo().text : '') + ').' }));
    if (i.reason && i.state !== 'available') body.append(h('p', { class: 'muted', text: i.reason }));

    var actions = [{ label: 'Close', kind: 'ghost' }];
    var wOpen = CS.windowInfo() && CS.windowInfo().open;
    var pvLabel = S.preview ? "Preview — you're viewing as " + (S.preview.generic ? 'a generic agent' : (S.me.full_name || '').split(' ')[0]) : null;
    if (i.state === 'available' && wOpen) actions = [{ label: 'Not now', kind: 'ghost' }, { label: pvLabel || (moving ? 'Move my day off here' : 'Take this day off'), kind: 'primary', disabled: !!pvLabel, onClick: function () { doPick(day); } }];
    else if (i.state === 'mine' && S.settings.allow_change && CS.windowInfo() && CS.windowInfo().open) actions = [{ label: 'Close', kind: 'ghost' }, { label: pvLabel || 'Cancel my day off', kind: 'danger', disabled: !!pvLabel, onClick: function () { doUnpick(); } }];
    var m;
    if (CS.isAdmin()) { // admins can change this date's capacity right from the sheet
      var ed = CS.capEditor(day, { inlineSave: true, onSaved: function () { m.close(); } });
      body.append(h('hr', { class: 'sheet-sep' }), h('div', null, h('p', { class: 'eyebrow', text: 'Capacity for this date' }), ed.el));
    }
    m = CS.modal({
      wide: CS.isAdmin(),
      title: i.state === 'available' ? (moving ? 'Move your day off to ' : 'Take ') + CS.fmtShort(day) + (moving ? '?' : ' as your day off?') : CS.fmtLong(day),
      body: body, actions: actions, onClose: function () { var el = g.cells.find(function (x) { return x.day === day; }); if (el) el.el.focus(); }
    });
  }

  /* ---------- Mutations (optimistic with rollback) ---------- */
  async function doPick(day) {
    if (S.preview) return CS.toast('Preview only. Nothing was changed.', 'info');
    var prev = S.picks, month = S.month;
    S.picks = prev.filter(function (p) { return p.user_id !== S.me.id; }).concat({ id: 'tmp', user_id: S.me.id, month: month, day: day, created_at: new Date().toISOString() });
    CS.reindex(); popDay = day; refresh();
    try {
      await S.api.pickDay(day);
      CS.toast(CS.fmtShort(day) + ' is your day off.', 'success');
    } catch (e) {
      S.picks = prev; CS.reindex(); popDay = null; refresh(); CS.toast(e.message, 'error');
    }
    CS.loadMonth();
  }
  async function doUnpick() {
    if (S.preview) return CS.toast('Preview only. Nothing was changed.', 'info');
    var prev = S.picks, month = S.month;
    S.picks = prev.filter(function (p) { return p.user_id !== S.me.id; }); CS.reindex(); refresh();
    try { await S.api.unpick(month); CS.toast('Your day off was cancelled.', 'success'); }
    catch (e) { S.picks = prev; CS.reindex(); refresh(); CS.toast(e.message, 'error'); }
    CS.loadMonth();
  }
  async function cancelMine() {
    if (await CS.confirm('Cancel your day off?', 'Your day off on ' + CS.fmtLong(CS.myPick().day) + ' will be released for others.', 'Cancel my day off', 'danger')) doUnpick();
  }

  function refresh() { renderBanner(); renderSummary(); updateCells(); }

  /* ---------- View ---------- */
  function onSel(days) {
    if (days.length) CS.selBar.show(days.length, { edit: function () { CS.bulkCapEditor(days, function () { sel.clear(); }); }, clear: function () { sel.clear(); }, details: function () { openDay(days[0]); } });
    else CS.selBar.hide();
  }

  function init() {
    root = $('#v-calendar');
    summaryEl = h('section', { class: 'card summary', 'aria-live': 'polite' });
    bannerEl = h('div', { class: 'banner', role: 'status', hidden: true });
    wrapEl = h('section', { class: 'card cal', 'aria-label': 'Month calendar' });
    g = CS.makeGrid({ label: function (m) { return CS.monthTitle(m) + ' calendar'; }, cellInit: cellInit });
    sel = CS.isAdmin() ? CS.makeSelection(g, { onChange: onSel, onOpen: openDay }) : null;
    var legend = h('ul', { class: 'legend' },
      [['available', 'Available'], ['mine', 'Your pick'], ['full', 'Full'], ['blocked', 'Closed for everyone'], ['dim', 'Past']].map(function (l) {
        return h('li', null, h('span', { class: 'sw ' + l[0] }), l[1]);
      }), h('li', null, h('span', { class: 'sw today' }), 'Today'));
    wrapEl.append(bannerEl, g.root);
    root.append(summaryEl, wrapEl, legend);
    window.addEventListener('resize', CS.debounce(function () { if (g && avLimit() !== lastAv) { lastAv = avLimit(); updateCells(); } }, 150));
    wrapEl.addEventListener('click', function (e) {
      if (sel) return; // admins: selection handles clicks; Day details opens the sheet
      var b = e.target.closest('.day'); if (!b || b.disabled || b.dataset.i === undefined) return;
      var c = g.cells[+b.dataset.i]; if (!c || !c.inMonth || !c.info) return;
      g.setRoving(c.i);
      if (c.info.lockMsg) { CS.toast(c.info.lockMsg, 'info'); return; }
      if (c.info.act) openDay(c.day);
    });
  }

  CS.registerView('calendar', {
    render: function (o) {
      o = o || {};
      if (!root) init();
      if (g.month !== S.month) { if (sel) sel.clear(); g.build(S.month, o.monthChanged ? o.dir : 0); }
      else if (o.viewChanged && g.firstDone && g.el && !o.first) g.enter();
      renderBanner(); renderSummary(); updateCells();
      if (sel) sel.paint();
    },
    clearSelection: function () { if (sel) sel.clear(); },
    reset: function () { if (sel) sel.clear(); if (g) g.reset(); root = null; g = null; sel = null; sumKey = ''; CS.clear($('#v-calendar')); }
  });
})();
