// reading_two_tabs_test.mjs - one file open in two tabs, and a full storage: read marks, flags, edits and palettes of both stay and the other tab shows them at
// once, also when one did not hear of the other's change (asleep); an edit of the same paragraph is offered back; a full storage is said and the change stays on
// the page; Clear… in one tab empties the other too. Usage: node reading_two_tabs_test.mjs <repo>   -> page_test.mjs
import { TWO_TABS, check, done, editText, emptyStorage, fillStorage, openPage, openTab, saveEdit } from './page_test.mjs'

const source =
  '# Bericht\n\n## Eins\n\nDer erste Absatz steht hier. Er hat zwei Sätze.\n\nDer zweite Absatz folgt. Auch er ist kurz.\n\n## Zwei\n\nDer dritte Absatz steht im zweiten Text. Er endet hier.\n'
const A = await openPage({ source, name: 'c.md', width: 1280, height: 900, switches: TWO_TABS })
await A.run(() => void SET.set('uiLang', 'en'))
const B = await openTab(A, A.file)
const front = () => A.cdp('Page.bringToFront')
const [T1, T2] = await A.run(() => [...document.querySelectorAll('main article:not(.empty)')].map((a) => a.id))
const P = [T1 + ':0', T1 + ':1', T2 + ':0']
const ORIGINAL = [
  'Der erste Absatz steht hier. Er hat zwei Sätze.',
  'Der zweite Absatz folgt. Auch er ist kurz.',
  'Der dritte Absatz steht im zweiten Text. Er endet hier.'
]

// B does not hear of A's changes (asleep), or hears again
const deaf = (on) =>
  B.run((on) => {
    if (window.DEAF === undefined) addEventListener('storage', (e) => DEAF && e.stopImmediatePropagation(), true)
    window.DEAF = on
  }, on)
// Each tab has its own view of the storage and learns of the other one's write a little later: a few ms here, seconds on a slow machine after megabytes were
// written. level(key, …): both see the same now. Without it a deaf tab writes over what it cannot have seen (two that write in the same moment: the tests of
// sayfa-cekirdegi and kelime-karti-modulu)
const level = async (...keys) => {
  const seen = (key) => {
    const v = localStorage.getItem(/^(palettes|~full0)$/.test(key) ? key : key === 'read' ? 'reading-page@' + PAGE + '.read' : FK(key))
    return v === null ? 'none' : v.length + ':' + v.slice(-20000)
  }
  for (const key of keys) {
    const end = Date.now() + 60000
    let a, b
    do [a, b] = [await A.run(seen, key), await B.run(seen, key)]
    while (a !== b && Date.now() < end)
    if (a !== b) console.error('level: the tabs still differ after 60 s: ' + key)
  }
}
const kept = (key) => JSON.parse(localStorage.getItem(key === 'read' ? 'reading-page@' + PAGE + '.read' : FK(key)))
const shown = (key) => cleanText(srcEl(key)).trim()
const allShown = (keys) => keys.map((k) => cleanText(srcEl(k)).trim())
const begins = (text) => (v) => String(v).startsWith(text)
const notices = (pattern) =>
  [...document.querySelectorAll('.pc-n')]
    .filter((n) => new RegExp(pattern).test(n.textContent))
    .map((n) => [n.querySelector('.pc-nt').textContent, n.querySelector('.pc-na')?.textContent || '', n.classList.contains('stay')])
const pressIn = (pattern) =>
  [...document.querySelectorAll('.pc-n')]
    .find((n) => new RegExp(pattern).test(n.textContent))
    .querySelector('.pc-na')
    .click()
const closeNotices = () => document.querySelectorAll('.pc-nx').forEach((b) => b.click())
const confirmDanger = async () => {
  await A.when(() => !!document.querySelector('dialog[open] .pc-danger'))
  await A.run(() => document.querySelector('dialog[open] .pc-danger').click())
}

// -- read marks
const press = (text) => document.querySelector(`#${text} .rv-mark`).click()
const readTexts = () => [...document.querySelectorAll('.rv-read.rv-on')].map((r) => r.closest('article').id)
await A.run(press, T1)
const marks = { 'B shows A’s mark': await B.soon(readTexts, [T1]) }
await deaf(true)
await A.run(press, T1)
await A.run(press, T1)
await level('read')
await B.run(press, T2)
marks['both, in A'] = await A.soon(readTexts, [T1, T2])
marks['both kept'] = await A.run(kept, 'read')
await A.run(press, T2)
await level('read')
await B.run(press, T1)
await A.soon(readTexts, [])
await deaf(false)
marks['both taken off'] = [await A.run(readTexts), await B.run(readTexts), await A.run(kept, 'read')]
check('tabMarks', 'read marks set and taken off in two tabs are all kept and shown in both', marks, {
  'B shows A’s mark': [T1],
  'both, in A': [T1, T2],
  'both kept': [T1, T2],
  'both taken off': [[], [], null] // no mark left: no record
})

// -- flags
const flip = (key) => void flipFlag(key)
const flagged = () => [document.querySelectorAll('main .v[data-v="de"] .flagged').length, String(flags.size)]
await deaf(true)
await A.run(flip, P[0])
await level('flags', 'flagh')
await B.run(flip, P[2])
const flags_ = { 'in A': await A.soon(flagged, [2, '2']) }
await level('flagh')
flags_['in B'] = await B.run(flagged)
flags_['the texts kept with them'] = Object.keys((await A.run(kept, 'flagh')) || {}).sort()
await A.run(flip, P[0])
await A.run(flip, P[1])
await level('flags', 'flagh')
await B.run(flip, P[2])
await A.soon(flagged, [1, '1'])
await level('flags', 'flagh')
await deaf(false)
await A.anew()
flags_['one left, in a new document'] = await A.run(() => [...flags])
check('tabFlags', 'flags of two tabs are all kept and shown in both', flags_, {
  'in A': [2, '2'],
  'in B': [2, '2'],
  'the texts kept with them': [P[0], P[2]],
  'one left, in a new document': [P[1]]
})

// -- edits: each tab another paragraph; a flag on an edited paragraph is still there in a new document
const edit = async (tab, key, text) => {
  await tab.run(editText, key)
  await tab.run(saveEdit, text)
}
await edit(A, P[0], 'Von A.')
const edits = { 'A’s edit in B': await B.soon(shown, begins('Von A.'), P[0]) }
await deaf(true)
await edit(A, P[2], 'Auch von A.')
await level('edits')
await edit(B, P[1], 'Von B.')
await A.soon(shown, begins('Von B.'), P[1])
await B.soon(shown, begins('Auch von A.'), P[2])
edits['in A'] = await A.run(allShown, P)
edits['in B'] = await B.run(allShown, P)
await deaf(false)
await A.anew()
edits['in a new document'] = await A.run(allShown, P)
await A.run(flip, P[0])
await A.anew()
edits['a flag on an edited paragraph'] = await A.run((key) => flags.has(key), P[0])
const THREE = ['Von A. Er hat zwei Sätze.', 'Von B. Auch er ist kurz.', 'Auch von A. Er endet hier.']
check('tabEdits', 'edits of different paragraphs in two tabs are all kept and shown in both', edits, {
  'A’s edit in B': THREE[0],
  'in A': THREE,
  'in B': THREE,
  'in a new document': THREE,
  'a flag on an edited paragraph': true
})

// -- the same paragraph in both: the version saved last stays, a notice offers the other one, its Undo comes back
await A.run(editText, P[0])
await B.run(editText, P[0])
await A.run(saveEdit, 'Fassung A.')
await level('edits')
const same = { 'B’s window stays open': await B.run(() => byId('edbox').open) }
await B.run(saveEdit, 'Fassung B.')
same['saved last'] = await A.soon(shown, begins('Fassung B.'), P[0])
same.notice = (await B.soon(notices, (v) => v.length > 0, 'another tab'))[0]
await level('edits')
await B.run(pressIn, 'another tab')
same['Use the Other Version'] = [await A.soon(shown, begins('Fassung A.'), P[0]), await B.soon(shown, begins('Fassung A.'), P[0])]
await B.when((p) => [...document.querySelectorAll('.pc-n')].some((n) => new RegExp(p).test(n.textContent)), 'other version is shown')
await B.run(pressIn, 'other version is shown')
same.Undo = await A.soon(shown, begins('Fassung B.'), P[0])
await front()
await A.run(editText, P[0])
await edit(B, P[1], 'Später B.')
await level('edits')
await A.sleep(200) // the other tab's edit would be shown by now
same['while the editor is open'] = await A.run(shown, P[1])
await A.run(() => byId('edcancel').click())
same['after it'] = await A.soon(shown, begins('Später B.'), P[1])
const VERSION = (x) => `Fassung ${x}. Er hat zwei Sätze.`
check('tabSame', 'the same paragraph edited in both: the last one stays, the other is offered and can be taken back; an open editor is not disturbed', same, {
  'B’s window stays open': true,
  'saved last': VERSION('B'),
  notice: ['This paragraph was also changed in another tab: “Fassung A.” The version saved last is shown.', 'Use the Other Version', true],
  'Use the Other Version': [VERSION('A'), VERSION('A')],
  Undo: VERSION('B'),
  'while the editor is open': 'Von B. Auch er ist kurz.',
  'after it': 'Später B. Auch er ist kurz.'
})
await A.run(() => {
  window.STAY = true
  byId('edclear').click()
})
await confirmDanger()
await A.soon(shown, ORIGINAL[0], P[0])
await B.soon(shown, ORIGINAL[0], P[0])
const discarded = [await A.run(allShown, P), await B.run(allShown, P), await A.run(kept, 'edits'), await A.run(() => STAY)]
check('tabDiscard', 'Discard All Changes puts the text back in both tabs, without a reload', discarded, [ORIGINAL, ORIGINAL, null, true])

// -- a full storage: the edit stays on the page, a notice stays with Save Copy with Changes…; with room again everything is kept
await A.run(closeNotices)
await A.run(fillStorage)
await edit(A, P[0], 'Diese Korrektur bleibt.')
await A.run(press, T1)
const full = { shown: await A.run(shown, P[0]), kept: await A.run(kept, 'edits'), notices: await A.soon(notices, (v) => v.length === 2, 'Not kept') }
await A.run(emptyStorage)
await level('~full0')
await edit(A, P[1], 'Und diese.')
full['with room again'] = Object.keys((await A.run(kept, 'edits')) || {})
full['in B'] = await B.soon(shown, begins('Diese Korrektur bleibt.'), P[0])
await A.run(press, T2)
const STAYS = (what) => `Not kept in this browser (its storage is full or blocked): ${what}. The change stays until this page is closed.`
check('full', 'with a full storage the change stays on the page and a notice says so; with room again everything is kept', full, {
  shown: 'Diese Korrektur bleibt. Er hat zwei Sätze.',
  kept: null,
  notices: [
    [STAYS('text edits'), 'Save Copy with Changes…', true],
    [STAYS('read marks'), '', true]
  ],
  'with room again': [P[0], P[1]],
  'in B': 'Diese Korrektur bleibt. Er hat zwei Sätze.'
})

// -- palettes: one made in each tab; a colour changed in one tab and the name in the other; a name being typed while the other tab adds one
const duplicate = (name) => {
  PAL.select('original')
  document.querySelector('.tp-palettes [data-act=add]').click()
  const box = document.querySelector('.tp-ren')
  box.value = name
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
}
const has = (name) => PAL.list().some((p) => p.name === name)
const names = () =>
  JSON.parse(localStorage.getItem('palettes'))
    .map((p) => p.name)
    .sort()
for (const tab of [A, B]) await tab.run(() => void SET.open('appearance'))
await level('palettes')
await deaf(true)
await A.run(duplicate, 'Aus A')
await level('palettes')
await B.run(duplicate, 'Aus B')
await A.when(has, 'Aus B')
await level('palettes')
await deaf(false)
const palettes = { 'one of each': await A.run(names) }
const id = await A.run(() => PAL.list().find((p) => p.name === 'Aus A')?.id)
await deaf(true)
await A.run((id) => {
  PAL.select(id)
  PAL.edit((p) => void (p.light[0] = '#0a0b0c'))
}, id)
await level('palettes')
await B.run((id) => {
  PAL.rename(id, 'Neuer Name')
}, id)
await A.when(has, 'Neuer Name')
palettes['colour and name'] = await A.run((id) => [PAL.current().id === id && PAL.current().name, PAL.current().light[0]], id)
await deaf(false)
await B.front()
await B.run((id) => {
  PAL.select(id)
  document.querySelector('.tp-palettes [data-act=more]').click()
  document.querySelector('.tp-menu [data-id=rename]').click()
  document.querySelector('.tp-ren').value = 'Getippt'
}, id)
await A.run(duplicate, 'Aus A 2')
await B.when(has, 'Aus A 2')
await B.run(() => void document.querySelector('.tp-ren')?.blur())
await A.when(has, 'Getippt')
palettes['a name being typed'] = await A.run(names)
check('tabPals', 'palettes made or changed in two tabs are all kept, and a name being typed is not lost', palettes, {
  'one of each': ['Aus A', 'Aus B'],
  'colour and name': ['Neuer Name', '#0a0b0c'],
  'a name being typed': ['Aus A 2', 'Aus B', 'Getippt']
})

// -- Clear…: its window names what the reader made, each with its number; the other tab forgets too and does not write it back
await front()
await A.run((key) => {
  WM.request({ k: key, w: 'Absatz', lang: 'de', s: 'Der Absatz.' })
  WC.add({ w: 'Absatz', lang: 'de', s: 'Der erste Absatz.' })
  if (!flags.size) flipFlag(key)
  SET.close()
  SET.confirmClearPage()
}, P[1])
await A.when(() => !!document.querySelector('dialog[open] .pc-list li'))
const named = await A.run(() => [...document.querySelectorAll('dialog[open] .pc-list li')].map((l) => l.textContent))
const WANTED = ['1 requested word', '1 word picked for Word Cards', '2 read marks', '2 flagged paragraphs', '2 edited paragraphs']
check(
  'clearNames',
  'the window of Clear… names everything the reader made (what it names, what is missing)',
  [named, WANTED.filter((x) => !named.includes(x))],
  (v) => v[1].length === 0
)
await A.run(() => document.querySelector('dialog[open] button[value=cancel]').click())
await A.when(() => !document.querySelector('dialog[open]'))
await A.run(closeNotices)
await B.run(() => void SET.close())
await A.run(() => void SET.confirmClearPage())
await confirmDanger()
await A.soon(kept, null, 'edits')
await level('edits', 'read', 'flags')
await B.soon(readTexts, [])
await B.soon(shown, ORIGINAL[0], P[0])
await B.when(() => flags.size === 0)
const cleared = { 'in B': [await B.run(readTexts), await B.run(flagged), await B.run(shown, P[0])] }
await edit(B, P[1], 'Neu.')
await B.run(press, T2)
await level('edits', 'read')
cleared['kept after B’s next changes'] = [Object.keys((await A.run(kept, 'edits')) || {}), await A.run(kept, 'read')]
check('tabClear', 'Clear… in one tab empties the other too, which does not write the old data back', cleared, {
  'in B': [[], [0, '0'], ORIGINAL[0]],
  'kept after B’s next changes': [[P[1]], [T2]]
})
await B.close()
done()
