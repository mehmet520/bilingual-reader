// lists.js - the chips, the panels and their numbers

// The counts in the chips; the open candidate lists drawn again
wm.counts = function () {
  document.querySelectorAll('.wallbtn').forEach(function (b) {
    var k = b.dataset.kind,
      l = b.dataset.list,
      n = byId(b.getAttribute('aria-controls').replace(/-p$/, '-n'));
    if (n)
      n.textContent = '(' + (b.dataset.req ? wm.requests().length : k ? wm.all(k).length : wm.marked(l).length) + ')';
    if (k && b.getAttribute('aria-expanded') === 'true') wm.draw(k);
  });
};
// Which lists the page shows: [{id, kind, name, n, all}] — the marked lists of the shown kinds that have entries (Abbreviations,
// Terms, Words), then Off-list words and Off-list terms (the candidates not shown)
wm.lists = function () {
  var out = [],
    on = wm.kinds();
  var want = cfg.lists || ['abbr', 'term', 'word', 'all-word', 'all-term', 'req'],
    nm = cfg.names || {};
  want.forEach(function (id) {
    if (id === 'req') {
      var nr = reqOn ? wm.requests().length : 0;
      if (nr) out.push({ id: 'wl-req', kind: 'req', name: nm.req || REQ_NAME, n: nr, req: true });
      return;
    }
    var all = id.indexOf('all-') === 0,
      k = all ? id.slice(4) : id;
    if (KINDS.indexOf(k) < 0 || (all && k === 'abbr')) return;
    var n = all ? (on.indexOf(k) >= 0 ? wm.all(k).length : 0) : wm.marked(k).length;
    if (n)
      out.push({
        id: (all ? 'wall-' : 'wl-') + k,
        kind: k,
        name: nm[id] || (all ? ALL_NAMES : LIST_NAMES)[k],
        n: n,
        all: all || undefined,
      });
  });
  return out;
};
// A list's panel content (for a host that places the lists itself, e.g. as tabs): the marked rows or the candidate list
wm.panel = function (p, x) {
  p.classList.add('wpan');
  mine.add(p); // the list styles and handlers belong to the panel: no wrapper needed
  var h = document.createElement('h3');
  h.id = x.id;
  h.textContent = T(x.name);
  h.dataset.ui = x.name;
  p.append(h);
  if (x.req) {
    p.dataset.req = '1';
    var rh = document.createElement('p');
    rh.className = 'whelp';
    rh.textContent = T(
      'Words you asked a meaning for. They get it when the page is made again; a word that could not get one stays here with the reason. Remove takes a word off the list; Undo in the notice brings it back.'
    );
    var rl = document.createElement('ul');
    rl.className = 'wrows wreqs';
    rl.setAttribute('translate', 'no');
    p.append(rh, rl);
    drawReq(rl);
  } else if (x.all) {
    p.dataset.kind = x.kind;
    var help = document.createElement('p');
    help.className = 'whelp';
    help.textContent = cfg.candidateHelp
      ? cfg.candidateHelp(x.kind)
      : T(
          'Prepared but not marked in the text, the most useful first. ↑ puts one into the list above and marks it at once; Remove removes it; dragging ≡ or ⌥↑ ⌥↓ changes the order; Undo takes back each change in turn.'
        );
    var u = document.createElement('button');
    u.type = 'button';
    u.className = 'wundo';
    u.id = 'wall-' + x.kind + '-u';
    u.hidden = true;
    u.textContent = T('Undo');
    p.append(help, u);
    var ol = document.createElement('ol');
    ol.className = 'wcand';
    ol.id = 'wall-' + x.kind + '-l';
    ol.dataset.kind = x.kind;
    ol.setAttribute('translate', 'no');
    p.append(ol);
    undoUi(x.kind);
  } else {
    p.dataset.list = x.kind;
    var hp = document.createElement('p');
    hp.className = 'whelp';
    hp.textContent = T(
      x.kind === 'abbr'
        ? 'Remove removes an abbreviation from the list and its mark from the text at once; Undo puts it back.'
        : '↓ takes an entry out of the list and its mark out of the text at once (it goes to the off-list); Remove removes it; Undo takes back each change in turn.'
    );
    var uu = document.createElement('button');
    uu.type = 'button';
    uu.className = 'wundo';
    uu.id = 'wl-' + x.kind + '-u';
    uu.hidden = true;
    uu.textContent = T('Undo');
    p.append(hp, uu);
    var sb = selBar(x.kind);
    if (sb) p.append(sb);
    var ul = document.createElement('ul');
    ul.className = 'wrows';
    ul.dataset.list = x.kind;
    ul.setAttribute('translate', 'no');
    p.append(ul);
    if (p.hidden) ul.dataset.lazy = '1';
    else wm.renderList(ul, x.kind); // a closed list is drawn when it opens
    undoUi(x.kind);
  }
  return p;
};
// The lists at the end of a document: a row of chips, each opening and closing its list (el gets class "wall"). Hook 2: the
// host's cfg.contents(lists) adds a Contents heading per list ([{id, name (English, for T), n}])
var listsEl = null,
  builtSig = ''; // builtSig: the lists drawn last (a request that makes or empties Requested draws them again)
wm.buildLists = function (el) {
  listsEl = el || listsEl;
  if (!listsEl) return [];
  var open = {};
  listsEl.querySelectorAll('.wallbtn[aria-expanded="true"]').forEach(function (b) {
    open[b.getAttribute('aria-controls')] = 1;
  });
  listsEl.classList.add('wall');
  listsEl.textContent = '';
  var L = wm.lists(),
    chips = document.createElement('div');
  chips.className = 'wallb';
  listsEl.append(chips);
  builtSig = L.map(function (x) {
    return x.id;
  }).join();
  // one host action for every list edit together (Bilingual Reader: Apply in Bilingual Reader): cfg.listActions() -> HTML
  if (cfg.listActions && L.length) {
    var acts = document.createElement('div');
    acts.className = 'wacts';
    acts.innerHTML = cfg.listActions();
    listsEl.append(acts);
  }
  L.forEach(function (x) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'wallbtn';
    b.title = T('Shows or hides this list.');
    if (x.all) b.dataset.kind = x.kind;
    else if (x.req) b.dataset.req = '1';
    else b.dataset.list = x.kind;
    var on = !!open[x.id + '-p'];
    b.setAttribute('aria-expanded', String(on));
    b.setAttribute('aria-controls', x.id + '-p');
    var s = document.createElement('span');
    s.textContent = T(x.name);
    s.dataset.ui = x.name;
    var n = document.createElement('span');
    n.className = 'wln';
    n.id = x.id + '-n';
    n.textContent = '(' + x.n + ')';
    b.append(s, ' ', n);
    chips.append(b);
    var p = document.createElement('div');
    p.className = 'wpan';
    p.id = x.id + '-p';
    p.hidden = !on;
    listsEl.append(wm.panel(p, x));
    if (on && x.all) wm.draw(x.kind);
  });
  listsEl.hidden = !L.length;
  if (cfg.contents) cfg.contents(L);
  return L;
};
