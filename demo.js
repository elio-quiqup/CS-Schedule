// Dev preview only: loaded by app.js when the URL has ?demo=1. In-memory fake backend with the same
// interface as api.js, no network. Options: &as=agent (default admin), &mine=1 (demo user already has a pick).
(function () {
  var CS = window.CS;

  CS.createDemoApi = function (params) {
    var asAgent = params.get('as') === 'agent', wantMine = params.get('mine') === '1';
    var NAMES = [['Layla Haddad', 'LM'], ['Omar Khalil', 'LM'], ['Nour Saleh', 'CB'], ['Karim Aoun', 'FF'], ['Maya Farah', 'CB'], ['Rami Daher', 'LM'],
      ['Dina Mansour', 'FF'], ['Sami Nassar', 'CB'], ['Lina Gerges', 'LM'], ['Tarek Yazbek', 'FF'], ['Rita Abboud', 'CB'], ['Jad Fakhoury', 'LM'],
      ['Yara Sleiman', 'FF'], ['Elias Rizk', 'CB'], ['Hala Moussa', 'LM'], ['Fadi Hamdan', 'FF']];
    var profiles = [{ id: 'me', full_name: asAgent ? 'Sara Bitar' : 'Alex Morgan', email: asAgent ? 'sara@example.com' : 'alex@example.com', role: asAgent ? 'agent' : 'admin', team: asAgent ? 'LM' : null, active: true, created_at: '2026-01-05T08:00:00Z' }];
    NAMES.forEach(function (n, i) {
      profiles.push({ id: 'u' + i, full_name: n[0], email: n[0].toLowerCase().replace(/[^a-z]+/g, '.') + '@example.com', role: 'agent', team: n[1], active: i !== 14, created_at: '2026-01-05T08:00:00Z' });
    });
    if (asAgent) profiles.push({ id: 'adm', full_name: 'Alex Morgan', email: 'alex@example.com', role: 'admin', team: null, active: true, created_at: '2026-01-01T08:00:00Z' });

    var settings = { id: 1, default_caps: { 0: 0, 1: 3, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1 }, open_days_before: 7, close_day_of_month: 1, allow_change: true, show_names: true, timezone: 'Asia/Beirut', updated_at: new Date().toISOString() };
    var dayCaps = {}, windows = {}, picks = [], seeded = {}, signedIn = true, authCb = null, seq = 1;

    // Seed deterministic picks for a month the first time it is requested.
    function seed(month) {
      if (seeded[month]) return; seeded[month] = true;
      var p = CS.parse(month), seedN = p.y * 12 + p.m, days = CS.monthDays(month);
      var r = function () { seedN = (seedN * 9301 + 49297) % 233280; return seedN / 233280; };
      if (p.m === 12) { dayCaps[CS.ymd(p.y, 12, 25)] = { day: CS.ymd(p.y, 12, 25), max_off: 0, note: 'Public holiday' }; dayCaps[CS.ymd(p.y, 12, 31)] = { day: CS.ymd(p.y, 12, 31), max_off: 1, note: 'Year-end coverage' }; }
      var weekdays = days.filter(function (d) { return capFor(d) > 0; });
      var agents = profiles.filter(function (x) { return x.active && x.role === 'agent' && x.id !== 'me'; });
      agents.slice(0, 11).forEach(function (a, i) {
        for (var t = 0; t < 12; t++) {
          var d = weekdays[Math.floor(r() * weekdays.length)];
          if (picks.filter(function (k) { return k.day === d; }).length < capFor(d)) {
            picks.push({ id: 'p' + seq++, user_id: a.id, month: month, day: d, created_at: new Date(Date.now() - (i + 1) * 5400000).toISOString(), created_by: i === 3 ? 'me' : a.id });
            break;
          }
        }
      });
      if (wantMine) { var d2 = weekdays.find(function (d) { return picks.filter(function (k) { return k.day === d; }).length < capFor(d); }); if (d2 && d2 > CS.today()) picks.push({ id: 'p' + seq++, user_id: 'me', month: month, day: d2, created_at: new Date().toISOString(), created_by: 'me' }); }
    }
    function capFor(day) { var o = dayCaps[day]; return o ? o.max_off : Number(settings.default_caps[String(CS.dow(day))] || 0); }

    function status(month) {
      var w = windows[month] || {}, p = CS.parse(month), tz = settings.timezone;
      var opensDay = CS.addDays(month, -settings.open_days_before), closesDay = CS.ymd(p.y, p.m, settings.close_day_of_month);
      var o = w.opens_at || CS.zonedToUtc({ y: CS.parse(opensDay).y, m: CS.parse(opensDay).m, d: CS.parse(opensDay).d, h: 0, mi: 0 }, tz).toISOString();
      var c = w.closes_at || CS.zonedToUtc({ y: p.y, m: p.m, d: settings.close_day_of_month, h: 0, mi: 0 }, tz).toISOString();
      var locked = !!w.locked, now = Date.now();
      return { opens_at: o, closes_at: c, locked: locked, is_open: !locked && now >= Date.parse(o) && now < Date.parse(c) };
    }
    var wait = function (v) { return new Promise(function (res) { setTimeout(function () { res(v); }, 120); }); };
    var fail = function (m) { return new Promise(function (_, rej) { setTimeout(function () { rej(new Error(m)); }, 120); }); };

    return {
      demo: true,
      getSession: function () { return wait(signedIn ? { user: { id: 'me', email: profiles[0].email } } : null); },
      onAuthChange: function (cb) { authCb = cb; },
      signIn: function () { signedIn = true; return wait(); },
      signOut: function () { signedIn = false; if (authCb) authCb('SIGNED_OUT'); return wait(); },
      updatePassword: function () { return wait(); },
      hasAdmin: function () { return wait(true); },
      bootstrap: function () { return wait(); },
      adminUsers: function (b) {
        if (b.action === 'create') profiles.push({ id: 'n' + seq++, full_name: b.full_name, email: b.email, role: b.role, team: b.team, active: true, created_at: new Date().toISOString() });
        else if (b.action === 'update') { var p = profiles.find(function (x) { return x.id === b.id; }); if (p) ['full_name', 'email', 'role', 'team', 'active'].forEach(function (k) { if (k in b) p[k] = b[k]; }); }
        else if (b.action === 'delete') { profiles = profiles.filter(function (x) { return x.id !== b.id; }); picks = picks.filter(function (k) { return k.user_id !== b.id; }); }
        return wait({ ok: true });
      },
      getProfile: function (id) { return wait(profiles.find(function (p) { return p.id === id; })); },
      listProfiles: function () { return wait(profiles.map(function (p) { return Object.assign({}, p); })); },
      getSettings: function () { return wait(JSON.parse(JSON.stringify(settings))); },
      saveSettings: function (patch) { Object.assign(settings, patch); return wait(); },
      getMonth: function (month) {
        seed(month);
        return wait({
          picks: picks.filter(function (k) { return k.month === month; }).map(function (k) { return Object.assign({}, k); }),
          dayCaps: Object.keys(dayCaps).filter(function (d) { return CS.monthOf(d) === month; }).map(function (d) { return dayCaps[d]; }),
          windowRow: windows[month] ? Object.assign({ month: month }, windows[month]) : null,
          status: status(month)
        });
      },
      getMonthStatus: function (month) { return wait(status(month)); },
      pickDay: function (day, o) {
        o = o || {}; var uid = o.user || 'me', month = CS.monthOf(day), st = status(month), admin = !!o.user;
        var existing = picks.find(function (k) { return k.user_id === uid && k.month === month; });
        if (!(admin && o.force)) {
          if (!st.is_open && !admin) return fail('Picking for this month is closed.');
          if (capFor(day) === 0) return fail('That date is blocked. Please pick another one.');
          if (picks.filter(function (k) { return k.day === day && k.user_id !== uid; }).length >= capFor(day)) return fail('That date is full. Please pick another one.');
          if (existing && !settings.allow_change && !admin) return fail('Changing your pick is not allowed.');
        }
        picks = picks.filter(function (k) { return !(k.user_id === uid && k.month === month); });
        picks.push({ id: 'p' + seq++, user_id: uid, month: month, day: day, created_at: new Date().toISOString(), created_by: 'me' });
        return wait();
      },
      unpick: function (month, o) { var uid = (o && o.user) || 'me'; picks = picks.filter(function (k) { return !(k.user_id === uid && k.month === month); }); return wait(); },
      saveDayCap: function (day, max, note) { dayCaps[day] = { day: day, max_off: max, note: note }; return wait(); },
      deleteDayCap: function (day) { delete dayCaps[day]; return wait(); },
      saveMonthWindow: function (month, w) { windows[month] = { opens_at: w.opens_at, closes_at: w.closes_at, locked: !!w.locked }; return wait(); },
      deleteMonthWindow: function (month) { delete windows[month]; return wait(); },
      subscribe: function () { return function () {}; }
    };
  };
})();
