// list-row.js - one row of it and its fields

function listRow(k, box, q) {
  var S = SAY[k],
    id = q.id,
    key = 'li:' + k + ':' + id,
    li = document.createElement('li'),
    isOpen = !!openRow[k][id],
    eid = uid + '-e' + ++row.n;
  li.className = 'aib-li';
  li.dataset.id = id;
  var head = document.createElement('div');
  head.className = 'aib-lh';
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'aib-ln';
  b.dataset.k = key + ':name';
  b.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  b.setAttribute('aria-controls', eid);
  b.title = T('Opens the row: its name and its text');
  b.innerHTML =
    icon('open') + '<span class="aib-lt"><span class="aib-lname"></span><span class="aib-lm"></span></span>';
  head.appendChild(b);
  var tools = [];
  var move = function (d, w) {
    var m = button('aib-lb', key + ':' + w, icon(w), '-', T(d < 0 ? 'Move up' : 'Move down'), function () {
      if (m.getAttribute('aria-disabled')) return;
      var o = load(k),
        all = items(k),
        ids = all.map(function (r) {
          return r.id;
        }),
        j = ids.indexOf(id),
        nm = all[j].name;
      ids.splice(j, 1);
      ids.splice(j + d, 0, id);
      setOrder(o, ids);
      keep(k, o);
      redraw(k, box, key + ':' + w, T('{name}: place {i} of {n}', { name: nm, i: j + d + 1, n: ids.length }));
    });
    m.dataset.move = w;
    tools.push(m);
    head.appendChild(m);
  };
  move(-1, 'up');
  move(1, 'down');
  var on = sw(!q.hidden, '-', function (v) {
    var o = load(k);
    o.hide = o.hide.filter(function (h) {
      return h !== id;
    });
    if (!v) o.hide.push(id);
    keep(k, o);
    redraw(k, box, key + ':show');
  });
  on.dataset.k = key + ':show';
  on.title = T('Shows or hides this button in the Ask AI window');
  tools.push(on);
  head.appendChild(on);
  li.appendChild(head);
  var ed = document.createElement('div');
  ed.className = 'aib-le';
  ed.id = eid;
  ed.hidden = !isOpen;
  ed.innerHTML =
    '<label><span></span><input type="text" class="aib-li-n" autocomplete="off" maxlength="60"></label><label><span></span><textarea class="aib-stext aib-li-t" rows="4"></textarea></label><div class="aib-la pc-hits"></div>';
  var ls = ed.querySelectorAll('label span'),
    fn = ed.querySelector('input'),
    ft = ed.querySelector('textarea'),
    acts = ed.querySelector('.aib-la');
  ls[0].textContent = T('Name on the button');
  ls[1].textContent = T(S.what);
  fn.value = q.name;
  ft.value = q.text;
  fn.dataset.k = key + ':name-field';
  ft.dataset.k = key + ':text-field';
  if (q.base && !q.base.text)
    ft.placeholder = T('The page writes this text for the marked place; what you type here takes its place.');
  var back = q.own
    ? null
    : button(
        'aib-lundo',
        key + ':back',
        '↺ ' + escH(T('Restore Original')),
        '',
        T('Puts back the name and the text this row came with'),
        function () {
          var o = load(k),
            was = o.edit[id];
          delete o.edit[id];
          keep(k, o);
          redraw(k, box, key + ':name');
          toast(T('Restored: {name}', { name: q.base.name }), [
            {
              label: T('Undo'),
              title: T('Brings your text back'),
              undo: true,
              run: function () {
                var o2 = load(k);
                o2.edit[id] = was;
                keep(k, o2);
                redraw(k, box);
              },
            },
          ]);
        }
      );
  if (back) acts.appendChild(back);
  var del = q.own
    ? button('aib-del', key + ':del', TRASH, '-', T(S.del), function () {
        deleteRow(k, box, id);
      })
    : null;
  if (del) acts.appendChild(del);
  li.appendChild(ed);
  // the row's name, its mark and its buttons after a change, without drawing the field being typed in again
  var sync = function (c) {
    var nm = c.name || T('New');
    li.querySelector('.aib-lname').textContent = nm;
    li.querySelector('.aib-lm').textContent = c.own ? T('your own') : c.changed ? T('changed') : '';
    if (back) back.hidden = !c.changed;
    li.classList.toggle('aib-off', !!c.hidden);
    tools.forEach(function (b) {
      b.hidden = !!c.draft;
    });
    tools[0].setAttribute('aria-label', T('Move up') + ': ' + nm);
    tools[1].setAttribute('aria-label', T('Move down') + ': ' + nm);
    on.setAttribute('aria-label', T('Show “{name}” in the Ask AI window', { name: nm }));
    if (del) del.setAttribute('aria-label', T('Delete') + ': ' + nm);
  };
  sync(q);
  b.addEventListener('click', function () {
    var v = ed.hidden;
    ed.hidden = !v;
    b.setAttribute('aria-expanded', v ? 'true' : 'false');
    if (v) openRow[k][id] = 1;
    else delete openRow[k][id];
  });
  var clean = function (e) {
    return e === fn
      ? fn.value.replace(/\s+/g, ' ').trim()
      : k === 'styles'
        ? ft.value.replace(/\s+/g, ' ').trim()
        : ft.value.replace(/[ \t]*\n\s*/g, '\n').trim();
  };
  var typed = function (e) {
    var o = load(k),
      f = e.target,
      p = f === fn ? 'name' : 'text',
      v = clean(f),
      d = draft[k] && draft[k].id === id ? draft[k] : null,
      c;
    if (d) {
      d[p] = v;
      if (d.text) {
        o.own.push({ id: id, name: d.name, text: d.text });
        draft[k] = null;
        keep(k, o);
      } else {
        sync({ name: d.name, own: true, draft: true });
        return;
      }
    } else if (q.own) {
      c = o.own.filter(function (r) {
        return r.id === id;
      })[0];
      if (!c || (p === 'text' && !v)) return;
      c[p] = v;
      keep(k, o);
    } else {
      c = o.edit[id] || {};
      if (v && v !== q.base[p]) c[p] = v;
      else delete c[p];
      o.edit[id] = c;
      keep(k, o);
    }
    c = items(k).filter(function (r) {
      return r.id === id;
    })[0];
    if (c) sync(c);
    syncFoot(k, box);
    syncEnds(box);
    relabelDlg();
  };
  // on leaving a field: an empty one shows what is in force again
  var left = function (e) {
    var c = items(k).filter(function (r) {
      return r.id === id;
    })[0];
    if (!c) return;
    if (!clean(e.target)) e.target.value = e.target === fn ? c.name : c.text;
  };
  [fn, ft].forEach(function (f) {
    f.addEventListener('input', typed);
    f.addEventListener('blur', left);
  });
  return li;
}
