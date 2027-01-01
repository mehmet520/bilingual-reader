// typing.js - Enter, Delete and Tab in lists and quotes; the caret stays in sight

function quoteKey(e, x, r) {
  var plain = !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing;
  if (e.key === 'Enter' && plain) {
    e.preventDefault();
    if (!r.collapsed) {
      r.deleteContents();
      r = rangeIn();
    }
    if (!x.textContent.trim()) {
      var p = unquote(x);
      placeAt(p, 0);
      input();
      return;
    }
    var after = document.createRange();
    after.setStart(r.startContainer, r.startOffset);
    after.setEnd(x, x.childNodes.length);
    var nq = document.createElement('blockquote');
    nq.appendChild(after.extractContents());
    if (!nq.textContent) nq.innerHTML = '<br>';
    if (!x.textContent && !x.querySelector('br')) x.appendChild(document.createElement('br'));
    x.after(nq);
    placeAt(nq, 0);
    input();
    return;
  }
  if (e.key === 'Backspace' && plain && r.collapsed && !x.textContent.trim() && caretOffset(x, r) === 0) {
    e.preventDefault();
    var q = unquote(x);
    placeAt(q, 0);
    input();
  }
}
function onKey(e) {
  if (!ed || e.target !== ed) return;
  var r = rangeIn();
  if (!r) return;
  var x = itemOf(
    r.startContainer === ed ? ed.childNodes[Math.min(r.startOffset, ed.childNodes.length - 1)] : r.startContainer
  );
  if (x && x.tagName === 'BLOCKQUOTE') {
    quoteKey(e, x, r);
    return;
  }
  if (!x || x.tagName !== 'LI') return;
  if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing) {
    e.preventDefault();
    if (!r.collapsed) {
      r.deleteContents();
      r = rangeIn();
    }
    if (!textOf(x).trim()) {
      var p = convert(x, 'p');
      tidy();
      placeAt(p, 0);
      input();
      return;
    } // Enter on an empty item ends the list
    var after = document.createRange();
    after.setStart(r.startContainer, r.startOffset);
    after.setEnd(x, x.childNodes.length);
    var frag = after.extractContents();
    frag.querySelectorAll &&
      frag.querySelectorAll('.psc-box').forEach(function (b) {
        b.remove();
      });
    var nl = document.createElement('li');
    if (kindOf(x) === 'ck') {
      nl.dataset.checked = 'false';
      nl.insertAdjacentHTML('beforeend', boxHtml(false, mt('Done')));
    }
    nl.appendChild(frag);
    if (!textOf(nl)) nl.appendChild(document.createElement('br'));
    if (!textOf(x) && !x.querySelector('br')) x.appendChild(document.createElement('br'));
    x.after(nl);
    tidy();
    placeAt(nl, 0);
    input();
    return;
  }
  if (e.key === 'Backspace' && r.collapsed && !e.metaKey && !e.altKey && caretOffset(x, r) === 0) {
    // at an item's start: the bullet or checkbox goes
    e.preventDefault();
    var q = convert(x, 'p');
    tidy();
    placeAt(q, 0);
    input();
  }
}

function wire(h) {
  h.addEventListener('mousedown', function (e) {
    if (e.target.closest('.psc-box')) e.preventDefault();
  }); // the caret stays where it was
  h.addEventListener('click', function (e) {
    var bx = e.target.closest('.psc-box');
    if (bx) {
      var li = bx.closest('li');
      if (li) {
        toggleCheck(li);
        input();
      }
      return;
    }
    var b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('psc-x')) close();
    else if (file.click(doc(), b)) return;
    else if (b.classList.contains('psc-tab')) {
      if (+b.dataset.id !== st.cur) {
        st.cur = +b.dataset.id;
        save();
        render();
      }
    } else if (b.classList.contains('psc-add')) {
      var id = newId(at);
      st.notes.push({ id: id, uid: newUid(), name: mt('Note {n}', { n: id }), md: '' });
      st.cur = id;
      save();
      render();
      ed.focus();
    } else if (b.classList.contains('psc-del')) delNote();
    else if (b.classList.contains('psc-f')) format(b.dataset.f);
    else if (b.classList.contains('psc-copy')) copyAll();
    else if (b.classList.contains('psc-dl')) download();
  });
  h.addEventListener('dblclick', function (e) {
    var b = e.target.closest('.psc-tab');
    if (b) rename(b);
  }); // the name edited where it is (Finder; ÖNERİ-529)
  h.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t.getAttribute && t.getAttribute('role') === 'tab') {
      // ← → Home End through the tabs, each shown as it gets the focus; Return renames (Finder)
      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        rename(t);
        return;
      }
      var all = Array.prototype.slice.call(h.querySelectorAll('.psc-tabs [role=tab]')),
        i = all.indexOf(t),
        d = { ArrowLeft: -1, ArrowRight: 1, Home: -99, End: 99 }[e.key];
      if (d == null || i < 0) return;
      e.preventDefault();
      var nb = all[d === -99 ? 0 : d === 99 ? all.length - 1 : (i + d + all.length) % all.length];
      st.cur = +nb.dataset.id;
      save();
      render();
      var f = h.querySelector('.psc-tabs [role=tab][data-id="' + nb.dataset.id + '"]');
      if (f) f.focus();
      return;
    }
    if (t.closest && t.closest('.psc-tools')) {
      // the toolbar: one Tab stop, ← → Home End (APG Toolbar; Claude L10)
      var bs = Array.prototype.slice.call(t.closest('.psc-tools').querySelectorAll('button')),
        j = bs.indexOf(t),
        dd = { ArrowLeft: -1, ArrowRight: 1, Home: -99, End: 99 }[e.key];
      if (dd == null || j < 0) return;
      e.preventDefault();
      var to = bs[dd === -99 ? 0 : dd === 99 ? bs.length - 1 : (j + dd + bs.length) % bs.length];
      bs.forEach(function (x) {
        x.tabIndex = x === to ? 0 : -1;
      });
      to.focus();
      return;
    }
    // ⌘ Enter (Ctrl+Enter) ticks the to-do the caret is in: the checkbox by keyboard (WCAG 2.1.1; Gemini 18)
    if (t.classList && t.classList.contains('psc-ed') && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      var li = caretLi();
      if (li) {
        e.preventDefault();
        toggleCheck(li);
        input();
      }
      return;
    }
    // ⇧ Enter: a line break inside the paragraph, said by us: Safari takes it for Enter and makes a new paragraph
    if (
      e.key === 'Enter' &&
      e.shiftKey &&
      !e.altKey &&
      !e.isComposing &&
      t.classList &&
      t.classList.contains('psc-ed')
    ) {
      e.preventDefault();
      document.execCommand('insertLineBreak');
      return;
    }
    onKey(e);
  });
  h.addEventListener('input', function (e) {
    if (e.target.classList.contains('psc-ed')) {
      tidy();
      input();
    }
  });
  h.addEventListener('keyup', function (e) {
    if (e.target.classList && e.target.classList.contains('psc-ed') && /^(Arrow(Down|Right)|PageDown|End)$/.test(e.key))
      keepCaret();
  });
}
function input() {
  change(cur(), toMd(ed));
  empty();
  save();
  requestAnimationFrame(keepCaret);
}
// while typing, about three lines stay below the caret: the text goes up before the caret reaches the window's bottom (Pages, VS
// Code; ÖNERİ-526 g). The text's own scroll box, else the panel or page around it
function scroller() {
  for (var e = ed; e && e !== document.body; e = e.parentElement) {
    var o = getComputedStyle(e).overflowY;
    if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1) return e;
  }
  return document.scrollingElement || document.documentElement;
}
function keepCaret() {
  var sel = getSelection();
  if (!ed || document.activeElement !== ed || !sel.rangeCount) return;
  var r = sel.getRangeAt(0).cloneRange();
  r.collapse(false);
  var b = r.getClientRects()[0];
  if (!b || !b.height) {
    var el =
      r.startContainer.nodeType === 1
        ? r.startContainer.childNodes[r.startOffset] || r.startContainer
        : r.startContainer.parentElement;
    if (el.nodeType !== 1) el = el.parentElement;
    b = el && el.getBoundingClientRect();
  }
  if (!b) return;
  var sc = scroller(),
    lh = parseFloat(getComputedStyle(ed).lineHeight) || 22,
    page = sc === document.scrollingElement || sc === document.documentElement;
  var bottom = page ? innerHeight : sc.getBoundingClientRect().bottom,
    over = b.bottom + 3 * lh - bottom;
  if (over > 0) {
    PC.places.ownScroll(300);
    if (page) window.scrollBy(0, over);
    else sc.scrollTop += over;
  }
}
function caretLi() {
  var s = getSelection(),
    n = s && s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement),
    li = n && n.closest('ul.psc-ck > li');
  return li && ed && ed.contains(li) ? li : null;
}
