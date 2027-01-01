// view.js - Single Page and Continuous Scroll

function setView(v, first) {
  var at;
  v = v === 'single' ? 'single' : 'scroll';
  if (v === view) return;
  if (first) {
    view = v;
    mark();
    return;
  }
  at = P.atLine();
  // at the top of the page Continuous Scroll opens at its top; a later section of Single Page stands there too, and that is where the reader is
  var there = scrollY > 1 || (single() && cur !== shown()[0]);
  P.keep(
    function () {
      var s = at && sectionOf(at.el);
      view = v;
      if (s && !away(s)) cur = s;
      mark();
      flowHeight(true);
      pagers(); // the links above the text have a height
      fire('view', v); // the tool lays out what is shown now, before the line is brought back
    },
    { at: there ? at || (cur && cur.el) : null }
  );
  holdBar();
  if (!single()) spy();
  progress();
  stepNow = -1;
  stepMark();
  fire('section', { section: cur, was: cur, by: 'view' });
  if (single() && bar && bar.offsetHeight !== flow) P.keep(() => flowHeight(true)); // the tool's row, as in setCur()
  moved = fresh = true;
  soon();
}
function chosenView() {
  if (shown().length < 2) return 'scroll';
  return SP ? SP.get('view') : cfg.view;
}
