// clear-page.js - Clear This File's Browser Data…: what it removes and what it names

// a small modal dialog of the module (Clear This File's Browser Data…, Keyboard Shortcuts, Reset All Settings…): the page core's
// (name, Esc, focus back, an outside click closes a window of choices like Cancel); buttons [[value, label, class]]
function dialog(title, body, buttons, done) {
  return PC.dialog({ title: title, html: body, buttons: buttons, lang: lang(), onClose: done });
}
// Clear This File's Browser Data… (§4, the last command of ⋯): everything this browser keeps for this page (its rows saved for this
// page, the host's pageKeys and keys under its pagePrefixes); a dialog counts them; the file does not change
function pageKeys() {
  var out = [],
    pre = [P + '@' + PAGE + '.'].concat(
      cfg.pagePrefixes ? (typeof cfg.pagePrefixes === 'function' ? cfg.pagePrefixes() : cfg.pagePrefixes) : []
    );
  var extra = (cfg.pageKeys ? (typeof cfg.pageKeys === 'function' ? cfg.pageKeys() : cfg.pageKeys) : []).concat(
    PC.pageKeys ? PC.pageKeys.list() : []
  );
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (
        pre.some(function (p) {
          return k.indexOf(p) === 0;
        })
      )
        out.push(k);
    }
  } catch (e) {}
  extra.forEach(function (k) {
    if (store.get(k) != null && out.indexOf(k) < 0) out.push(k);
  });
  return out;
}
function clearPage() {
  var before = values(),
    ks = pageKeys();
  ks.forEach(function (k) {
    store.remove(k);
  });
  // every module empties what it keeps in memory (the page core's 'clear' event): else the next save wrote it back
  if (PC.clear) PC.clear({ keys: ks });
  if (cfg.onClearPage)
    try {
      cfg.onClearPage(api);
    } catch (e) {
      console.error(e);
    }
  applyTheme();
  if (built) render();
  rows.forEach(function (r) {
    if (stores(r) && !same(before[r.key], get(r.key))) emit(r.key, get(r.key), 'clear', before[r.key]);
  });
  return ks.length;
}
// what the reader made is named in the dialog with its number ("3 sticky notes"): a module that keeps the reader's own data under
// the page's keys registers it (pageData); the rest is counted (ui-template §10.11, Apple HIG Alerts; Claude H2)
var pageData = [];
function pageDataAdd(d) {
  pageData.push(d);
  return api;
}
function clearBody(ks) {
  var named = [],
    used = {};
  pageData.forEach(function (d) {
    var dk = (typeof d.keys === 'function' ? d.keys() : d.keys) || [],
      hit = dk.filter(function (k) {
        return ks.indexOf(k) >= 0;
      });
    if (!hit.length) return;
    hit.forEach(function (k) {
      used[k] = 1;
    });
    var t = '';
    try {
      t = ht(d.label);
    } catch (e) {}
    if (t) named.push(t);
  });
  var rest = ks.filter(function (k) {
    return !used[k];
  }).length;
  if (!named.length)
    return (
      '<p>' +
      esc(
        mt(
          rest === 1
            ? 'Removes 1 item this browser keeps for this file (settings for this file, marks, reading position). The file itself does not change.'
            : 'Removes {n} items this browser keeps for this file (settings for this file, marks, reading position). The file itself does not change.',
          { n: rest }
        )
      ) +
      '</p>'
    );
  if (rest)
    named.push(
      mt(
        rest === 1
          ? '1 other item (settings for this file, marks, reading position)'
          : '{n} other items (settings for this file, marks, reading position)',
        { n: rest }
      )
    );
  return (
    '<p>' +
    esc(mt('Removes what this browser keeps for this file:')) +
    '</p><ul class="pc-list">' +
    named
      .map(function (x) {
        return '<li>' + esc(x) + '</li>';
      })
      .join('') +
    '</ul><p>' +
    esc(mt('The file itself does not change.')) +
    '</p>'
  );
}
function confirmClearPage() {
  var ks = pageKeys(),
    n = ks.length;
  if (!n) {
    notify(mt('This browser keeps nothing for this file.'));
    return api;
  }
  var d = dialog(
    mt("Clear this file's browser data?"),
    clearBody(ks),
    [
      ['cancel', mt('Cancel')],
      ['clear', mt('Clear Data'), 'pc-danger'],
    ],
    function (v) {
      if (v === 'clear') {
        clearPage();
        notify(mt("This file's browser data was removed."));
      }
    }
  );
  clearActions(d);
  return api;
}
// what the reader may want to do first (cfg.clearActions: [{label, title, run}] or a function that gives them; "Back Up First…"): buttons left of Cancel. run() gives a promise; until it is
// kept nothing else in the window can be pressed, and the window stays open afterwards: to clear is a press of its own
function clearActions(d) {
  var L = (typeof cfg.clearActions === 'function' ? cfg.clearActions() : cfg.clearActions) || [];
  L = L.filter(function (a) {
    return a && typeof a.run === 'function';
  });
  if (!L.length) return;
  var row = d.querySelector('.pc-dlgb'),
    busy = false,
    err = document.createElement('p');
  err.className = 'spm-clearerr';
  err.setAttribute('role', 'alert');
  err.hidden = true;
  row.before(err);
  d.classList.add('spm-clear');
  var all = function () {
    return Array.prototype.slice.call(row.querySelectorAll('button'));
  };
  function hold(on) {
    busy = on;
    d.setAttribute('aria-busy', on ? 'true' : 'false');
    all().forEach(function (b) {
      if (on) b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
    });
  }
  // a button that waits keeps the focus (aria-disabled, not disabled); its press does nothing, nor do Esc and a press outside
  row.addEventListener(
    'click',
    function (e) {
      if (!busy) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true
  );
  d.addEventListener('cancel', function (e) {
    if (busy && e.target === d) e.preventDefault();
  });
  PC.wireDialog(d, {
    onCancel: function () {
      if (!busy) d.close('cancel');
    },
  });
  var first = row.firstElementChild;
  var made = L.map(function (a) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'spm-clearact';
    b.addEventListener('click', function () {
      err.hidden = true;
      hold(true);
      new Promise(function (r) {
        r(a.run());
      })
        .catch(function (e) {
          console.error(e);
          err.textContent = mt('“{name}” did not work: {why}', {
            name: ht(a.label).replace(/\s*…$/, ''),
            why: (e && e.message) || String(e),
          });
          err.hidden = false;
        })
        .then(function () {
          hold(false);
          if (d.open) b.focus();
        });
    });
    first.before(b);
    return [b, a];
  });
  function names() {
    made.forEach(function (x) {
      x[0].textContent = ht(x[1].label);
      if (x[1].title) x[0].title = ht(x[1].title);
    });
  }
  names();
  d.addEventListener('close', PC.onLang(names));
}
