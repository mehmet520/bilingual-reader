// settings-rows.js - the rows of the settings module

function rows() {
  if (!SP) return;
  var place = { tab: cfg.settingsTab || 'appearance' };
  if (cfg.settingsGroup) place = { group: cfg.settingsGroup };
  SP.row(
    Object.assign({}, place, {
      key: 'view',
      type: 'segmented',
      default: cfg.view,
      wrap: true,
      options: [
        ['single', () => mt('Single Page')],
        ['scroll', () => mt('Continuous Scroll')],
      ],
      label: () => mt('View'),
      tip: () => mt('Shows one section at a time or all of them one after the other{key}', { key: keyIn('view') }),
      showIf: () => secs.length > 1,
    })
  );
  if (bar)
    SP.row(
      Object.assign({}, place, {
        key: 'toolbar',
        type: 'switch',
        default: false,
        label: () => mt('Always show toolbar'),
        tip: () => mt('Stops the toolbar from hiding while you scroll down{key}', { key: keyIn('toolbar') }),
      })
    );
  SP.on('view', function (v, key, info) {
    if (!view) return; // taken over from an older record while the module is made
    if (cfg.former && cfg.former.view && info && info.source === 'user')
      try {
        (store || localStorage)[store ? 'set' : 'setItem'](cfg.key + '.viewTaken', '1');
      } catch (e) {}
    setView(chosenView());
  });
  SP.on('toolbar', function (v) {
    pinned = !!v;
    if (v) hideBar(false);
  });
  pinned = !!SP.get('toolbar');
  if (SP.pageData) {
    SP.pageData({
      keys: () => MARKS.keys(),
      label: () => mt(read.length === 1 ? '1 read mark' : '{n} read marks', { n: read.length }),
    });
    SP.pageData({ keys: () => REC.keys(), label: () => mt('the reading position') });
  }
}
function keyIn(name) {
  var k = PC.keys.shown(name);
  return k ? ' (' + k + ')' : '';
}
