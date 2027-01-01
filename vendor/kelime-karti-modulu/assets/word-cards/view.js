// view.js - the list as a view of the Contents panel

// a Contents panel view (icindekiler-modulu): "Word Cards" with the list; wc.open() shows it (a host's ⋯ item "Word Cards (n)")
wc.addView = function (CP, o) {
  o = o || {};
  var id = o.id || 'word-cards';
  if (!CP || !CP.addView) return wc;
  CP.addView({
    id: id,
    title: function () {
      return T('Word Cards');
    },
    render: function (el) {
      wc.list(el, o);
    },
  });
  wc.open = function () {
    CP.show(id);
    return wc;
  };
  return wc;
};
