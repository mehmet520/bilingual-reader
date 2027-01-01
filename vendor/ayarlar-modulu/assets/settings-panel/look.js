// look.js - the look of the text: its size, its font, the spacing of its lines; where the tool asks for them the width of the column and the size of Arabic script

// cfg.look: ['size', 'font', 'spacing'] or {size: {…}, font: true, …}. What stands in {…} goes over the module's row (default, min, max, step, tip, scope, …);
// key: the row's key in the storage; was: the storage key(s) the tool kept the value under before, taken over once. The values stand on <html>, where the tool's
// style uses them (README.md, "The look of the text"): --text-size or --text-scale (unit: '%'), data-font, --line-scale, data-width, --arabic-size. No row has a key of its own: ⌘ + and ⌘ − are the browser's
var LOOK = {
  size: {
    type: 'number',
    min: 6,
    step: 1,
    default: 17,
    unit: 'px',
    label: 'Text size',
    tip: 'Makes the text larger or smaller for comfortable reading; type any size in px',
    reset: 'Reset Text Size',
  },
  arabicSize: {
    type: 'number',
    min: 6,
    step: 1,
    unit: 'px',
    label: 'Arabic text size',
    tip: 'Sizes Arabic script on its own, since it reads smaller than Latin letters at the same size; type any size in px',
    reset: true,
  },
  font: {
    type: 'segmented',
    default: 'system',
    options: [
      ['system', 'System'],
      ['serif', 'Serif'],
    ],
    label: 'Font',
    tip: 'Shows the texts in the system font of the device or in a book font with serifs; choose the one you read more easily',
  },
  spacing: {
    type: 'number',
    min: 0.5,
    step: 0.1,
    default: 1,
    unit: '×',
    label: 'Line spacing',
    tip: 'Gives the lines more or less room, for easier reading; 1 is normal',
    reset: true,
  },
  width: {
    type: 'segmented',
    default: 'wide',
    options: [
      ['wide', 'Wide'],
      ['narrow', 'Narrow'],
    ],
    label: 'Column width',
    tip: 'Sets the column wide or narrow; about 68 characters in a line are easy to follow',
  },
};
// the size in percent: the text and everything measured by it (formulas, drawings, boxes) grow together
var LOOK_PERCENT = {
  min: 70,
  max: 150,
  step: 10,
  default: 100,
  tip: 'Makes the text, formulas, drawings and boxes larger or smaller together',
};
var lookKeys = {}; // {name: key} of the rows this page has
function lookText(s) {
  return typeof s !== 'string'
    ? s
    : function () {
        return mt(s);
      };
}
function lookRow(name, mine) {
  mine = typeof mine === 'object' ? mine : {};
  var r = Object.assign({}, LOOK[name], name === 'size' && mine.unit === '%' ? LOOK_PERCENT : null);
  ['label', 'tip', 'reset'].forEach(function (k) {
    r[k] = lookText(r[k]);
  });
  if (r.options) {
    var o = r.options;
    r.options = function () {
      return o.map(function (x) {
        return [x[0], mt(x[1])];
      });
    };
  }
  // not chosen: 1.3 times the text size
  if (name === 'arabicSize')
    r.default = function () {
      var px = LOOK.size.default,
        n = lookKeys.size && get(lookKeys.size);
      return Math.round((!n ? px : byKey[lookKeys.size].unit === '%' ? (px * n) / 100 : n) * 1.3);
    };
  r = Object.assign({ key: name, group: 'appearance:text' }, r, mine);
  delete r.was;
  lookKeys[name] = r.key;
  row(r);
}
// what the tool stored before: a number or a name, as JSON or plain
function lookWas(name, raw) {
  var v = raw;
  try {
    v = JSON.parse(raw);
  } catch (e) {}
  if (LOOK[name].type === 'number') v = parseFloat(v);
  else if (v === 'sans') v = 'system';
  var o = {};
  if (v === v) o[lookKeys[name]] = v;
  return o;
}
function look() {
  var o = {};
  Object.keys(lookKeys).forEach(function (name) {
    o[name] = get(lookKeys[name]);
  });
  return o;
}
function showLook() {
  var v = look(),
    put = function (k, x) {
      root.style.setProperty(k, String(x));
    };
  if ('size' in v) {
    if (byKey[lookKeys.size].unit === '%') put('--text-scale', v.size / 100);
    else put('--text-size', v.size + 'px');
  }
  if ('arabicSize' in v) put('--arabic-size', v.arabicSize + 'px');
  if ('spacing' in v) put('--line-scale', v.spacing);
  if ('font' in v) root.setAttribute('data-font', v.font);
  if ('width' in v) root.setAttribute('data-width', v.width);
}
// for paper the normal size, whatever the reader has chosen for the screen; who prints puts the style of <html> back afterwards (the print module does)
function printLook() {
  if (!lookKeys.size) return;
  var n = dflt(byKey[lookKeys.size]);
  if (byKey[lookKeys.size].unit === '%') root.style.setProperty('--text-scale', String(n / 100));
  else root.style.setProperty('--text-size', n + 'px');
  if (lookKeys.arabicSize)
    root.style.setProperty(
      '--arabic-size',
      Math.round((byKey[lookKeys.size].unit === '%' ? (LOOK.size.default * n) / 100 : n) * 1.3) + 'px'
    );
}
function startLook(L) {
  if (Array.isArray(L))
    L = L.reduce(function (o, name) {
      o[name] = true;
      return o;
    }, {});
  group({ id: 'appearance:text', tab: 'appearance' });
  // the order is the module's, the same in every tool
  Object.keys(LOOK).forEach(function (name) {
    if (L[name]) lookRow(name, L[name]);
  });
  var old = {};
  Object.keys(lookKeys).forEach(function (name) {
    [].concat(L[name].was || []).forEach(function (k) {
      old[k] = function (raw) {
        return lookWas(name, raw);
      };
    });
  });
  migrate(old);
  showLook();
  Object.keys(lookKeys).forEach(function (name) {
    on(lookKeys[name], function () {
      var change = function () {
        showLook();
        if (cfg.onLook) cfg.onLook(look(), name);
      };
      // the line being read stays where it is
      if (document.body && PC.places) PC.places.keep(change);
      else change();
    });
  });
}
if (cfg.look) startLook(cfg.look);
