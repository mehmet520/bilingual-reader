// old_version_test.mjs - a reading file made with version 1.2 and one made now in the same browser: every file:// page shares one storage, and the reader has files of
// both. Each choice kept for all files (Settings, the layout, the colour palettes) and the Scratchpad of their folder is read by the other one as it was made, and neither spoils it by opening or by a
// choice of its own. tests/data/page-1.2.html.br: a page of release 1.2 (the builder of the tag v1.2, two languages, the app's palettes), packed with brotli.
// Usage: node old_version_test.mjs <repo>   -> page_test.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { ENV, REPO, TWO_TABS, WEBKIT, check, done, openPage, openTab, python } from './page_test.mjs'

ENV.READER_PALETTES = python(join(REPO, 'tests/app_palettes.py'), 'all', join(REPO, 'src/app/PageColors.swift')).stdout.trim()
const NEW = await openPage({
  source: 'Heute lernen wir eine neue Sprache. Das braucht vor allem Geduld.\n\nWir spielen im Garten. Danach essen wir zusammen.\n',
  name: 'new.md',
  translation: { tr: () => 'Bugün yeni bir dil öğreniyoruz. Bunun için sabır gerekir.\n\nBahçede oynuyoruz. Sonra birlikte yemek yiyoruz.\n' },
  switches: TWO_TABS
})
const old = join(dirname(NEW.file), 'page-1.2.html')
writeFileSync(old, brotliDecompressSync(readFileSync(join(REPO, 'tests/data/page-1.2.html.br'))))
const OLD = await openTab(NEW, old)

// the rows of Settings as each page declares them
const KEEP_ROWS = () => {
  let module
  window.ROWS = {}
  Object.defineProperty(window, 'SettingsPanel', {
    configurable: true,
    get: () => module,
    set(m) {
      const create = m.create
      m.create = function (...a) {
        const panel = create.apply(this, a)
        const row = panel.row
        panel.row = function (r) {
          window.ROWS[r.key] = r
          return row.apply(this, arguments)
        }
        return panel
      }
      module = m
    }
  })
}
const again = async (t) => {
  await t.reload()
  await t.loaded()
}
for (const t of [NEW, OLD]) {
  await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${KEEP_ROWS})()` })
  await again(t)
}
// {row: its choices}, of the rows kept for every file
const choices = () => {
  const all = {}
  for (const [k, r] of Object.entries(ROWS)) {
    const key = SET.storageKey(k)
    if (!key || key.includes('@')) continue
    const list = typeof r.options === 'function' ? r.options() : r.options
    const C = r.type === 'switch' ? [true, false] : list ? list.map((o) => o[0]) : /^(number|range)$/.test(r.type) ? [r.min, r.max] : []
    if (C.length && C.every((c) => c !== undefined)) all[k] = C
  }
  return all
}
const choose = (set) => {
  for (const k in set) SET.set(k, set[k])
  return Object.fromEntries(Object.keys(set).map((k) => [k, SET.get(k)]))
}
const now = (keys) => Object.fromEntries(keys.map((k) => [k, SET.get(k)]))

// -- each choice of each row, made in one and read in the other
const LAYOUT = { sbs: 'side', p: 'paragraph', s: 'sentence' } // a choice that has another name now
const same = (k, v) => (k === 'layout' && LAYOUT[v]) || v
const ofOld = await OLD.run(choices)
const ofNew = await NEW.run(choices)
const shared = Object.keys(ofOld).filter((k) => ofNew[k])
const wrong = []
let asked = 0
for (const [from, to, C, name] of [
  [OLD, NEW, ofOld, '1.2'],
  [NEW, OLD, ofNew, 'new']
])
  for (let i = 0; i < Math.max(...shared.map((k) => C[k].length)); i++) {
    const set = Object.fromEntries(shared.filter((k) => i < C[k].length).map((k) => [k, C[k][i]]))
    const made = await from.run(choose, set)
    await again(to)
    const there = await to.run(now, Object.keys(made))
    await again(from)
    const after = await from.run(now, Object.keys(made))
    for (const k in made) {
      asked++
      // a choice version 1.2 does not have (Repeat: Paragraph): it shows its own first one, and the choice stays
      const known = to !== OLD || typeof made[k] !== 'string' || ofOld[k].some((c) => same(k, c) === made[k])
      if ((known && same(k, there[k]) !== same(k, made[k])) || after[k] !== made[k]) wrong.push(`${name} ${k}=${made[k]}: ${there[k]}, then ${after[k]}`)
    }
  }
check('choices', 'every setting kept for all files is the same in a file of version 1.2 and in a new one, and stays', [wrong, asked > 60], [[], true])

// -- the layout while both are open, and what the pages show
const showsOld = () => (document.body.classList.contains('sbs') ? 'side' : document.querySelector('article.il-s') ? 'sentence' : document.querySelector('article.il') ? 'paragraph' : '')
const layouts = {}
await OLD.run(() => void SET.set('layout', 's'))
layouts['1.2 chooses under each sentence'] = [await NEW.soon(() => TL.get().shown, 'sentence'), await OLD.run(showsOld)]
await NEW.run(() => void TL.set({ layout: 'paragraph' }))
// Safari tells a page opened from a file nothing of another one's storage: an open file of version 1.2, which cannot ask for itself, keeps its layout until it is opened again
const open12 = WEBKIT ? 'sentence' : 'paragraph'
layouts['the new one under each paragraph'] = [await NEW.run(() => TL.get().shown), await OLD.soon(showsOld, open12)]
await again(OLD)
layouts['1.2 opened again'] = [await NEW.run(() => TL.get().shown), await OLD.soon(showsOld, 'paragraph')]
check('layout', 'the layout chosen in one file shows in the other one, open or opened again', layouts, {
  '1.2 chooses under each sentence': ['sentence', 'sentence'],
  'the new one under each paragraph': ['paragraph', open12],
  '1.2 opened again': ['paragraph', 'paragraph']
})

// -- the palettes: one list for all files
const kept = () => JSON.parse(localStorage.getItem('palettes')).map((p) => [p.id, p.name, p.light[3], (p.off || []).join(), p.anim, p.text].join(' '))
await OLD.run(() => {
  palSelect('pastel')
  palEdit((p) => Object.assign(p, { name: 'Mine', light: p.light.with(3, '#abcdef'), off: [1, 2], anim: 'pulse' }), true)
})
await again(NEW)
const first = await NEW.run(kept)
await NEW.run(() => {
  PAL.select('warm')
  PAL.edit((p) => Object.assign(p, { light: p.light.with(3, '#123456'), off: [4, 5], anim: false, text: '#101010' }))
})
await again(OLD)
const palettes = {
  'the new file has the palette changed in 1.2': first[0],
  '1.2 has both': await OLD.run(() => palAll().filter((p) => /^(pastel|warm)$/.test(p.id)).map((p) => [p.name, p.light[3], p.off.join(), p.anim, p.text].join(' '))),
  'each file keeps its own': [await OLD.run(() => palSel()), await NEW.run(() => PAL.current().id)]
}
await again(NEW)
palettes['nothing is lost after that'] = (await NEW.run(kept)).slice(0, 3).filter((p) => /^(pastel|warm) /.test(p))
check('palettes', 'a palette changed in one file is the same in the other one; each file keeps the palette it uses', palettes, {
  'the new file has the palette changed in 1.2': 'pastel Mine #abcdef 1,2 pulse auto',
  '1.2 has both': ['Mine #abcdef 1,2 pulse auto', 'Warm #123456 4,5 false #101010'],
  'each file keeps its own': ['pastel', 'warm'],
  'nothing is lost after that': ['pastel Mine #abcdef 1,2 pulse auto', 'warm Warm #123456 4,5 false #101010']
})

// -- the Scratchpad for all pages of the folder
const write = (text) => {
  SET.set('scratchScope', 'folder')
  SCR.addQuote(text, '')
}
const pad = () => {
  SET.set('scratchScope', 'folder')
  return SCR.markdown()
}
const has = (...words) => (text) => words.every((w) => text.split(w).length === 2)
await OLD.run(write, 'aus der alten Datei')
await again(NEW)
await NEW.run(write, 'aus der neuen Datei')
const both = has('aus der alten Datei', 'aus der neuen Datei')
await again(OLD)
check('padOld', 'the folder’s Scratchpad: version 1.2 has what was written in both files, each once', await OLD.soon(pad, both), both)
await again(NEW)
check('padNew', 'and so has the new file', await NEW.soon(pad, both), both)
done()
