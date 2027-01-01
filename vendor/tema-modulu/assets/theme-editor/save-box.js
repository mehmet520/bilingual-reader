// save-box.js - the box with that command

function saveBox(copy) {
  var box = q('.te-savebox'),
    ch = saveValues(),
    P = E.preset,
    ks = Object.keys(ch),
    t = Object.assign({}, P, ch, E.tokens());
  var order = { page: 0, card: 1, box: 2, text: 3, other: 4 };
  ks.sort(function (a, b) {
    return order[layerOf(a)] - order[layerOf(b)];
  });
  var rows = ks
    .map(function (n) {
      var c = tokenContrast(t, n, E.pairs);
      return (
        '<tr><td>' +
        L.layers[layerOf(n)] +
        '</td><td><code>--' +
        n +
        '</code></td><td><span class="te-chip" style="background:' +
        P[n] +
        '"></span><code>' +
        P[n] +
        '</code></td><td><span class="te-chip" style="background:' +
        ch[n] +
        '"></span><code>' +
        ch[n] +
        '</code></td>' +
        '<td>' +
        (c
          ? '<span class="' +
            (c.r < c.need ? 'te-bad' : '') +
            '">' +
            nf(c.r, 2) +
            ':1</span> <span class="te-w">(' +
            nf(c.need, c.need % 1 ? 1 : 0) +
            ':1, --' +
            c.other +
            ')</span>'
          : '—') +
        '</td>' +
        '<td>' +
        nf(lch(P[n])[0] * 100, 1) +
        ' → ' +
        nf(lch(ch[n])[0] * 100, 1) +
        '</td></tr>'
      );
    })
    .join('');
  var cmd = command(),
    own = /(\S+)\/scripts\/apply_theme\.py$/.exec(PERM.command), // the script's own theme file
    file = PERM.file || (own ? own[1] + '/assets/themes.css' : '');
  box.innerHTML =
    '<div class="te-sbh"><b>' +
    L.saveTitle +
    '</b><button type="button" class="te-x" aria-label="' +
    esc(L.close) +
    '">×</button></div>' +
    (PERM.note
      ? '<p class="te-every">' + esc(PERM.note) + '</p>'
      : PERM.file
        ? ''
        : '<p class="te-every">' + L.everyTool + '</p>') +
    (ks.length
      ? '<pre class="te-cmd" tabindex="0">' +
        esc(cmd) +
        '</pre><div class="te-sbr"><button type="button" class="te-btn te-copy">' +
        L.copy +
        '</button><span class="te-copied" role="status"></span></div>' +
        '<div class="te-tabwrap"><table class="te-tab"><thead><tr><th>' +
        L.thLayer +
        '</th><th>' +
        L.thToken +
        '</th><th>' +
        L.thNow +
        '</th><th>' +
        L.thNew +
        '</th><th>' +
        L.thCr +
        '</th><th>' +
        L.thTone +
        '</th></tr></thead><tbody>' +
        rows +
        '</tbody></table></div>'
      : '<p>' + L.nothing + '</p>') +
    '<dl class="te-dl">' +
    (file ? '<dt>' + L.file + '</dt><dd><code>' + esc(file) + '</code></dd>' : '') +
    '<dt>' +
    L.section +
    '</dt><dd><code>[data-theme-name="' +
    esc(id) +
    '"]</code></dd>' +
    '<dt>' +
    L.check +
    '</dt><dd><code>' +
    esc(PERM.command + fileOption() + ' --check') +
    '</code></dd></dl><p class="te-hint">' +
    L.after +
    '</p>';
  box.hidden = false;
  if (copy && ks.length) {
    var done = function (ok) {
      var s = q('.te-copied');
      if (s) {
        s.textContent = ok ? L.copied : L.copyFail;
        s.classList.toggle('te-fail', !ok);
      }
    };
    try {
      navigator.clipboard.writeText(cmd).then(
        function () {
          done(true);
        },
        function () {
          done(false);
        }
      );
    } catch (e) {
      done(false);
    }
  }
}
