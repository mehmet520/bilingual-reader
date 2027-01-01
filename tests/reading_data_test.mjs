// reading_data_test.mjs - what the reader keeps in the browser, and start-up with data that is damaged or unusual: each file of a reader page (web/, ?f=<file>)
// has its own notes and choices, what the files shared before is copied once and never lost; a file name with a combined letter is one file; damaged data does
// not stop the page, is kept aside and said; Clear This File's Browser Data… puts edited paragraphs back and forgets the chosen folder; a full storage loses
// nothing at a reset or a start; an arrow key chooses once; bold text with a marked word is split into sentences in every order; a link or a level cannot write
// HTML; a quote holds no line of the second language, and a note is found in every layout. Two tabs: reading_two_tabs_test.mjs.
// Usage: node reading_data_test.mjs <repo>   -> page_test.mjs
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { READER, addNote, check, checkSoon, done, editText, emptyStorage, fillStorage, lesson, openPage, python, saveEdit } from './page_test.mjs'

const t = await openPage({
  name: 'b.md',
  words: true,
  args: ['--level', 'B1'],
  width: 1280,
  height: 900,
  source:
    '# Bericht\n\nHeute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten. Die Arbeit kommt danach.\n\nWir lesen **jeden Tag. Eine schwierige Frage kommt** immer.\n',
  translation: {
    tr: (md) =>
      md
        .replace(/\[tr[^\]]*\] Heute[^\n]*/, 'Bugün zor bir dil öğreniyoruz. Bu her şeyden önce sabır ister.')
        .replace(/\[tr[^\]]*\] Wir spielen[^\n]*/, 'Bahçede birlikte oynuyoruz. İş ondan sonra geliyor.')
  }
})
const HEUTE = 'Heute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.'
const html = readFileSync(t.file, 'utf8')
const ID = html.match(/<meta name="page-id" content="([^"]+)">/)[1]
const server = createServer((q, r) => {
  const file = new URL(q.url, 'http://x').searchParams.get('f') // each is a file of its own, with a lasting id of its own
  r.setHeader('content-type', 'text/html; charset=utf-8')
  r.end(file ? html.replaceAll(ID, ID.slice(0, 8) + file[0].repeat(2)) : html)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const web = (path) => t.go(`http://127.0.0.1:${server.address().port}/web/${path}`)
const clear = async () => {
  await t.run(() => void SET.confirmClearPage())
  await t.when(() => !!document.querySelector('dialog[open] .pc-danger'))
  await t.run(() => document.querySelector('dialog[open] .pc-danger').click())
  await t.when(() => !document.querySelector('dialog[open]'))
  await t.frames()
}
// starts the file again with nothing in the browser
const fresh = async () => {
  await t.run(() => localStorage.clear())
  await t.go(t.file)
  await t.run(() => void SET.set('uiLang', 'en'))
}

// -- a reader page: one address, ?f=<file>
const mine = () => [
  NOTES.notes()
    .map((n) => n.text)
    .join(),
  SET.get('two')
]
const notes = () => NOTES.notes().map((n) => n.text)
await web('index.html?f=a.html')
await t.run(() => void SET.set('uiLang', 'en'))
await addNote(t, 'of a')
await t.run(() => void SET.set('two', false))
await t.frames()
await web('index.html?f=b.html')
const files = { b: await t.run(mine) }
await addNote(t, 'of b')
await clear()
files['b after Clear'] = await t.soon(mine, ['', true])
await web('index.html?f=a.html')
files.a = await t.run(mine)
check('web', 'each file of a reader page has its own notes and choices; Clear in one leaves the other', files, {
  b: ['', true],
  'b after Clear': ['', true],
  a: ['of a', false]
})
// what the files kept together before: every file gets a copy, once; the shared one stays
await t.run(() => {
  const shared = 'reading-page@/web/index.html.notes'
  const own = Object.keys(localStorage).find((k) => k.endsWith('.notes') && k.includes('a.html'))
  const value = localStorage.getItem(own) || localStorage.getItem(shared)
  localStorage.clear()
  localStorage.setItem(shared, value)
})
await web('index.html?f=c.html')
const carried = { c: await t.run(notes) }
await clear()
await web('index.html?f=c.html')
carried['c after Clear'] = await t.run(notes)
await web('index.html?f=d.html')
carried.d = await t.run(notes)
carried['the shared one stays'] = await t.run(() => !!localStorage.getItem('reading-page@/web/index.html.notes'))
check('carry', 'notes the files shared before are copied to each file once and never lost', carried, {
  c: ['of a'],
  'c after Clear': [],
  d: ['of a'],
  'the shared one stays': true
})
// Übung.html as macOS hands it over (u and two dots) and as typed: the same marks
await t.run(() => {
  localStorage.clear()
  localStorage.setItem('f:/web/U%CC%88bung.html:readMarks', JSON.stringify([document.querySelector('main article').id]))
})
await web('U%CC%88bung.html')
const marked = () => TEXTS.filter((a) => RV.isRead(a.id)).length
const combined = await t.run(marked)
await web('%C3%9Cbung.html')
const typed = [await t.run(marked), await t.run(() => Object.keys(localStorage).filter((k) => /[.]read$/.test(k)))]
check('nfc', 'a file name with a combined letter and the same name typed are one file', [combined, typed], [1, [1, ['reading-page@/web/Übung.html.read']]])

// -- damaged data: the page starts, each text is kept aside and said, a read mark set by its button is there in a new document
const KEYS = ['read', 'flags', 'flagh', 'edits', 'wordEdits']
const MEMBER = {
  read: '["gone",7]',
  flags: '["a0-9:0",null]',
  flagh: '{"a0-9:0":null}',
  edits: '{"a0-0:0":{"old":[null],"new":[null]}}',
  wordEdits: '{"removed":[null],"requested":[null]}',
  palettes: '[null]',
  scratch: '{"notes":[null],"cur":1}'
}
const EVERY = [...KEYS, 'palettes', 'scratch']
const DAMAGED = { '{broken': EVERY, '{}': ['read', 'flags', 'palettes', 'scratch'], 7: EVERY, '"x"': EVERY, null: [], 'one member': EVERY }
await fresh()
const broken = {}
const brokenWanted = {}
for (const [what, aside] of Object.entries(DAMAGED)) {
  await t.run(
    (keys, value, member) => {
      localStorage.clear()
      for (const k of keys) localStorage.setItem(k === 'read' ? 'reading-page@' + PAGE + '.read' : FK(k), member?.[k] ?? value)
      localStorage.setItem('palettes', member?.palettes ?? value)
      localStorage.setItem('reading-page@' + PC.pagePath() + '.scratch', member?.scratch ?? value)
    },
    KEYS,
    what,
    what === 'one member' ? MEMBER : null
  )
  await t.anew()
  const started = await t.run((keys) => {
    const all = [...keys.map((k) => (k === 'read' ? 'reading-page@' + PAGE + '.read' : FK(k))), 'palettes', 'reading-page@' + PC.pagePath() + '.scratch']
    WM.request({ k: 'a0-0:0', w: 'Heute', lang: 'de', s: 'Heute.' })
    document.querySelector('main article .rv-mark').click()
    return {
      tools: [TMR, NOTES, SCR].every(Boolean),
      read: RV.isRead(document.querySelector('main article').id),
      corrections: TC.count(),
      'kept aside': all.filter((k) => localStorage.getItem(k + '.unreadable') != null).map((k) => k.split(/[:.]/).pop())
    }
  }, KEYS)
  if (typeof started === 'object') {
    const said = () => [...document.querySelectorAll('.pc-n')].filter((n) => /could not be read; it was kept aside: /.test(n.textContent)).length
    started.notices = await t.soon(said, aside.length ? 1 : 0)
    await t.anew()
    started['in a new document'] = await t.run(() => [
      RV.isRead(document.querySelector('main article').id),
      document.querySelector('main article .rv-read').classList.contains('rv-on'),
      WM.requests()
        .map((r) => r.w)
        .join()
    ])
  }
  broken[what] = started
  brokenWanted[what] = {
    tools: true,
    read: true,
    corrections: 0, // the damaged ones go, and the flag of a paragraph that is gone
    'kept aside': aside,
    notices: aside.length ? 1 : 0,
    'in a new document': [true, true, 'Heute']
  }
}
check('broken', 'damaged data, whole or one member of it: the page starts, each text is kept aside and said once, and new marks are kept', broken, brokenWanted)

// -- Clear This File's Browser Data… with an edited paragraph
await fresh()
const marks = () => paraOf('a0-0:0').querySelectorAll('.wm').length
const marksBefore = await t.run(marks)
const edit = async (key, text) => {
  await t.run(editText, key)
  await t.run(saveEdit, text)
  await t.run(() => void TC.mode(null))
  return t.run(() => TC.count())
}
const cleared = [await edit('a0-0:0', 'Geändert.')]
await clear()
const paragraph = () => [TC.count(), cleanText(paraOf('a0-0:0')), paraOf('a0-0:0').querySelectorAll(':scope>.s').length, sent().any]
cleared.push(await t.soon(paragraph, [0, HEUTE, 2, 0]), marksBefore > 0 && (await t.run(marks)) === marksBefore)
await edit('a0-0:1', 'Neu.')
cleared.push(await t.run(() => Object.keys(JSON.parse(localStorage.getItem(TC.storageKey)).items).join()))
check('clear', 'Clear puts an edited paragraph back with its sentences and marked words, and a later edit is kept alone', cleared, [
  1,
  [0, HEUTE, 2, 0],
  true,
  'a0-0:1@de'
])
// … with a folder chosen (a real folder handle: the browser's own file system for this address): the page forgets the folder, its notes file stays, the notes do
// not come back. A browser without a window to choose a folder (Safari) has none to forget
if (await t.run(() => !!window.showDirectoryPicker)) {
  await web('index.html?f=folder.html')
  await t.run(async () => {
    SET.set('uiLang', 'en')
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('Folder', { create: true })
    await FolderChoice.db.set('ai:' + PageCore.safeDecode(location.href.split('#')[0]).normalize('NFC'), folder)
  })
  const inFolder = async () => {
    const has = async (d) => {
      for await (const h of d.values()) if (h.kind === 'directory' ? await has(h) : (await (await h.getFile()).text()).includes('kept in the folder')) return true
      return false
    }
    return has(await (await navigator.storage.getDirectory()).getDirectoryHandle('Folder'))
  }
  const folderState = () => [AI.folder().state, NOTES.notes().length]
  await web('index.html?f=folder.html')
  await t.when(() => AI.folder().state === 'live')
  await addNote(t, 'kept in the folder')
  await t.soon(inFolder, true)
  const folder = [await t.run(folderState)]
  await clear()
  folder.push(await t.soon(folderState, ['none', 0]))
  await web('index.html?f=folder.html')
  await t.sleep(2500) // the notes of the folder would be back by now
  folder.push(await t.run(folderState), await t.run(inFolder))
  check('folder', 'Clear forgets the chosen folder: the notes in its file stay there and do not come back', folder, [['live', 1], ['none', 0], ['none', 0], true])
}

// -- arrow keys: one choice for one key in the language buttons; the timer's kinds are the timer's own
await fresh()
const focusIn = (group, type) => {
  const g = document.querySelector(group)
  window.COUNT = 0
  g.addEventListener(type, () => COUNT++)
  g.querySelector('[aria-checked="true"]').focus()
}
await t.run(focusIn, '.tl-m', '')
await t.run(() => void TL.on('change', () => COUNT++))
await t.key('ArrowRight')
const arrows = [await t.soon(() => [COUNT, document.querySelector('.tl-m [aria-checked="true"]').dataset.l], [1, 'tr'])]
await t.run(() => void TMR.open())
await t.when(() => !!document.querySelector('.ptm-modes [aria-checked="true"]'))
await t.run(focusIn, '.ptm-modes', 'keydown')
await t.key('ArrowRight')
arrows.push(await t.soon(() => [COUNT, document.querySelector('.ptm-modes [aria-checked="true"]').dataset.mode], [1, 'up']))
await t.run(() => void TMR.close())
check('arrows', 'an arrow key chooses once in the page’s groups and once in the modules’ own (events, the choice)', arrows, [
  [1, 'tr'],
  [1, 'up']
])

// -- text
const bold = {}
for (const first of ['s', 'p']) {
  await t.run((c) => {
    localStorage.clear()
    SET.set('coloring', c)
  }, first)
  await t.go(t.file)
  await t.run(() => void SET.set('coloring', 's'))
  const split = () => {
    const p = document.querySelector('main .v[data-v="de"] [data-p="2"]')
    return [[...p.querySelectorAll(':scope>.s')].map((s) => s.textContent.trim()), p.querySelectorAll('strong').length, p.querySelectorAll('.wm').length]
  }
  bold[first === 's' ? 'split at once' : 'split later'] = await t.soon(split, (v) => v[0].length === 2)
}
const twoSentences = [['Wir lesen jeden Tag.', 'Eine schwierige Frage kommt immer.'], 2, 1]
check('bold', 'bold text over a sentence end with a marked word is two sentences, whether the words are marked before or after the split', bold, {
  'split at once': twoSentences,
  'split later': twoSentences
})
const HREF = `import sys; sys.path.insert(0, sys.argv[1]); import reader_page as r
print([r._href(u) for u in ("java\\nscript:alert(1)", "\\x01javascript:alert(1)", "java&#10;script:alert(1)", "https://a.b/c?d=e", "#x")])`
const links = python('-c', HREF, READER).stdout.trim()
const images = await t.run(() => {
  const info = JSON.parse(byId('buildinfo').textContent)
  info.level = { level: '<img src=x onerror=1>', mode: 'x' }
  byId('buildinfo').textContent = JSON.stringify(info)
  const e = document.createElement('div')
  e.innerHTML = howHtml()
  return e.querySelectorAll('img').length
})
check(
  'html',
  'a link cannot run a script and the level line cannot write HTML (the addresses, images in the help)',
  [links, images],
  ["[None, None, None, 'https://a.b/c?d=e', '#x']", 0]
)

// quotes in Under Each Sentence, and the notes in the other layouts
await fresh()
await t.run(() => {
  TL.set({ main: 'de' })
  TL.set({ second: 'tr' })
  SET.set('layout', 'sentence')
})
await t.when(() => !!document.querySelector('main [data-tl=main] [data-p="0"] .tl-sub'))
const noteOn = async (name, from, to) => {
  await t.run(
    (from, to) => {
      const p = document.querySelector('main [data-tl=main] [data-p="0"]')
      const pick = (x) => (x === 'translation' ? p.querySelector('.tl-sub') : p.querySelectorAll(':scope>.s:not(.tl-sub)')[x])
      const r = document.createRange()
      r.setStart(pick(from), 0)
      r.setEnd(pick(to), pick(to).childNodes.length)
      getSelection().removeAllRanges()
      getSelection().addRange(r)
      NOTES.barExtras()[0].run({ text: String(r), el: pick(from), range: r })
    },
    from,
    to
  )
  await t.when(() => !!document.querySelector('dialog.pnt-dlg[open] textarea'))
  await t.run((name) => {
    const box = document.querySelector('dialog.pnt-dlg textarea')
    box.value = name
    box.dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('.pnt-done').click()
  }, name)
  await t.when((name) => !document.querySelector('dialog.pnt-dlg[open]') && NOTES.notes().some((n) => n.text === name), name)
  return t.run((name) => NOTES.notes().find((n) => n.text === name).quote, name)
}
const quotes = { 'two sentences': await noteOn('two', 0, 1), 'a translation': await noteOn('line', 'translation', 'translation') }
quotes['Ask AI'] = await t.run(() => {
  const p = document.querySelector('main [data-tl=main] [data-p="0"]')
  const r = document.createRange()
  r.selectNodeContents(p)
  return AI.record({ el: p, range: r, text: String(r) }, 'q', '')
    .split('\n')
    .filter((l) => l.startsWith('>'))
    .join()
})
check('quote', 'a quote taken in Under Each Sentence holds no line of the other language', quotes, {
  'two sentences': HEUTE,
  'a translation': 'Bugün zor bir dil öğreniyoruz.',
  'Ask AI': '> ' + HEUTE
})
const lost = {}
for (const layout of ['side', 'paragraph', 'sentence']) {
  await t.run((layout) => void SET.set('layout', layout), layout)
  await t.when((layout) => TL.get().shown === layout, layout)
  await t.sleep(600) // a note that is not found is looked for again before it counts as lost
  lost[layout] = await t.run(() => NOTES.notes().filter((n) => n.lost).length)
}
check('quoteFound', 'both notes are found in every layout (the lost ones)', lost, { side: 0, paragraph: 0, sentence: 0 })

// -- a full storage, with a file of three texts
const LESSON = lesson()
const [T1, T2] = ['a0-0', 'a0-1']
await t.run(() => localStorage.clear())
await t.anew(LESSON)
await t.run(() => void SET.set('uiLang', 'en'))
await t.run(fillStorage)
await t.run(editText, T1 + ':0')
await t.run(saveEdit, 'Noch nicht gesichert.')
await t.run(
  (text, key) => {
    document.querySelector(`#${text} .rv-mark`).click()
    TC.flag(paraOf(key))
    PAL.rename(PAL.duplicate(), 'Noch offen')
    SET.open('general')
    document.querySelector('.spm-reset').click()
  },
  T1,
  T1 + ':1'
)
await t.when(() => !!document.querySelector('dialog[open] .pc-danger'))
await t.run(() => document.querySelector('dialog[open] .pc-danger').click())
await t.when(() => !document.querySelector('dialog[open]'))
await t.frames()
const made = (text, edited, flagged) => ({
  edit: cleanText(paraOf(edited)).trim().startsWith('Noch nicht gesichert.'),
  read: RV.isRead(text),
  flag: TC.items().some((x) => x.kind === 'flag' && x.key === flagged),
  palette: PAL.list().some((p) => p.name === 'Noch offen')
})
const MADE = [T1, T1 + ':0', T1 + ':1']
const reset = [await t.run(made, ...MADE)]
await t.run(emptyStorage)
await t.run((text) => {
  SET.close()
  RV.markRead(text, true)
  TC.take({}) // writes the corrections
  PAL.remove(PAL.duplicate()) // writes the palettes
}, T2)
await t.anew(LESSON)
reset.push(await t.run(made, ...MADE))
const all = { edit: true, read: true, flag: true, palette: true }
check('reset', 'Reset All Settings… with a full storage: what could not be kept yet stays on the page, and is kept once there is room', reset, [all, all])
// the print range of an earlier version, and its colours: they stay where they are until their new place holds them
const withFull = async (key, value) => {
  await t.run(
    (key, value) => {
      localStorage.clear()
      localStorage.setItem(key === 'pdfwhat' ? FK(key) : key, value)
    },
    key,
    value
  )
  await t.run(fillStorage)
  await t.anew(LESSON)
}
const ranges = () => [store.get(FK('pdfwhat')), store.get(PRN.rangeKey)]
await withFull('pdfwhat', 'this')
const range = [await t.run(ranges)]
await t.run(emptyStorage)
await t.anew(LESSON)
range.push(await t.run(ranges), await t.run(() => PRN.rangeValue()))
check(
  'range',
  'the print range of an earlier version is carried over only when its new place holds it',
  range,
  (v) => v[0][0] === 'this' && !v[0][1] && !v[1][0] && v[1][1] === 'this' && v[2] === 'this'
)
await withFull('myColors', JSON.stringify({ light: ['#123456'] }))
const notKept = () => [...document.querySelectorAll('.pc-n')].filter((n) => /Not kept/.test(n.textContent)).length
const colors = [await t.run(() => !!localStorage.getItem('myColors')), await t.run(notKept)]
await t.run(emptyStorage)
await t.anew(LESSON)
colors.push(
  await t.run(() => [
    !!localStorage.getItem('myColors'),
    JSON.parse(localStorage.getItem('palettes'))
      .map((p) => p.light[0])
      .join()
  ])
)
check('oldColors', 'colours of an earlier version become a palette once there is room, without a notice, and stay there', colors, [true, 0, [true, '#123456']])
server.close()
done()
