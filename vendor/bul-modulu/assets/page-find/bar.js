// bar.js - the find bar and its place

function build() {
  if (built) return true;
  if (!document.body) return false;
  bar = document.createElement('div');
  bar.className = 'fnd-bar';
  bar.setAttribute('role', 'search');
  bar.hidden = true;
  var host = typeof cfg.container === 'string' ? document.querySelector(cfg.container) : cfg.container;
  bar.classList.toggle('fnd-float', !host);
  (host || document.body).appendChild(bar);
  bar.addEventListener('click', function (e) {
    // once: render() redraws the bar's contents in another language (Codex 34)
    var b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('fnd-x')) close();
    else if (b.dataset.d) {
      go(+b.dataset.d);
    }
  });
  built = true;
  render();
  return true;
}
function render() {
  var v = input ? input.value : '';
  bar.setAttribute('lang', lang());
  bar.setAttribute('aria-label', mt('Find on this page'));
  bar.innerHTML =
    '<input type="search" class="fnd-in" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="' +
    esc(mt('Find on this page')) +
    '" placeholder="' +
    esc(mt('Find on this page')) +
    '">' +
    '<output class="fnd-out" aria-live="polite"></output>' +
    '<button type="button" class="fnd-b fnd-nav" data-d="-1" aria-label="' +
    esc(mt('Previous Match')) +
    '" title="' +
    esc(mt('Goes to the match before this one (⇧ Enter, {k})', { k: PC.combo('shift+mod', 'G') })) +
    '">' +
    icon('up') +
    '</button>' +
    '<button type="button" class="fnd-b fnd-nav" data-d="1" aria-label="' +
    esc(mt('Next Match')) +
    '" title="' +
    esc(mt('Goes to the next match (Enter, {k})', { k: PC.combo('mod', 'G') })) +
    '">' +
    icon('down') +
    '</button>' +
    '<button type="button" class="fnd-b fnd-x" aria-label="' +
    esc(mt('Close')) +
    '" title="' +
    esc(mt('Closes the find bar and removes the marks (Esc)')) +
    '">' +
    icon('close') +
    '</button>';
  input = bar.querySelector('.fnd-in');
  out = bar.querySelector('.fnd-out');
  input.value = v;
  input.addEventListener('input', function () {
    clearTimeout(timer);
    var q = input.value.trim();
    timer = setTimeout(
      function () {
        if (open) run(q);
      },
      cfg.delay == null ? 120 : cfg.delay
    );
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(timer);
      var q = input.value.trim();
      if (q !== lastQ) run(q);
      else go(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });
  status();
}
function place() {
  if (!bar || !bar.classList.contains('fnd-float')) return;
  var hd = document.querySelector(cfg.bar || 'header');
  bar.style.top = (hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0) + 6 + 'px';
}
