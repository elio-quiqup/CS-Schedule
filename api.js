// Supabase-backed API. demo.js implements the exact same interface in memory.
(function () {
  var CS = window.CS;

  CS.createApi = function (cfg) {
    var sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
      auth: { persistSession: true, storage: window.localStorage }
    });

    // Unwrap {data, error} and throw a plain Error carrying the human message.
    async function q(p) {
      var r = await p;
      if (r.error) throw new Error(r.error.message || 'Something went wrong.');
      return r.data;
    }

    async function adminUsers(body) {
      var r = await sb.functions.invoke('admin-users', { body: body });
      if (r.error) {
        var msg = r.error.message || 'Request failed.';
        try {
          if (r.error.context && r.error.context.json) {
            var j = await r.error.context.json();
            if (j && j.error) msg = j.error;
          }
        } catch (e) { /* keep generic message */ }
        throw new Error(msg);
      }
      if (r.data && r.data.error) throw new Error(r.data.error);
      return r.data;
    }

    function lastDay(month) { return CS.ymd(CS.parse(month).y, CS.parse(month).m, CS.daysInMonth(month)); }

    return {
      demo: false,
      async getSession() { var r = await sb.auth.getSession(); return r.data.session; },
      onAuthChange(cb) { sb.auth.onAuthStateChange(function (ev, s) { cb(ev, s); }); },
      async signIn(email, password) { await q(sb.auth.signInWithPassword({ email: email, password: password })); },
      async signOut() { await sb.auth.signOut(); },
      async updatePassword(password) { await q(sb.auth.updateUser({ password: password })); },

      async hasAdmin() { var d = await adminUsers({ action: 'status' }); return !!(d && d.has_admin); },
      async bootstrap(b) { await adminUsers({ action: 'bootstrap', email: b.email, password: b.password, full_name: b.full_name }); },
      adminUsers: adminUsers,

      async getProfile(id) { return q(sb.from('profiles').select('*').eq('id', id).maybeSingle()); },
      async listProfiles() { return q(sb.from('profiles').select('*').order('full_name')); },
      async getSettings() { return q(sb.from('settings').select('*').eq('id', 1).single()); },
      async saveSettings(patch) {
        await q(sb.from('settings').update(Object.assign({ updated_at: new Date().toISOString() }, patch)).eq('id', 1));
      },

      // Everything the calendar needs for one month.
      async getMonth(month) {
        var res = await Promise.all([
          q(sb.from('picks').select('*').eq('month', month)),
          q(sb.from('day_caps').select('*').gte('day', month).lte('day', lastDay(month))),
          q(sb.from('month_windows').select('*').eq('month', month).maybeSingle()),
          this.getMonthStatus(month),
          this.getMonthAgents(month)
        ]);
        return { picks: res[0] || [], dayCaps: res[1] || [], windowRow: res[2], status: res[3], monthAgents: res[4] };
      },
      // Who may pick in a month: user ids listed in month_agents. An empty list means everyone.
      async getMonthAgents(month) {
        var rows = await q(sb.from('month_agents').select('user_id').eq('month', month));
        return (rows || []).map(function (r) { return r.user_id; });
      },
      // Replace the month's list (delete all, then insert). An empty list = Everyone.
      async setMonthAgents(month, ids) {
        await q(sb.from('month_agents').delete().eq('month', month));
        if (ids.length) await q(sb.from('month_agents').insert(ids.map(function (id) { return { month: month, user_id: id }; })));
      },
      async getMonthStatus(month) {
        var d = await q(sb.rpc('month_status', { p_month: month }));
        return Array.isArray(d) ? d[0] : d;
      },

      async pickDay(day, o) {
        var args = { p_day: day };
        if (o && o.user) { args.p_user = o.user; if (o.force) args.p_force = true; }
        await q(sb.rpc('pick_day', args));
      },
      async unpick(month, o) {
        var args = { p_month: month };
        if (o && o.user) args.p_user = o.user;
        await q(sb.rpc('unpick', args));
      },

      async listTeams() { return q(sb.from('teams').select('*').order('position')); },
      async addTeam(name, position) { await q(sb.from('teams').insert({ name: name, position: position })); },
      async renameTeam(oldName, newName) { await q(sb.from('teams').update({ name: newName }).eq('name', oldName)); },
      async setTeamPosition(name, position) { await q(sb.from('teams').update({ position: position }).eq('name', name)); },
      async deleteTeam(name) { await q(sb.from('teams').delete().eq('name', name)); },
      async listTeamCaps() { return q(sb.from('team_default_caps').select('*')); },
      async saveTeamCap(team, dow, maxOff) { await q(sb.from('team_default_caps').upsert({ team: team, dow: dow, max_off: maxOff })); },
      async deleteTeamCap(team, dow) { await q(sb.from('team_default_caps').delete().eq('team', team).eq('dow', dow)); },

      // team '' = overall cap for the date, otherwise that team's override
      async saveDayCap(day, team, maxOff, note) { await q(sb.from('day_caps').upsert({ day: day, team: team || '', max_off: maxOff, note: note || null })); },
      // Batch helpers for multi-date editing: one upsert with an array, deletes grouped per team.
      async saveDayCaps(rows) { if (rows.length) await q(sb.from('day_caps').upsert(rows.map(function (r) { return { day: r.day, team: r.team || '', max_off: r.max_off, note: r.note || null }; }))); },
      async deleteDayCaps(team, days) { if (days.length) await q(sb.from('day_caps').delete().eq('team', team || '').in('day', days)); },
      async deleteDayCap(day, team) { await q(sb.from('day_caps').delete().eq('day', day).eq('team', team || '')); },
      async saveMonthWindow(month, w) {
        await q(sb.from('month_windows').upsert({ month: month, opens_at: w.opens_at || null, closes_at: w.closes_at || null, locked: !!w.locked }));
      },
      async deleteMonthWindow(month) { await q(sb.from('month_windows').delete().eq('month', month)); },

      subscribe(cb) {
        var ch = sb.channel('days-off');
        ['picks', 'day_caps', 'settings', 'month_windows', 'teams', 'team_default_caps', 'profiles', 'month_agents'].forEach(function (t) {
          ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, cb);
        });
        ch.subscribe();
        return function () { sb.removeChannel(ch); };
      }
    };
  };
})();
