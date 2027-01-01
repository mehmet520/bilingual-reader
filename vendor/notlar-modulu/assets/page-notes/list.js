// list.js - the list of the notes, where they are kept

function sorted() {
  var ok = notes.filter(function (n) {
      return ranges[n.id];
    }),
    lost = notes.filter(function (n) {
      return !ranges[n.id];
    });
  ok.sort(function (a, b) {
    return ranges[a.id].compareBoundaryPoints(Range.START_TO_START, ranges[b.id]);
  });
  return ok.concat(lost);
}
// where the notes are kept: in this browser, in a folder (live), or why the folder cannot be written now, with what to do (Codex 6)
function folderLine() {
  return (
    '<p class="pnt-where">' +
    file.line(doc, 'pnt-btn') +
    ' <button type="button" class="pnt-btn pc-hit pnt-load" title="' +
    esc(
      mt(
        'Adds the notes of a notes file you choose (one kept in a folder or in Downloads); notes already here are skipped'
      )
    ) +
    '">' +
    esc(mt('Load Notes from File…')) +
    '</button></p>'
  );
}
function card(n, k) {
  // k: the note's number (its icon shows the same)
  var num = '<span class="pnt-cn" aria-hidden="true">' + k + '</span>',
    nm = n.place || mt('Sticky Note');
  return (
    '<li class="pnt-card' +
    (n.lost ? ' lost' : '') +
    '" data-id="' +
    n.id +
    '"><div class="pnt-head">' +
    (n.lost
      ? '<span class="pnt-pl">' + num + ' ' + esc(nm) + '</span>'
      : '<button type="button" class="pnt-pl pc-hit pnt-go" title="' +
        esc(mt('Goes to the place of this note')) +
        '" aria-label="' +
        esc(mt('Sticky Note') + ' ' + k + ': ' + nm) +
        '">' +
        icon('note', n.color) +
        num +
        ' ' +
        esc(nm) +
        '</button>') +
    (n.lost
      ? ''
      : '<button type="button" class="pnt-btn pc-hit pnt-to" aria-label="' +
        esc(mt('Go to Place')) +
        '" title="' +
        esc(mt('Goes to the place of this note')) +
        '">' +
        icon('go') +
        '</button>') +
    '<button type="button" class="pnt-btn pc-hit pnt-edit" aria-label="' +
    esc(mt('Edit Note')) +
    '" title="' +
    esc(mt('Opens the note to change it')) +
    '">' +
    icon('edit') +
    '</button>' +
    '<button type="button" class="pnt-btn pc-hit pnt-x" aria-label="' +
    esc(mt('Delete Note')) +
    '" title="' +
    esc(mt('Delete Note')) +
    '">' +
    icon('trash') +
    '</button></div>' +
    '<blockquote class="pnt-q">' +
    esc(n.quote) +
    '</blockquote>' +
    (n.text && n.text.trim() ? '<p class="pnt-text">' + esc(n.text.trim()) + '</p>' : '') +
    '<p class="pnt-date">' +
    esc(dateStr(n.updated || n.created)) +
    '</p></li>'
  );
}
function listHtml() {
  var s = sorted(),
    ok = s.filter(function (n) {
      return !n.lost;
    }),
    lost = s.filter(function (n) {
      return n.lost;
    });
  var moved = notes.some(function (n) {
    return n.icon;
  });
  return (
    (moved
      ? '<p class="pnt-tools"><button type="button" class="pnt-btn pc-hit pnt-resetall" aria-label="' +
        esc(mt('Reset All Icon Positions')) +
        '" title="' +
        esc(mt('Reset All Icon Positions')) +
        '">' +
        icon('reset') +
        '</button></p>'
      : '') +
    folderLine() +
    (notes.length
      ? ''
      : '<p class="pnt-empty">' +
        esc(
          mt('No notes yet. Select a few words in the text and choose “→ {name}”, or use the + beside a line.', {
            name: mt('Sticky Note'),
          })
        ) +
        '</p>') +
    (ok.length
      ? '<ol class="pnt-cards">' +
        ok
          .map(function (n, i) {
            return card(n, i + 1);
          })
          .join('') +
        '</ol>'
      : '') +
    (lost.length
      ? '<h3 class="pnt-lost-h">' +
        esc(mt('Place not found ({n})', { n: lost.length })) +
        '</h3><p class="pnt-hint">' +
        esc(mt('The text of these places has changed; the notes stay here.')) +
        '</p><ol class="pnt-cards">' +
        lost
          .map(function (n, i) {
            return card(n, ok.length + i + 1);
          })
          .join('') +
        '</ol>'
      : '')
  );
}
var picker = null;
function pickFile() {
  if (!picker) {
    picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.md,text/markdown,text/plain';
    picker.hidden = true;
    document.body.appendChild(picker);
    picker.addEventListener('change', function () {
      var f = picker.files && picker.files[0];
      picker.value = '';
      if (!f) return;
      file.load(f).then(function (r) {
        PC.notify(
          r.none
            ? mt('{name} holds no notes of a page.', { name: f.name })
            : mt('Notes loaded: {a} added, {s} already here.', { a: r.added, s: r.skipped }),
          { lang: lang() }
        );
      });
    });
  }
  picker.click();
}
function wireList(el) {
  if (el._pnt) return;
  el._pnt = true;
  el.addEventListener('click', function (e) {
    var t = e.target,
      c = t.closest('.pnt-card'),
      id = c && c.dataset.id;
    if (file.click(doc, t)) return;
    if (t.closest('.pnt-load')) {
      pickFile();
      return;
    }
    if (t.closest('.pnt-resetall')) {
      resetIcons();
      var fa = document.querySelector('.pc-n:last-child .pc-na');
      if (fa) fa.focus();
      return;
    }
    if (!id) return;
    if (t.closest('.pnt-x')) {
      var nx = c.nextElementSibling || c.previousElementSibling;
      remove(id);
      var f =
        nx &&
        el.querySelector(
          '.pnt-card[data-id="' + nx.dataset.id + '"] .pnt-go, .pnt-card[data-id="' + nx.dataset.id + '"] .pnt-edit'
        );
      if (!f) {
        f = document.querySelector('.pc-n:last-child .pc-na') || el;
        if (f === el && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      } // the last card: its Undo, else the list (Claude L8)
      f.focus();
      return;
    }
    if (t.closest('.pnt-edit')) {
      edit(id);
      return;
    }
    if (t.closest('.pnt-go, .pnt-to')) {
      if (CP && CP.state && CP.state() === 'peek') CP.close();
      go(id);
    }
  });
}
function drawLists() {
  lists = lists.filter(function (el) {
    return el.isConnected;
  });
  lists.forEach(function (el) {
    el.classList.add('pnt-list');
    el.setAttribute('lang', lang());
    el.innerHTML = listHtml();
    wireList(el);
  });
}
function list(el) {
  if (lists.indexOf(el) < 0) lists.push(el);
  drawLists();
  return api;
}
