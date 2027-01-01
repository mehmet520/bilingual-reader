// folder-state.js - what the window says of the folder and of each file

const can = () => FC.supported();
const state = () => {
  const s = place ? place.state() : 'none';
  return s === 'live' && docs.some((d) => d.state() === 'failed') ? 'failed' : s;
};
function status() {
  const f = place ? place.name() : '';
  switch (state()) {
    case 'live': {
      const at = Math.max(0, ...docs.map((d) => d.saved()));
      return (
        T('Saves by itself in “{f}”.', { f: f }) + (at ? ' ' + T('Last saved: {date}', { date: date(at, lang()) }) : '')
      );
    }
    case 'paused':
      return T('Saving into “{f}” is paused. What you write stays in this browser until you resume.', { f: f });
    case 'missing':
      return T('The folder “{f}” is no longer there. What you write stays in this browser.', { f: f });
    case 'failed':
      return T('The last change could not be saved in “{f}”. It stays in this browser.', { f: f });
    case 'downloads':
      return T('Downloads is chosen. The page cannot write there by itself: “Save to Downloads” saves the files.');
    case 'wait':
      return '…';
    default:
      return can()
        ? T('No folder is chosen. What you make on this page stays in this browser only.')
        : T('This browser cannot save into a folder (Edge and Chrome can). “Save to Downloads” saves the files.');
  }
}
const changes = (n) =>
  n === 1 ? T('1 change is not in the file yet') : T('{n} changes are not in the file yet', { n: n });
function files() {
  const s = state();
  const byHand = s === 'downloads' || !can();
  if (s === 'none' && !byHand) return '';
  const rows = docs.map((d) => {
    const was = byHand && d.downloaded();
    const n = was ? was.waiting : byHand ? 0 : d.waiting();
    const what = byHand && !was ? T('not saved in Downloads yet') : n ? changes(n) : T('up to date');
    return (
      '<li><span class="fd-path">' +
      esc(byHand ? (was ? was.file : d.fileName()) : d.path()) +
      '</span> <span class="fd-n">' +
      esc(what) +
      '</span></li>'
    );
  });
  return '<ul class="fd-files">' + rows.join('') + '</ul>';
}
