// page_dialogs_test.mjs - what the reading page asks and where it saves: every command that removes something asks in the page core's dialog, the Word Cards
// list, where the page keeps its files, and a copy of the file (without audio, with corrections) saved in Downloads or in a folder.
// Usage: node page_dialogs_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FOLDER, GERMAN, check, checkSoon, done, openPage } from './page_test.mjs'

const t = await openPage({ source: GERMAN, name: 'a.txt', words: true })
const cardCount = () => WC.label().replace(/\D/g, '')

// Clear This File's Browser Data… names what it removes (in German here); the word cards go too and do not come back with the next card
await t.run(() => {
  SET.set('uiLang', 'de')
  WC.add({ w: 'LED', lang: 'de', s: 'x' })
  RV.markRead(document.querySelector('main article').id, true)
  more('clear').click()
})
const removed = () => [...document.querySelectorAll('dialog[open] .pc-list li')].map((x) => x.textContent)
const named = (v) => v.includes('1 für Wortkarten ausgewähltes Wort') && v.includes('1 Gelesen-Markierung')
await checkSoon(t, 'clearNames', 'Clear This File’s Browser Data… names what it removes, each with its number, in the display language', removed, named)
await t.run(() => document.querySelector('dialog[open] .pc-danger').click())
const cards = [await t.soon(() => [CARDS.length, localStorage.getItem(FK('cards'))], [0, null])]
await t.run(() => void WC.add({ w: 'GPS', lang: 'de', s: 'y' }))
cards.push(await t.run(() => JSON.parse(localStorage.getItem(FK('cards')) || '[]').map((x) => x.w)))
check('cards', 'the word cards are cleared too and do not come back with the next card', cards, [[0, null], ['GPS']])

// every destructive command asks: the action's name on its button, nothing through the browser's confirm
await t.run(() => {
  SET.set('uiLang', 'en')
  WC.clear()
  window.CONFIRMS = 0
  window.confirm = () => (CONFIRMS++, false)
})
await t.when(() => UIL === 'en' && !document.querySelector('dialog[open]'))
const asks = {}
const asked = async (name, command) => {
  await t.run(command)
  await t.when(() => !!document.querySelector('dialog.pc-dlg[open]'))
  asks[name] = await t.run(() => {
    const d = document.querySelector('dialog.pc-dlg[open]')
    const said = [d.querySelector('h2').textContent, [...d.querySelectorAll('button')].map((b) => b.textContent).join('|')]
    d.querySelector('button[value=cancel]').click()
    return said
  })
  await t.when(() => !document.querySelector('dialog[open]'))
  await t.frames()
}
await asked('corrections', () => {
  TC.flag(document.querySelector('main .v[data-v="de"] [data-p]'))
  CP.show('corrections')
  document.querySelector('.tc-list [data-s="*all"]').click()
})
await t.run(() => TC.remove(TC.items()[0].id))
await t.run(() => void PAL.duplicate())
await asked('palette', () => document.querySelector('.tp-palettes [data-act=remove]').click())
await t.run(() => {
  WC.add({ w: 'A', lang: 'de', s: 'a' })
  WC.open()
})
await t.when(() => !!document.querySelector('.cpm-panel .wcl-clear'))
await asked('cards', () => document.querySelector('.cpm-panel .wcl-clear').click())
asks.confirms = await t.run(() => {
  WC.clear()
  return CONFIRMS
})
check('asks', 'every command that removes something asks in the page’s own dialog, with the action’s name on its button', asks, {
  corrections: ['Delete the correction or flag?', 'Cancel|Delete All'],
  palette: ['Remove color palette “Original copy”?', 'Cancel|Remove Palette'],
  cards: ['Remove “A” from the list?', 'Cancel|Clear List'],
  confirms: 0
})

// the folder window asks the module's general question, with this page's description
const folderWindow = () => {
  const d = document.querySelector('dialog.fc[open]')
  return d && [d.querySelector('.fc-h').textContent, d.querySelector('.fc-d').textContent, d.querySelector('.fc-f').hidden]
}
await t.run(() => void AI.chooseFolder())
await checkSoon(
  t,
  'folder',
  'the folder window asks where the page keeps its files and says which: questions to the AI, its answers, notes, read marks, words and corrections; no file line',
  folderWindow,
  (v) => v[0] === 'Where should this page keep its files?' && /questions to the AI, its answers, your notes, and your read marks, words and corrections/.test(v[1]) && v[2] === true
)
await t.run(() => document.querySelector('dialog.fc .fc-c').click())
await t.when(() => !document.querySelector('dialog[open]'))

// the Word Cards list: one card, removed, back with Undo; the number in ⋯ More follows
await t.run(() => {
  WC.clear()
  WC.add({ w: 'Garten', lang: 'de', s: 'Wir spielen gemeinsam im Garten.' })
  WC.open()
})
await t.when(() => !!document.querySelector('.cpm-body .wcl-l>li'))
const list = await t.run(() => {
  const box = document.querySelector('.cpm-body')
  return [box.querySelectorAll('.wcl-l>li').length, [...box.querySelectorAll('.wcl-b button')].map((b) => b.textContent).join('|')]
})
list.push(await t.run(cardCount))
await t.run(() => document.querySelector('.cpm-body .wcl-x').click())
list.push(await t.soon(() => WC.items.length, 0), await t.soon(cardCount, '0'))
// presses Undo on the newest notice; false while it is not there
const undo = () => {
  const newest = [...document.querySelectorAll('.pc-n')].pop()
  const button = [...(newest?.querySelectorAll('button') || [])].find((b) => /Undo/.test(b.textContent))
  button?.click()
  return !!button
}
await t.when(undo)
list.push(await t.soon(() => WC.items.length, 1), await t.soon(cardCount, '1'))
const COMMANDS = 'Add to Word Cards in Bilingual Reader|Copy for an AI|Clear List…'
check('list', 'the Word Cards list: its commands, × removes a card, Undo brings it back, ⋯ More shows their number', list, [1, COMMANDS, '1', 0, '0', 1, '1'])

// -- a copy of the file, asked for in the folder choice module's window. The folder is a stand-in that keeps what is written to it
const AUDIO = '<script id="audmap" type="application/json">{}</script><script type="text/plain" id="aud-de">QUJD</script>'
const withAudio = join(FOLDER, 'mit Ton.html')
writeFileSync(withAudio, readFileSync(t.file, 'utf8').replace(/<script id="buildinfo"|<script type="application\/json" id="buildinfo"/, AUDIO + '$&'))
await t.run(() => void localStorage.clear())
await t.go('file://' + encodeURI(withAudio))
await t.run(() => {
  window.KEPT = {} // name -> text in the folder "Kurs"
  window.DOWNLOADED = null
  const file = (n) => ({
    getFile: async () => new Blob([KEPT[n]]),
    createWritable: async () => {
      let text = ''
      return { write: async (x) => void (text += x), close: async () => void (KEPT[n] = text) }
    }
  })
  const folder = {
    name: 'Kurs',
    queryPermission: async () => 'granted',
    getFileHandle: async (n, how) => {
      if (!(n in KEPT)) {
        if (!how?.create) throw new DOMException('x', 'NotFoundError')
        KEPT[n] = ''
      }
      return file(n)
    }
  }
  let chosen = null
  FolderChoice.pick = async () => folder
  FolderChoice.db.get = async () => chosen
  FolderChoice.db.set = async (k, v) => void (chosen = v)
  FolderChoice.download = (name, blob) => void (DOWNLOADED = [name, blob])
  // a flagged paragraph, as the reader makes it; Corrections has the command
  TC.flag(document.querySelector('main .v[data-v="de"] [data-p]'))
  CP.show('corrections')
  // what each copy must be: the file as it was made, with the corrections in buildinfo
  const withEntries = (more) => {
    const c = ORIG.cloneNode(true)
    const info = c.querySelector('script#buildinfo')
    info.textContent = JSON.stringify({ ...JSON.parse(info.textContent), ...more }).replace(/<\//g, '<\\/')
    return `<!doctype ${document.doctype.name}>\n` + c.outerHTML
  }
  window.WHOLE = { 'no-audio': () => noAudioHtml(), save: () => withEntries({ flags: sent().flags, edits: sent().payload, corrections: TC.records() }) }
  window.command = (id) => document.querySelector(`.tc-list [data-s="${id}"]`) || more(id)
  window.notice = () => [...document.querySelectorAll('.pc-n .pc-nt')].pop()?.textContent || ''
})
// presses the command, answers the window (a place, or null: Cancel) -> what the window showed
const saveCopy = async (button, place) => {
  await t.run((button) => {
    document.querySelectorAll('.pc-n').forEach((n) => n.remove())
    command(button).click()
  }, button)
  await t.when(() => !!document.querySelector('dialog.fc[open]'))
  const shown = await t.run((place) => {
    const d = document.querySelector('dialog.fc[open]')
    const places = [...d.querySelectorAll('input')].map((x) => x.value).join()
    const shown = [d.querySelector('.fc-h').textContent, d.querySelector('.fc-f').textContent, places]
    if (place) d.querySelector(`input[value=${place}]`).click()
    d.querySelector(place ? '.fc-ok' : '.fc-c').click()
    return shown
  }, place)
  if (place) await t.when(() => notice() !== '')
  await t.when(() => !document.querySelector('dialog.fc[open]'))
  return shown
}
// a browser without a window to choose a folder (Safari) offers Downloads alone
const FOLDERS = await t.run(() => !!window.showDirectoryPicker)
const COPIES = {
  'no-audio': ['mit Ton-no-audio.html', FOLDERS ? 'page,downloads,other' : 'downloads'],
  save: ['mit Ton-corrections.html', FOLDERS ? 'prev,page,downloads,other' : 'downloads']
}
const downloaded = async (button) => {
  const want = WHOLE[button]()
  const [name, blob] = DOWNLOADED
  return [name, blob.type, blob.size === new TextEncoder().encode(want).length && (await blob.text()) === want, notice()]
}
const copies = {}
const wanted = {}
for (const [button, [name, places]] of Object.entries(COPIES)) {
  const first = await saveCopy(button, 'downloads')
  const inDownloads = await t.run(downloaded, button)
  const asked = ['Where should the copy be saved?', 'File: ' + name, places]
  copies[button] = [first, inDownloads]
  wanted[button] = [asked, [name, 'text/html', true, 'Saved in Downloads: ' + name]]
  if (!FOLDERS) continue
  const second = await saveCopy(button, 'other')
  copies[button].push(second[2], await t.run((button, name) => [KEPT[name] === WHOLE[button](), notice()], button, name))
  wanted[button].push(places, [true, 'Saved in Kurs: ' + name])
}
// a copy of the same name stays; Cancel saves nothing
if (FOLDERS) {
  await t.run(() => void (KEPT['mit Ton-corrections.html'] = 'old'))
  await saveCopy('save', 'prev')
  copies.again = await t.run(() => [
    KEPT['mit Ton-corrections.html'],
    Object.keys(KEPT)
      .filter((x) => /corrections [(]/.test(x))
      .join(),
    notice()
  ])
  wanted.again = ['old', 'mit Ton-corrections (1).html', 'Saved in Kurs: mit Ton-corrections (1).html']
}
const files = await t.run(() => {
  DOWNLOADED = null
  return Object.keys(KEPT).length
})
await saveCopy('save', null)
await t.sleep(300) // nothing is saved after Cancel
copies.cancelled = await t.run((files) => [Object.keys(KEPT).length - files, DOWNLOADED, notice()], files)
wanted.cancelled = [0, null, '']
copies.names = await t.run((ids) => ids.every((id) => /…$/.test(command(id).textContent)), Object.keys(COPIES))
wanted.names = true
check(
  'copies',
  'a copy of the file: the window asks where; the same bytes in Downloads and in a folder, with the corrections; a copy of that name stays; the notice says where',
  copies,
  wanted
)
done()
