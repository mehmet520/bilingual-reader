// dialog-rows.js - the rows of the dialog

function fill(kept) {
  // kept: the draft of the range, when the window is written again in another language
  var list = parts.filter(offered),
    now = kept != null ? kept : rangeNow(),
    names = (RNG && RNG.names) || {},
    R =
      now == null
        ? []
        : [
            ['this', names.this || 'This Section'],
            ['all', names.all || 'Whole Page'],
            ['some', names.some || 'Selected Sections…'],
          ],
    rid = uid + '-r';
  rdraft = kept != null ? kept : null;
  refit = null;
  dlg.setAttribute('lang', lang());
  dlg.classList.toggle('prn-marks', !!(SP && SP.get) && SP.get(cfg.marks || 'marks') === true); // Differentiate without color: the host's row
  dlg.innerHTML =
    '<form method="dialog"><h2 id="' +
    uid +
    '-h">' +
    esc(cfg.title ? ht(cfg.title) : mt('Print')) +
    '</h2>' +
    // the range first (the print windows of macOS, Word and Chrome begin with Pages): the settings module's segmented control
    (R.length
      ? '<div class="prn-range"' +
        (RNG.tip ? ' title="' + esc(ht(RNG.tip)) + '"' : '') +
        '><span id="' +
        rid +
        '">' +
        esc(RNG.label ? lt(RNG.label) : mt('Range')) +
        '</span>' +
        (RNG.tip ? '<span class="prn-sr" id="' + rid + 'd">' + esc(ht(RNG.tip)) + '</span>' : '') +
        '<div class="prn-seg" role="radiogroup" aria-labelledby="' +
        rid +
        '"' +
        (RNG.tip ? ' aria-describedby="' + rid + 'd"' : '') +
        '>' +
        R.map(function (o) {
          return (
            '<button type="button" role="radio" data-range="' +
            o[0] +
            '"' +
            (o[0] === 'this' && !idsOf('this', sections()).length ? ' disabled' : '') +
            '>' +
            esc(lt(o[1])) +
            '</button>'
          );
        }).join('') +
        '</div></div><div class="prn-secs" role="group" aria-label="' +
        esc(lt(names.some || 'Selected Sections…').replace(/\s*…$/, '')) +
        '" hidden></div>'
      : '') +
    (list.length
      ? '<fieldset class="prn-parts"><legend>' +
        esc(mt('Include in print')) +
        '</legend><div class="prn-box">' +
        // a part's tooltip is its checkbox's description for a screen reader too (Claude M9)
        list
          .map(function (p, i) {
            var d = p.tip ? uid + '-d' + i : '';
            return (
              '<label class="prn-row"' +
              (p.tip ? ' title="' + esc(ht(p.tip)) + '"' : '') +
              '><input type="checkbox" data-id="' +
              esc(p.id) +
              '"' +
              (isOn(p.id) ? ' checked' : '') +
              (d ? ' aria-describedby="' + d + '"' : '') +
              '> <span>' +
              esc(ht(p.label)) +
              '</span>' +
              (d ? '<span class="prn-sr" id="' + d + '">' + esc(ht(p.tip)) + '</span>' : '') +
              '</label>'
            );
          })
          .join('') +
        '</div></fieldset>'
      : '') +
    '<div class="prn-slots"></div>' +
    '<p class="prn-note">' +
    esc(
      mt(
        'Next, the browser’s print window opens: there you see the preview and choose the printer, or “Save as PDF” for a PDF file. It prints in the light theme at the normal text size.'
      )
    ) +
    '</p>' +
    // Cancel is no submit button: Enter in the dialog presses Print…, its default button (HTML implicit submission; ui-template §10.2; Claude M1)
    '<div class="prn-b"><span class="prn-none" id="' +
    uid +
    '-e" role="status"></span><button type="button" class="prn-no pc-hit">' +
    esc(mt('Cancel')) +
    '</button><button value="print" type="submit" class="prn-go pc-hit">' +
    esc(mt('Print…')) +
    '</button></div></form>';
  dlg.querySelector('.prn-no').addEventListener('click', function () {
    dlg.close('cancel');
  });
  // the choice is kept only with Print…: Cancel, Esc and an outside click leave the stored choice as it was (Apple HIG Modality; Gemini 14)
  draft = {};
  dlg.querySelectorAll('input[data-id]').forEach(function (c) {
    c.addEventListener('change', function () {
      draft[c.dataset.id] = c.checked;
    });
  });
  // the range is a draft like the parts; a part that would not print with it is dimmed (its choice stays)
  var seg = [].slice.call(dlg.querySelectorAll('[data-range]:not([disabled])')),
    go = dlg.querySelector('.prn-go'),
    none = dlg.querySelector('.prn-none'),
    pick = null;
  var show = function (v, focus) {
    var many = Array.isArray(v),
      id = many ? 'some' : v;
    seg.forEach(function (b) {
      var on = b.dataset.range === id;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    if (many && !pick)
      pick = picker(dlg.querySelector('.prn-secs'), v, function (ids) {
        rdraft = ids;
        show(ids);
      });
    if (pick) pick.show(many);
    var empty = many && !v.length,
      E = empty ? [] : rangeEls(v);
    go.disabled = empty;
    none.textContent = empty ? mt('Select at least one to print.') : '';
    if (empty) go.setAttribute('aria-describedby', none.id);
    else go.removeAttribute('aria-describedby');
    list.forEach(function (p) {
      var c = dlg.querySelector('input[data-id="' + CSS.escape(p.id) + '"]'),
        els = E ? elsOf(p) : [],
        out = !!E && !isRange(E, els) && !isPiece(E, els),
        rows = out && p.rows ? p.rows() : null,
        nil =
          !!rows &&
          !rows.some(function (r) {
            return here(E, r);
          }),
        no =
          nil ||
          (out &&
            !p.rows &&
            !els.some(function (e) {
              return within(E, e);
            }));
      c.disabled = no;
      c.parentNode.classList.toggle('prn-dim', no);
      var why = c.parentNode.querySelector('.prn-why');
      if (why) why.remove(); // said in the row (a tooltip is not seen on touch)
      if (no) {
        why = document.createElement('span');
        why.className = 'prn-why';
        why.textContent = nil
          ? mt('nothing in this range')
          : mt('only with {range}', { range: lt(names.all || 'Whole Page') });
        c.parentNode.appendChild(why);
      }
    });
  };
  seg.forEach(function (b, i) {
    b.addEventListener('click', function () {
      var r = b.dataset.range;
      rdraft =
        r !== 'some' ? r : pick ? pick.ids() : Array.isArray(now) ? idsOf(now, sections()) : idsOf('this', sections());
      show(rdraft, true);
    });
    b.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (d) {
        e.preventDefault();
        seg[(i + d + seg.length) % seg.length].click();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        go.click();
      } // Enter presses Print… here as in the rest of the window
    });
  });
  if (now != null) show(Array.isArray(now) ? idsOf(now, sections()) : now);
  // a slot's own choices are a draft too: its function may return {commit(), cancel()}, called with Print… or without it (the review's #6)
  var sl = dlg.querySelector('.prn-slots');
  handles = [];
  slots.forEach(function (f) {
    var d = document.createElement('div');
    sl.appendChild(d);
    try {
      var h = f(d, api);
      if (h && (h.commit || h.cancel)) handles.push(h);
    } catch (e) {
      console.error(e);
    }
  });
}
