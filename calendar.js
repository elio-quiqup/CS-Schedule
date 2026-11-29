// Calendar view (agents and admins): summary card, month grid, day sheet, pick/unpick with optimistic UI.
(function () {
  var CS = window.CS, h = CS.h, $ = CS.$, S = CS.state;

  var root, summaryEl, wrapEl, gridEl, cells = [], built = null, firstDone = false, focusIdx = 0, popDay = null;

  /* ---------- Per-day state ---------- */
  function info(day, today, w, my) {
    var cap = CS.capFor(day), picks = CS.picksOn(day), n = picks.length, note = (CS.dayCapRow(day, '') || {}).note || '';
    var tm = (S.me && S.me.team) || '', tcap = tm ? CS.teamCapFor(day, tm) : null, tn = tm ? CS.picksOnTeam(day, tm).length : 0;
    var open = !!(w && w.open), past = day < today, state, reason = '', fullLabel = 'Full';
    if (my && my.day === day) state = 'mine';
    else if (cap === 0) { state = 'blocked'; reason = 'This date is blocked' + (note ? ': ' + note : '.'); }
    else if (n >= cap) { state = 'full'; reason = 'This date is full.'; }
    else if (tcap != null && tn >= tcap) { state = 'full'; fullLabel = 'Full for ' + tm; reason = 'That date is full for the ' + tm + ' team.'; }
    else if (past) { state = 'dim'; reason = 'This date has passed.'; }
    else if (!open) { state = 'dim'; reason = w ? (w.kind === 'soon' ? 'Picking is not open yet.' : w.kind === 'locked' ? 'Picking is locked for this month.' : 'Picking is closed for this month.') : 'Loading'; }
    else if (my && !(S.settings && S.settings.allow_change)) { state = 'dim'; reason = 'Your pick is locked in. Ask your team lead to change it.'; }
    else state = 'available';
    // team caps worth showing: the agent's own team, or every team that has a cap for admins
    var teams = (CS.isAdmin() ? S.teams.map(function (t) { return t.name; }) : tm ? [tm] : []).map(function (t) {
      return { team: t, cap: CS.teamCapFor(day, t), n: CS.picksOnTeam(day, t).length };
    }).filter(function (t) { return t.cap != null; });
    return { day: day, cap: cap, picks: picks, n: n, note: note, state: state, reason: reason, fullLabel: fullLabel, teams: teams };
  }
  var STATE_WORD = { available: 'available', mine: 'your day off', full: 'full', blocked: 'blocked', dim: 'not available' };

  /* ---------- Grid ---------- */
  function buildGrid(dir) {
    var first = S.month, lead = (CS.dow(first) - CS.WEEK_START + 7) % 7, start = CS.addDays(first, -lead);
    var grid = h('div', { class: 'cal-grid' + (firstDone ? '' : ' enter'), role: 'group', 'aria-label': CS.monthTitle(first) + ' calendar' });
    cells = [];
    var total = Math.ceil((lead + CS.daysInMonth(first)) / 7) * 7; // 5 or 6 week rows
    for (var i = 0; i < total; i++) {
      var day = CS.addDays(start, i), inMonth = CS.monthOf(day) === first;
      var c = { day: day, inMonth: inMonth, sig: '' };
      c.el = h('button', { type: 'button', class: 'day' + (inMonth ? '' : ' is-other'), 'data-i': i, style: '--i:' + i, tabindex: -1, disabled: !inMonth });
      c.num = h('span', { class: 'd-num', text: CS.parse(day).d });
      c.cap = h('span', { class: 'd-cap' });
      c.av = h('span', { class: 'd-av' });
      c.tag = h('span', { class: 'd-tag' });
      c.team = h('span', { class: 'd-team' });
      c.fill = h('i');
      c.el.append(h('span', { class: 'd-top' }, c.num, c.cap));
      if (inMonth) c.el.append(c.av, c.team, h('span', { class: 'd-foot' }, c.tag, h('span', { class: 'd-bar' }, c.fill)));
      cells.push(c); grid.appendChild(c.el);
    }
    var old = gridEl;
    gridEl = grid;
    if (old) old.replaceWith(grid); else wrapEl.appendChild(grid);
    if (dir) CS.animate(grid, [{ opacity: 0, transform: 'translateX(' + (dir > 0 ? 36 : -36) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
    built = first; firstDone = true;
    setTimeout(function () { grid.classList.remove('enter'); }, 1200);
    var t = CS.today(), ti = cells.findIndex(function (c) { return c.day === t && c.inMonth; });
    focusIdx = ti >= 0 ? ti : cells.findIndex(function (c) { return c.inMonth; });
    setRoving(focusIdx);
  }

  function setRoving(i) {
    cells.forEach(function (c, k) { if (c.inMonth) c.el.tabIndex = k === i ? 0 : -1; });
    focusIdx = i;
  }

  function updateCells() {
    var loading = CS.isLoading(), today = CS.today(), w = loading ? null : CS.windowInfo(), my = loading ? null : CS.myPick();
    var names = CS.canSeeNames();
    gridEl.classList.toggle('is-loading', loading);
    cells.forEach(function (c) {
      if (!c.inMonth) return;
      var el = c.el;
      el.classList.toggle('is-today', c.day === today);
      if (loading) { el.className = 'day is-skel' + (c.day === today ? ' is-today' : ''); el.setAttribute('aria-label', CS.fmtLong(c.day) + ', loading'); el.setAttribute('aria-disabled', 'true'); return; }
      var i = info(c.day, today, w, my);
      c.info = i;
      var tsig = i.teams.map(function (t) { return t.team + t.n + '/' + t.cap; }).join();
      var sig = [i.state, i.n, i.cap, i.fullLabel, tsig, names ? i.picks.map(function (p) { return p.user_id; }).join() : ''].join('|');
      el.className = 'day is-' + i.state + (c.day === today ? ' is-today' : '') + (i.n ? ' has-picks' : '');
      el.setAttribute('aria-disabled', i.state === 'available' || i.state === 'mine' || i.n ? 'false' : 'true');
      el.setAttribute('aria-label', CS.fmtLong(c.day) + (c.day === today ? ' (today)' : '') + ', ' + (i.cap === 0 ? 'blocked' : i.n + ' of ' + i.cap + ' taken') + i.teams.map(function (t) { return ', ' + t.team + ' team ' + t.n + ' of ' + t.cap; }).join('') + ', ' + (i.state === 'full' ? i.fullLabel.toLowerCase() : STATE_WORD[i.state]));
      if (sig === c.sig) return;
      c.sig = sig;
      c.cap.textContent = i.cap === 0 ? '' : i.n + '/' + i.cap;
      c.fill.style.setProperty('--p', i.cap ? Math.min(1, i.n / i.cap) : 0);
      CS.clear(c.av);
      if (names) {
        i.picks.slice(0, 3).forEach(function (p) { c.av.appendChild(CS.avatar(CS.nameOf(p.user_id), p.user_id, 'xs')); });
        if (i.picks.length > 3) c.av.appendChild(h('span', { class: 'av xs more', text: '+' + (i.picks.length - 3) }));
      }
      CS.clear(c.team);
      i.teams.forEach(function (t) { c.team.appendChild(h('span', { class: 'tchip' + (t.n >= t.cap ? ' is-full' : ''), text: t.team + ' ' + t.n + '/' + t.cap })); });
      CS.clear(c.tag);
      if (i.state === 'mine') c.tag.append(CS.icon('check', 12), h('span', { text: 'Your day' }));
      else if (i.state === 'full') c.tag.append(h('span', { text: i.fullLabel }));
      else if (i.state === 'blocked') c.tag.append(CS.icon('ban', 12), h('span', { text: 'Blocked' }));
      if (popDay === c.day && i.state === 'mine') {
        popDay = null; el.classList.add('pop');
        el.addEventListener('animationend', function () { el.classList.remove('pop'); }, { once: true });
      }
    });
  }

  function onGridKey(e) {
    var i = +(e.target.dataset && e.target.dataset.i);
    if (isNaN(i)) return;
    var t = null;
    if (e.key === 'ArrowRight') t = i + 1; else if (e.key === 'ArrowLeft') t = i - 1;
    else if (e.key === 'ArrowDown') t = i + 7; else if (e.key === 'ArrowUp') t = i - 7;
    else if (e.key === 'Home') t = cells.findIndex(function (c) { return c.inMonth; });
    else if (e.key === 'End') t = cells.length - 1 - cells.slice().reverse().findIndex(function (c) { return c.inMonth; });
    else if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault(); CS.setMonth(CS.addMonths(S.month, e.key === 'PageDown' ? 1 : -1)); return;
    } else return;
    e.preventDefault();
    if (cells[t] && cells[t].inMonth) { setRoving(t); cells[t].el.focus(); }
  }

  /* ---------- Summary card ---------- */
  var sumKey = '';
  function renderSummary() {
    var my0 = CS.myPick(), w0 = CS.windowInfo();
    var key = [CS.isLoading(), S.month, my0 && my0.day, w0 && w0.text, S.settings && S.settings.allow_change].join('|');
    if (key === sumKey) return; // only rebuild (and replay the pop) when something visible changed
    sumKey = key;
    CS.clear(summaryEl);
    var mname = CS.monthName(S.month);
    if (CS.isLoading()) {
      summaryEl.append(h('div', { class: 'skel tile-skel' }), h('div', { class: 'grow' }, h('div', { class: 'skel line' }), h('div', { class: 'skel line short' })));
      return;
    }
    var my = CS.myPick(), w = CS.windowInfo(), canEdit = !!(w && w.open && S.settings.allow_change);
    var tile, title, sub, actions = null;
    if (my) {
      var p = CS.parse(my.day);
      tile = h('div', { class: 'date-tile', 'aria-hidden': 'true' }, h('span', { class: 'dt-dow', text: CS.DAY_SHORT[CS.dow(my.day)] }), h('span', { class: 'dt-day', text: p.d }), h('span', { class: 'dt-mon', text: CS.MON_SHORT[p.m - 1] }));
      title = CS.fmtLong(my.day);
      sub = canEdit ? 'Your day off for ' + mname + '. You can still change it while picking is open.' : (w && w.open ? 'Your pick is locked in. Ask your team lead if you need to change it.' : 'Your day off for ' + mname + '.');
      if (canEdit) actions = h('div', { class: 'row gap' },
        h('button', { type: 'button', class: 'btn ghost', text: 'Change', on: { click: nudge } }),
        h('button', { type: 'button', class: 'btn ghost danger-text', text: 'Cancel', on: { click: cancelMine } }));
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
    gridEl.classList.remove('nudge'); void gridEl.offsetWidth; gridEl.classList.add('nudge');
    CS.toast('Tap an open date to move your day off.', 'info');
  }

  /* ---------- Day sheet ---------- */
  function openDay(day) {
    var c = cells.find(function (x) { return x.day === day; }); if (!c || !c.info) return;
    var i = c.info, names = CS.canSeeNames(), my = CS.myPick(), moving = my && my.day !== day;
    var body = h('div', { class: 'stack' });
    body.append(h('div', { class: 'sheet-meta' },
      h('span', { class: 'chip ' + (i.state === 'available' ? 'accent' : i.state === 'mine' ? 'accent solid' : ''), text: i.state === 'mine' ? 'Your day off' : i.state === 'available' ? 'Available' : i.state === 'full' ? i.fullLabel : i.state === 'blocked' ? 'Blocked' : 'Not available' }),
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
    if (i.reason && i.state !== 'available') body.append(h('p', { class: 'muted', text: i.reason }));

    var actions = [{ label: 'Close', kind: 'ghost' }];
    if (i.state === 'available') actions = [{ label: 'Not now', kind: 'ghost' }, { label: moving ? 'Move my day off here' : 'Take this day off', kind: 'primary', onClick: function () { doPick(day); } }];
    else if (i.state === 'mine' && S.settings.allow_change && CS.windowInfo() && CS.windowInfo().open) actions = [{ label: 'Close', kind: 'ghost' }, { label: 'Cancel my day off', kind: 'danger', onClick: function () { doUnpick(); } }];
    var m;
    if (CS.isAdmin()) { // admins can change this date's capacity right from the sheet
      var ed = CS.capEditor(day, { inlineSave: true, onSaved: function () { m.close(); } });
      body.append(h('hr', { class: 'sheet-sep' }), h('div', null, h('p', { class: 'eyebrow', text: 'Capacity for this date' }), ed.el));
    }
    m = CS.modal({
      wide: CS.isAdmin(),
      title: i.state === 'available' ? (moving ? 'Move your day off to ' : 'Take ') + CS.fmtShort(day) + (moving ? '?' : ' as your day off?') : CS.fmtLong(day),
      body: body, actions: actions, onClose: function () { var el = cells.find(function (x) { return x.day === day; }); if (el) el.el.focus(); }
    });
  }

  /* ---------- Mutations (optimistic with rollback) ---------- */
  async function doPick(day) {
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
    var prev = S.picks, month = S.month;
    S.picks = prev.filter(function (p) { return p.user_id !== S.me.id; }); CS.reindex(); refresh();
    try { await S.api.unpick(month); CS.toast('Your day off was cancelled.', 'success'); }
    catch (e) { S.picks = prev; CS.reindex(); refresh(); CS.toast(e.message, 'error'); }
    CS.loadMonth();
  }
  async function cancelMine() {
    if (await CS.confirm('Cancel your day off?', 'Your day off on ' + CS.fmtLong(CS.myPick().day) + ' will be released for others.', 'Cancel my day off', 'danger')) doUnpick();
  }

  function refresh() { renderSummary(); updateCells(); }

  /* ---------- View ---------- */
  function init() {
    root = $('#v-calendar');
    summaryEl = h('section', { class: 'card summary', 'aria-live': 'polite' });
    wrapEl = h('section', { class: 'card cal', 'aria-label': 'Month calendar' });
    var dow = h('div', { class: 'cal-dow', 'aria-hidden': 'true' }, CS.weekdayOrder().map(function (d) { return h('span', { text: CS.DAY_SHORT[d] }); }));
    var legend = h('ul', { class: 'legend' },
      [['available', 'Available'], ['mine', 'Your pick'], ['full', 'Full'], ['blocked', 'Blocked'], ['dim', 'Closed / past']].map(function (l) {
        return h('li', null, h('span', { class: 'sw ' + l[0] }), l[1]);
      }), h('li', null, h('span', { class: 'sw today' }), 'Today'));
    wrapEl.append(dow);
    root.append(summaryEl, wrapEl, legend);
    wrapEl.addEventListener('click', function (e) {
      var b = e.target.closest('.day'); if (!b || b.disabled) return;
      var c = cells[+b.dataset.i]; if (!c || !c.inMonth || !c.info) return;
      setRoving(+b.dataset.i);
      if (CS.isAdmin() || c.info.state !== 'dim' || c.info.n) openDay(c.day);
    });
    wrapEl.addEventListener('keydown', onGridKey);
  }

  CS.registerView('calendar', {
    render: function (o) {
      if (!root) init();
      if (built !== S.month) buildGrid(o && o.monthChanged ? o.dir : 0);
      refresh();
    },
    reset: function () { built = null; firstDone = false; sumKey = ''; if (gridEl) { gridEl.remove(); gridEl = null; } }
  });
})();
