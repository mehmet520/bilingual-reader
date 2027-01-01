// settings-rows.js - the settings module: the scope, Clear This File's Browser Data…

if (SP && SP.on)
  SP.on('scratchScope', function () {
    at = pads[scope()];
    st = at.st;
    section(at);
    render();
  });
// the dialog of Clear This File's Browser Data… names the pad's notes (Claude H2)
if (SP && SP.pageData)
  SP.pageData({
    keys: function () {
      return [PK, PK + '.unreadable'];
    },
    label: function () {
      var n = 0;
      try {
        var o = JSON.parse(localStorage.getItem(PK) || 'null');
        n =
          o && o.notes
            ? o.notes.filter(function (x) {
                return String(x.md || '').trim();
              }).length
            : 0;
      } catch (e) {}
      return n === 1 ? mt('1 Scratchpad note') : mt('{n} Scratchpad notes', { n: n });
    },
  });
