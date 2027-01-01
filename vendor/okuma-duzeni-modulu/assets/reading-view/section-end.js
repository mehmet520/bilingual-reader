// section-end.js - what stands at the end of a section

function foot() {
  secs.forEach(function (s) {
    var before = cfg.footBefore ? cfg.footBefore(s.el) : null;
    if (cfg.marks !== false && !s.row) {
      s.row = make('div', 'rv-read pc-hits');
      s.row.setAttribute('data-rv', '');
      s.row.appendChild(make('span', 'rv-state')).setAttribute('role', 'status');
      s.row.appendChild(make('button', 'rv-mark pc-hit')).addEventListener('click', function () {
        markRead(s.id, !isRead(s.id));
      });
    }
    if (!s.nav) s.nav = pager();
    [s.row, s.nav].forEach(function (e) {
      if (e && e.parentNode !== s.el) s.el.insertBefore(e, before);
    });
  });
}
function pager() {
  var n = make('nav', 'rv-pager pc-hits');
  n.setAttribute('data-rv', '');
  [-1, 1].forEach(function (d) {
    var a = make('a', d < 0 ? 'rv-prev pc-hit' : 'rv-next pc-hit');
    a.setAttribute('data-no-back', '');
    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !a.hasAttribute('href')) return;
      e.preventDefault();
      var s = byId(a.getAttribute('data-to'));
      if (s) show(s.el, { focus: e.detail === 0 });
    });
    n.appendChild(a);
  });
  return n;
}
var topNav = null;
function fillPager(n, s) {
  n.setAttribute('aria-label', mt('Previous and next'));
  [-1, 1].forEach(function (d, i) {
    var to = near(d, s);
    var a = n.querySelector(i ? '.rv-next' : '.rv-prev');
    var t = to ? titleOf(to) : '';
    a.hidden = !to;
    if (!to) return a.removeAttribute('href');
    a.href = '#' + encodeURIComponent(to.id);
    a.setAttribute('data-to', to.id);
    var name = make('span', 'pc-name');
    name.textContent = t;
    name.lang = PC.nameLang(to.el);
    a.textContent = '';
    a.append(...(d < 0 ? ['← ', name] : [name, ' →']));
    a.setAttribute('aria-label', mt(d < 0 ? 'Previous: {t}' : 'Next: {t}', { t: t }));
  });
}
function pagers() {
  if (cur && cur.nav) fillPager(cur.nav, cur);
  if (topNav && cur) fillPager(topNav, cur);
}
