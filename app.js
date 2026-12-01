// Core: state, data loading, auth screens, shell (tabs, month nav, account menu), boot.
(function () {
  var CS = window.CS, h = CS.h, $ = CS.$;
  var cfg = window.APP_CONFIG;
  var params = new URLSearchParams(location.search);
  var DEMO = params.get('demo') === '1';

  var S = CS.state;
  var VIEWS = ['calendar', 'overview', 'capacity', 'agents', 'settings'];
  var TITLES = { calendar: 'Calendar', overview: 'Overview', capacity: 'Capacity', agents: 'Agents', settings: 'Settings' };
  var NO_MONTH = { agents: true };

  /* ---------- Model helpers shared by all views ---------- */
  CS.isAdmin = function () { return !!(S.me && S.me.role === 'admin'); };
  // The signed-in admin, even while previewing as an agent (S.me is swapped during a preview).
  CS.isRealAdmin = function () { var m = S.realMe || S.me; return !!(m && m.role === 'admin'); };
  // Who may submit in the viewed month: no rows in month_agents = everyone, otherwise only the listed agents.
  CS.restricted = function () { return S.monthAgents.length > 0; };
  CS.eligible = function (userId) { // admins are never restricted
    if (!S.monthAgents.length || S.monthAgents.indexOf(userId) >= 0) return true;
    var p = S.profMap.get(userId) || (S.me && S.me.id === userId ? S.me : null);
    return !!(p && p.role === 'admin');
  };
  CS.activeAgents = function () { return S.profiles.filter(function (p) { return p.active && p.role === 'agent'; }); };
  CS.tz = function () { return (S.settings && S.settings.timezone) || 'Asia/Beirut'; };
  CS.today = function () { return CS.todayIn(CS.tz()); };
  CS.canSeeNames = function () { return CS.isAdmin() || !!(S.settings && S.settings.show_names); };
  CS.dayCapRow = function (day, team) { return S.dayCaps.get(day + '|' + (team || '')) || null; };
  CS.teamCapFor = function (day, team) { // null = no limit for that team on that date
    var o = CS.dayCapRow(day, team);
    if (o) return o.max_off;
    var k = team + '|' + CS.dow(day);
    return S.teamCaps.has(k) ? S.teamCaps.get(k) : null;
  };
  CS.picksOnTeam = function (day, team) {
    return CS.picksOn(day).filter(function (p) { var pr = S.profMap.get(p.user_id); return pr && pr.team === team; });
  };
  CS.nameOf = function (id) { var p = S.profMap.get(id); return p ? p.full_name || p.email : 'Unknown'; };
  CS.isLoading = function () { return !S.ready || S.dataMonth !== S.month; };
  CS.capFor = function (day) {
    var o = CS.dayCapRow(day, '');
    if (o) return o.max_off;
    var caps = (S.settings && S.settings.default_caps) || {};
    var v = caps[String(CS.dow(day))];
    return v == null ? 0 : Number(v);
  };
  CS.picksOn = function (day) { return S.byDay.get(day) || []; };
  CS.myPick = function () { return S.me ? S.picks.find(function (p) { return p.user_id === S.me.id; }) || null : null; };
  CS.reindex = function () {
    S.byDay = new Map();
    S.picks.forEach(function (p) { if (!S.byDay.has(p.day)) S.byDay.set(p.day, []); S.byDay.get(p.day).push(p); });
  };
  CS.windowInfo = function () { // pill text + kind for the selected month
    var st = S.status, tz = CS.tz();
    if (!st) return null;
    if (st.locked) return { text: 'Locked', kind: 'locked', open: false };
    if (st.is_open) return { text: st.closes_at ? 'Open · closes ' + CS.fmtDayInTz(st.closes_at, tz) : 'Open', kind: 'open', open: true };
    if (st.opens_at && Date.now() < Date.parse(st.opens_at)) return { text: 'Opens ' + CS.fmtDayInTz(st.opens_at, tz), kind: 'soon', open: false };
    return { text: 'Closed', kind: 'closed', open: false };
  };

  /* ---------- Data loading ---------- */
  CS.loadMonth = async function () {
    var tok = ++S.tok, m = S.month;
    try {
      var d = await S.api.getMonth(m);
      if (tok !== S.tok) return;
      S.picks = d.picks; S.dayCaps = new Map(d.dayCaps.map(function (r) { return [r.day + '|' + (r.team || ''), r]; }));
      S.monthRow = d.windowRow; S.status = d.status; S.monthAgents = d.monthAgents || []; S.dataMonth = m;
      CS.reindex();
    } catch (e) { if (tok === S.tok) CS.toast(e.message, 'error'); }
    CS.render();
  };
  // Settings, teams, per-team weekday caps and profiles (all small tables, loaded together).
  CS.loadMeta = async function () {
    var r = await Promise.all([
      S.api.getSettings().catch(function () { return S.settings; }),
      S.api.listTeams().catch(function () { return S.teams; }),
      S.api.listTeamCaps().catch(function () { return null; }),
      S.api.listProfiles().catch(function () { return null; })
    ]);
    S.settings = r[0]; S.teams = r[1] || [];
    if (r[2]) S.teamCaps = new Map(r[2].map(function (x) { return [x.team + '|' + x.dow, x.max_off]; }));
    if (r[3]) {
      S.profiles = r[3]; S.profMap = new Map(S.profiles.map(function (x) { return [x.id, x]; }));
      if (S.me && S.profMap.get(S.me.id)) S.me = S.profMap.get(S.me.id);
      if (S.realMe && S.profMap.get(S.realMe.id)) S.realMe = S.profMap.get(S.realMe.id);
    }
  };
  CS.reloadAll = async function () { await CS.loadMeta(); await CS.loadMonth(); };
  var scheduleReload = CS.debounce(function () { if (S.me) CS.reloadAll(); }, 300);

  CS.setMonth = function (m, dir) {
    if (m === S.month) return;
    dir = dir || (m > S.month ? 1 : -1);
    S.month = m; S.tok++;
    CS.render({ dir: dir, monthChanged: true });
    CS.loadMonth();
  };
  CS.go = function (view) {
    if (!VIEWS.includes(view) || (view !== 'calendar' && !CS.isAdmin())) view = 'calendar';
    var pv = CS.views[S.view];
    if (pv && pv.clearSelection && view !== S.view) pv.clearSelection();
    S.view = view;
    if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
    CS.render({ viewChanged: true });
  };

  /* ---------- Rendering shell ---------- */
  var titleEl, pillEl;
  CS.render = function (o) {
    o = o || {};
    if (!S.me) return;
    // header
    var nomonth = !!NO_MONTH[S.view];
    $('#monthnav').hidden = nomonth;
    $('#page-title').hidden = !nomonth; $('#page-title').textContent = TITLES[S.view];
    var t = CS.monthTitle(S.month);
    if (titleEl.textContent !== t) {
      titleEl.textContent = t;
      if (o.dir) CS.animate(titleEl, [{ opacity: 0, transform: 'translateX(' + (o.dir > 0 ? 14 : -14) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 220 });
    }
    var w = S.dataMonth === S.month ? CS.windowInfo() : null;
    pillEl.className = 'pill ' + (w ? w.kind : 'pending'); // 'pending' is invisible but keeps its space (no layout shift)
    if (w) {
      pillEl.textContent = '';
      pillEl.append(CS.icon(w.kind === 'locked' ? 'lock' : w.kind === 'open' ? 'check' : 'cal', 14), h('span', { text: w.text }));
    } else if (!pillEl.firstChild) pillEl.textContent = 'Loading';
    // admin-only header controls
    var adminHere = CS.isRealAdmin() && !S.preview;
    $('#preview-btn').hidden = !adminHere;
    var wb = $('#who-btn'), showWho = adminHere && S.view === 'calendar';
    wb.hidden = !showWho;
    if (showWho) {
      var loading = CS.isLoading(), nAgents = CS.activeAgents().length;
      var elig = S.monthAgents.filter(function (id) { var p = S.profMap.get(id); return p && p.active && p.role === 'agent'; }).length;
      var wt = 'Who can pick' + (loading ? '' : ' · ' + (CS.restricted() ? elig + ' of ' + nAgents : 'Everyone'));
      if (wb.dataset.t !== wt) { wb.dataset.t = wt; CS.clear(wb); wb.append(CS.icon('users', 16), h('span', { text: wt })); }
      wb.disabled = loading;
      wb.classList.toggle('is-limited', !loading && CS.restricted());
    }
    // tabs + views
    document.querySelectorAll('#tabs .tab').forEach(function (b) {
      var on = b.dataset.view === S.view; b.classList.toggle('is-active', on); b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    VIEWS.forEach(function (v) { var el = $('#v-' + v); if (el) el.hidden = v !== S.view; });
    var view = CS.views[S.view];
    if (view) view.render(o);
  };


  function buildTabs() {
    var tabs = $('#tabs'); CS.clear(tabs);
    tabs.hidden = !CS.isAdmin();
    if (!CS.isAdmin()) return;
    VIEWS.forEach(function (v) {
      tabs.appendChild(h('button', { type: 'button', class: 'tab', 'data-view': v, text: TITLES[v], on: { click: function () { CS.go(v); } } }));
    });
  }

  function openAccountMenu() {
    var btn = $('#account-btn'), pop, who = S.realMe || S.me;
    var item = function (icon, text, fn) {
      return h('button', { type: 'button', class: 'menu-item', role: 'menuitem', on: { click: function () { pop.close(); fn(); } } }, CS.icon(icon, 16), h('span', { class: 'mi-label', text: text }));
    };
    var menu = h('div', { class: 'menu account-menu', role: 'menu' },
      h('div', { class: 'acc-head' }, CS.avatar(who.full_name || who.email, who.id, 'lg'),
        h('div', null, h('strong', { text: who.full_name || who.email }), h('div', { class: 'muted small', text: who.email }),
          h('span', { class: 'chip ' + (who.role === 'admin' ? 'accent' : ''), text: who.role === 'admin' ? 'Admin' : 'Agent' }))),
      h('div', { class: 'menu-sep' }),
      S.preview ? item('x', 'Exit preview', CS.exitPreview) : CS.isRealAdmin() ? item('eye', 'View as agent…', CS.openAgentPicker) : null,
      item('key', 'Change password', changePassword),
      item(CSTheme.current() === 'dark' ? 'sun' : 'moon', CSTheme.current() === 'dark' ? 'Light theme' : 'Dark theme', toggleTheme),
      item('logout', 'Sign out', CS.signOut));
    pop = CS.popover(btn, menu, { align: 'right' });
  }
  function toggleTheme() { CSTheme.toggle(); syncThemeBtn(); }
  function syncThemeBtn() {
    var b = $('#theme-btn'); CS.clear(b);
    b.appendChild(CS.icon(CSTheme.current() === 'dark' ? 'sun' : 'moon', 18));
    b.setAttribute('aria-label', CSTheme.current() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }

  /* ---------- View as agent (read-only preview for admins) ---------- */
  CS.openAgentPicker = function () {
    CS.pickAgent({ current: S.preview && !S.preview.generic ? S.me.id : S.preview ? '__preview__' : null, onPick: function (prof) { CS.startPreview(prof); } });
  };
  function syncPreviewBar() {
    var bar = $('#preview-bar'), on = !!S.preview;
    document.body.classList.toggle('previewing', on);
    bar.hidden = !on; CS.clear(bar);
    if (!on) return;
    var generic = S.preview.generic, nm = generic ? 'a generic agent' : (S.me.full_name || S.me.email);
    var tm = generic ? ' (no team)' : S.me.team ? ' (' + S.me.team + ')' : ' (no team)';
    bar.append(
      h('span', { class: 'pv-ico' }, CS.icon('eye', 16)),
      h('span', { class: 'pv-text', 'aria-live': 'polite' }, 'Viewing as ', h('strong', { text: nm }), tm, ' · read-only preview'),
      h('span', { class: 'pv-actions' },
        h('button', { type: 'button', class: 'btn sm pv-btn', text: 'Switch agent', on: { click: CS.openAgentPicker } }),
        h('button', { type: 'button', class: 'btn sm pv-btn solid', title: 'Exit preview (Esc)', on: { click: CS.exitPreview } }, 'Exit preview')));
  }
  // prof = an agent profile, or null for a generic agent with no team.
  CS.startPreview = function (prof) {
    if (!CS.isRealAdmin()) return;
    if (!S.preview) { S.realMe = S.me; S.back = { view: S.view, scroll: window.scrollY }; }
    S.me = prof || { id: '__preview__', full_name: 'Agent', email: '', role: 'agent', team: null, active: true };
    S.preview = { generic: !prof };
    S.view = 'calendar';
    CS.selBar.hide();
    CS.views.calendar.reset();
    buildTabs(); syncPreviewBar();
    history.replaceState(null, '', '#calendar');
    window.scrollTo(0, 0);
    CS.render({ viewChanged: true });
  };
  CS.exitPreview = function () {
    if (!S.preview) return;
    var back = S.back || { view: 'calendar', scroll: 0 };
    S.me = S.realMe; S.realMe = null; S.preview = null; S.back = null;
    CS.views.calendar.reset();
    S.view = back.view;
    buildTabs(); syncPreviewBar();
    history.replaceState(null, '', '#' + S.view);
    CS.render({ viewChanged: true });
    requestAnimationFrame(function () { window.scrollTo(0, back.scroll); });
  };

  function changePassword() {
    var p1 = h('input', { type: 'password', class: 'input', autocomplete: 'new-password', minlength: 8 });
    var p2 = h('input', { type: 'password', class: 'input', autocomplete: 'new-password' });
    CS.modal({
      title: 'Change password',
      body: h('div', { class: 'stack' }, CS.field('New password', p1, 'At least 8 characters.'), CS.field('Repeat new password', p2)),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        { label: 'Save password', kind: 'primary', onClick: async function () {
          if (p1.value.length < 8) { CS.toast('Password must be at least 8 characters.', 'error'); return false; }
          if (p1.value !== p2.value) { CS.toast('The two passwords do not match.', 'error'); return false; }
          try { await S.api.updatePassword(p1.value); CS.toast('Password updated.'); } catch (e) { CS.toast(e.message, 'error'); return false; }
        } }
      ]
    });
  }

  /* ---------- Auth screens ---------- */
  function authCard(title, sub, form) {
    var box = $('#auth'); CS.clear(box);
    box.appendChild(h('div', { class: 'auth-card' },
      h('div', { class: 'brand-mark big' }, CS.icon('cal', 26)),
      h('h1', { text: title }), h('p', { class: 'muted', text: sub }), form));
    box.hidden = false;
  }
  function submitBtn(text) { return h('button', { type: 'submit', class: 'btn primary block', text: text }); }

  async function showAuth(message) {
    $('#shell').hidden = true; $('#boot').hidden = true;
    var needSetup = false;
    try { needSetup = !(await S.api.hasAdmin()); } catch (e) { needSetup = false; }
    needSetup ? showSetup() : showSignIn(message);
  }

  function showSignIn(message) {
    var email = h('input', { type: 'email', class: 'input', autocomplete: 'username', required: true, placeholder: 'you@company.com' });
    var pw = h('input', { type: 'password', class: 'input', autocomplete: 'current-password', required: true });
    var err = h('p', { class: 'form-error', role: 'alert', text: message || '' });
    var btn = submitBtn('Sign in');
    var form = h('form', { class: 'stack', novalidate: true, on: { submit: async function (e) {
      e.preventDefault(); err.textContent = '';
      if (!email.value.trim() || !pw.value) { err.textContent = 'Enter your email and password.'; CS.shake(card()); return; }
      await CS.busy(btn, async function () {
        try { await S.api.signIn(email.value.trim(), pw.value); await enterApp(); }
        catch (ex) { err.textContent = /invalid login/i.test(ex.message) ? 'Wrong email or password.' : ex.message; CS.shake(card()); pw.select(); }
      });
    } } }, CS.field('Email', email), CS.field('Password', pw), err, btn);
    authCard(cfg.TEAM_NAME + ' · Days off', 'Sign in to pick your extra day off.', form);
    email.focus();
  }
  function card() { return $('.auth-card'); }

  function showSetup() {
    var name = h('input', { type: 'text', class: 'input', required: true, autocomplete: 'name' });
    var email = h('input', { type: 'email', class: 'input', required: true, autocomplete: 'username' });
    var pw = h('input', { type: 'password', class: 'input', required: true, autocomplete: 'new-password' });
    var pw2 = h('input', { type: 'password', class: 'input', required: true, autocomplete: 'new-password' });
    var err = h('p', { class: 'form-error', role: 'alert' });
    var btn = submitBtn('Create admin account');
    var form = h('form', { class: 'stack', novalidate: true, on: { submit: async function (e) {
      e.preventDefault(); err.textContent = '';
      var msg = !name.value.trim() ? 'Enter your name.' : !/^\S+@\S+\.\S+$/.test(email.value.trim()) ? 'Enter a valid email.' :
        pw.value.length < 8 ? 'Password must be at least 8 characters.' : pw.value !== pw2.value ? 'The two passwords do not match.' : '';
      if (msg) { err.textContent = msg; CS.shake(card()); return; }
      await CS.busy(btn, async function () {
        try {
          await S.api.bootstrap({ email: email.value.trim(), password: pw.value, full_name: name.value.trim() });
          await S.api.signIn(email.value.trim(), pw.value);
          await enterApp();
        } catch (ex) { err.textContent = ex.message; CS.shake(card()); }
      });
    } } }, CS.field('Full name', name), CS.field('Email', email), CS.field('Password', pw, 'At least 8 characters.'), CS.field('Repeat password', pw2), err, btn);
    authCard('Set up the admin account', 'No admin exists yet. Create the first one to get started.', form);
    name.focus();
  }

  /* ---------- Session lifecycle ---------- */
  async function enterApp() {
    var session = await S.api.getSession();
    if (!session) throw new Error('No session.');
    var me = await S.api.getProfile(session.user.id);
    if (!me) { await S.api.signOut(); throw new Error('No profile found for this account. Ask your team lead.'); }
    if (me.active === false) { await S.api.signOut(); throw new Error('This account is inactive. Ask your team lead.'); }
    S.me = me;
    await CS.loadMeta();
    if (!S.settings) throw new Error('Could not load settings.');
    var tz = CS.tz(), cur = CS.monthOf(CS.todayIn(tz)), next = CS.addMonths(cur, 1);
    var st = await S.api.getMonthStatus(next).catch(function () { return null; });
    S.month = st && (st.is_open || (st.opens_at && Date.now() >= Date.parse(st.opens_at))) ? next : cur;
    S.dataMonth = null; S.ready = false;

    $('#auth').hidden = true; $('#boot').hidden = true; $('#shell').hidden = false;
    var wanted = location.hash.slice(1);
    S.view = VIEWS.includes(wanted) && CS.isAdmin() ? wanted : 'calendar';
    buildTabs();
    $('#account-av').replaceChildren(CS.avatar(me.full_name || me.email, me.id));
    $('#account-name').textContent = (me.full_name || me.email).split(' ')[0];
    S.ready = true;
    CS.render({ viewChanged: true });
    CS.loadMonth();
    if (S.unsub) S.unsub();
    S.unsub = S.api.subscribe(scheduleReload);
  }

  function exitApp(message) {
    if (S.unsub) { S.unsub(); S.unsub = null; }
    S.me = null; S.realMe = null; S.preview = null; S.back = null; S.monthAgents = []; S.ready = false; S.picks = []; S.byDay = new Map();
    document.body.classList.remove('previewing'); $('#preview-bar').hidden = true;
    Object.keys(CS.views).forEach(function (k) { if (CS.views[k].reset) CS.views[k].reset(); });
    CS.selBar.hide();
    history.replaceState(null, '', location.pathname + location.search);
    showAuth(message);
  }
  CS.signOut = async function () { try { await S.api.signOut(); } catch (e) {} exitApp(); };

  /* ---------- Boot ---------- */
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }

  async function boot() {
    document.title = cfg.TEAM_NAME + ' · Days off';
    $('#brand-name').textContent = cfg.TEAM_NAME;
    titleEl = $('#month-title'); pillEl = $('#status-pill');
    $('#month-prev').addEventListener('click', function () { CS.setMonth(CS.addMonths(S.month, -1), -1); });
    $('#month-next').addEventListener('click', function () { CS.setMonth(CS.addMonths(S.month, 1), 1); });
    $('#theme-btn').addEventListener('click', toggleTheme);
    $('#account-btn').addEventListener('click', openAccountMenu);
    $('#who-btn').addEventListener('click', function () { CS.whoCanPick(); });
    var pb = $('#preview-btn'); pb.appendChild(CS.icon('eye', 18)); pb.addEventListener('click', CS.openAgentPicker);
    document.addEventListener('keydown', function (e) { // Esc leaves the preview unless a dialog or menu is open (those handle Esc themselves)
      if (e.key !== 'Escape' || !S.preview || e.defaultPrevented || $('#modal').open || document.querySelector('.popover')) return;
      CS.exitPreview();
    });
    syncThemeBtn();
    window.addEventListener('hashchange', function () { if (S.me) CS.go(location.hash.slice(1)); });

    try {
      if (DEMO) { await loadScript('demo.js'); S.api = CS.createDemoApi(params); }
      else S.api = CS.createApi(cfg);
    } catch (e) { $('#boot').textContent = 'Could not start the app: ' + e.message; return; }

    S.api.onAuthChange(function (ev) { if (ev === 'SIGNED_OUT' && S.me) setTimeout(function () { exitApp(); }, 0); });

    try {
      var session = await S.api.getSession();
      if (session) { await enterApp(); return; }
    } catch (e) { console.error(e); await showAuth(e.message); return; }
    showAuth();
  }
  document.addEventListener('DOMContentLoaded', boot);
})();
