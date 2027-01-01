// other-tab.js - the same text changed in another tab

// The same text changed in another open copy too: the one saved last is shown, the other one is offered
function sayClash(other) {
  if (clash && clash.n.el.isConnected) {
    other = Object.assign({}, clash.other, other);
    clash.n.close();
  }
  const ids = Object.keys(other);
  const t = other[ids[0]];
  const words = !t ? mt('(no correction)') : t.kind === 'flag' ? mt('flagged') : t.new || mt('(deleted)');
  const n = PC.notify(
    ids.length > 1
      ? mt('{n} texts were also changed in another tab. The versions saved last are shown.', { n: ids.length })
      : mt('This text was also changed in another tab: “{t}” The version saved last is shown.', {
          t: short(words, 90),
        }),
    {
      stay: true,
      lang: mt.lang(),
      action: {
        label: mt('Use the Other Version'),
        run: () => {
          const was = put(other);
          say('The other version is shown now.', null, { undo: () => put(was) });
        },
      },
    }
  );
  clash = { other: other, n: n };
}
const short = (t, n) => (t.length > n ? t.slice(0, n).replace(/\s\S*$/, '') + ' …' : t);
