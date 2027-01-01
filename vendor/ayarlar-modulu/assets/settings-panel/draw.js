// draw.js - rows, groups and the panel as HTML

function rowHtml(r) {
  var id = rid(r),
    tip = r.tip ? ht(r.tip) : '',
    wide = r.type === 'theme' || (r.type === 'custom' && !r.label) || (r.type === 'button' && !r.button);
  return (
    '<div class="spm-item" data-key="' +
    esc(r.key) +
    '">' +
    '<div class="spm-row' +
    (wide ? ' spm-wide' : '') +
    (r.wrap ? ' spm-wrap' : '') +
    '"' +
    (tip ? ' title="' + esc(tip) + '"' : '') +
    '>' +
    control(r) +
    '</div>' +
    (tip ? '<span class="spm-sr spm-desc" id="' + id + '-d" data-for="' + id + '">' + esc(tip) + '</span>' : '') +
    (r.hint ? '<p class="spm-hint" id="' + id + '-h">' + esc(ht(r.hint)) + '</p>' : '') +
    (r.type === 'text' || r.type === 'number' || r.type === 'range'
      ? '<p class="spm-err" id="' + id + '-e" role="alert" hidden></p>'
      : '') +
    '</div>'
  );
}
// a scope note under a group (§3, §10.4b): the host's, else one sentence naming the rows saved for this page only
function noteOf(g) {
  if (g.note === false) return '';
  if (g.note) return ht(g.note);
  var names = g.rows
    .filter(function (r) {
      return r.scope === 'page' && stores(r);
    })
    .map(function (r) {
      return ht(r.label);
    });
  if (!names.length) return '';
  var list = names.join(', ');
  try {
    list = new Intl.ListFormat(lang(), { type: 'conjunction' }).format(names);
  } catch (e) {}
  return mt(
    names.length > 1
      ? '{names} are saved for this page; another page opens with its own choices.'
      : '{names} is saved for this page; another page opens with its own choice.',
    { names: list }
  );
}
function groupHtml(g, i) {
  if (!g.rows.length) return '';
  var gid = uid + '-g' + i,
    note = noteOf(g),
    title = g.title ? ht(g.title) : '';
  return (
    '<section class="spm-g" role="group"' +
    (title ? ' aria-labelledby="' + gid + '-t"' : '') +
    (note ? ' aria-describedby="' + gid + '-n"' : '') +
    '>' +
    (title ? '<h3 class="spm-gh" id="' + gid + '-t">' + esc(title) + '</h3>' : '') +
    '<div class="spm-gb">' +
    g.rows.map(rowHtml).join('') +
    '</div>' +
    (note ? '<p class="spm-note" id="' + gid + '-n">' + esc(note) + '</p>' : '') +
    '</section>'
  );
}
function render() {
  if (!el) return;
  if (tEd) {
    try {
      tEd.destroy();
    } catch (e) {}
    tEd = null;
  } // the editor's element goes with the old content (Gemini 27)
  var T = visibleTabs(),
    fid = el.contains(document.activeElement) ? document.activeElement.id : '';
  if (!cur || !find(T, cur)) {
    var s = store.get(P + '.tab');
    cur = s && find(T, s) ? s : T[0] ? T[0].id : null;
  }
  var gi = 0;
  el.setAttribute('lang', lang());
  el.innerHTML =
    '<div class="spm-hd"><h2 id="' +
    uid +
    '-h">' +
    esc(mt('Settings')) +
    '</h2>' +
    '<button type="button" class="spm-ib" id="' +
    uid +
    '-i" aria-haspopup="dialog" aria-expanded="false" aria-controls="' +
    uid +
    '-ibox" aria-label="' +
    esc(mt('About this tab')) +
    '" title="' +
    esc(mt('Shows what to know about the settings on this tab')) +
    '" hidden>' +
    icon('info') +
    '</button>' +
    '<button type="button" class="spm-x" title="' +
    esc(mt('Closes the settings (Esc)')) +
    '">' +
    icon('close') +
    '<span>' +
    esc(mt('Close')) +
    '</span></button>' +
    '<div class="spm-tabsx"><button type="button" class="spm-more spm-ml" tabindex="-1" aria-hidden="true">‹</button><button type="button" class="spm-more spm-mr" tabindex="-1" aria-hidden="true">›</button><div class="spm-tabsw"><div class="spm-tabs" role="tablist" aria-label="' +
    esc(mt('Settings')) +
    '">' +
    T.map(function (t) {
      return (
        '<button type="button" role="tab" id="' +
        uid +
        '-t-' +
        t.id +
        '" data-tab="' +
        esc(t.id) +
        '" aria-controls="' +
        uid +
        '-p-' +
        t.id +
        '" aria-selected="false" tabindex="-1"' +
        (t.title ? ' title="' + esc(ht(t.title)) + '"' : '') +
        '>' +
        esc(tabLabel(t)) +
        '</button>'
      );
    }).join('') +
    '</div></div></div></div>' +
    T.map(function (t) {
      var gs = groups
        .filter(function (g) {
          return g.tab === t.id;
        })
        .sort(function (a, b) {
          return (a.pos || 0) - (b.pos || 0) || a.seq - b.seq;
        });
      return (
        '<div class="spm-tp" role="tabpanel" id="' +
        uid +
        '-p-' +
        t.id +
        '" aria-labelledby="' +
        uid +
        '-t-' +
        t.id +
        '" hidden>' +
        (t.render ? '<div class="spm-tabc"></div>' : '') +
        gs
          .map(function (g) {
            return groupHtml(g, gi++);
          })
          .join('') +
        (t.id === 'general' && cfg.resetAll !== false
          ? '<button type="button" class="spm-btn spm-reset" title="' +
            esc(mt('Sets every setting on every tab back to its default; what you made yourself stays')) +
            '">' +
            esc(mt('Reset All Settings…')) +
            '</button>'
          : '') +
        '</div>'
      );
    }).join('') +
    '<div class="spm-ibox" id="' +
    uid +
    '-ibox" role="dialog" aria-labelledby="' +
    uid +
    '-ih" hidden><div class="spm-ibhd"><h3 id="' +
    uid +
    '-ih" tabindex="-1"></h3>' +
    '<button type="button" class="spm-sb spm-ibx" aria-label="' +
    esc(mt('Close')) +
    '" title="' +
    esc(mt('Closes this box (Esc)')) +
    '">' +
    icon('close') +
    '</button></div><div class="spm-ibb"></div></div>';
  T.forEach(function (t) {
    if (!t.render) return;
    var box = el.querySelector('#' + uid + '-p-' + t.id + ' > .spm-tabc');
    try {
      t.render(box, api);
    } catch (e) {
      console.error(e);
    }
  });
  rows.forEach(function (r) {
    if (r.type !== 'custom' || !r.render) return;
    var box = document.getElementById(rid(r));
    if (box)
      try {
        r.render(box, api);
      } catch (e) {
        console.error(e);
      }
  });
  // the tooltip's text is the control's description for a screen reader too (it reads a row's title on no control; Claude M9)
  el.querySelectorAll('.spm-desc').forEach(function (d) {
    var c = document.getElementById(d.dataset.for);
    if (!c) return;
    var was = c.getAttribute('aria-describedby');
    c.setAttribute('aria-describedby', (was ? was + ' ' : '') + d.id);
  });
  rows.forEach(syncRow);
  marks();
  shown();
  touchTips();
  var strip = el.querySelector('.spm-tabsw');
  strip.addEventListener('scroll', edges, { passive: true });
  // ‹ › scroll the strip by a pointer (ui-template §10.15); the arrow keys walk the tabs, a finger draws the strip
  el.querySelectorAll('.spm-more').forEach(function (b) {
    b.addEventListener('click', function () {
      strip.scrollBy({
        left: (b.classList.contains('spm-ml') ? -0.7 : 0.7) * strip.clientWidth,
        behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth',
      });
    });
  });
  if (cur) setTab(cur);
  if (fid && document.getElementById(fid)) document.getElementById(fid).focus();
  place();
}
