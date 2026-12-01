// Admin tabs: Overview, Capacity, Agents, Settings. Each view re-renders its container from state;
// forms keep a local draft so a realtime refresh never wipes unsaved edits.
(function () {
  var CS = window.CS, h = CS.h, $ = CS.$, S = CS.state;

  // Run an admin save: inline busy state on the button, toast on success/error. Returns true on success.
  function act(btn, fn, okMsg) {
    return CS.busy(btn, async function () {
      try { await fn(); if (okMsg) CS.toast(okMsg, 'success'); return true; }
      catch (e) { CS.toast(e.message, 'error'); return false; }
    });
  }
  function skeleton(rows) {
    var out = h('div', { class: 'card skel-card' });
    for (var i = 0; i < (rows || 5); i++) out.appendChild(h('div', { class: 'skel line' + (i % 2 ? ' short' : '') }));
    return out;
  }
  function empty(icon, title, text) {
    return h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, CS.icon(icon, 26)), h('strong', { text: title }), h('p', { class: 'muted', text: text }));
  }
  function mount(name, nodes) { var r = $('#v-' + name); CS.clear(r); r.append.apply(r, [].concat(nodes)); }
  function cardHead(title, sub, right) {
    return h('div', { class: 'card-head' }, h('div', null, h('h3', { text: title }), sub ? h('p', { class: 'muted small', text: sub }) : null), right || null);
  }

  /* =========================================================== Overview */
  var ov = { sort: 'name', team: 'all', override: false };

  function teamNames() { return S.teams.map(function (t) { return t.name; }); }
  function overviewData() {
    var picks = new Map(S.picks.map(function (p) { return [p.user_id, p]; }));
    var all = S.profiles.filter(function (p) { return p.active && (p.role === 'agent' || picks.has(p.id)); });
    return { picks: picks, all: all };
  }
  function exportText(d) {
    var tz = CS.tz(), lines = ['Days off — ' + CS.monthTitle(S.month), ''];
    var picked = d.all.filter(function (p) { return d.picks.has(p.id); }).sort(function (a, b) { return d.picks.get(a.id).day.localeCompare(d.picks.get(b.id).day) || a.full_name.localeCompare(b.full_name); });
    picked.forEach(function (p) { lines.push(p.full_name + ' — ' + CS.fmtShort(d.picks.get(p.id).day)); });
    var np = d.all.filter(function (p) { return !d.picks.has(p.id); });
    if (np.length) { lines.push('', 'Not picked yet:'); np.forEach(function (p) { lines.push(p.full_name); }); }
    return lines.join('\n');
  }
  function exportCsv(d) {
    var esc = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var rows = [['Name', 'Email', 'Team', 'Day off', 'Picked at']];
    d.all.forEach(function (p) {
      var k = d.picks.get(p.id);
      rows.push([p.full_name, p.email, p.team || '', k ? k.day : '', k ? k.created_at : '']);
    });
    CS.download('days-off-' + S.month.slice(0, 7) + '.csv', rows.map(function (r) { return r.map(esc).join(','); }).join('\n'), 'text/csv');
  }

  function renderOverview() {
    if (CS.isLoading()) { mount('overview', [skeleton(3), skeleton(7)]); return; }
    var tz = CS.tz(), d = overviewData(), days = CS.monthDays(S.month);
    var pickedN = d.all.filter(function (p) { return d.picks.has(p.id); }).length, total = d.all.length;
    var pending = d.all.filter(function (p) { return !d.picks.has(p.id); });

    // counters
    var stats = h('div', { class: 'stats' },
      h('div', { class: 'card stat' }, h('p', { class: 'eyebrow', text: 'Picked' }),
        h('div', { class: 'stat-num' }, h('strong', { text: pickedN }), h('span', { class: 'muted', text: ' of ' + total })),
        h('div', { class: 'd-bar big' }, h('i', { style: '--p:' + (total ? pickedN / total : 0) }))),
      h('div', { class: 'card stat wide' }, h('p', { class: 'eyebrow', text: pending.length ? 'Not picked yet (' + pending.length + ')' : 'All done' }),
        pending.length ? h('div', { class: 'chips' }, pending.map(function (p) { return h('span', { class: 'chip', text: p.full_name }); }))
          : h('p', { class: 'muted', text: total ? 'Everyone has picked a day for ' + CS.monthName(S.month) + '.' : 'No active agents yet.' })));

    // toolbar
    var teams = teamNames(), hasNone = d.all.some(function (p) { return !p.team; });
    var teamSel = CS.Select({
      label: 'Filter by team', value: ov.team, class: 'w-team',
      options: [{ value: 'all', label: 'All teams' }].concat(teams.map(function (t) { return { value: t, label: t }; }), hasNone ? [{ value: '__none', label: 'No team' }] : []),
      onChange: function (v) { ov.team = v; renderOverview(); }
    });
    var sortSel = CS.Select({
      label: 'Sort', value: ov.sort, class: 'w-sort',
      options: [{ value: 'name', label: 'Sort: Name' }, { value: 'date', label: 'Sort: Date' }],
      onChange: function (v) { ov.sort = v; renderOverview(); }
    });
    var ovr = CS.Check({ label: 'Override cap', checked: ov.override, onChange: function (v) { ov.override = v; renderOverview(); } });
    ovr.el.title = 'When on, assigning a date ignores its capacity limit';
    var toolbar = h('div', { class: 'toolbar' }, teamSel.el, sortSel.el, h('span', { class: 'grow' }), ovr.el,
      h('button', { type: 'button', class: 'btn ghost', on: { click: async function () { CS.toast((await CS.copyText(exportText(d))) ? 'Copied to clipboard.' : 'Could not copy.', 'success'); } } }, CS.icon('copy', 16), 'Copy as text'),
      h('button', { type: 'button', class: 'btn ghost', on: { click: function () { exportCsv(d); } } }, CS.icon('download', 16), 'Export CSV'));

    // rows
    var list = d.all.filter(function (p) { return ov.team === 'all' || (ov.team === '__none' ? !p.team : p.team === ov.team); });
    list.sort(function (a, b) {
      if (ov.sort === 'date') {
        var pa = d.picks.get(a.id), pb = d.picks.get(b.id);
        if (pa && pb) return pa.day.localeCompare(pb.day) || a.full_name.localeCompare(b.full_name);
        if (pa) return -1; if (pb) return 1;
      }
      return a.full_name.localeCompare(b.full_name);
    });
    var table = h('div', { class: 'card table ov-table' },
      h('div', { class: 'tr th' }, h('span', { text: 'Agent' }), h('span', { text: 'Team' }), h('span', { text: 'Day off' }), h('span', { text: 'Picked at' }), h('span', { text: 'Status' }), h('span')));
    if (!list.length) table.appendChild(empty('users', 'No agents to show', 'Add agents in the Agents tab, or change the team filter.'));
    list.forEach(function (p) {
      var k = d.picks.get(p.id);
      var opts = days.map(function (day) {
        var cap = CS.capFor(day), n = CS.picksOn(day).length, mine = k && k.day === day;
        var full = !mine && n >= cap;
        return { value: day, label: CS.fmtShort(day), hint: cap === 0 ? 'Blocked' : n + '/' + cap, disabled: full && !ov.override };
      });
      var sel = CS.Select({
        label: 'Day off for ' + p.full_name, value: k ? k.day : null, placeholder: 'Not picked', options: opts, class: 'w-date',
        onChange: async function (day) {
          row.classList.add('is-saving');
          try { await S.api.pickDay(day, { user: p.id, force: ov.override }); CS.toast(p.full_name + ' → ' + CS.fmtShort(day), 'success'); }
          catch (e) { CS.toast(e.message, 'error'); }
          await CS.loadMonth();
        }
      });
      var clear = h('button', { type: 'button', class: 'btn ghost sm', text: 'Clear', disabled: !k, on: { click: async function (e) {
        await act(e.currentTarget, async function () { await S.api.unpick(S.month, { user: p.id }); await CS.loadMonth(); }, 'Cleared ' + p.full_name + '.');
      } } });
      var row = h('div', { class: 'tr' },
        h('span', { class: 'cell-person', 'data-label': 'Agent' }, CS.avatar(p.full_name, p.id), h('span', null, h('strong', { text: p.full_name }), p.role === 'admin' ? h('span', { class: 'chip accent xs', text: 'Admin' }) : null)),
        h('span', { class: 'muted', 'data-label': 'Team', text: p.team || '—' }),
        h('span', { 'data-label': 'Day off' }, sel.el),
        h('span', { class: 'muted small', 'data-label': 'Picked at', text: k ? CS.fmtStamp(k.created_at, tz) + (k.created_by && k.created_by !== k.user_id ? ' · by admin' : '') : '—' }),
        h('span', { 'data-label': 'Status' }, h('span', { class: 'chip ' + (k ? 'ok' : 'warn'), text: k ? 'Picked' : 'Not picked' })),
        h('span', { class: 'cell-actions' }, clear));
      table.appendChild(row);
    });
    mount('overview', [stats, toolbar, table]);
  }

  /* =========================================================== Capacity */
  // Scope '' = Total (settings.default_caps / day_caps team ''); otherwise a team name.
  var capUi = { draft: null, dirty: false, scope: '', drawn: null };

  function scopeCap(day, scope) { return scope === '' ? CS.capFor(day) : CS.teamCapFor(day, scope); }
  function scopePicks(day, scope) { return scope === '' ? CS.picksOn(day) : CS.picksOnTeam(day, scope); }
  // Weekday default for a scope on a date (Total: settings; team: team_default_caps, null = no limit).
  function defaultCap(day, scope) {
    var dow = CS.dow(day);
    if (scope === '') return Number((S.settings.default_caps || {})[String(dow)] || 0);
    return S.teamCaps.has(scope + '|' + dow) ? S.teamCaps.get(scope + '|' + dow) : null;
  }

  // Reusable per-date capacity editor: Total + one row per team. Used by the Capacity tab and the admin day sheet.
  CS.capEditor = function (day, o) {
    o = o || {};
    var dow = CS.dow(day);
    var scopes = [{ team: '', label: 'Total' }].concat(S.teams.map(function (t) { return { team: t.name, label: t.name }; }));
    var states = scopes.map(function (sc) {
      var row = CS.dayCapRow(day, sc.team);
      var def = sc.team === '' ? Number((S.settings.default_caps || {})[String(dow)] || 0) : (S.teamCaps.has(sc.team + '|' + dow) ? S.teamCaps.get(sc.team + '|' + dow) : null);
      var picked = scopePicks(day, sc.team).length;
      return { sc: sc, had: !!row, row: row, custom: !!row, value: row ? row.max_off : (def == null ? Math.max(picked, 1) : def), orig: row ? row.max_off : null, def: def, picked: picked };
    });
    var el = h('div', { class: 'cap-editor' });
    var note = h('input', { type: 'text', class: 'input', maxlength: 120, placeholder: 'Optional, e.g. Public holiday', value: (states[0].row && states[0].row.note) || '' });
    var noteField = CS.field('Note for this date', note);
    function draw() {
      CS.clear(el);
      states.forEach(function (st) {
        var left = h('div', { class: 'cr-name' }, h('strong', { text: st.sc.label }), h('span', { class: 'muted small', text: st.picked + ' picked' }));
        var mid, btn;
        if (st.custom) {
          var stp = CS.Stepper({ value: st.value, min: 0, max: 99, label: st.sc.label + ' limit', onChange: function (v) { st.value = v; } });
          mid = stp.el; btn = h('button', { type: 'button', class: 'btn ghost sm', text: 'Reset to default', on: { click: function () { st.custom = false; draw(); } } });
        } else {
          mid = h('span', { class: 'cr-val', text: 'Default: ' + (st.def == null ? 'no limit' : st.def) });
          btn = h('button', { type: 'button', class: 'btn ghost sm', text: 'Override', on: { click: function () { st.custom = true; draw(); } } });
        }
        el.appendChild(h('div', { class: 'cap-row' }, left, mid, btn));
      });
      noteField.hidden = !states[0].custom;
      el.appendChild(noteField);
      if (o.inlineSave) {
        var sb = h('button', { type: 'button', class: 'btn primary', text: 'Save capacity' });
        sb.addEventListener('click', function () { act(sb, function () { return api.save(); }, 'Capacity saved for ' + CS.fmtShort(day) + '.').then(function (ok) { if (ok && o.onSaved) o.onSaved(); }); });
        el.appendChild(h('div', { class: 'row gap', style: 'justify-content:flex-end;margin-top:8px' }, sb));
      }
    }
    var api = {
      el: el,
      // Validates, then upserts/deletes only the day_caps rows that changed. Throws with a readable message.
      save: async function () {
        states.forEach(function (st) {
          if (st.custom && st.value < st.picked) throw new Error(st.sc.label + ': ' + st.picked + ' already picked, so the limit cannot go below that.');
        });
        for (var k = 0; k < states.length; k++) {
          var st = states[k], isTotal = st.sc.team === '', nt = note.value.trim();
          if (st.custom) {
            var noteChanged = isTotal && nt !== ((st.row && st.row.note) || '');
            if (!st.had || st.value !== st.orig || noteChanged) await S.api.saveDayCap(day, st.sc.team, st.value, isTotal ? nt : null);
          } else if (st.had) await S.api.deleteDayCap(day, st.sc.team);
        }
        await CS.reloadAll();
        return true;
      }
    };
    draw();
    return api;
  };

  function renderCapacity(o) {
    if (CS.isLoading() && !capG && !S.settings) { mount('capacity', [skeleton(3), skeleton(8)]); return; }
    var scope = capUi.scope;
    if (scope && !S.teams.some(function (t) { return t.name === scope; })) scope = capUi.scope = '';
    if (capUi.drawn !== scope) { capUi.dirty = false; capUi.drawn = scope; }
    if (!capUi.dirty || !capUi.draft) {
      capUi.draft = {};
      for (var i = 0; i < 7; i++) {
        capUi.draft[i] = scope === '' ? Number((S.settings.default_caps || {})[String(i)] || 0) : (S.teamCaps.has(scope + '|' + i) ? S.teamCaps.get(scope + '|' + i) : null);
      }
      capUi.dirty = false;
    }
    var label = scope === '' ? 'Total' : scope;

    var chips = h('div', { class: 'scopes', role: 'group', 'aria-label': 'Capacity scope' },
      [{ v: '', l: 'Total' }].concat(S.teams.map(function (t) { return { v: t.name, l: t.name }; })).map(function (s) {
        return h('button', { type: 'button', class: 'scope-chip', 'aria-pressed': String(s.v === scope), text: s.l, on: { click: function () { capUi.scope = s.v; renderCapacity(); } } });
      }));

    var save = h('button', { type: 'button', class: 'btn primary', text: 'Save defaults', disabled: !capUi.dirty });
    var reset = h('button', { type: 'button', class: 'btn ghost', text: 'Discard', hidden: !capUi.dirty, on: { click: function () { capUi.dirty = false; renderCapacity(); } } });
    var touch = function () { capUi.dirty = true; save.disabled = false; reset.hidden = false; };
    var steppers = CS.weekdayOrder().map(function (d) {
      var st = CS.Stepper({ value: capUi.draft[d] == null ? 0 : capUi.draft[d], min: 0, max: 99, label: label + ' limit on ' + CS.DAY_LONG[d], onChange: function (v) { capUi.draft[d] = v; touch(); } });
      var kids = [h('span', { class: 'wd-name', text: CS.DAY_SHORT[d] }), st.el];
      if (scope !== '') {
        st.setDisabled(capUi.draft[d] == null);
        kids.push(CS.Check({ label: 'No limit', checked: capUi.draft[d] == null, onChange: function (on) { capUi.draft[d] = on ? null : st.get(); st.setDisabled(on); touch(); } }).el);
      }
      return h('div', { class: 'wd' }, kids);
    });
    save.addEventListener('click', function () {
      // block lowering a default below what is already picked on a date that follows it (visible month only)
      var bad = CS.monthDays(S.month).filter(function (day) {
        var lim = capUi.draft[CS.dow(day)];
        return !CS.dayCapRow(day, scope) && lim != null && scopePicks(day, scope).length > lim;
      });
      if (bad.length) { CS.toast(CS.fmtShort(bad[0]) + ' already has ' + scopePicks(bad[0], scope).length + ' picked, more than the new limit of ' + capUi.draft[CS.dow(bad[0])] + '.', 'error'); return; }
      act(save, async function () {
        if (scope === '') {
          var caps = {}; for (var d = 0; d < 7; d++) caps[String(d)] = capUi.draft[d];
          await S.api.saveSettings({ default_caps: caps });
        } else {
          for (var w = 0; w < 7; w++) {
            var key = scope + '|' + w, v = capUi.draft[w];
            if (v == null) { if (S.teamCaps.has(key)) await S.api.deleteTeamCap(scope, w); }
            else if (S.teamCaps.get(key) !== v) await S.api.saveTeamCap(scope, w, v);
          }
        }
        capUi.dirty = false; await CS.reloadAll();
      }, label + ' weekday defaults saved.');
    });
    var defaults = h('section', { class: 'card pad' },
      h('div', { class: 'stack' },
        h('div', null, h('p', { class: 'eyebrow', text: 'Scope' }), chips),
        cardHead(label + ' weekday defaults', scope === '' ? 'Maximum agents off per weekday across the whole team. 0 blocks the weekday.' : 'Maximum agents from ' + scope + ' off per weekday. "No limit" means only the total applies.', h('div', { class: 'row gap' }, reset, save))),
      h('div', { class: 'wd-grid' }, steppers));

    // month grid for the selected scope (shared grid: entrance, slide, keyboard, multi-select)
    ensureCapGrid();
    CS.clear(capHead);
    capHead.append(h('h3', { text: label + ' limits for ' + CS.monthTitle(S.month) }), h('p', { class: 'muted small', text: 'Click a date to edit the total and every team at once, or use Select dates to change many at once. Custom dates are marked.' }));
    var had = !!capG.el;
    if (capG.month !== S.month) { capSel.clear(); capG.build(S.month, o && o.monthChanged ? o.dir : 0); }
    else if (o && o.viewChanged && had) capG.enter();
    paintCap(scope, label);
    mount('capacity', [defaults, capCal]);
  }

  var capG = null, capSel = null, capCal = null, capHead = null, capScope = '', capLabel = 'Total';
  function ensureCapGrid() {
    if (capG) return;
    capG = CS.makeGrid({
      label: function (m) { return capLabel + ' capacity by date, ' + CS.monthTitle(m); },
      cellInit: function (c) {
        c.cap = h('span', { class: 'd-cap' }); c.big = h('span', { class: 'cap-big' }); c.tag = h('span', { class: 'd-tag' }); c.fill = h('i');
        c.el.classList.add('cap-day', 'is-act');
        c.el.append(h('span', { class: 'd-top' }, c.num, c.cap), c.big, h('span', { class: 'd-foot' }, c.tag, h('span', { class: 'd-bar' }, c.fill)));
      }
    });
    capSel = CS.makeSelection(capG, {
      onChange: function (days) {
        if (days.length) CS.selBar.show(days.length, { edit: function () { CS.bulkCapEditor(days, function () { capSel.setMode(false); }); }, clear: function () { capSel.clear(); } });
        else CS.selBar.hide();
      },
      onMode: function () { if (CS.syncSelectToggle) CS.syncSelectToggle(); }
    });
    capHead = h('div', { class: 'cal-head' });
    capCal = h('section', { class: 'card cal' }, capHead, capG.root);
    capG.root.addEventListener('click', function (e) {
      if (capSel.on) return;
      var b = e.target.closest('.day'); if (!b || b.disabled || b.dataset.i === undefined) return;
      var c = capG.cells[+b.dataset.i]; if (c && c.inMonth) { capG.setRoving(c.i); editDayCap(c.day); }
    });
  }
  function paintCap(scope, label) {
    capScope = scope; capLabel = label;
    var today = CS.today(), loading = CS.isLoading();
    capG.el.classList.toggle('is-loading', loading);
    capG.cells.forEach(function (c) {
      if (!c.inMonth) return;
      var el = c.el, day = c.day;
      if (loading) { el.className = 'day cap-day is-skel' + (day === today ? ' is-today' : ''); return; }
      var o = CS.dayCapRow(day, scope), cap = scopeCap(day, scope), n = scopePicks(day, scope).length;
      el.className = 'day cap-day is-act' + (o ? ' is-override' : '') + (cap === 0 ? ' is-blocked' : '') + (day === today ? ' is-today' : '') + (capSel.set.has(day) ? ' is-selected' : '');
      el.setAttribute('aria-label', CS.fmtLong(day) + ', ' + label + ' limit ' + (cap == null ? 'none' : cap) + ', ' + n + ' picked' + (o ? ', custom limit' : ', default limit'));
      c.cap.textContent = cap == null ? String(n) : n + '/' + cap;
      c.big.textContent = cap === 0 ? 'Closed' : cap == null ? '\u221e' : cap;
      c.fill.style.setProperty('--p', cap ? Math.min(1, n / cap) : 0);
      CS.clear(c.tag); if (o) c.tag.append(CS.icon('spark', 12), h('span', { text: 'Custom' }));
    });
    capSel.paint();
  }

  function editDayCap(day) {
    var ed = CS.capEditor(day);
    CS.modal({
      title: CS.fmtLong(day), wide: true,
      body: h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'Set how many agents can be off on this date. A total of 0 blocks the date. Teams with no override follow their weekday default.' }), ed.el),
      actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Save', kind: 'primary', onClick: async function () {
        try { await ed.save(); CS.toast(CS.fmtShort(day) + ' capacity saved.', 'success'); } catch (e) { CS.toast(e.message, 'error'); return false; }
      } }]
    });
  }

  /* =========================================================== Agents */
  var ag = { q: '' };

  function renderAgents() {
    var q = ag.q.trim().toLowerCase();
    var list = S.profiles.filter(function (p) { return !q || (p.full_name + ' ' + p.email + ' ' + (p.team || '')).toLowerCase().includes(q); });
    var activeN = S.profiles.filter(function (p) { return p.active; }).length;
    var search = h('input', { type: 'search', class: 'input search', placeholder: 'Search name, email or team', 'aria-label': 'Search agents', value: ag.q });
    search.addEventListener('input', function () { ag.q = search.value; renderAgents(); var s = $('#v-agents .search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); });
    var toolbar = h('div', { class: 'toolbar' }, search, h('span', { class: 'muted small', text: activeN + ' active of ' + S.profiles.length }), h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'btn primary', on: { click: function () { agentForm(null); } } }, CS.icon('plus', 16), 'Add agent'));
    var table = h('div', { class: 'card table ag-table' },
      h('div', { class: 'tr th' }, h('span', { text: 'Agent' }), h('span', { text: 'Team' }), h('span', { text: 'Role' }), h('span', { text: 'Active' }), h('span')));
    if (!list.length) table.appendChild(empty('users', 'No agents found', q ? 'Try a different search.' : 'Add your first agent to get started.'));
    list.forEach(function (p) {
      var self = S.me && p.id === S.me.id;
      var sw = CS.Switch({ checked: p.active, label: 'Active: ' + p.full_name, disabled: self, onChange: async function (v) {
        try { await S.api.adminUsers({ action: 'update', id: p.id, active: v }); p.active = v; CS.toast(p.full_name + (v ? ' is active.' : ' deactivated.'), 'success'); renderAgents(); }
        catch (e) { sw.set(!v); CS.toast(e.message, 'error'); }
      } });
      var ib = function (icon, label, fn, dis) { return h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, disabled: !!dis, on: { click: fn } }, CS.icon(icon, 16)); };
      table.appendChild(h('div', { class: 'tr' + (p.active ? '' : ' is-inactive') },
        h('span', { class: 'cell-person', 'data-label': 'Agent' }, CS.avatar(p.full_name, p.id), h('span', null, h('strong', { text: p.full_name }), h('span', { class: 'muted small block', text: p.email }))),
        h('span', { class: 'muted', 'data-label': 'Team', text: p.team || '—' }),
        h('span', { 'data-label': 'Role' }, h('span', { class: 'chip ' + (p.role === 'admin' ? 'accent' : ''), text: p.role === 'admin' ? 'Admin' : 'Agent' })),
        h('span', { 'data-label': 'Active' }, sw.el),
        h('span', { class: 'cell-actions' }, ib('edit', 'Edit ' + p.full_name, function () { agentForm(p); }), ib('key', 'Reset password for ' + p.full_name, function () { resetPassword(p); }),
          ib('trash', 'Delete ' + p.full_name, function () { removeAgent(p); }, self))));
    });
    mount('agents', [teamsCard(), toolbar, table]);
  }

  function teamsCard() {
    var members = function (n) { return S.profiles.filter(function (p) { return p.team === n; }).length; };
    var refresh = async function () { await CS.loadMeta(); CS.loadMonth(); renderAgents(); };
    var list = h('div', { class: 'team-list' });
    if (!S.teams.length) list.appendChild(h('p', { class: 'muted small', text: 'No teams yet. Add one below, then assign agents to it.' }));
    S.teams.forEach(function (t, idx) {
      var inp = h('input', { type: 'text', class: 'input', value: t.name, 'aria-label': 'Team name', maxlength: 40 });
      inp.addEventListener('change', async function () {
        var nv = inp.value.trim();
        if (!nv || nv === t.name) { inp.value = t.name; return; }
        if (S.teams.some(function (x) { return x.name.toLowerCase() === nv.toLowerCase(); })) { CS.toast('A team called ' + nv + ' already exists.', 'error'); inp.value = t.name; return; }
        try { await S.api.renameTeam(t.name, nv); CS.toast('Renamed to ' + nv + '.', 'success'); await refresh(); } catch (e) { CS.toast(e.message, 'error'); inp.value = t.name; }
      });
      var move = async function (dir) {
        var order = S.teams.slice(), j = idx + dir; if (j < 0 || j >= order.length) return;
        var tmp = order[idx]; order[idx] = order[j]; order[j] = tmp;
        try { for (var k = 0; k < order.length; k++) if (order[k].position !== k) await S.api.setTeamPosition(order[k].name, k); await refresh(); } catch (e) { CS.toast(e.message, 'error'); }
      };
      var ib = function (icon, lbl, fn, dis) { return h('button', { type: 'button', class: 'icon-btn', 'aria-label': lbl, title: lbl, disabled: !!dis, on: { click: fn } }, CS.icon(icon, 16)); };
      list.appendChild(h('div', { class: 'team-row' }, inp, h('span', { class: 'muted small', text: members(t.name) + ' member' + (members(t.name) === 1 ? '' : 's') }),
        h('div', { class: 'row' }, ib('chevD', 'Move ' + t.name + ' up', function () { move(-1); }, idx === 0), ib('chevD', 'Move ' + t.name + ' down', function () { move(1); }, idx === S.teams.length - 1), ib('trash', 'Delete ' + t.name, async function () {
          if (!(await CS.confirm('Delete team ' + t.name + '?', members(t.name) + ' agent(s) will have no team, and the team\'s capacity rules are removed.', 'Delete', 'danger'))) return;
          try { await S.api.deleteTeam(t.name); CS.toast(t.name + ' was deleted.', 'success'); await refresh(); } catch (e) { CS.toast(e.message, 'error'); }
        }))));
    });
    // "up" arrow = rotated chevron
    list.querySelectorAll('.team-row .row .icon-btn:nth-child(1) .icon').forEach(function (s) { s.style.transform = 'rotate(180deg)'; });
    var add = h('input', { type: 'text', class: 'input', placeholder: 'New team name', 'aria-label': 'New team name', maxlength: 40 });
    var addBtn = h('button', { type: 'button', class: 'btn ghost', on: { click: function (e) {
      var nv = add.value.trim(); if (!nv) return;
      if (S.teams.some(function (x) { return x.name.toLowerCase() === nv.toLowerCase(); })) { CS.toast('A team called ' + nv + ' already exists.', 'error'); return; }
      act(e.currentTarget, async function () { await S.api.addTeam(nv, S.teams.length); add.value = ''; await refresh(); }, nv + ' added.');
    } } }, CS.icon('plus', 16), 'Add team');
    add.addEventListener('keydown', function (e) { if (e.key === 'Enter') addBtn.click(); });
    return h('section', { class: 'card pad' }, cardHead('Teams', 'Agents belong to one team. Capacity can be limited per team in the Capacity tab.'), list, h('div', { class: 'team-add' }, add, addBtn));
  }

  function passwordRow(input) {
    var gen = h('button', { type: 'button', class: 'btn ghost', on: { click: function () { input.value = CS.genPassword(); input.type = 'text'; } } }, CS.icon('refresh', 16), 'Generate');
    var cp = h('button', { type: 'button', class: 'btn ghost', on: { click: async function () { if (input.value) CS.toast((await CS.copyText(input.value)) ? 'Password copied.' : 'Could not copy.', 'success'); } } }, CS.icon('copy', 16), 'Copy');
    return h('div', { class: 'row gap nowrap' }, input, gen, cp);
  }

  function agentForm(p) {
    var name = h('input', { type: 'text', class: 'input', value: p ? p.full_name : '', autocomplete: 'off' });
    var email = h('input', { type: 'email', class: 'input', value: p ? p.email : '', autocomplete: 'off' });
    var team = CS.Select({ label: 'Team', value: p && p.team || '', options: [{ value: '', label: 'No team' }].concat(S.teams.map(function (t) { return { value: t.name, label: t.name }; })) });
    var role = CS.Select({ label: 'Role', value: p ? p.role : 'agent', options: [{ value: 'agent', label: 'Agent' }, { value: 'admin', label: 'Admin' }] });
    var pw = h('input', { type: 'password', class: 'input grow', placeholder: p ? 'Leave blank to keep' : 'Temporary password', autocomplete: 'new-password' });
    var body = h('div', { class: 'stack' },
      CS.field('Full name', name), CS.field('Email', email),
      CS.field('Team', team.el),
      CS.field('Role', role.el), h('div', { class: 'field' }, h('span', { class: 'field-label', text: p ? 'New password (optional)' : 'Temporary password' }), passwordRow(pw),
        h('span', { class: 'field-hint', text: p ? 'Share it with the agent. They can change it from the account menu.' : 'Min 8 characters. Share it with the agent. They can change it later.' })));
    CS.modal({
      title: p ? 'Edit ' + p.full_name : 'Add agent', body: body,
      actions: [{ label: 'Cancel', kind: 'ghost' }, { label: p ? 'Save changes' : 'Add agent', kind: 'primary', onClick: async function () {
        if (!name.value.trim()) { CS.toast('Enter a name.', 'error'); return false; }
        if (!/^\S+@\S+\.\S+$/.test(email.value.trim())) { CS.toast('Enter a valid email.', 'error'); return false; }
        if ((!p && pw.value.length < 8) || (p && pw.value && pw.value.length < 8)) { CS.toast('Password must be at least 8 characters.', 'error'); return false; }
        try {
          if (p) {
            var b = { action: 'update', id: p.id, full_name: name.value.trim(), email: email.value.trim(), role: role.get(), team: team.get() || null };
            if (pw.value) b.password = pw.value;
            await S.api.adminUsers(b);
          } else {
            await S.api.adminUsers({ action: 'create', email: email.value.trim(), password: pw.value, full_name: name.value.trim(), role: role.get(), team: team.get() || null });
          }
          await CS.loadMeta(); renderAgents();
          CS.toast(p ? 'Changes saved.' : name.value.trim() + ' was added.', 'success');
        } catch (e) { CS.toast(e.message, 'error'); return false; }
      } }]
    });
  }

  function resetPassword(p) {
    var pw = h('input', { type: 'text', class: 'input grow', value: CS.genPassword(), autocomplete: 'off' });
    CS.modal({
      title: 'Reset password', body: h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'Set a new temporary password for ' + p.full_name + '.' }), passwordRow(pw)),
      actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Set password', kind: 'primary', onClick: async function () {
        if (pw.value.length < 8) { CS.toast('Password must be at least 8 characters.', 'error'); return false; }
        try { await S.api.adminUsers({ action: 'update', id: p.id, password: pw.value }); CS.toast('Password updated for ' + p.full_name + '.', 'success'); } catch (e) { CS.toast(e.message, 'error'); return false; }
      } }]
    });
  }

  async function removeAgent(p) {
    if (!(await CS.confirm('Delete ' + p.full_name + '?', 'This removes their account and their day-off picks. Deactivating keeps history instead.', 'Delete', 'danger'))) return;
    try { await S.api.adminUsers({ action: 'delete', id: p.id }); await CS.loadMeta(); renderAgents(); CS.loadMonth(); CS.toast(p.full_name + ' was deleted.', 'success'); }
    catch (e) { CS.toast(e.message, 'error'); }
  }

  /* =========================================================== Settings */
  var setUi = { draft: null, dirty: false, win: null, winDirty: false, winMonth: null };

  function renderSettings() {
    var s = S.settings;
    if (!s) { mount('settings', skeleton(6)); return; }
    if (!setUi.dirty || !setUi.draft) {
      setUi.draft = { open_days_before: s.open_days_before, close_day_of_month: s.close_day_of_month, allow_change: !!s.allow_change, show_names: !!s.show_names, timezone: s.timezone };
      setUi.dirty = false;
    }
    var d = setUi.draft;
    var save = h('button', { type: 'button', class: 'btn primary', text: 'Save settings', disabled: !setUi.dirty });
    var discard = h('button', { type: 'button', class: 'btn ghost', text: 'Discard', hidden: !setUi.dirty, on: { click: function () { setUi.dirty = false; renderSettings(); } } });
    var touch = function () { setUi.dirty = true; save.disabled = false; discard.hidden = false; };
    var open = CS.Stepper({ value: d.open_days_before, min: 0, max: 90, label: 'Days before the month opens', onChange: function (v) { d.open_days_before = v; touch(); } });
    var close = CS.Stepper({ value: d.close_day_of_month, min: 1, max: 28, label: 'Closing day of month', onChange: function (v) { d.close_day_of_month = v; touch(); } });
    var change = CS.Switch({ checked: d.allow_change, label: 'Allow changes', onChange: function (v) { d.allow_change = v; touch(); } });
    var names = CS.Switch({ checked: d.show_names, label: 'Show names', onChange: function (v) { d.show_names = v; touch(); } });
    var tz = h('input', { type: 'text', class: 'input', value: d.timezone || '', placeholder: 'Asia/Beirut', autocomplete: 'off', spellcheck: 'false' });
    tz.addEventListener('input', function () { d.timezone = tz.value; touch(); });
    save.addEventListener('click', function () {
      if (!CS.validTz(d.timezone)) { CS.toast('Unknown timezone. Use an IANA name like Asia/Beirut.', 'error'); return; }
      act(save, async function () {
        await S.api.saveSettings({ open_days_before: d.open_days_before, close_day_of_month: d.close_day_of_month, allow_change: d.allow_change, show_names: d.show_names, timezone: d.timezone.trim() });
        setUi.dirty = false; await CS.reloadAll();
      }, 'Settings saved.');
    });
    var row = function (title, hint, control) { return h('div', { class: 'srow' }, h('div', null, h('strong', { text: title }), h('p', { class: 'muted small', text: hint })), control); };
    var defaults = h('section', { class: 'card pad' },
      cardHead('Picking window', 'Applies to every month unless you override it below.', h('div', { class: 'row gap' }, discard, save)),
      row('Opens before the month', 'Days before the 1st that picking opens.', open.el),
      row('Closes on day', 'Picking closes at 00:00 of this day of the target month. 1 closes when the month starts.', close.el),
      row('Allow changes', 'Agents may swap or cancel their pick while the window is open.', change.el),
      row('Show names', 'Agents can see who picked each date. Admins always can.', names.el),
      row('Timezone', 'IANA name. Used for windows and "today".', h('div', { class: 'tz' }, tz)));

    // per-month override
    if (setUi.winMonth !== S.month) { setUi.winMonth = S.month; setUi.winDirty = false; }
    var loading = CS.isLoading();
    if (!setUi.winDirty || !setUi.win) {
      var r = S.monthRow;
      setUi.win = { opens_at: r ? r.opens_at : null, closes_at: r ? r.closes_at : null, locked: r ? !!r.locked : false };
      setUi.winDirty = false;
    }
    var w = setUi.win, tzn = CS.tz();
    var wsave = h('button', { type: 'button', class: 'btn primary', text: 'Save override', disabled: !setUi.winDirty || loading });
    var wuse = h('button', { type: 'button', class: 'btn ghost', text: 'Use defaults', disabled: loading || !S.monthRow });
    var wtouch = function () { setUi.winDirty = true; wsave.disabled = false; };
    var po = CS.DateTimePicker({ value: w.opens_at, tz: tzn, label: 'Opens at', placeholder: 'Default', viewMonth: S.month, onChange: function (v) { w.opens_at = v; wtouch(); } });
    var pc = CS.DateTimePicker({ value: w.closes_at, tz: tzn, label: 'Closes at', placeholder: 'Default', viewMonth: S.month, onChange: function (v) { w.closes_at = v; wtouch(); } });
    var lk = CS.Switch({ checked: w.locked, label: 'Locked', onChange: function (v) { w.locked = v; wtouch(); } });
    wsave.addEventListener('click', function () {
      if (w.opens_at && w.closes_at && Date.parse(w.closes_at) <= Date.parse(w.opens_at)) { CS.toast('Closing time must be after opening time.', 'error'); return; }
      act(wsave, async function () { await S.api.saveMonthWindow(S.month, w); setUi.winDirty = false; await CS.reloadAll(); }, 'Override saved for ' + CS.monthTitle(S.month) + '.');
    });
    wuse.addEventListener('click', function () {
      act(wuse, async function () { await S.api.deleteMonthWindow(S.month); setUi.winDirty = false; await CS.reloadAll(); }, CS.monthTitle(S.month) + ' uses the defaults.');
    });
    var st = S.status, comp;
    if (loading || !st) comp = h('div', { class: 'skel line short' });
    else {
      var wi = CS.windowInfo();
      comp = h('div', { class: 'computed' }, h('span', { class: 'pill ' + (wi ? wi.kind : '') }, wi ? wi.text : ''),
        h('span', { class: 'muted small', text: 'Opens ' + (st.opens_at ? CS.fmtStamp(st.opens_at, tzn) : 'any time') + '  ·  Closes ' + (st.closes_at ? CS.fmtStamp(st.closes_at, tzn) : 'never') + '  (' + tzn + ')' }));
    }
    var month = h('section', { class: 'card pad' },
      cardHead('Override for ' + CS.monthTitle(S.month), S.monthRow ? 'This month has a custom window.' : 'This month uses the defaults.', h('div', { class: 'row gap' }, wuse, wsave)),
      h('div', { class: 'srow' }, h('div', null, h('strong', { text: 'Effective window' }), h('p', { class: 'muted small', text: 'What agents get right now, after defaults and overrides.' })), comp),
      row('Opens at', 'Leave empty to follow the default.', po.el),
      row('Closes at', 'Leave empty to follow the default.', pc.el),
      row('Locked', 'Closes picking for agents immediately, whatever the window says.', lk.el));
    mount('settings', [defaults, month]);
  }

  /* =========================================================== Bulk capacity editor */
  CS.bulkCapEditor = function (days, done) {
    var scopes = [{ team: '', label: 'Total' }].concat(S.teams.map(function (t) { return { team: t.name, label: t.name }; }));
    var rows = scopes.map(function (sc) { return { sc: sc, mode: 'keep', value: 1 }; });
    var MODES = [{ value: 'keep', label: 'Keep as is' }, { value: 'set', label: 'Set to' }, { value: 'close', label: 'Close (0)' }, { value: 'reset', label: 'Reset to default' }];

    // Work out what would change and which (date, scope) pairs would drop below the number already picked.
    function plan() {
      var ops = [], skipped = [];
      days.forEach(function (day) {
        rows.forEach(function (r) {
          if (r.mode === 'keep') return;
          var team = r.sc.team, picked = scopePicks(day, team).length, existing = CS.dayCapRow(day, team);
          if (r.mode === 'reset') {
            if (!existing) return;
            var def = defaultCap(day, team);
            if (def != null && def < picked) skipped.push({ day: day, label: r.sc.label, picked: picked }); else ops.push({ day: day, team: team, del: true });
            return;
          }
          var v = r.mode === 'close' ? 0 : r.value;
          if (v < picked) skipped.push({ day: day, label: r.sc.label, picked: picked });
          else ops.push({ day: day, team: team, value: v, note: existing ? existing.note : null });
        });
      });
      return { ops: ops, skipped: skipped };
    }

    async function commit(p) {
      var sets = p.ops.filter(function (o) { return !o.del; }).map(function (o) { return { day: o.day, team: o.team, max_off: o.value, note: o.note }; });
      var byTeam = {};
      p.ops.filter(function (o) { return o.del; }).forEach(function (o) { (byTeam[o.team] = byTeam[o.team] || []).push(o.day); });
      await S.api.saveDayCaps(sets);
      for (var t in byTeam) await S.api.deleteDayCaps(t, byTeam[t]);
      var n = {}; p.ops.forEach(function (o) { n[o.day] = 1; });
      await CS.reloadAll();
      CS.toast('Updated ' + Object.keys(n).length + ' date' + (Object.keys(n).length === 1 ? '' : 's') + '.', 'success');
      done();
    }

    function review(p) {
      var by = {};
      p.skipped.forEach(function (s) { (by[s.label] = by[s.label] || []).push(s); });
      var list = Object.keys(by).map(function (label) {
        var arr = by[label];
        return h('li', null, h('strong', { text: arr.length + ' date' + (arr.length === 1 ? '' : 's') + ' skipped for ' + label + ': ' }),
          h('span', { class: 'muted', text: arr.map(function (s) { return CS.fmtShort(s.day) + ' (' + s.picked + ' picked)'; }).join(', ') }));
      });
      CS.modal({
        title: 'Some dates cannot change', wide: true,
        body: h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'A limit cannot go below the number of agents already off. These were left as they are:' }), h('ul', { class: 'skip-list' }, list)),
        actions: [
          { label: 'Back', kind: 'ghost', onClick: function () { editor(); return false; } },
          { label: p.ops.length ? 'Save the other ' + p.ops.length + ' change' + (p.ops.length === 1 ? '' : 's') : 'Nothing left to save', kind: 'primary', onClick: async function () {
            if (!p.ops.length) return false;
            try { await commit(p); } catch (e) { CS.toast(e.message, 'error'); return false; }
          } }
        ]
      });
    }

    async function apply() {
      var p = plan();
      if (!p.ops.length && !p.skipped.length) { CS.toast('Nothing to change.', 'info'); return false; }
      if (p.skipped.length) { review(p); return false; }
      try { await commit(p); } catch (e) { CS.toast(e.message, 'error'); return false; }
    }

    function editor() {
      var list = h('div', { class: 'cap-editor' });
      var shortcut = h('button', { type: 'button', class: 'btn danger bulk-close block' }, CS.icon('ban', 16), 'Close these dates for everyone');
      shortcut.addEventListener('click', function () {
        rows.forEach(function (r) { r.mode = r.sc.team === '' ? 'close' : 'keep'; });
        CS.busy(shortcut, async function () { if ((await apply()) !== false) { var d = $('#modal'); if (d.open) d.close(); } });
      });
      rows.forEach(function (r) {
        var stp = CS.Stepper({ value: r.value, min: 0, max: 99, label: r.sc.label + ' limit', onChange: function (v) { r.value = v; } });
        var cell = h('div', { class: 'bulk-val' });
        var sel = CS.Select({ label: r.sc.label + ' change', value: r.mode, options: MODES, class: 'bulk-mode', onChange: function (v) { r.mode = v; stp.el.hidden = v !== 'set'; } });
        stp.el.hidden = r.mode !== 'set';
        cell.append(sel.el, stp.el);
        list.appendChild(h('div', { class: 'cap-row bulk-row' }, h('div', { class: 'cr-name' }, h('strong', { text: r.sc.label }), h('span', { class: 'muted small', text: r.sc.team === '' ? 'Overall limit' : 'Team limit' })), cell));
      });
      var shown = days.length > 6 ? days.slice(0, 6).map(CS.fmtShort).join(', ') + ' and ' + (days.length - 6) + ' more' : days.map(CS.fmtShort).join(', ');
      CS.modal({
        title: 'Edit capacity for ' + days.length + ' date' + (days.length === 1 ? '' : 's'), wide: true,
        body: h('div', { class: 'stack' }, h('p', { class: 'muted small', text: shown }), shortcut, list),
        actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Apply', kind: 'primary', onClick: apply }]
      });
    }
    editor();
  };

  CS.registerView('overview', { render: renderOverview });
  CS.registerView('capacity', {
    render: renderCapacity,
    canSelect: function () { return true; },
    isSelectMode: function () { return !!(capSel && capSel.on); },
    setSelectMode: function (on) { if (capSel) capSel.setMode(on); },
    reset: function () { if (capSel) capSel.setMode(false); capG = capSel = capCal = capHead = null; }
  });
  CS.registerView('agents', { render: renderAgents });
  CS.registerView('settings', { render: renderSettings });
})();
