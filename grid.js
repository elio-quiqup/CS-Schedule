// Shared month-grid helper used by the Calendar and Capacity tabs, so layout, entrance animation, month slide,
// keyboard navigation and multi-date selection are implemented exactly once.
(function () {
  var CS = window.CS, h = CS.h;

  /* ---------- Grid ---------- */
  // o: { label(month) -> aria label, cellInit(cell) -> append content into cell.el (in-month cells only) }
  CS.makeGrid = function (o) {
    var g = { cells: [], el: null, month: null, firstDone: false };
    g.head = h('div', { class: 'cal-dow', 'aria-hidden': 'true' },
      h('span', { class: 'dow-spacer' }),
      CS.weekdayOrder().map(function (d) { return h('span', { class: 'dow', 'data-dow': d, text: CS.DAY_SHORT[d] }); }));
    g.root = h('div', { class: 'grid-root' }, g.head);

    // Build (or rebuild) the 5-6 week grid for a month. dir = +1/-1 slides it in; otherwise staggered entrance on first build.
    g.build = function (month, dir) {
      var lead = (CS.dow(month) - CS.WEEK_START + 7) % 7, start = CS.addDays(month, -lead);
      var total = Math.ceil((lead + CS.daysInMonth(month)) / 7) * 7;
      var grid = h('div', { class: 'cal-grid', role: 'group', 'aria-label': o.label(month) });
      g.cells = [];
      for (var i = 0; i < total; i++) {
        if (i % 7 === 0) grid.appendChild(h('button', { type: 'button', class: 'week-handle', tabindex: -1, 'data-row': i / 7, 'aria-label': 'Select this week' }, CS.icon('check', 12)));
        var day = CS.addDays(start, i), inMonth = CS.monthOf(day) === month;
        var c = { day: day, inMonth: inMonth, i: i, sig: '' };
        c.el = h('button', { type: 'button', class: 'day' + (inMonth ? '' : ' is-other'), 'data-i': i, style: '--i:' + i, tabindex: -1, disabled: !inMonth });
        c.num = h('span', { class: 'd-num', text: CS.parse(day).d });
        if (inMonth) { c.sel = h('span', { class: 'sel-check', 'aria-hidden': 'true' }, CS.icon('check', 13)); o.cellInit(c); c.el.appendChild(c.sel); }
        else c.el.appendChild(h('span', { class: 'd-top' }, c.num));
        g.cells.push(c); grid.appendChild(c.el);
      }
      if (g.el) g.el.replaceWith(grid); else g.root.appendChild(grid);
      g.el = grid; g.month = month;
      if (dir) CS.animate(grid, [{ opacity: 0, transform: 'translateX(' + (dir > 0 ? 36 : -36) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
      else if (!g.firstDone) g.enter();
      g.firstDone = true;
      var t = CS.today(), ti = g.cells.findIndex(function (c) { return c.day === t && c.inMonth; });
      g.setRoving(ti >= 0 ? ti : g.cells.findIndex(function (c) { return c.inMonth; }));
      return g;
    };
    // Staggered fade/scale-in (CSS handles prefers-reduced-motion).
    g.enter = function () {
      if (!g.el) return;
      g.el.classList.remove('enter'); void g.el.offsetWidth; g.el.classList.add('enter');
      var el = g.el; setTimeout(function () { el.classList.remove('enter'); }, 1200);
    };
    g.setRoving = function (i) { g.cells.forEach(function (c, k) { if (c.inMonth) c.el.tabIndex = k === i ? 0 : -1; }); g.focusIdx = i; };
    g.reset = function () { g.month = null; g.firstDone = false; if (g.el) { g.el.remove(); g.el = null; } g.cells = []; };

    // Roving-tabindex arrow-key navigation.
    g.root.addEventListener('keydown', function (e) {
      var i = +(e.target.dataset && e.target.dataset.i);
      if (isNaN(i) || e.target.dataset.i === undefined) return;
      var t = null;
      if (e.key === 'ArrowRight') t = i + 1; else if (e.key === 'ArrowLeft') t = i - 1;
      else if (e.key === 'ArrowDown') t = i + 7; else if (e.key === 'ArrowUp') t = i - 7;
      else if (e.key === 'Home') t = g.cells.findIndex(function (c) { return c.inMonth; });
      else if (e.key === 'End') t = g.cells.length - 1 - g.cells.slice().reverse().findIndex(function (c) { return c.inMonth; });
      else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); CS.setMonth(CS.addMonths(g.month, e.key === 'PageDown' ? 1 : -1)); return; }
      else return;
      e.preventDefault();
      if (g.cells[t] && g.cells[t].inMonth) { g.setRoving(t); g.cells[t].el.focus(); }
    });
    return g;
  };

  /* ---------- Multi-date selection (admin; always on) ---------- */
  // o: { onChange(days[]), onOpen(day) (double-click), canSelect(day) }
  CS.makeSelection = function (g, o) {
    var s = { set: new Set() }, drag = null, anchor = null, pend = null;
    var can = function (c) { return c && c.inMonth && (!o.canSelect || o.canSelect(c.day)); };
    g.root.classList.add('select-mode');

    s.toolbar = h('div', { class: 'sel-toolbar' },
      h('span', { class: 'muted small', text: 'Click or drag to select dates. Shift-click for a range. Click a weekday or week handle for a column or row.' }),
      h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'btn ghost sm', text: 'Select all', on: { click: function () { s.selectAll(); } } }),
      h('button', { type: 'button', class: 'btn ghost sm', text: 'Clear selection', on: { click: function () { s.clear(); } } }));
    g.root.insertBefore(s.toolbar, g.root.firstChild);

    s.days = function () { return Array.from(s.set).sort(); };
    s.paint = function () {
      g.cells.forEach(function (c) {
        if (!c.inMonth) return;
        var on = s.set.has(c.day);
        c.el.classList.toggle('is-selected', on);
        c.el.setAttribute('aria-pressed', String(on));
      });
    };
    function changed() { s.paint(); if (o.onChange) o.onChange(s.days()); }
    function setRange(a, b, add) {
      var lo = Math.min(a, b), hi = Math.max(a, b);
      for (var i = lo; i <= hi; i++) if (can(g.cells[i])) { if (add) s.set.add(g.cells[i].day); else s.set.delete(g.cells[i].day); }
    }
    function toggleGroup(cells) { // select all, or deselect if they are already all selected
      var cs = cells.filter(can), all = cs.length && cs.every(function (c) { return s.set.has(c.day); });
      cs.forEach(function (c) { if (all) s.set.delete(c.day); else s.set.add(c.day); });
      changed();
    }
    function toggleIdx(idx) { var c = g.cells[idx]; if (!can(c)) return; anchor = idx; if (s.set.has(c.day)) s.set.delete(c.day); else s.set.add(c.day); changed(); }
    s.clear = function () { s.set = new Set(); anchor = null; changed(); };
    s.selectAll = function () { g.cells.forEach(function (c) { if (can(c)) s.set.add(c.day); }); changed(); };
    function applyDrag(idx) { s.set = new Set(drag.base); setRange(drag.start, idx, drag.add); changed(); }
    function startDrag(idx) { drag = { start: idx, base: new Set(s.set), add: !s.set.has(g.cells[idx].day) }; anchor = idx; applyDrag(idx); }
    function cellFromPoint(x, y) {
      var el = document.elementFromPoint(x, y), b = el && el.closest && el.closest('.day');
      return b && g.root.contains(b) && b.dataset.i !== undefined ? +b.dataset.i : null;
    }

    g.root.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      var b = e.target.closest('.day'); if (!b || b.disabled || b.dataset.i === undefined) return;
      var idx = +b.dataset.i, c = g.cells[idx]; if (!can(c)) return;
      if (e.pointerType === 'touch') {
        // Touch: a quick tap toggles; only a ~300ms long-press starts a drag, so the page can still scroll.
        pend = { idx: idx, x: e.clientX, y: e.clientY, timer: setTimeout(function () { if (pend) { startDrag(pend.idx); pend.fired = true; if (navigator.vibrate) navigator.vibrate(10); } }, 300) };
        return;
      }
      e.preventDefault(); b.focus({ preventScroll: true });
      if (e.shiftKey && anchor != null) { setRange(anchor, idx, true); changed(); return; }
      startDrag(idx);
    });
    document.addEventListener('pointermove', function (e) {
      if (pend && !pend.fired) { if (Math.abs(e.clientX - pend.x) + Math.abs(e.clientY - pend.y) > 8) { clearTimeout(pend.timer); pend = null; } return; }
      if (!drag) return;
      var idx = cellFromPoint(e.clientX, e.clientY); if (idx != null) applyDrag(idx);
    });
    // Once a long-press drag is active, stop the page from scrolling under the finger.
    document.addEventListener('touchmove', function (e) { if (drag && pend && pend.fired) e.preventDefault(); }, { passive: false });
    var end = function (e) {
      if (pend && !pend.fired) { clearTimeout(pend.timer); if (e.type === 'pointerup') toggleIdx(pend.idx); }
      pend = null; drag = null;
    };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);

    g.root.addEventListener('click', function (e) {
      var wh = e.target.closest('.week-handle'), dw = e.target.closest('.dow'), b = e.target.closest('.day');
      if (wh) { var r = +wh.dataset.row; toggleGroup(g.cells.slice(r * 7, r * 7 + 7)); }
      else if (dw) { var d = +dw.dataset.dow; toggleGroup(g.cells.filter(function (c) { return c.inMonth && CS.dow(c.day) === d; })); }
      else if (b && e.detail === 0 && b.dataset.i !== undefined) toggleIdx(+b.dataset.i); // keyboard (Space/Enter)
    });
    g.root.addEventListener('dblclick', function (e) {
      var b = e.target.closest('.day'); if (!b || b.dataset.i === undefined) return;
      var c = g.cells[+b.dataset.i]; if (!can(c)) return;
      s.set = new Set([c.day]); anchor = c.i; changed(); if (o.onOpen) o.onOpen(c.day);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && s.set.size && !document.querySelector('dialog[open]') && !document.querySelector('.popover') && g.root.isConnected) s.clear();
    });
    return s;
  };

  /* ---------- Sticky bottom action bar ---------- */
  var bar = null;
  CS.selBar = {
    show: function (n, handlers) {
      if (!bar) {
        bar = { el: h('div', { class: 'selbar', 'aria-hidden': 'true' }) };
        bar.text = h('strong', { class: 'selbar-text' });
        bar.edit = h('button', { type: 'button', class: 'btn primary', text: 'Edit capacity' });
        bar.clear = h('button', { type: 'button', class: 'btn ghost', text: 'Clear' });
        bar.details = h('button', { type: 'button', class: 'btn ghost', text: 'Day details' });
        bar.el.append(bar.text, h('span', { class: 'grow' }), bar.details, bar.edit, bar.clear);
        document.body.appendChild(bar.el);
      }
      bar.text.textContent = n + (n === 1 ? ' date selected' : ' dates selected');
      bar.edit.onclick = handlers.edit; bar.clear.onclick = handlers.clear;
      bar.details.hidden = !(n === 1 && handlers.details); bar.details.onclick = handlers.details || null;
      bar.el.setAttribute('aria-hidden', 'false'); bar.el.inert = false;
      requestAnimationFrame(function () { bar.el.classList.add('in'); });
      document.body.classList.add('has-selbar');
    },
    hide: function () {
      if (!bar) return;
      bar.el.classList.remove('in'); bar.el.setAttribute('aria-hidden', 'true'); bar.el.inert = true;
      document.body.classList.remove('has-selbar');
    }
  };
})();
