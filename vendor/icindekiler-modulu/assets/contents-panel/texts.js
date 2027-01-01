// texts.js - texts, and Keep Open as a row of the settings

var mt = PC.texts(TEXT, cfg),
  lang = mt.lang,
  ht = mt.host; // the page core's text table and display language

// ---- Keep Open: a row of the settings module when there is one (Reset All Settings… resets it), else the module's own key
if (SP && SP.row)
  SP.row({
    key: 'contentsKeep',
    type: 'switch',
    tab: cfg.settingsTab || 'general',
    group: cfg.settingsGroup,
    default: !!cfg.keepDefault,
    label: function () {
      return mt('Keep sidebar open');
    },
    tip: function () {
      return mt(
        '☰ opens the contents beside the text and they stay there while you read; off, they open over the text for a moment ({k})',
        { k: KS }
      );
    },
  });
function keepPref() {
  if (SP && SP.get && SP.get('contentsKeep') !== undefined) return !!SP.get('contentsKeep');
  var s = store.get(KEEPK);
  return s === null ? !!cfg.keepDefault : s === '1';
}
var selfSet = false; // the module's own change of the row: its listener below does not act on it a second time
function openPref() {
  return store.get(OPENK) !== '0';
}
function openSet(on) {
  store.set(OPENK, on ? '1' : '0');
}
function keepSet(on) {
  if (SP && SP.set && SP.get('contentsKeep') !== undefined) {
    selfSet = true;
    SP.set('contentsKeep', !!on);
    selfSet = false;
  } else store.set(KEEPK, on ? '1' : '0');
}
