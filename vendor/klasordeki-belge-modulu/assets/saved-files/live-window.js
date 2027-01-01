// live-window.js - a window drawn again in place, when something in it or the display language changed

// a window that is drawn again in place: when something in it changed, and in the new language when the display language changes
function live(o, draw) {
  let d = null;
  const redraw = () => {
    if (!d) return;
    const a = d.contains(document.activeElement) && document.activeElement;
    const at = (e) => [e.id, e.dataset.do, e.name, e.value, e.dataset.i].join('|');
    const was = a && at(a);
    const body = d.querySelector('.pc-dlgbody');
    const top = body.scrollTop;
    d.querySelector('h2').textContent = o.title();
    body.innerHTML = draw();
    d.querySelectorAll('.pc-dlgb button').forEach((b, i) => (b.textContent = o.buttons()[i][1]));
    body.scrollTop = top;
    if (!a || a.isConnected) return; // the heading and the buttons below are not drawn again
    const same = [...body.querySelectorAll('button,input,[tabindex]')].find((e) => at(e) === was);
    (same || body.querySelector('button') || d.querySelector('.pc-dlgb button')).focus({ preventScroll: true });
  };
  const off = PC.onLang(redraw);
  d = PC.dialog({
    title: o.title(),
    kind: o.kind || 'view',
    className: 'fd ' + (o.className || ''),
    html: draw(),
    buttons: o.buttons(),
    main: o.main,
    focus: o.focus,
    onClose: (v) => {
      const was = d;
      d = null;
      if (off) off();
      if (o.onClose) o.onClose(v, was);
    },
  });
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-do]');
    if (b && o.run) o.run(b.dataset.do, b);
  });
  return { el: d, redraw: redraw, close: () => d && d.close('done') };
}
