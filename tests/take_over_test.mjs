// take_over_test.mjs - a file made again goes on with what the reader made in the one it was made from. The app saves it beside the old one under a name of its own, and the browser keeps
// everything under the file's path. From a file of this version and from one of version 1.2 (tests/data/page-1.2.html.br), made again by the app's worker with corrections, a flag, a
// paragraph taken out and a further language: notes, Scratchpad, read marks, words, cards, the palette, the layout and the place read last are there, each at its own text; a notice says from which
// file and has Undo, which leaves what the reader has made here since; the earlier file keeps its own. Also through a file nobody opened, an earlier file renamed since, a new one moved to another folder, and a file that was never made again and got another name. With a folder chosen both files
// go on with the same files there, and a note written in one comes to the other. Usage: node take_over_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { ENV, FOLDER, REPO, addNote, check, checkSoon, done, editText, emptyStorage, fillStorage, makePage, openPage, python, saveEdit } from './page_test.mjs'

const lines = (n) => Array.from({ length: n }, (_, i) => `Im Garten ${i + 1} wächst ein Baum. Er trägt im Herbst viele Äpfel.`).join('\n\n')
const SOURCE = `# Lesetexte\n\n## Erster Text\n\nHeute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nDieser Absatz geht weg.\n\nWir spielen gemeinsam im Garten. Danach essen wir.\n\n## Zweiter Text\n\n${lines(14)}\n\nAm Abend ist es still. Alle sind müde.\n`
delete ENV.OKUMA_HEDEF // the new file goes beside the earlier one, as in the app; the whole suite sets a folder of its own for what is made
ENV.OKUMA_LAYOUT = 'file'
ENV.READER_PALETTES = python(join(REPO, 'tests/app_palettes.py'), 'all', join(REPO, 'src/app/PageColors.swift')).stdout.trim()
const t = await openPage({ source: SOURCE, name: 'Über uns.md', words: true, width: 1000, height: 800 })
const lang = () => t.run(() => void SET.set('uiLang', 'en'))

// what the reader has on the page; a place by the beginning of its text
const mine = () => {
  const text = (e) => (e ? PC.plainText(e, { flat: true, skip: '.tc-mark,[data-pn]' }).slice(0, 24) : '')
  const at = PC.places.atLine()
  return {
    notes: NOTES.notes().map((n) => [n.text, n.lost ? 'lost' : text(document.querySelector(`[data-pn-note="${n.id}"]`)?.closest('[data-p]'))].join(' @ ').replace(/ @ $/, '')),
    pad: SCR.markdown().includes('from the pad'),
    read: TEXTS.filter((a) => RV.isRead(a.id)).map(titleOf),
    requested: WM.requests().map((r) => r.w),
    removed: (WM.ed.removed || []).length,
    cards: WC.items.map((x) => x.w),
    palette: PAL.current().id,
    layout: TL.get().layout,
    place: text(at && at.el)
  }
}
const corrections = () => TC.items().map((x) => [x.kind, x.state, (x.old || '').slice(0, 14)].join(' '))
const keysOf = (file) => t.run((name) => Object.fromEntries(Object.keys(localStorage).sort().filter((k) => PC.safeDecode(k).includes('/' + name) && !/[.]files$/.test(k)).map((k) => [k, localStorage.getItem(k)])), file.split('/').pop())
const said = () => [...document.querySelectorAll('.pc-n .pc-nt')].map((n) => n.textContent)
const TOOK = (name) => 'Your notes, marks and reading place were taken over from the earlier file: ' + name
const again = (file, ...args) => {
  const was = new Set(readdirSync(dirname(file)))
  const r = python(join(REPO, 'make_reader.py'), file, '--engine', 'mock', '--fallback', 'none', ...args)
  const made = readdirSync(dirname(file)).find((f) => f.endsWith('.html') && !was.has(f))
  if (!made) console.log('not made again: ' + (r.stdout + r.stderr).slice(-600))
  return made && join(dirname(file), made)
}
const info = (file) => JSON.parse(readFileSync(file, 'utf8').match(/id="buildinfo">([^]*?)<\/script>/)[1])

// -- a file of this version
await lang()
await addNote(t, 'at the evening', 'main .v[data-v="de"] [data-p="14"]')
await t.run(async () => {
  SCR.addQuote('from the pad', '')
  RV.markRead(TEXTS[0].id, true)
  WM.request({ k: 'a0-0:2', w: 'Danach', lang: 'de', s: 'Danach essen wir.' })
  WC.add({ w: 'Sprache', lang: 'de', s: 'Heute lernen wir eine schwierige Sprache.' })
  PAL.select('warm')
  TL.set({ layout: 'paragraph' })
  await settled()
})
await t.run(editText, 'a0-0:0')
await t.run(saveEdit, 'Heute lernen wir eine leichte Sprache.')
await t.run(async () => {
  TC.edit(paraOf('a0-0:1', 'de'))
  await waitFor(() => !!document.querySelector('.tc-dlg[open]'))
  document.querySelector('.tc-dlg [data-do=delete]').click()
  TC.mode(null)
  TC.flag(paraOf('a0-1:13', 'de'))
  await settled()
  const e = paraOf('a0-1:9', 'de')
  RV.show(e)
  await settled()
  scrollTo(0, scrollY + e.getBoundingClientRect().top - 120)
  await settled()
  await tick(2000)
})
const first = await t.run(mine)
const sent = await t.run(() => sent())
check('made', 'what the reader makes in the first file', [first.notes, first.pad, first.read, first.requested, first.cards, first.palette, first.layout, sent.edits.length, sent.flags], [
  ['at the evening'].map((x) => first.notes[0] || x),
  true,
  ['Erster Text'],
  ['Danach'],
  ['Sprache'],
  'warm',
  'paragraph',
  2,
  ['a0-1:13']
])
// the page's time moves with the test's steps and may be ahead: the new file is to be made after the last change, as in life
const ahead = (await t.run(() => Date.now())) - Date.now()
if (ahead > -1000) await new Promise((r) => setTimeout(r, ahead + 1100))
const edits = join(FOLDER, 'edits.json')
writeFileSync(edits, JSON.stringify(sent.payload))
const second = again(t.file, '--langs', 'tr,en', '--edits', edits, '--retranslate', 'a0-1:13')
check('previous', 'the new file says which one it was made from, without its path', [info(second).previous.map((x) => x.file), JSON.stringify(info(second).previous).includes(FOLDER)], [[t.file.split('/').pop()], false])
const before = await keysOf(t.file)
await t.go(second)
await checkSoon(t, 'notice', 'the new file says what it took over, and from where', said, (v) => v.some((x) => x.includes('taken over from the earlier file: ' + t.file.split('/').pop().normalize('NFC'))))
await t.shot('taken-over-notice')
const now = await t.soon(mine, (v) => v.place === first.place)
check('taken', 'notes, pad, read marks, cards, palette, layout and the place read last are those of the earlier file, each at its own text; the word asked for has its meaning', now, { ...first, requested: [] })
check('corrections', 'what was corrected is in the page: nothing waits but the flag the mock engine answered with the same text, a further language does not answer it', await t.run(corrections), ['flag waiting Im Garten 14 w'])
check('earlier', 'the earlier file keeps everything as it was', await keysOf(t.file), before)
// each goes on with its own
await t.run(() => RV.markRead(TEXTS[1].id, true))
await t.go(t.file)
check('own', 'from then on each file has its own', (await t.run(mine)).read, ['Erster Text'])
await t.go(second)
check('once', 'opened again nothing is taken and nothing said', [(await t.run(mine)).read, (await t.run(said)).filter((x) => /taken over/.test(x))], [['Erster Text', 'Zweiter Text'], []])

// -- made again twice, the file between was never opened; Undo
const third = again(again(second, '--langs', 'tr'), '--langs', 'tr')
check('chain', 'a file made again and again knows all it was made from, the latest first', info(third).previous.map((x) => x.file.normalize('NFC').replace('.html', '')), ['uber-uns-2-2', 'uber-uns-2', 'uber-uns'])
await t.go(third)
check('between', 'the file between was never opened: what the one before it has', (await t.run(mine)).read, ['Erster Text', 'Zweiter Text'])
await t.run(() => [...document.querySelectorAll('.pc-na')].pop().click())
await checkSoon(t, 'undo', 'Undo: the file starts empty, and says that the earlier one has it still', () => [NOTES.notes().length, TEXTS.filter((a) => RV.isRead(a.id)).length, TC.count(), WC.items.length, [...document.querySelectorAll('.pc-n .pc-nt')].some((n) => n.textContent.startsWith('This file starts empty.'))], [0, 0, 0, 0, true])
await t.anew(third)
check('undone', 'and it stays so', [(await t.run(mine)).read, (await t.run(said)).length], [[], 0])
await t.go(second)
check('undoOther', 'the earlier file still has it', (await t.run(mine)).read, ['Erster Text', 'Zweiter Text'])

// Clear This File's Browser Data… in a file that took something over: it does not come back
await t.run(() => void SET.clearPage())
await t.anew(second)
check('cleared', 'cleared, the file stays empty when it is opened again', [(await t.run(mine)).read, (await t.run(said)).length], [[], 0])
await t.run(() => RV.markRead(TEXTS[1].id, true))

// Undo after the reader went on here: what was taken over and is as it was goes, what he wrote, changed or chose stays (Codex 5)
const fourth = again(second, '--langs', 'tr')
await t.run(() => {
  RV.markRead(TEXTS[0].id, true)
  RV.markRead(TEXTS[1].id, false)
  WC.add({ w: 'Geduld', lang: 'de', s: 'Das braucht vor allem Geduld.' })
  SCR.addQuote('pad of the earlier file', '')
})
await addNote(t, 'taken as it is')
await addNote(t, 'taken and changed', 'main [data-tl=main] [data-p]', 2)
await t.go(fourth)
await t.run(async () => {
  await waitFor(() => !!document.querySelector('.pc-na'))
  const n = NOTES.notes().find((n) => n.text === 'taken and changed')
  NOTES.edit(n.id)
  await waitFor(() => !!document.querySelector('dialog.pnt-dlg[open] textarea'))
  const box = document.querySelector('dialog.pnt-dlg textarea')
  box.value = 'changed here'
  box.dispatchEvent(new Event('input', { bubbles: true }))
  document.querySelector('.pnt-done').click()
  RV.markRead(TEXTS[1].id, true)
  WC.add({ w: 'Garten', lang: 'de', s: 'Wir spielen im Garten.' })
  TC.flag(paraOf('a0-1:3', 'de'))
  PAL.select('bright')
  TL.set({ main: 'tr' })
})
await addNote(t, 'written here', 'main [data-tl=main] [data-p]', 3)
await t.shot('undo-before')
await t.run(() => [...document.querySelectorAll('.pc-n')].find((n) => n.textContent.includes('taken over from the earlier file')).querySelector('.pc-na').click())
const left = () => [
  NOTES.notes().map((n) => n.text).sort(),
  SCR.markdown().includes('pad of the earlier file'),
  TEXTS.filter((a) => RV.isRead(a.id)).map(titleOf),
  WC.items.map((x) => x.w),
  TC.items().map((x) => x.key),
  PAL.current().id,
  TL.get().main
]
const STAYS = [['changed here', 'written here'], false, ['Zweiter Text'], ['Garten'], ['a0-1:3'], 'bright', 'tr']
await checkSoon(t, 'undoSince', 'Undo after the reader went on: only what was taken over and not touched since goes', left, STAYS)
check('undoSaid', 'the notice names what stays', (await t.run(said)).find((x) => x.startsWith('What was taken over')), (v) => /Sticky Notes \(2\)/.test(v) && v.includes('What you made here since stays:'))
await t.run(() => settled())
await t.shot('undo-after')
await t.anew(fourth)
check('undoSinceKept', 'and it stands there after the file was opened again', await t.run(left), STAYS)
await t.go(second)
check('undoSinceOther', 'the earlier file has what it had', await t.run(() => [NOTES.notes().map((n) => n.text).sort(), WC.items.map((x) => x.w)]), [['taken and changed', 'taken as it is'], ['Geduld']])
await t.run(() => {
  RV.markRead(TEXTS[0].id, false)
  RV.markRead(TEXTS[1].id, true)
})

// -- a file that was never made again gets another name: found by its lasting id alone (Codex 16)
const plain = makePage({ source: SOURCE, name: 'nur einmal.md' })
await t.go(plain)
await t.run(() => RV.markRead(TEXTS[1].id, true))
await addNote(t, 'under the first name')
const other = join(dirname(plain), 'Anderer Name.html')
renameSync(plain, other)
await t.go(other)
await checkSoon(t, 'name', 'a file that got another name has what the reader made under the one before, and says so', () => [NOTES.notes().map((n) => n.text), TEXTS.filter((a) => RV.isRead(a.id)).length, [...document.querySelectorAll('.pc-n .pc-nt')].filter((n) => n.textContent.includes('taken over')).length], [['under the first name'], 1, 1])
await t.run(() => [...document.querySelectorAll('.pc-na')].pop().click())
const again3 = join(dirname(plain), 'Dritter Name.html')
renameSync(other, again3)
await t.go(second)
await t.run(() => Object.keys(localStorage).filter((k) => PC.safeDecode(k).includes('/Anderer Name.html')).forEach((k) => localStorage.removeItem(k))) // not even a place was kept
await t.go(again3)
check('nameEmpty', 'the reader wanted it empty: under a further name it is empty too, and nothing is said', [await t.run(() => [NOTES.notes().length, TEXTS.filter((a) => RV.isRead(a.id)).length]), (await t.run(said)).length], [[0, 0], 0])

// -- the earlier file renamed since it was read, and the new one moved before it is opened
const renamed = join(dirname(second), 'Neuer Name.html')
renameSync(second, renamed)
const made = again(renamed, '--langs', 'tr')
mkdirSync(join(dirname(second), 'Öfter 100% gelesen'))
const moved = join(dirname(second), 'Öfter 100% gelesen', 'x.html')
renameSync(made, moved)
await t.go('file://' + encodeURI(moved).replace(/#/g, '%23'))
check('renamed', 'the earlier file was renamed after it was read, the new one stands in another folder: found by the page’s lasting id', (await t.run(mine)).read, ['Zweiter Text'])
// no room for it: nothing half taken over, and it is said
await t.run(() => localStorage.clear())
await t.go(t.file)
await lang()
await t.run(() => RV.markRead(TEXTS[0].id, true))
await addNote(t, 'x'.repeat(3000))
await t.run(fillStorage)
await t.anew(moved)
check('full', 'the browser’s storage is full: nothing is taken, it is said', [(await t.run(mine)).read, (await t.run(said)).some((x) => x.includes('storage is full'))], [[], true])
await t.run(emptyStorage)
// nothing of the earlier file is in this browser
await t.run(() => localStorage.clear())
await t.anew(moved)
check('silent', 'a browser that never saw the earlier file: nothing is said', [(await t.run(mine)).read, await t.run(said)], [[], []])

// -- a file of version 1.2
const old = join(FOLDER, 'alt', 'page 1.2.html')
mkdirSync(dirname(old))
writeFileSync(old, brotliDecompressSync(readFileSync(join(REPO, 'tests/data/page-1.2.html.br'))))
const in12 = async () => {
  await t.run(() => {
    const id = document.querySelector('main article').id
    store.set(FK('readMarks'), JSON.stringify([id]))
    store.set(FK('cards'), JSON.stringify([{ w: 'Garten', lang: 'de', s: 'Wir spielen im Garten.' }]))
    store.set(FK('flags'), JSON.stringify([id + ':1']))
    store.set(FK('flagh'), JSON.stringify({ [id + ':1']: flagHash(id + ':1') }))
    store.set(FK('palette'), 'warm')
    SCR.addQuote('from the pad', '')
  })
  await addNote(t, 'made in 1.2', 'main .v [data-p]', 1)
}
const has12 = () => [NOTES.notes().map((n) => n.text), SCR.markdown().includes('from the pad'), TEXTS.filter((a) => RV.isRead(a.id)).length, WC.items.map((x) => x.w), TC.items().map((x) => x.kind), PAL.current().id]
const ALL12 = [['made in 1.2'], true, 1, ['Garten'], ['flag'], 'warm']
await t.go('file://' + encodeURI(old))
await in12()
const before12 = await keysOf(old)
const new12 = again(old, '--langs', 'tr,en')
await t.go(new12)
await checkSoon(t, 'of12', 'made again from a file of version 1.2: notes, pad, read marks, cards, the flag and the palette', has12, ALL12)
check('earlier12', 'the file of version 1.2 keeps its own', await keysOf(old), before12)
await t.run(() => RV.markRead(TEXTS[0].id, false))
await t.anew(new12)
check('off12', 'a read mark taken off here does not come back from the earlier version’s record', (await t.run(has12))[2], 0)

// -- with a folder chosen: both files go on with the same files in it. A real folder handle needs an address of its own (navigator.storage): through a small server
const server = createServer((q, r) => {
  const file = join(FOLDER, decodeURIComponent(q.url.split('?')[0]))
  r.setHeader('content-type', 'text/html; charset=utf-8')
  r.end(existsSync(file) && file.endsWith('.html') ? readFileSync(file) : '<title>blank</title>')
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const web = (file) => `http://127.0.0.1:${server.address().port}${encodeURI(file.slice(FOLDER.length))}`
const files = async () => {
  const out = []
  const walk = async (d, path) => {
    for await (const h of d.values()) h.kind === 'directory' ? await walk(h, path + h.name + '/') : out.push(path + h.name)
  }
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('Reading'), '')
  return out.sort()
}
// a reader page: one address, ?f=<file>
await t.run(() => localStorage.clear())
server.removeAllListeners('request')
server.on('request', (q, r) => {
  const u = new URL(q.url, 'http://x'), name = u.searchParams.get('f')
  const file = name ? join(dirname(t.file), name) : join(FOLDER, decodeURIComponent(u.pathname))
  r.setHeader('content-type', 'text/html; charset=utf-8')
  r.end(existsSync(file) && file.endsWith('.html') ? readFileSync(file) : '<title>blank</title>')
})
const reader = (file) => `http://127.0.0.1:${server.address().port}/web/index.html?f=${encodeURIComponent(file.split('/').pop())}`
await t.go(reader(t.file))
await t.run(() => {
  RV.markRead(TEXTS[0].id, true)
  PAL.select('warm')
  WC.add({ w: 'Sprache', lang: 'de', s: 'Heute lernen wir eine schwierige Sprache.' })
})
await t.go(reader(third))
check('reader', 'in a reader page (?f=<file>) the new file takes over what the earlier one has', await t.run(() => [TEXTS.filter((a) => RV.isRead(a.id)).length, WC.items.length, PAL.current().id]), [1, 1, 'warm'])
const saved = () => t.when(() => FolderDocument.documents().every((d) => d.idle() && !d.waiting()))
const choose = (key) =>
  t.run(async (key) => {
    await FolderChoice.db.set(key, await (await navigator.storage.getDirectory()).getDirectoryHandle('Reading', { create: true }))
  }, key)
await t.go(web(t.file))
if (await t.run(() => !!window.showDirectoryPicker)) {
  const inFolder = async (name, from, to, notes, fill, kinds = /^/) => {
    await choose('ai:' + decodeURIComponent(web(from)))
    await t.anew(web(from))
    await fill()
    await t.anew(web(from)) // what was made before the folder was known goes into it
    await t.run(async () => void (await waitFor(() => NOTES.notes().length > 0)))
    if (await t.run(() => !!window.FolderDocument)) await saved()
    else await t.sleep(5000)
    const there = await t.run(files)
    await t.go(web(to))
    await t.when(() => AI.folder().state === 'live')
    await saved()
    await addNote(t, 'made in the new file')
    await saved()
    check(name, 'the new file goes on in the folder, with the same files and no second one', [(await t.run(() => NOTES.notes().map((n) => n.text))).sort(), (await t.run(files)) .filter((f) => kinds.test(f))], [
      ['made in the new file', ...notes].sort(),
      there.filter((f) => kinds.test(f))
    ])
    await t.go(web(from))
  }
  await inFolder('folder', t.file, second && renamed, ['first'], async () => {
    await lang()
    await t.run(() => RV.markRead(TEXTS[0].id, true))
    await addNote(t, 'first')
  })
  await checkSoon(t, 'folderBack', 'the earlier file, opened again, has the note written in the new one', () => NOTES.notes().map((n) => n.text).sort(), ['first', 'made in the new file'])
  // Undo with the folder: the page leaves it, the files and the earlier file keep everything; what was written here stays here too
  const fifth = again(renamed, '--langs', 'tr')
  await t.go(web(fifth))
  await t.when(() => AI.folder().state === 'live')
  await saved()
  await addNote(t, 'since then')
  await saved()
  const inFiles = await t.run(files)
  await t.run(() => [...document.querySelectorAll('.pc-n')].find((n) => n.textContent.includes('taken over from the earlier file')).querySelector('.pc-na').click())
  await t.sleep(3000)
  check('folderUndo', 'with a folder: Undo keeps what was written here, leaves the folder and deletes nothing in it', [await t.run(() => NOTES.notes().map((n) => n.text)), await t.run(() => AI.folder().state), await t.run(files)], [['since then'], 'none', inFiles])
  await t.go(web(renamed))
  await checkSoon(t, 'folderUndoBack', 'the earlier file still has all of them', () => NOTES.notes().map((n) => n.text).sort(), ['first', 'made in the new file', 'since then'])
  // another name for a file that was never made again, with the folder
  const once = makePage({ source: SOURCE.replace('# Lesetexte', '# Einmal'), name: 'einmal.md' })
  await choose('ai:' + decodeURIComponent(web(once)))
  await t.go(web(once))
  await t.when(() => AI.folder().state === 'live')
  await addNote(t, 'before the new name')
  await saved()
  const had = await t.run(files)
  const named = join(dirname(once), 'umbenannt.html')
  renameSync(once, named)
  await t.go(web(named))
  await checkSoon(t, 'folderName', 'a file that got another name goes on in the folder with its files', () => [NOTES.notes().map((n) => n.text), AI.folder().state], [['before the new name'], 'live'])
  await saved()
  check('folderNameFiles', 'and makes no second ones', await t.run(files), had)
  await inFolder('folder12', old, new12, ['made in 1.2'], in12, /^notes/) // version 1.2 writes nothing else there
}
server.close()
done()
