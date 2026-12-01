// Custom, theme-aware controls: popover, select, stepper, switch, checkbox, date-time picker, modal.
(function () {
  var CS = window.CS, h = CS.h;

  /* ---------- Popover ---------- */
  var active = null;
  CS.popover = function (anchor, content, opts) {
    opts = opts || {};
    if (active) active.close();
    var host = anchor.closest('dialog[open]') || document.body; // top layer: must live inside an open dialog
    var el = h('div', { class: 'popover' }, content);
    host.appendChild(el);

    // Viewport-aware placement: prefer below the anchor, flip above if it fits better, clamp inside the
    // viewport, and cap the height (internal scroll) when neither side has room.
    function place() {
      var r = anchor.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, m = 8, gap = 6;
      el.style.maxHeight = '';
      if (opts.matchWidth) el.style.minWidth = r.width + 'px';
      var w = el.offsetWidth, ht = el.offsetHeight;
      var below = vh - r.bottom - gap - m, above = r.top - gap - m;
      var useBelow = ht <= below || below >= above, avail = useBelow ? below : above;
      if (ht > avail && ht > vh - 2 * m) { el.style.maxHeight = (vh - 2 * m) + 'px'; ht = el.offsetHeight; } // only scroll if it cannot fit the viewport at all; otherwise it may overlap the anchor
      var top = useBelow ? r.bottom + gap : r.top - gap - ht;
      top = Math.max(m, Math.min(top, vh - ht - m));
      var left = opts.align === 'right' ? r.right - w : r.left;
      left = Math.max(m, Math.min(left, vw - w - m));
      el.style.left = left + 'px';
      el.style.top = top + 'px';
    }
    place();
    requestAnimationFrame(function () { el.classList.add('in'); });

    function onDown(e) { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); anchor.focus(); }
    }
    function onMove(e) { if (!el.contains(e.target)) place(); }
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onMove, true);
    var ro = window.ResizeObserver ? new ResizeObserver(place) : null; // content can grow (e.g. 6-week month)
    if (ro) ro.observe(el);

    var closed = false;
    function close() {
      if (closed) return; closed = true;
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onMove, true);
      if (ro) ro.disconnect();
      el.remove();
      if (active === api) active = null;
      if (opts.onClose) opts.onClose();
    }
    var api = { el: el, close: close, place: place };
    active = api;
    return api;
  };

  /* ---------- Select (button + listbox popover) ---------- */
  // options: [{value, label, hint?, disabled?}]
  CS.Select = function (cfg) {
    var options = cfg.options || [], value = cfg.value;
    var labelEl = h('span', { class: 'select-label' });
    var btn = h('button', { type: 'button', class: 'select ' + (cfg.class || ''), 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': cfg.label || null, disabled: !!cfg.disabled },
      labelEl, CS.icon('chevD', 16));
    var pop = null;

    function refresh() {
      var o = options.find(function (x) { return x.value === value; });
      labelEl.textContent = o ? o.label : (cfg.placeholder || 'Select');
      labelEl.classList.toggle('is-placeholder', !o);
    }
    function choose(v) {
      value = v; refresh();
      if (pop) pop.close();
      btn.focus();
      if (cfg.onChange) cfg.onChange(v);
    }
    function open() {
      var items = options.map(function (o) {
        return h('button', {
          type: 'button', role: 'option', class: 'menu-item' + (o.value === value ? ' is-selected' : ''), 'aria-selected': String(o.value === value),
          disabled: !!o.disabled, on: { click: function () { choose(o.value); } }
        }, h('span', { class: 'mi-label', text: o.label }), o.hint ? h('small', { class: 'mi-hint', text: o.hint }) : null,
          o.value === value ? CS.icon('check', 15) : null);
      });
      var list = h('div', { class: 'menu', role: 'listbox' }, items);
      list.addEventListener('keydown', function (e) {
        var en = items.filter(function (i) { return !i.disabled; }), i = en.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); en[Math.min(en.length - 1, i + 1)].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); en[Math.max(0, i - 1)].focus(); }
        else if (e.key === 'Home') { e.preventDefault(); en[0].focus(); }
        else if (e.key === 'End') { e.preventDefault(); en[en.length - 1].focus(); }
      });
      pop = CS.popover(btn, list, { matchWidth: true, onClose: function () { btn.setAttribute('aria-expanded', 'false'); pop = null; } });
      btn.setAttribute('aria-expanded', 'true');
      var sel = list.querySelector('.is-selected') || list.querySelector('.menu-item:not(:disabled)');
      if (sel) { sel.focus({ preventScroll: true }); sel.scrollIntoView({ block: 'nearest' }); }
    }
    btn.addEventListener('click', function () { if (pop) pop.close(); else open(); });
    btn.addEventListener('keydown', function (e) { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !pop) { e.preventDefault(); open(); } });
    refresh();
    return {
      el: btn,
      get: function () { return value; },
      set: function (v) { value = v; refresh(); },
      setOptions: function (o) { options = o; refresh(); }
    };
  };

  /* ---------- Stepper ---------- */
  CS.Stepper = function (cfg) {
    var min = cfg.min == null ? 0 : cfg.min, max = cfg.max == null ? 999 : cfg.max, value = cfg.value, off = false;
    var input = h('input', { type: 'text', inputmode: 'numeric', class: 'stepper-input', 'aria-label': cfg.label || 'Value', autocomplete: 'off' });
    var dec = h('button', { type: 'button', class: 'stepper-btn', 'aria-label': 'Decrease' }, CS.icon('minus', 14));
    var inc = h('button', { type: 'button', class: 'stepper-btn', 'aria-label': 'Increase' }, CS.icon('plus', 14));
    var el = h('div', { class: 'stepper ' + (cfg.class || '') }, dec, input, inc);
    function show() { input.value = cfg.pad ? CS.pad(value) : value; dec.disabled = off || value <= min; inc.disabled = off || value >= max; input.disabled = off; el.classList.toggle('is-disabled', off); }
    function set(v, emit) {
      v = Math.max(min, Math.min(max, Math.round(Number(v)))); if (isNaN(v)) v = value;
      var changed = v !== value; value = v; show();
      if (changed && emit !== false && cfg.onChange) cfg.onChange(value);
    }
    dec.addEventListener('click', function () { set(value - 1); });
    inc.addEventListener('click', function () { set(value + 1); });
    input.addEventListener('change', function () { set(input.value.replace(/\D/g, '') || value); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowUp') { e.preventDefault(); set(value + 1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); set(value - 1); }
    });
    show();
    return { el: el, get: function () { return value; }, set: function (v) { set(v, false); }, setDisabled: function (b) { off = !!b; show(); }, input: input };
  };

  /* ---------- Switch & Checkbox ---------- */
  CS.Switch = function (cfg) {
    var on = !!cfg.checked;
    var b = h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-label': cfg.label || null, disabled: !!cfg.disabled }, h('span', { class: 'switch-knob' }));
    function show() { b.setAttribute('aria-checked', String(on)); b.classList.toggle('is-on', on); }
    b.addEventListener('click', function () { on = !on; show(); if (cfg.onChange) cfg.onChange(on); });
    show();
    return { el: b, get: function () { return on; }, set: function (v) { on = !!v; show(); } };
  };
  CS.Check = function (cfg) {
    var input = h('input', { type: 'checkbox', checked: !!cfg.checked, class: 'check-input' });
    var el = h('label', { class: 'check' }, input, h('span', { class: 'check-box' }, CS.icon('check', 12)), h('span', { class: 'check-label', text: cfg.label }));
    input.addEventListener('change', function () { if (cfg.onChange) cfg.onChange(input.checked); });
    return { el: el, input: input, get: function () { return input.checked; }, set: function (v) { input.checked = !!v; } };
  };

  /* ---------- Date-time picker (interprets/outputs in a given timezone) ---------- */
  CS.DateTimePicker = function (cfg) {
    var iso = cfg.value || null, tz = cfg.tz;
    var label = h('span', { class: 'select-label' });
    var btn = h('button', { type: 'button', class: 'select dtp', 'aria-haspopup': 'dialog', 'aria-label': cfg.label || null }, CS.icon('cal', 16), label, CS.icon('chevD', 16));
    function refresh() {
      label.textContent = iso ? CS.fmtStamp(iso, tz) : (cfg.placeholder || 'Use default');
      label.classList.toggle('is-placeholder', !iso);
    }
    function open() {
      var base = iso ? CS.partsInTz(iso, tz) : null;
      var view = base ? CS.ymd(base.y, base.m, 1) : (cfg.viewMonth || CS.monthOf(CS.todayIn(tz))), sel = base ? CS.ymd(base.y, base.m, base.d) : null;
      var hour = CS.Stepper({ value: base ? base.h : 0, min: 0, max: 23, label: 'Hour', pad: true });
      var min = CS.Stepper({ value: base ? base.mi : 0, min: 0, max: 59, label: 'Minute', pad: true });
      var head = h('div', { class: 'dtp-head' }), grid = h('div', { class: 'dtp-grid' });
      var root = h('div', { class: 'dtp-pop' }, head, grid,
        h('div', { class: 'dtp-time' }, h('span', { class: 'muted', text: 'Time' }), hour.el, h('span', { text: ':' }), min.el),
        h('div', { class: 'dtp-actions' },
          h('button', { type: 'button', class: 'btn ghost sm', text: 'Clear', on: { click: function () { iso = null; refresh(); pop.close(); cfg.onChange(null); } } }),
          h('button', { type: 'button', class: 'btn primary sm', text: 'Apply', on: { click: function () {
            if (!sel) { CS.shake(grid); return; }
            var p = CS.parse(sel);
            iso = CS.zonedToUtc({ y: p.y, m: p.m, d: p.d, h: hour.get(), mi: min.get() }, tz).toISOString();
            refresh(); pop.close(); btn.focus(); cfg.onChange(iso);
          } } })));
      function draw() {
        CS.clear(head); CS.clear(grid);
        head.append(
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous month', on: { click: function () { view = CS.addMonths(view, -1); draw(); } } }, CS.icon('chevL', 16)),
          h('strong', { text: CS.monthTitle(view) }),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next month', on: { click: function () { view = CS.addMonths(view, 1); draw(); } } }, CS.icon('chevR', 16)));
        CS.weekdayOrder().forEach(function (d) { grid.appendChild(h('span', { class: 'dtp-dow', text: CS.DAY_SHORT[d][0] })); });
        var lead = (CS.dow(view) - CS.WEEK_START + 7) % 7;
        for (var i = 0; i < lead; i++) grid.appendChild(h('span'));
        CS.monthDays(view).forEach(function (d) {
          grid.appendChild(h('button', { type: 'button', class: 'dtp-day' + (d === sel ? ' is-sel' : ''), text: CS.parse(d).d, 'aria-pressed': String(d === sel), on: { click: function () { sel = d; draw(); } } }));
        });
      }
      draw();
      var pop = CS.popover(btn, root, {});
      pop.place();
    }
    btn.addEventListener('click', open);
    refresh();
    return { el: btn, get: function () { return iso; }, set: function (v, newTz) { iso = v || null; if (newTz) tz = newTz; refresh(); } };
  };

  /* ---------- Modal (single <dialog>) ---------- */
  var dlg = null, onCloseCb = null;
  CS.modal = function (cfg) {
    dlg = dlg || CS.$('#modal');
    if (dlg.open) dlg.close();
    CS.clear(dlg);
    var titleId = 'modal-title';
    var footer = h('div', { class: 'modal-foot' });
    var body = h('div', { class: 'modal-body' }, cfg.body);
    var closeBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', on: { click: function () { api.close(); } } }, CS.icon('x', 18));
    var card = h('div', { class: 'modal-card' + (cfg.wide ? ' wide' : '') },
      h('div', { class: 'modal-head' }, h('h2', { id: titleId, text: cfg.title }), closeBtn), body, (cfg.actions && cfg.actions.length) ? footer : null);
    dlg.setAttribute('aria-labelledby', titleId);
    (cfg.actions || []).forEach(function (a) {
      var b = h('button', { type: 'button', class: 'btn ' + (a.kind || 'ghost'), text: a.label, disabled: !!a.disabled, title: a.title || null });
      b.addEventListener('click', function () {
        CS.busy(b, async function () {
          var keep = a.onClick ? await a.onClick(b) : undefined;
          if (keep !== false) api.close();
        });
      });
      if (a.id) b.dataset.id = a.id;
      footer.appendChild(b);
    });
    var api = { el: card, body: body, close: function () { if (dlg.open) dlg.close(); } };
    dlg.appendChild(card);
    onCloseCb = cfg.onClose || null;
    dlg.showModal();
    var first = card.querySelector('[autofocus], input, select, .btn.primary, .btn');
    if (first) first.focus();
    return api;
  };
  document.addEventListener('DOMContentLoaded', function () {
    var d = CS.$('#modal');
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); // backdrop click
    d.addEventListener('close', function () { if (d.open) return; /* a newer modal replaced this one */ CS.clear(d); if (onCloseCb) { var f = onCloseCb; onCloseCb = null; f(); } });
  });
  CS.confirm = function (title, message, okLabel, kind) {
    return new Promise(function (resolve) {
      var done = false;
      CS.modal({
        title: title, body: h('p', { class: 'modal-text', text: message }),
        actions: [
          { label: 'Cancel', kind: 'ghost', onClick: function () { done = true; resolve(false); } },
          { label: okLabel || 'Confirm', kind: kind || 'primary', onClick: function () { done = true; resolve(true); } }
        ],
        onClose: function () { if (!done) resolve(false); }
      });
    });
  };

  /* ---------- Field helper ---------- */
  var fid = 0;
  CS.field = function (label, control, hint) {
    var isInput = control.tagName === 'INPUT';
    var id = 'f' + (++fid);
    if (isInput) control.id = id;
    return h('div', { class: 'field' }, h(isInput ? 'label' : 'span', { class: 'field-label', for: isInput ? id : null, text: label }), control, hint ? h('span', { class: 'field-hint', text: hint }) : null);
  };
})();
