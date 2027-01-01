// keys.js - the page's keys for notes, and their list

PC.keys.add(
  's',
  function () {
    noteHere();
  },
  {
    id: 'stickyNote',
    label: function () {
      return mt('Keep a sticky note at the marked text, or at the line under the pointer');
    },
    owner: 'notlar-modulu',
  }
);
// Clear This File's Browser Data… names the notes it deletes (Claude H2)
if (SP && SP.pageData)
  SP.pageData({
    keys: [KEY, KEY + '.unreadable'],
    label: function () {
      return notes.length === 1 ? mt('1 sticky note') : mt('{n} sticky notes', { n: notes.length });
    },
  });
if (PC.keys.info) {
  PC.keys.info(
    ALT + ' ← ↑ → ↓',
    function () {
      return mt('Move the note icon');
    },
    { owner: 'notlar-modulu' }
  );
  PC.keys.info(
    ALT,
    function () {
      return mt('Show the first lines of the note icon under the pointer or with the focus');
    },
    { owner: 'notlar-modulu' }
  );
}
