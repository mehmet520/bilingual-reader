// page_saving_test.mjs - what the reader makes on a reading page, in the folder he chose and in a backup (bilingual-reader/assets/page/saving.js): notes, read marks,
// words, corrections and flags go into files there; another browser with this folder has them too, and so has a copy of the page; a note corrected in its file comes onto the
// page; a backup brings back everything, a deletion made here stays; Clear This File's Browser Data… offers the backup first. A real folder handle: the browser's own file
// system for this address (navigator.storage).
// Usage: node page_saving_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { addNote, check, checkSoon, done, editText, lesson, openPage, saveEdit } from './page_test.mjs'

const t = await openPage({ file: lesson(), width: 1280, height: 900 })
const html = readFileSync(t.file, 'utf8')
const server = createServer((q, r) => {
  r.setHeader('content-type', 'text/html; charset=utf-8')
  r.end(q.url === '/blank' ? '<title>blank</title>' : html)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const address = (path) => `http://127.0.0.1:${server.address().port}/${path}`
const open = (path) => t.go(address(path))
// a browser that has never seen the page, with or without the folder; the folder itself stays
const newBrowser = async (path, folder) => {
  // emptied from a page that keeps nothing: one of the reading page would take it for Clear This File's Browser Data…
  await t.cdp('Page.navigate', { url: address('blank') })
  await t.until(`document.title==='blank'`)
  await t.run(() => localStorage.clear())
  await open('other.html')
  await t.run(async (key, folder) => {
    const h = folder ? await (await navigator.storage.getDirectory()).getDirectoryHandle('Reading', { create: true }) : null
    await FolderChoice.db.set(key, h)
  }, 'ai:' + address(path), folder)
  await open(path)
  await t.run(() => void SET.set('uiLang', 'en'))
  if (folder) await t.when(() => AI.folder().state === 'live')
}
// every file of the folder: {path: text}
const files = async () => {
  const out = {}
  const walk = async (d, path) => {
    for await (const h of d.values()) h.kind === 'directory' ? await walk(h, path + h.name + '/') : (out[path + h.name] = await (await h.getFile()).text())
  }
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('Reading'), '')
  return out
}
const names = async () => Object.keys(await t.run(files)).sort()
const saved = () => t.when(() => FolderDocument.documents().every((d) => d.idle() && !d.waiting()))
const mine = () => ({
  notes: NOTES.notes()
    .map((n) => n.text)
    .sort(),
  read: TEXTS.map((a) => a.id).filter(RV.isRead),
  words: [WM.requests().map((r) => r.w).join(), WC.items.map((i) => i.w).join()],
  corrections: TC.count(),
  text: sp(paraOf('a0-0:0', 'de'))[0].textContent.trim()
})
const ALL = { notes: ['first note'], read: ['a0-1'], words: ['Geduld', 'Sprache'], corrections: 2, text: 'Heute ist alles neu.' }

// what the reader makes beside a note: a read mark, a word asked for and one for the cards, a corrected sentence, a flag
const markings = async () => {
  await t.run(() => RV.markRead('a0-1', true))
  await t.run(() => {
    WM.request({ k: 'a0-0:0', w: 'Geduld', lang: 'de', s: 'Das braucht vor allem Geduld.' })
    WC.add({ w: 'Sprache', lang: 'de', s: 'Heute lernen wir eine neue Sprache.' })
  })
  await t.run(editText, 'a0-0:0')
  await t.run(saveEdit, 'Heute ist alles neu.')
  await t.run(() => void (TC.mode(null), TC.flag(paraOf('a0-1:0', 'de'))))
}
// a backup of this page, restored in a browser without the folder; now: what differs from ALL
const backupAndBack = async (now = {}) => {
  const backup = await t.run(() => PageBackup.create({ key: 'x', documents: FolderDocument.documents(), settings: SET }).text())
  await newBrowser('c.html', false)
  await t.run((text) => void saving().restore(PageBackup.create({ key: 'x', documents: FolderDocument.documents(), settings: SET }).read(text), 'b.json'), backup)
  await t.frames()
  await t.shot('restore-window')
  await t.run(() => [...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent === 'Restore').click())
  await checkSoon(t, 'backup', 'a backup restored in a browser without the folder brings back notes, read marks, words, the corrected text and the flag', mine, { ...ALL, ...now })
}
const clearOffers = async () => {
  await t.run(() => void SET.confirmClearPage())
  await checkSoon(t, 'clear', 'Clear This File’s Browser Data… has Back Up First… beside Cancel', () => [...document.querySelectorAll('dialog[open] button')].map((b) => b.textContent), (b) =>
    b.includes('Back Up First…') && b.includes('Cancel')
  )
}

await t.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
await open('a.html')
// a browser without a window to choose a folder (Safari, an iPhone): the backup is the way to keep it all
if (!(await t.run(() => !!window.showDirectoryPicker))) {
  await newBrowser('a.html', false)
  await addNote(t, 'first note')
  await markings()
  await backupAndBack()
  await clearOffers()
  done()
}
await newBrowser('a.html', true)
await addNote(t, 'first note')
await t.sleep(1500)
await saved()
check('only notes', 'a folder with a note alone has the notes file alone', (await names()).map((n) => n.replace(/\/.*/, '')), ['notes'])
await markings()
await t.sleep(1500)
await saved()
const first = await names()
check('files', 'the notes, the read marks with the words and the corrections, and what a maker needs of the corrections stand in the folder, each once', first, (n) =>
  n.length === 3 && /^ai\/.*_corrections\.json$/.test(n[0]) && /^data\/.*_my data\.md$/.test(n[1]) && /^notes\/.*_my notes\.md$/.test(n[2])
)
const data = Object.entries(await t.run(files)).find(([n]) => n.startsWith('data/'))[1]
check('data', 'the data file says in words what was read and corrected', [/## Sections read\n\n- Zweiter Text/.test(data), /Heute ist alles neu\./.test(data)], [true, true])

// -- another browser, and a copy of the page at another address
await newBrowser('a.html', true)
await checkSoon(t, 'other browser', 'another browser with this folder has the notes, the read marks, the words, the corrected text and the flag', mine, ALL)
await newBrowser('b.html', true)
await checkSoon(t, 'copy', 'a copy of the page with this folder has them too', mine, ALL)
await t.run(() => RV.markRead('a0-2', true))
await t.sleep(1500)
await saved()
check('one file', 'and writes the same files', await names(), first)

// -- a note corrected in its file
await t.run(async () => {
  const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Reading')).getDirectoryHandle('notes')
  for await (const h of dir.values()) {
    const text = await (await h.getFile()).text()
    const w = await h.createWritable()
    await w.write(text.replace('first note', 'first note, in the editor'))
    await w.close()
  }
})
await t.sleep(7000)
await t.run(() => void dispatchEvent(new Event('focus')))
await checkSoon(t, 'by hand', 'a note corrected in the notes file is so on the page', () => NOTES.notes().map((n) => n.text), ['first note, in the editor'])

// -- the setting of the folder says what is in it
await t.run(() => void SET.open('ai'))
await t.frames()
await checkSoon(t, 'folder setting', 'Settings > AI says that the notes and what is read and corrected stand in the folder too, not the questions alone', () => {
  const row = document.querySelector('.spm-panel .aib-fname')?.closest('[title]')
  return ['ai', 'output', 'notes', 'data'].map((n) => (row ? row.title : '').includes(n))
}, [true, true, true, true])
await t.run(() => void SET.close())

// -- ⋯ More, the window, a backup and the way back
await t.run(() => void more('files'))
await t.frames()
await t.shot('more-menu')
await t.run(() => byId('moremenu-files').click())
await checkSoon(t, 'window', '⋯ More opens Saving and Backup…, which names both files and the backup', () => {
  const s = document.querySelector('dialog[open]')?.textContent || ''
  return [/_my notes\.md/.test(s), /_my data\.md/.test(s), /Back Up This Page…/.test(s)]
}, [true, true, true])
await t.shot('saving-window')
await t.run(() => document.querySelector('dialog[open]').close())
await backupAndBack({ notes: ['first note, in the editor'], read: ['a0-1', 'a0-2'] })

// -- deleted here, gone in the folder; Clear offers the backup first and leaves the folder
await newBrowser('a.html', true)
await t.when(() => RV.isRead('a0-2') && TC.count() === 2)
await t.run(() => RV.markRead('a0-1', false))
await t.sleep(1500)
await saved()
await newBrowser('a.html', true)
await checkSoon(t, 'deleted', 'a mark taken off stays off in every browser', () => TEXTS.map((a) => a.id).filter(RV.isRead), ['a0-2'])
await clearOffers()
await t.shot('clear-window')
await t.run(() => document.querySelector('dialog[open] .pc-danger').click())
await checkSoon(t, 'left', 'cleared: the page is empty and has left the folder', () => [NOTES.notes().length, TEXTS.filter((a) => RV.isRead(a.id)).length, TC.count(), AI.folder().state], [0, 0, 0, 'none'])
await t.sleep(1500)
check('kept', 'and the files keep everything', Object.values(await t.run(files)).join('\n'), (s) => s.includes('first note, in the editor') && s.includes('a0-2'))
server.close()
done()
