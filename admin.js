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

  function teamsOf(list) {
    var t = {}; list.forEach(function (p) { if (p.team) t[p.team] = 1; });
    return Object.keys(t).sort();
  }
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
    var teams = teamsOf(d.all), hasNone = d.all.some(function (p) { return !p.team; });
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
  var capUi = { draft: null, dirty: false };

  function renderCapacity() {
    if (CS.isLoading()) { mount('capacity', [skeleton(3), skeleton(8)]); return; }
    if (!capUi.dirty || !capUi.draft) {
      capUi.draft = {};
      for (var i = 0; i < 7; i++) capUi.draft[i] = Number((S.settings.default_caps || {})[String(i)] || 0);
      capUi.dirty = false;
    }
    var save = h('button', { type: 'button', class: 'btn primary', text: 'Save defaults', disabled: !capUi.dirty });
    var reset = h('button', { type: 'button', class: 'btn ghost', text: 'Discard', hidden: !capUi.dirty, on: { click: function () { capUi.dirty = false; renderCapacity(); } } });
    var steppers = CS.weekdayOrder().map(function (d) {
      var st = CS.Stepper({ value: capUi.draft[d], min: 0, max: 99, label: CS.DAY_LONG[d] + ' limit', onChange: function (v) {
        capUi.draft[d] = v; capUi.dirty = true; save.disabled = false; reset.hidden = false;
      } });
      return h('div', { class: 'wd' }, h('span', { class: 'wd-name', text: CS.DAY_SHORT[d] }), st.el);
    });
    save.addEventListener('click', function () {
      // block lowering a weekday default below what is already picked on a date that follows it
      var bad = CS.monthDays(S.month).filter(function (day) { return !S.dayCaps.has(day) && CS.picksOn(day).length > capUi.draft[CS.dow(day)]; });
      if (bad.length) { CS.toast(CS.fmtShort(bad[0]) + ' already has ' + CS.picksOn(bad[0]).length + ' picked, more than the new limit of ' + capUi.draft[CS.dow(bad[0])] + '.', 'error'); return; }
      act(save, async function () {
        var caps = {}; for (var d = 0; d < 7; d++) caps[String(d)] = capUi.draft[d];
        await S.api.saveSettings({ default_caps: caps }); capUi.dirty = false; await CS.reloadAll();
      }, 'Weekday defaults saved.');
    });
    var defaults = h('section', { class: 'card pad' },
      cardHead('Weekday defaults', 'Maximum agents off per weekday. 0 blocks the weekday. Individual dates can override this below.', h('div', { class: 'row gap' }, reset, save)),
      h('div', { class: 'wd-grid' }, steppers));

    // month grid of per-date overrides
    var first = S.month, lead = (CS.dow(first) - CS.WEEK_START + 7) % 7, today = CS.today();
    var grid = h('div', { class: 'cal-grid cap-grid', role: 'group', 'aria-label': 'Capacity by date, ' + CS.monthTitle(first) });
    for (var k = 0; k < lead; k++) grid.appendChild(h('span', { class: 'day is-other', 'aria-hidden': 'true' }));
    CS.monthDays(first).forEach(function (day) {
      var o = S.dayCaps.get(day), cap = CS.capFor(day), n = CS.picksOn(day).length;
      var b = h('button', { type: 'button', class: 'day cap-day' + (o ? ' is-override' : '') + (cap === 0 ? ' is-blocked' : '') + (day === today ? ' is-today' : ''), 'aria-label': CS.fmtLong(day) + ', limit ' + cap + ', ' + n + ' picked' + (o ? ', custom limit' : ', default limit'), on: { click: function () { editDayCap(day); } } },
        h('span', { class: 'd-top' }, h('span', { class: 'd-num', text: CS.parse(day).d }), h('span', { class: 'd-cap', text: n + '/' + cap })),
        h('span', { class: 'cap-big', text: cap === 0 ? 'Blocked' : cap }),
        h('span', { class: 'd-foot' }, h('span', { class: 'd-tag' }, o ? [CS.icon('spark', 12), h('span', { text: 'Custom' })] : null), h('span', { class: 'd-bar' }, h('i', { style: '--p:' + (cap ? Math.min(1, n / cap) : 0) }))));
      grid.appendChild(b);
    });
    var cal = h('section', { class: 'card cal' },
      h('div', { class: 'cal-head' }, h('h3', { text: 'Limits for ' + CS.monthTitle(first) }), h('p', { class: 'muted small', text: 'Click a date to set a custom limit. Custom dates are marked.' })),
      h('div', { class: 'cal-dow', 'aria-hidden': 'true' }, CS.weekdayOrder().map(function (d) { return h('span', { text: CS.DAY_SHORT[d] }); })), grid);
    mount('capacity', [defaults, cal]);
  }

  function editDayCap(day) {
    var o = S.dayCaps.get(day), picked = CS.picksOn(day).length, def = Number(((S.settings.default_caps || {})[String(CS.dow(day))]) || 0);
    var st = CS.Stepper({ value: o ? o.max_off : CS.capFor(day), min: 0, max: 99, label: 'Maximum agents off' });
    var note = h('input', { type: 'text', class: 'input', maxlength: 120, placeholder: 'Optional, e.g. Public holiday', value: o && o.note || '' });
    var warn = h('p', { class: 'form-error', role: 'alert' });
    var body = h('div', { class: 'stack' },
      h('p', { class: 'muted', text: picked + ' agent' + (picked === 1 ? '' : 's') + ' off on this date. Weekday default is ' + def + '. A limit of 0 blocks the date.' }),
      CS.field('Maximum agents off', st.el), CS.field('Note', note), warn);
    var actions = [{ label: 'Cancel', kind: 'ghost' }];
    if (o) actions.push({ label: 'Reset to default', kind: 'ghost', onClick: async function () {
      try { await S.api.deleteDayCap(day); await CS.reloadAll(); CS.toast(CS.fmtShort(day) + ' reset to default.', 'success'); } catch (e) { CS.toast(e.message, 'error'); return false; }
    } });
    actions.push({ label: 'Save', kind: 'primary', onClick: async function () {
      if (st.get() < picked) { warn.textContent = 'Already ' + picked + ' picked. The limit cannot go below that.'; CS.shake(warn); return false; }
      try { await S.api.saveDayCap(day, st.get(), note.value.trim()); await CS.reloadAll(); CS.toast(CS.fmtShort(day) + ' limit saved.', 'success'); } catch (e) { CS.toast(e.message, 'error'); return false; }
    } });
    CS.modal({ title: CS.fmtLong(day), body: body, actions: actions });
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
    mount('agents', [toolbar, table]);
  }

  function passwordRow(input) {
    var gen = h('button', { type: 'button', class: 'btn ghost', on: { click: function () { input.value = CS.genPassword(); input.type = 'text'; } } }, CS.icon('refresh', 16), 'Generate');
    var cp = h('button', { type: 'button', class: 'btn ghost', on: { click: async function () { if (input.value) CS.toast((await CS.copyText(input.value)) ? 'Password copied.' : 'Could not copy.', 'success'); } } }, CS.icon('copy', 16), 'Copy');
    return h('div', { class: 'row gap nowrap' }, input, gen, cp);
  }

  function agentForm(p) {
    var name = h('input', { type: 'text', class: 'input', value: p ? p.full_name : '', autocomplete: 'off' });
    var email = h('input', { type: 'email', class: 'input', value: p ? p.email : '', autocomplete: 'off' });
    var team = h('input', { type: 'text', class: 'input', value: p && p.team || '', placeholder: 'e.g. Support', autocomplete: 'off' });
    var role = CS.Select({ label: 'Role', value: p ? p.role : 'agent', options: [{ value: 'agent', label: 'Agent' }, { value: 'admin', label: 'Admin' }] });
    var pw = h('input', { type: 'password', class: 'input grow', placeholder: p ? 'Leave blank to keep' : 'Temporary password', autocomplete: 'new-password' });
    var teams = teamsOf(S.profiles);
    var body = h('div', { class: 'stack' },
      CS.field('Full name', name), CS.field('Email', email),
      CS.field('Team', team), teams.length ? h('div', { class: 'chips' }, teams.map(function (t) { return h('button', { type: 'button', class: 'chip btnchip', text: t, on: { click: function () { team.value = t; } } }); })) : null,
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
            var b = { action: 'update', id: p.id, full_name: name.value.trim(), email: email.value.trim(), role: role.get(), team: team.value.trim() || null };
            if (pw.value) b.password = pw.value;
            await S.api.adminUsers(b);
          } else {
            await S.api.adminUsers({ action: 'create', email: email.value.trim(), password: pw.value, full_name: name.value.trim(), role: role.get(), team: team.value.trim() || null });
          }
          await CS.loadProfiles(); renderAgents();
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
    try { await S.api.adminUsers({ action: 'delete', id: p.id }); await CS.loadProfiles(); renderAgents(); CS.loadMonth(); CS.toast(p.full_name + ' was deleted.', 'success'); }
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

  CS.registerView('overview', { render: renderOverview });
  CS.registerView('capacity', { render: renderCapacity });
  CS.registerView('agents', { render: renderAgents });
  CS.registerView('settings', { render: renderSettings });
})();
