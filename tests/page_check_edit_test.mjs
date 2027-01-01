// page_check_edit_test.mjs - Check Translations, the second engine's check and Edit Text on the reading page, end to end with the mock engine: a file made with
// --check-with mock shows no mark on its text, its check only in Translation Issues (closed) and How This Page Works; in review mode a click flags a sentence
// instead of reading it, Flag All flags every paragraph; Edit Text changes, splits, merges and deletes sentences, Save Copy with Changes… carries them in
// buildinfo, and the worker applies them with --edits (only changed sentences translated).
// Usage: node page_check_edit_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FOLDER, REPO, check, done, openPage, python } from './page_test.mjs'

const source = 'Erster Satz ist gut. Zweiter Satz ist WRONG hier.\n\nDer zweite Absatz ist da. Er hat zwei Sätze.\n\nDritter Absatz.\n'
const t = await openPage({ source, name: 'a.txt', args: ['--check-with', 'mock'], width: 1100, height: 900 })
const sentence = (p, s) => `main .v[data-v="de"] p[data-p="${p}"] .s[data-s="${s}"]`
const settle = () => t.run(async () => void (await settled()))

// -- the check: nothing on the text; the summary in How This Page Works and in Translation Issues (closed)
const marks = await t.run(() => [
  document.querySelector('main').innerText.match(/checked by|corrected|Mock|✎/gi) || [],
  [...document.querySelectorAll('main .v[data-v="tr"]')].map((v) => v.textContent).filter((x) => x.includes('WRONG'))
])
check('noMarks', 'the text shows nothing of the check, and the translation reported as wrong is corrected', marks, [[], []])
check('how', 'How This Page Works names the engine and the checker', await t.run(() => howHtml().includes('Translated by Mock and checked by Mock (')), true)
const summary = await t.run(() => ({
  shown: !byId('ckinfo').hidden,
  open: byId('ckinfo').open,
  rows: byId('cklist').children.length,
  text: byId('cksum').textContent
}))
check('ckinfo', 'Translation Issues has the check, closed, with what was corrected', summary, (v) => v.shown && !v.open && v.rows >= 1)
await t.run(() => {
  CP.show('flags')
  byId('ckinfo').open = true
})
await settle()
await t.shot('translation-issues-check-info')
await t.run(() => {
  byId('ckinfo').open = false
  CP.show('how')
})
await settle()
await t.shot('how-this-page-works-translated-by')

// -- review mode
await t.run(() => void CP.show('flags'))
const review = await t.run(
  (sel) => {
    byId('review').click()
    document.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    return { flags: [...flags], reads: !!readingEl(), on: byId('review').getAttribute('aria-checked') }
  },
  sentence(1, 1)
)
const oneFlag = (v) => v.flags.length === 1 && /\.\d$|:1$/.test(v.flags[0]) && !v.reads && v.on === 'true'
check('review', 'in review mode a click flags the sentence and does not read it', review, oneFlag)
await t.shot('review-mode-sentence-flagged')
await t.run(() => byId('flagall').click())
check('flagAll', 'Flag All adds every paragraph to the flagged sentence', await t.run(() => flags.size), 4)
await t.run(() => {
  flags.forEach((k) => flagEls(k).forEach((e) => e.classList.remove('flagged')))
  flags.clear()
  saveFlags()
  showFlags()
  byId('review').click()
})

// -- Edit Text: change sentence 0 of paragraph 0, split paragraph 1's first sentence, merge, delete paragraph 2
const press = (id) => t.run((id) => byId(id).click(), id)
const edit = async (sel) => {
  await t.run((sel) => document.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })), sel)
  return t.soon(() => byId('edbox').open, true)
}
const closed = () => t.when(() => !byId('edbox').open)
await press('edit')
check('editOpen', 'with Edit Text on, a click on a sentence opens its window', await edit(sentence(0, 0)), true)
await t.shot('edit-sentence-dialog')
await t.run(() => void (byId('edtext').value = 'Erster Satz ist neu.'))
await press('edok')
await closed()
const pickTwo = (sels) => {
  for (const s of sels) document.querySelector(s).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }))
  const picked = [SEL.length, !byId('edsel').hidden]
  byId('edselgo').click()
  return [...picked, byId('edbox').classList.contains('multi'), byId('edmergeall').disabled, byId('edlist').children.length]
}
const several = await t.run(pickTwo, [sentence(1, 0), sentence(1, 1)])
check('multi', '⌘ click picks several sentences; Edit Selected… shows them in one window with Merge', several, [2, true, true, false, 2])
await settle()
await t.shot('edit-several-sentences-dialog')
await press('edcancel')
await closed()
await press('edselx')
await edit(sentence(1, 0))
await t.run(() => {
  const box = byId('edtext')
  box.value = 'Der zweite Absatz ist da.'
  box.selectionStart = box.selectionEnd = 11
  byId('edsplit').click()
})
await closed()
await edit(sentence(1, 1))
await press('edmerge')
await closed()
await edit('main .v[data-v="de"] p[data-p="2"]')
await press('eddel')
await closed()
const edits = await t.run(() => editList())
check('edits', 'three paragraphs are changed', edits?.length, 3)
await t.shot('edit-mode-changed')
await t.run(() => {
  window.SAVED = null
  FolderChoice.download = (name, blob) => void (SAVED = [name, blob])
  byId('edsave').click()
})
await t.when(() => !!document.querySelector('dialog.fc[open]'))
await t.run(() => {
  const d = document.querySelector('dialog.fc[open]')
  d.querySelector('input[value=downloads]').click()
  d.querySelector('.fc-ok').click()
})
await t.when(() => !!SAVED)
const copy = await t.run(async () => {
  const page = new DOMParser().parseFromString(await SAVED[1].text(), 'text/html')
  return [SAVED[0], JSON.parse(page.getElementById('buildinfo').textContent).edits.length]
})
check('copy', 'Save Copy with Changes… writes a copy that carries them', copy, ([name, n]) => /-changes\.html$/.test(name) && n === 3)

// -- the app's side: the worker with --edits and the page's list
const list = join(FOLDER, 'edits.json')
const out = join(FOLDER, 'edited')
writeFileSync(list, JSON.stringify(edits || []))
const r = python(join(REPO, 'make_reader.py'), t.file, '--hedef', out, '--edits', list, '--langs', 'tr', '--engine', 'mock', '--fallback', 'none')
let texts
try {
  const page = join(
    out,
    readdirSync(out).find((f) => f.endsWith('.html'))
  )
  const { paragraphs } = JSON.parse(python(join(REPO, 'retranslate.py'), '--paragraphs', page, 'a0-0:0,a0-0:1,a0-0:2').stdout)
  texts = Object.fromEntries(paragraphs.map((p) => [p.key, { de: (p.texts.de || '').normalize('NFC'), tr: p.texts.tr || '' }]))
} catch {
  const said = 'no page: ' + (r.stdout + r.stderr).slice(-300)
  texts = { 'a0-0:0': said, 'a0-0:1': said, 'a0-0:2': said }
}
check(
  'edited',
  'the changed sentence is new in the file and translated again',
  texts['a0-0:0'],
  (v) => v.de === 'Erster Satz ist neu. Zweiter Satz ist WRONG hier.' && v.tr.startsWith('[tr] Erster Satz ist neu.')
)
check(
  'split',
  'a sentence split in two, its second half merged with the next one: so it stands in the file, and so it is translated',
  texts['a0-0:1'],
  (v) => v.de === 'Der zweite. Absatz ist da. Er hat zwei Sätze.' && v.tr.startsWith('[tr] Der zweite.')
)
check('deleted', 'the deleted paragraph is gone', texts['a0-0:2'] || 'gone', 'gone')
done()
