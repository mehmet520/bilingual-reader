// settings-rows.js - the rows, groups and switches of the settings

// Settings (Settings > AI): the host mounts them in its AI tab;
// the answer language row goes to its Languages tab (template § 3). Rows in groups, the control at the right, tips on hover.
function row(name, tip, ctl, noteText) {
  var r = document.createElement('div');
  r.className = 'aib-srow';
  // a list: its label works it (WCAG 2.5.8), in the settings module's own row (spm-row, spm-l), so that it looks as that panel's lists do
  var list = ctl.localName === 'select';
  if (list && !ctl.id) ctl.id = uid + '-s' + ++row.n;
  r.innerHTML = list
    ? '<div class="aib-sline spm-row"><label class="aib-sname spm-l" for="' + ctl.id + '"></label></div>'
    : '<div class="aib-sline"><span class="aib-sname"></span></div>';
  r.querySelector('.aib-sname').textContent = name;
  if (tip) r.title = tip;
  r.firstChild.appendChild(ctl);
  if (tip) {
    var d = document.createElement('span');
    d.className = 'aib-sr';
    d.id = uid + '-d' + ++row.n;
    d.textContent = tip;
    r.appendChild(d); // the tip describes the control for a screen reader (Claude M9)
    var c =
      ctl.matches && ctl.matches('button, input, select, textarea, [role]')
        ? ctl
        : ctl.querySelector && ctl.querySelector('button, input, select, textarea, [role]');
    if (c) c.setAttribute('aria-describedby', d.id);
  }
  if (noteText) {
    var n = document.createElement('p');
    n.className = 'aib-snote';
    n.textContent = noteText;
    r.appendChild(n);
  }
  return r;
}
row.n = 0;
function group(title, rows, noteText) {
  var g = document.createElement('section');
  g.className = 'aib-sgroup';
  if (title) {
    var h = document.createElement('h3');
    h.className = 'aib-shead';
    h.textContent = title;
    g.appendChild(h);
  }
  var box = document.createElement('div');
  box.className = 'aib-sbox';
  rows.forEach(function (r) {
    box.appendChild(r);
  });
  g.appendChild(box);
  if (noteText) {
    var n = document.createElement('p');
    n.className = 'aib-snote aib-scope';
    n.textContent = noteText;
    g.appendChild(n);
  }
  return g;
}
function sw(on, label, run) {
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'aib-switch pc-hit';
  b.dataset.k = 'sw:' + label;
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-checked', on ? 'true' : 'false');
  b.setAttribute('aria-label', label);
  b.innerHTML = '<span class="aib-knob"></span>';
  b.addEventListener('click', function () {
    run(b.getAttribute('aria-checked') !== 'true');
  });
  return b;
}
function seg(opts, val, label, run) {
  var g = document.createElement('div');
  g.className = 'aib-seg';
  g.setAttribute('role', 'radiogroup');
  g.setAttribute('aria-label', label);
  opts.forEach(function (o) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'pc-hit';
    b.dataset.k = 'seg:' + label + ':' + o[0];
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', o[0] === val ? 'true' : 'false');
    b.tabIndex = o[0] === val ? 0 : -1;
    b.textContent = o[1];
    if (o[2]) b.title = o[2];
    b.addEventListener('click', function () {
      run(o[0]);
    });
    g.appendChild(b);
  });
  g.addEventListener('keydown', function (e) {
    var bs = [].slice.call(g.children),
      i = bs.indexOf(document.activeElement),
      d = /ArrowRight|ArrowDown/.test(e.key) ? 1 : /ArrowLeft|ArrowUp/.test(e.key) ? -1 : 0;
    if (d && i >= 0) {
      e.preventDefault();
      var n = bs[(i + d + bs.length) % bs.length];
      n.focus();
      n.click();
    }
  }); // the focus moves with the choice (APG radio group; Codex 21)
  return g;
}
function folderText() {
  return F.state === 'live'
    ? F.dir.name
    : F.state === 'paused'
      ? T('{f} (saving paused)', { f: F.dir ? F.dir.name : '' })
      : F.state === 'downloads'
        ? T('Downloads (only what you save with a button)')
        : F.state === 'wait'
          ? '…'
          : T('Not chosen');
}
