// saved-files.js - the windows of the folder document module (klasordeki-belge-modulu): Saving and Backup… (where the files are kept, what is not in them
// yet, a backup and its way back), Compare… (places whose text was changed here and elsewhere) and the question before a backup is restored.
//   SavedFiles.create({documents, backup, folder, lang}) -> {open(), label(), title()}: the tool puts one line into its ⋯ menu
//   SavedFiles.compare(document)                          -> the window of Compare… alone (the notice's button)
// The windows are the page core's dialogs: their name, Esc, a click beside them, the focus back. API: README.md. One global: SavedFiles
var SavedFiles = (function () {
  'use strict';
  const PC = window.PageCore;
  const FC = window.FolderChoice;
  const esc = PC.esc;
  const ALL = []; // the documents of every window made, for a notice's Compare…
  const text = (s, v, l) => PC.T(window.FolderDocument.TEXT, s, v, l);
  const call = (x, ...a) => (typeof x === 'function' ? x(...a) : x);
  const button = (id, label, cls) =>
    '<button type="button" data-do="' +
    id +
    '" class="pc-hit' +
    (cls ? ' ' + cls : '') +
    '">' +
    esc(label) +
    '</button>';
  const date = (t, l) => new Date(t).toLocaleString(l, { dateStyle: 'medium', timeStyle: 'short' });
  const named = (p, n, l) => (p.named ? p.named(n, l) : call(p.title, l) + ' (' + n + ')');
  const shown = (p, x) =>
    x === undefined ? '' : p.show ? p.show(x) : typeof x === 'string' ? x : JSON.stringify(x, null, 1);

  // a window that is drawn again in place: when something in it changed, and in the new language when the display language changes
  function live(o, draw) {
    let d = null;
    const redraw = () => {
      if (!d) return;
      const a = d.contains(document.activeElement) && document.activeElement;
      const at = (e) => [e.id, e.dataset.do, e.name, e.value, e.dataset.i].join('|');
      const was = a && at(a);
      const body = d.querySelector('.pc-dlgbody');
      const top = body.scrollTop;
      d.querySelector('h2').textContent = o.title();
      body.innerHTML = draw();
      d.querySelectorAll('.pc-dlgb button').forEach((b, i) => (b.textContent = o.buttons()[i][1]));
      body.scrollTop = top;
      if (!a || a.isConnected) return; // the heading and the buttons below are not drawn again
      const same = [...body.querySelectorAll('button,input,[tabindex]')].find((e) => at(e) === was);
      (same || body.querySelector('button') || d.querySelector('.pc-dlgb button')).focus({ preventScroll: true });
    };
    const off = PC.onLang(redraw);
    d = PC.dialog({
      title: o.title(),
      kind: o.kind || 'view',
      className: 'fd ' + (o.className || ''),
      html: draw(),
      buttons: o.buttons(),
      main: o.main,
      focus: o.focus,
      onClose: (v) => {
        const was = d;
        d = null;
        if (off) off();
        if (o.onClose) o.onClose(v, was);
      },
    });
    d.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-do]');
      if (b && o.run) o.run(b.dataset.do, b);
    });
    return { el: d, redraw: redraw, close: () => d && d.close('done') };
  }

  // ---- Compare…
  function compare(docs) {
    docs = docs ? [].concat(docs) : ALL;
    const lang = () => docs[0].lang();
    const T = (s, v) => text(s, v, lang());
    const list = () => docs.flatMap((d) => d.conflicts().map((c) => Object.assign(c, { doc: d })));
    if (!list().length) return PC.notify(T('Nothing is left to compare.'), { lang: lang() });
    let rows = list();
    // both texts of a place as they are shown: another tab, the file or the reader may change them while the window is open
    const sign = (c) => JSON.stringify([c.doc.key, c.part.id, c.unit, shown(c.part, c.mine), shown(c.part, c.theirs)]);
    const where = (c) => JSON.stringify([c.doc.key, c.part.id, c.unit]);
    const CHANGED = 'This text changed while the window was open. Here it is as it is now.';
    const since = new Set(); // the places whose text changed while the window was open
    function look() {
      const now = list();
      if (now.map(sign).join() === rows.map(sign).join()) return;
      const was = new Set(rows.map(sign));
      const known = new Set(rows.map(where));
      const changed = now.filter((c) => !was.has(sign(c)) && known.has(where(c)));
      changed.forEach((c) => since.add(where(c)));
      rows = now;
      // the line stands in what is drawn again: a screen reader is told here
      if (changed.length) PC.say(T(CHANGED) + ' ' + changed.map((c) => c.label).join(', '), { lang: lang() });
      if (rows.length) w.redraw();
      else w.close();
    }
    // where this page's text stands, and where the other one came from: each under its own text
    const here = (c) =>
      c.mine === undefined
        ? ''
        : c.doc.folder.state() === 'none'
          ? T('In this browser only')
          : c.written
            ? T('In “{file}”', { file: c.doc.fileName() })
            : T('Not in “{file}” yet; it stays in this browser.', { file: c.doc.fileName() });
    // the same said of all of them, above the list
    const top = () => {
      const mine = rows.filter((c) => c.mine !== undefined);
      if (mine.length && mine.every((c) => c.doc.folder.state() === 'none'))
        return T(
          'The text on this page is in this browser only. Choose for each place which one stays; what you do not decide stays in this list.'
        );
      if (mine.every((c) => c.doc.folder.state() !== 'none' && c.written))
        return T(
          'The text on this page is in the file. Choose for each place which one stays; what you do not decide stays in this list.'
        );
      return T(
        'Under each text it says where it is. Choose for each place which one stays; what you do not decide stays in this list.'
      );
    };
    const there = (c) =>
      c.filed
        ? T('In “{file}”, under the text of this page', { file: c.doc.fileName() })
        : c.copy
          ? T('Saved {date} in “{file}”', { date: date(c.at, lang()), file: c.copy })
          : c.backup
            ? T('From the backup of {date}. It stays in this list until you choose.', { date: date(c.backup, lang()) })
            : c.at
              ? T('It was on this page until {date} and stays in this list until you choose.', {
                  date: date(c.at, lang()),
                })
              : '';
    // a text and its button are named with the place they belong to: "Keep This, 5.1 Why …"; a list of places has many of each
    const side = (head, value, from, i, which, label, tip) => {
      const id = (k) => 'fd-' + k + '-' + which + i;
      return (
        '<div class="fd-side"><h4 id="' +
        id('h') +
        '">' +
        esc(head) +
        '</h4><div class="fd-text" tabindex="0" role="group" id="' +
        id('t') +
        '" aria-labelledby="' +
        id('h') +
        ' fd-q-' +
        i +
        '" aria-describedby="' +
        id('s') +
        '">' +
        (value === '' ? '<i>' + esc(T('(empty)')) + '</i>' : esc(value)) +
        '</div><p class="pc-hint" id="' +
        id('s') +
        '">' +
        esc(from) +
        '</p><button type="button" class="pc-hit" id="' +
        id('b') +
        '" data-do="' +
        which +
        '" data-i="' +
        i +
        '" aria-labelledby="' +
        id('b') +
        ' fd-q-' +
        i +
        '" aria-describedby="' +
        id('s') +
        '" title="' +
        esc(tip) +
        '">' +
        esc(label) +
        '</button></div>'
      );
    };
    const w = live(
      {
        title: () => T('Changed here and elsewhere'),
        onClose: () => clearInterval(timer),
        className: 'fd-wide',
        focus: 'h2', // read from its beginning
        buttons: () => [['close', T('Close')]],
        run: (what, b) => {
          const c = rows[+b.dataset.i];
          if (!c) return;
          // a text that is another one than the window shows was neither chosen nor given up: shown first
          if (!list().some((x) => sign(x) === sign(c))) return look();
          const undo = c.doc.settle(c.entry, what);
          if (what === 'theirs')
            PC.notify(T('The other text is on this page now: {what}', { what: c.label }), { lang: lang(), undo: undo });
          rows = list();
          if (rows.length) return w.redraw();
          w.close();
          if (what === 'mine') PC.notify(T('Everything is compared.'), { lang: lang() });
        },
      },
      () =>
        '<p>' +
        esc(top()) +
        '</p>' +
        rows
          .map(
            (c, i) =>
              '<section class="fd-c" role="group" aria-labelledby="fd-q-' +
              i +
              '"><h3 id="fd-q-' +
              i +
              '">' +
              esc(c.label) +
              '</h3>' +
              (since.has(where(c)) ? '<p class="pc-hint">' + esc(T(CHANGED)) + '</p>' : '') +
              '<div class="fd-pair">' +
              side(
                T('On this page'),
                shown(c.part, c.mine),
                here(c),
                i,
                'mine',
                T('Keep This'),
                T('Keeps the text of this page')
              ) +
              side(
                T('The other text'),
                shown(c.part, c.theirs),
                there(c),
                i,
                'theirs',
                T('Use the Other'),
                T('Puts the other text on this page')
              ) +
              '</div></section>'
          )
          .join('')
    );
    const timer = setInterval(look, 500);
    return w;
  }

  // ---- Saving and Backup…
  function create(cfg) {
    const docs = cfg.documents || [];
    const backup = cfg.backup;
    const place = cfg.folder || (docs[0] && docs[0].folder);
    const lang = () => (docs[0] || backup).lang();
    const T = (s, v) => text(s, v, lang());
    docs.forEach((d) => ALL.includes(d) || ALL.push(d));
    let w = null;
    let timer = 0;
    const redraw = () => {
      clearTimeout(timer);
      timer = setTimeout(() => w && w.redraw(), 60);
    };
    docs.forEach((d) => d.on('state', redraw).on('news', redraw).on('conflict', redraw));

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
            T('Saves by itself in “{f}”.', { f: f }) +
            (at ? ' ' + T('Last saved: {date}', { date: date(at, lang()) }) : '')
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
    function draw() {
      const s = state();
      const byHand = s === 'downloads' || !can();
      const n = docs.reduce((k, d) => k + d.conflicts().length, 0);
      const first = s === 'paused' ? 'resume' : byHand ? 'down' : s === 'none' || s === 'missing' ? 'choose' : 'save'; // the one filled button
      const b = (id, label) => button(id, label, id === first ? 'fd-primary' : '');
      const last = backup && backup.last();
      return (
        '<section><h3>' +
        esc(T('Folder')) +
        '</h3><p>' +
        esc(status()) +
        '</p>' +
        files() +
        '<div class="fd-b pc-hits">' +
        (s === 'paused' ? b('resume', T('Resume Saving…')) : '') +
        (s === 'live' || s === 'failed' ? b('save', T('Save Now')) : '') +
        (byHand ? b('down', T('Save to Downloads')) : '') +
        (can() ? b('choose', T('Choose Folder…')) : '') +
        '</div></section>' +
        (n
          ? '<section><h3>' +
            esc(T('Changed here and elsewhere')) +
            '</h3><p>' +
            esc(n === 1 ? T('The texts differ in 1 place.') : T('The texts differ in {n} places.', { n: n })) +
            '</p><div class="fd-b pc-hits">' +
            button('compare', T('Compare…')) +
            '</div></section>'
          : '') +
        (backup
          ? '<section><h3>' +
            esc(T('Backup')) +
            '</h3><p>' +
            esc(T('One file with everything you made on this page, also what stays in this browser only.')) +
            '</p><p>' +
            esc(last ? T('Last backup: {date}', { date: date(last.at, lang()) }) : T('No backup yet.')) +
            '</p><div class="fd-b pc-hits">' +
            button('backup', T('Back Up This Page…')) +
            button('restore', T('Restore from Backup…')) +
            '</div></section>'
          : '')
      );
    }
    // the line under "Folder" is drawn again and is no live region: what a button of the window has done is said; saving that stops by itself has a notice of the document
    const sayState = (ok) => ok && PC.say(status(), { lang: lang() });
    const run = {
      resume: () => Promise.resolve(place.resume()).then(sayState),
      choose: () => Promise.resolve(place.choose()).then(sayState),
      save: () =>
        Promise.all(docs.map((d) => d.sync())).then(() => {
          if (state() === 'live' && docs.every((d) => !d.waiting()))
            PC.notify(T('Saved in “{f}”.', { f: place.name() }), { lang: lang() });
          else sayState(true);
        }),
      down: () =>
        Promise.all(docs.map((d) => d.download())).then(() =>
          PC.notify(
            docs.length === 1
              ? T('1 file saved in Downloads.')
              : T('{n} files saved in Downloads.', { n: docs.length }),
            {
              lang: lang(),
            }
          )
        ),
      compare: () => compare(docs),
      backup: () => back(),
      restore: () => pick(),
    };
    function open() {
      if (w) return w;
      w = live(
        {
          title: () => api.label().replace(/\s*…$/, ''),
          buttons: () => [['close', T('Close')]],
          run: (what) => run[what] && run[what](),
          onClose: () => (w = null),
        },
        draw
      );
      return w;
    }
    async function back() {
      try {
        const r = await backup.save();
        if (r)
          PC.notify(
            r.where === 'folder'
              ? T('Backup saved in {folder}: {name}', { folder: r.folder, name: r.name })
              : T('Backup saved in Downloads: {name}', { name: r.name }),
            { lang: lang() }
          );
        redraw();
        return r;
      } catch (e) {
        PC.notify(T('The backup could not be saved: {why}', { why: (e && e.message) || String(e) }), {
          stay: true,
          lang: lang(),
        });
        return null;
      }
    }
    // the file the reader picks: a backup, or a file of this page's documents
    function pick() {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = '.json,.md,.txt,application/json,text/markdown,text/plain';
      i.hidden = true;
      i.addEventListener('change', async () => {
        const f = i.files[0];
        i.remove();
        if (!f) return;
        let t;
        try {
          t = await f.text();
        } catch (e) {
          const why = (e && e.message) || String(e);
          PC.notify(
            T('{name} could not be read ({why}). Nothing on this page was changed.', { name: f.name, why: why }),
            {
              stay: true,
              lang: lang(),
              action: { label: T('Choose File…'), run: pick },
            }
          );
          return;
        }
        question(backup.read(t), f.name);
      });
      i.addEventListener('cancel', () => i.remove());
      document.body.appendChild(i);
      i.click();
    }
    const leftOut = (x) => T('{what}: {n}', x);
    function question(f, name) {
      const no = (s, v) => PC.notify(T(s, v), { stay: true, lang: lang() });
      if (f.none) return no('{name} is neither a backup nor a file of this page.', { name: name });
      if (f.newer)
        return no('{name} was written by a newer version of this page. Open the newer page to restore it.', {
          name: name,
        });
      if (f.other) return no('{name} belongs to another page: “{title}”.', { name: name, title: f.page.title });
      const sum = (k) => f.parts.reduce((n, x) => n + x[k], 0);
      const pick = { how: 'add', settings: false };
      const row = (type, value, head, small, on) =>
        '<label class="fd-o"><input type="' +
        type +
        '" name="fd-' +
        type +
        '" value="' +
        value +
        '"' +
        (on ? ' checked' : '') +
        '><span><b>' +
        esc(head) +
        '</b><span class="pc-hint">' +
        esc(small) +
        '</span></span></label>';
      const draw = () => {
        const list = f.parts
          .filter((x) => x.n)
          .map(
            (x) =>
              '<li>' +
              esc(named(x.part, x.n, lang())) +
              (x.n && !x.add && !x.differ ? ' <span class="fd-n">(' + esc(T('the same as here')) + ')</span>' : '') +
              '</li>'
          );
        return (
          '<p>' +
          esc(
            f.page.saved
              ? T('“{file}”, saved {date}, has:', { file: name, date: date(f.page.saved, lang()) })
              : T('“{file}” has:', { file: name })
          ) +
          '</p><ul class="pc-list">' +
          list.join('') +
          (f.others.length
            ? '<li>' +
              esc(
                f.others.length === 1
                  ? T('1 other text for Compare…')
                  : T('{n} other texts for Compare…', { n: f.others.length })
              ) +
              '</li>'
            : '') +
          (list.length || f.left.length || f.others.length
            ? ''
            : '<li>' + esc(T('Nothing: the page was empty.')) + '</li>') +
          f.left
            .map(
              (x) =>
                '<li>' +
                esc(leftOut(x)) +
                ' <span class="fd-n">(' +
                esc(T('no place on this page, left out')) +
                ')</span></li>'
            )
            .join('') +
          '</ul>' +
          '<div role="radiogroup" aria-label="' +
          esc(T('How to restore')) +
          '">' +
          row(
            'radio',
            'add',
            T('Add what is missing here'),
            T('Added: {add}. Nothing on this page is changed or removed.', { add: sum('add') }) +
              (sum('differ')
                ? ' ' +
                  T('Texts that differ: {differ}. Compare… will then show the ones of the backup too.', {
                    differ: sum('differ'),
                  })
                : ''),
            pick.how === 'add'
          ) +
          row(
            'radio',
            'replace',
            T('Bring this page back to the backup'),
            T('Added: {add}. Changed: {differ}. Removed, because the backup does not have it: {gone}.', {
              add: sum('add'),
              differ: sum('differ'),
              gone: sum('gone'),
            }) +
              (f.missing.length
                ? ' ' +
                  T('The backup does not say what was there, so it stays: {list}.', {
                    list: f.missing.map(leftOut).join(', '),
                  })
                : ''),
            pick.how === 'replace'
          ) +
          '</div>' +
          // a choice of its own, not a third way
          (f.settings
            ? '<div class="fd-also">' +
              row(
                'checkbox',
                'settings',
                T('Settings and themes too'),
                T('They apply to the other pages in this browser as well.'),
                pick.settings
              ) +
              '</div>'
            : '')
        );
      };
      const q = live(
        {
          title: () => T('Restore from Backup'),
          kind: 'choice',
          buttons: () => [
            ['cancel', T('Cancel')],
            ['restore', T('Restore')],
          ],
          main: 'restore', // with Undo in its notice
          onClose: (v) => {
            if (v !== 'restore') return;
            const r = backup.restore(f, pick.how, { settings: pick.settings });
            const s =
              pick.how === 'replace'
                ? f.page.saved
                  ? T('This page is as in the backup of {date}.', { date: date(f.page.saved, lang()) })
                  : T('This page is as in “{file}”.', { file: name })
                : T('Restored from the backup: {n}.', { n: r.added + r.changed });
            PC.notify(
              s +
                (r.differ === 1
                  ? ' ' + T('1 place differs: Compare… shows both texts.')
                  : r.differ
                    ? ' ' + T('{n} places differ: Compare… shows both texts.', { n: r.differ })
                    : '') +
                (pick.how === 'replace' && f.missing.length
                  ? ' ' +
                    T('The backup does not say what was there, so it stays: {list}.', {
                      list: f.missing.map(leftOut).join(', '),
                    })
                  : '') +
                (r.left.length
                  ? ' ' +
                    T('Left out, because this page has no place for it: {list}.', {
                      list: r.left.map(leftOut).join(', '),
                    })
                  : ''),
              {
                stay: true,
                lang: lang(),
                undo: () => r.undo(),
                action: undefined,
              }
            );
            redraw();
          },
        },
        draw
      );
      q.el.addEventListener('change', (e) => {
        if (e.target.type === 'radio') pick.how = e.target.value;
        else pick.settings = e.target.checked;
      });
      return q;
    }

    const api = {
      open: open,
      label: () => T('Saving and Backup…'),
      title: () => T('Where this page keeps your files, a backup of everything and the way back'),
      backUp: back, // for the settings module's Clear This File's Browser Data…
      restore: question,
      compare: () => compare(docs),
      isOpen: () => !!w,
    };
    return api;
  }

  return { create: create, compare: compare };
})();
