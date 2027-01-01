// settings.js - the Words tab of Settings

// the Words settings tab (hook 1: the host gives the mount point)
// Rows in the template's form (ui-template.md 10.4: label | control; switches for on/off), only the choices this page has:
// Show meaning, Word box position, the kinds marked, the text languages marked. Kept in this browser (cfg.store); the page's
// data brings the defaults. onChange: the marks and the lists follow at once
var langName = function (l) {
  if (cfg.langNames && cfg.langNames[l]) return cfg.langNames[l];
  try {
    return new Intl.DisplayNames([uiLang()], { type: 'language' }).of(l) || l;
  } catch (e) {
    return l.toUpperCase();
  }
};
var selRow = function (id, label, title, opts, val) {
  return (
    '<label class="sel" id="' +
    id +
    'row" title="' +
    esc(T(title)) +
    '"><span>' +
    esc(T(label)) +
    '</span> <select id="' +
    id +
    '">' +
    opts
      .map(function (o) {
        return (
          '<option value="' +
          o[0] +
          '"' +
          (o[0] === val ? ' selected' : '') +
          (o[2] ? ' title="' + esc(T(o[2])) + '"' : '') +
          '>' +
          esc(T(o[1])) +
          '</option>'
        );
      })
      .join('') +
    '</select></label>'
  );
};
var swRow = function (id, label, on, title) {
  return (
    '<label class="sel swrow"' +
    (title ? ' title="' + esc(T(title)) + '"' : '') +
    '><span>' +
    esc(label) +
    '</span> <input id="' +
    id +
    '" type="checkbox" role="switch"' +
    (on ? ' checked' : '') +
    '></label>'
  );
};
var setEl = null;
wm.settings = function (el) {
  setEl = el || setEl;
  if (!setEl) return;
  var shows = [
    ['hover', 'Hover'],
    ['alt', 'Hover with ⌥'],
    ['dblclick', 'Double-Click'],
  ].filter(function (o) {
    return allowed().indexOf(o[0]) >= 0;
  });
  // groups as in macOS System Settings: a bold header above a rounded box, the rows inside with thin dividers (ui-template.md §3)
  var grp = function (head, rows) {
    return rows
      ? (head ? '<p class="wm-gh">' + esc(T(head)) + '</p>' : '') + '<div class="wm-group">' + rows + '</div>'
      : '';
  };
  var h =
    '<div class="wm-settings">' +
    grp(
      'Word box',
      selRow(
        'wshow',
        'Show meaning',
        "Decides how a word's meaning opens, so that it appears only when you want it; on a touch screen a double tap always opens it.",
        shows,
        wm.show()
      ) +
        selRow(
          'wpos',
          'Word box position',
          "Decides where the box opens when a word's meaning is shown, so that it does not cover the sentence you are reading.",
          [
            ['auto', 'Auto'],
            ['below', 'Below the Word'],
            ['above', 'Above the Word'],
            [
              'right',
              'Right of the Word',
              "In the free space right of the text, at the word's line; without that space: Auto",
            ],
          ],
          wm.pos()
        )
    );
  var has = {};
  ['items', 'more'].forEach(function (g) {
    var v = D[g] || {};
    for (var key in v)
      (v[key] || []).forEach(function (e) {
        if (e) has[kindOf(e)] = 1;
      });
  });
  var ks = ['word', 'term', 'abbr'].filter(function (k) {
    return kindsOf(D).indexOf(k) >= 0 && has[k];
  });
  var g = '';
  if (ks.length) {
    ks.forEach(function (k) {
      g += swRow(
        'wkind-' + k,
        T(SWITCH_NAMES[k]),
        wm.kinds().indexOf(k) >= 0,
        'Marks these in the text and lists them at the end; switched off they leave the page but stay in the file.'
      );
    });
  }
  // how many per 1000 words: live, up to the candidates the file holds (no rebuild, no AI request)
  var nums = ['word', 'term'].filter(function (k) {
    return wm.kinds().indexOf(k) >= 0 && pool(k).length;
  });
  nums.forEach(function (k) {
    var W = wm.wordCount(),
      cnt = (wm.ed.count || {})[k],
      mx = Math.ceil((pool(k).length * 1000) / W);
    var v = typeof cnt === 'number' ? Math.round((cnt * 1000) / W) : wm.per1000(k) == null ? perOf(k) : wm.per1000(k); // after moves: the lists' own number
    g +=
      '<div class="sel wm-per" id="wper-' +
      k +
      'row" title="' +
      esc(
        T(
          'Marks more or fewer of the prepared words at once, without making the file again; it cannot go above what the file holds.'
        )
      ) +
      '"><label for="wper-' +
      k +
      '">' +
      esc(T(PER_NAMES[k])) +
      // − [ value ] + as every number of the settings (web-uygulama-standartlari.md §4); the settings module's classes, the fallback in word-meanings.css
      '</label><span class="wm-num spm-num"><button type="button" class="spm-sb" data-per="' +
      k +
      '" data-d="-1" aria-label="' +
      esc(T('Decrease')) +
      '">−</button><span class="spm-val"><input id="wper-' +
      k +
      '" type="number" min="0" max="' +
      mx +
      '" step="1" value="' +
      v +
      '"></span><button type="button" class="spm-sb" data-per="' +
      k +
      '" data-d="1" aria-label="' +
      esc(T('Increase')) +
      '">+</button></span></div>';
  });
  h += grp('Show meanings of selected words in the text', g);
  var tls = wm.textLangs();
  if (tls.length > 1) {
    g = '';
    tls.forEach(function (l) {
      g += swRow(
        'wlang-' + l,
        langName(l),
        wm.shownLangs().indexOf(l) >= 0,
        'Marks and lists the words of this text language; the other languages are not affected.'
      );
    });
    h += grp('Show meanings for texts in', g);
  }
  h += '</div>';
  setEl.innerHTML = h;
  setEl.querySelectorAll('[data-per]').forEach(function (b) {
    b.addEventListener('click', function () {
      var i = byId('wper-' + b.dataset.per);
      i.value = String((+i.value || 0) + +b.dataset.d);
      i.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
  byId('wshow').addEventListener('change', function () {
    store.set('wordShow', this.value);
    tipText();
    if (cfg.onChange) cfg.onChange('show');
  });
  byId('wpos').addEventListener('change', function () {
    store.set('wordPos', this.value);
    if (cfg.onChange) cfg.onChange('pos');
  });
  nums.forEach(function (k) {
    byId('wper-' + k).addEventListener('change', function () {
      var v = Math.max(0, Math.min(+this.max, Math.round(+this.value || 0)));
      this.value = v;
      store.set('wordsPer1000:' + k, String(v));
      if (wm.ed.count && k in wm.ed.count) {
        delete wm.ed.count[k];
        keepEd();
        ver++;
      } // the number rules again
      wm.remark();
      wm.printOptions();
      if (cfg.onChange) cfg.onChange('count');
    });
  });
  ks.forEach(function (k) {
    byId('wkind-' + k).addEventListener('change', function () {
      var off = (list('wordKindsOff') || []).filter(function (x) {
        return x !== k;
      });
      if (!this.checked) off.push(k);
      store.set('wordKindsOff', off.join(','));
      wm.refresh();
      if (cfg.onChange) cfg.onChange('kinds');
    });
  });
  tls.forEach(function (l) {
    var i = byId('wlang-' + l);
    if (!i) return;
    i.addEventListener('change', function () {
      var off = (list('wordLangsOff') || []).filter(function (x) {
        return x !== l;
      });
      if (!this.checked) off.push(l);
      store.set('wordLangsOff', off.join(','));
      wm.refresh();
      if (cfg.onChange) cfg.onChange('langs');
    });
  });
};
