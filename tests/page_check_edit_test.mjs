// page_check_edit_test.mjs - Corrections on the reading page and the second engine's check, end to end with the mock engine: a file made with --check-with mock
// shows no mark on its text, its check only under the list of Corrections (closed) and in How This Page Works; with Flag Text on a click flags a sentence
// instead of reading it, Flag All flags every paragraph; with Edit Text on sentences are changed, split, merged and deleted, a translation is corrected by hand,
// a flag gets a reason and a note. The copy carries all of it in buildinfo; the worker makes the file again with it (--edits, --retranslate): only changed
// sentences are translated, the translation by hand stays; that file opened in the same browser has nothing left to correct and says so.
// Usage: node page_check_edit_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { copyFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FOLDER, REPO, check, done, openPage, python } from './page_test.mjs'

const source =
  'Erster Satz ist gut. Zweiter Satz ist WRONG hier.\n\nDer zweite Absatz ist da. Er hat zwei Sätze.\n\nDritter Absatz.\n\nVierter Absatz bleibt.\n\nFünfter Absatz ist schlecht.\n'
const t = await openPage({ source, name: 'a.txt', args: ['--check-with', 'mock'], width: 1100, height: 900 })
const at = (p, lang = 'de') => `main .v[data-v="${lang}"] p[data-p="${p}"]`
const sentence = (p, s) => at(p) + ` .s[data-s="${s}"]`
// what the app works out from the file for each paragraph: the page sends the same with a flag
const stampsOf = (file) => JSON.parse(python(join(REPO, 'reading_stamps.py'), file).stdout)
const settle = () => t.run(async () => void (await settled()))

// -- the check: nothing on the text; the summary in How This Page Works and under the list of Corrections (closed)
const marks = await t.run(() => [
  document.querySelector('main').innerText.match(/checked by|corrected|Mock|✎/gi) || [],
  [...document.querySelectorAll('main .v[data-v="tr"]')].map((v) => v.textContent).filter((x) => x.includes('WRONG'))
])
check('noMarks', 'the text shows nothing of the check, and the translation reported as wrong is corrected', marks, [[], []])
check('how', 'How This Page Works names the engine and the checker', await t.run(() => howHtml().includes('Translated by Mock and checked by Mock (')), true)
await t.run(() => void CP.show('corrections'))
const summary = await t.run(() => ({
  shown: byId('ckinfo').checkVisibility(),
  open: byId('ckinfo').open,
  rows: byId('cklist').children.length,
  text: byId('cksum').textContent
}))
check('ckinfo', 'Corrections has the check below its list, closed, with what was corrected', summary, (v) => v.shown && !v.open && v.rows >= 1)
await t.run(() => void (byId('ckinfo').open = true))
await settle()
await t.shot('corrections-check-info')
await t.run(() => {
  byId('ckinfo').open = false
  CP.show('how')
})
await settle()
await t.shot('how-this-page-works-translated-by')

// -- flagging
await t.run(() => void CP.show('corrections'))
const click = (sel, more) => t.run((sel, more) => document.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...more })), sel, more)
const turn = (m) => t.run((m) => document.querySelector(`.tc-list [data-m=${m}]`).click(), m)
const flags = () => TC.items().filter((x) => x.kind === 'flag')
const list = () => TC.items().map((x) => x.kind + ' ' + x.key + (x.sentence == null ? '' : '.' + x.sentence))
await turn('flag')
await click(sentence(1, 1))
const review = [await t.run(list), await t.run(() => [!!readingEl(), document.querySelector('.tc-list [data-m=flag]').getAttribute('aria-checked')])]
check('review', 'with Flag Text on a click flags the sentence and does not read it', review, [['flag a0-0:1.1'], [false, 'true']])
await settle()
await t.shot('flag-problems-sentence-flagged')
await t.run(() => byId('flagall').click())
check('flagAll', 'Flag All adds every paragraph to the flagged sentence', await t.run(() => TC.count()), 6)
await t.run(() => TC.items().forEach((x) => TC.remove(x.id)))
await turn('flag')

// -- the player's ⚑ flags the sentence being read
await click(sentence(1, 0))
await t.when(() => !!readingEl())
await t.run(() => [...document.querySelectorAll('.ra-bar button')].find((b) => b.textContent.includes('⚑')).click())
check('player', 'the ⚑ in the player flags the sentence being read', await t.run(() => TC.items().map((x) => [x.key, x.sentence, x.quote])), [['a0-0:1', 0, 'Der zweite Absatz ist da.']])
await t.run(() => {
  RA.stop()
  TC.items().forEach((x) => TC.remove(x.id))
})

// -- Edit Text: change sentence 0 of paragraph 0, split paragraph 1's first sentence, merge, delete paragraph 2
const box = (f, ...v) => t.run(f, ...v)
const opened = () => t.soon(() => !!document.querySelector('.tc-dlg[open] #tc-text'), true)
const closed = () => t.when(() => !document.querySelector('dialog[open]'))
const press = async (name) => {
  await t.run((name) => document.querySelector(`.tc-dlg[open] [data-do=${name}]`).click(), name)
  await closed()
}
const write = (text) => box((text) => void (byId('tc-text').value = text), text)
await turn('edit')
await click(sentence(0, 0))
check('editOpen', 'with Edit Text on a click on a sentence opens its window', [await opened(), await t.run(() => byId('tc-text').value)], [true, 'Erster Satz ist gut.'])
await settle()
await t.shot('edit-sentence-dialog')
await write('Erster Satz ist neu.')
await press('save')
await click(sentence(1, 0), { metaKey: true })
await click(sentence(1, 1), { metaKey: true })
await t.run(() => document.querySelector('.tc-bar [data-b=go]').click())
const several = await t.run(() => {
  const d = document.querySelector('dialog[open]')
  return [d.querySelectorAll('.tc-many li').length, [...d.querySelectorAll('button')].map((b) => b.textContent)]
})
check('multi', '⌘ click picks several sentences; Edit Selected… shows them in one window with Merge', several, [2, ['Cancel', 'Merge Selected', 'Delete Selected']])
await settle()
await t.shot('edit-several-sentences-dialog')
await t.run(() => document.querySelector('dialog[open] button').click())
await closed()
await t.run(() => document.querySelector('.tc-bar [data-b=clear]').click())
await click(sentence(1, 0))
await opened()
await t.run(() => {
  const text = byId('tc-text')
  text.value = 'Der zweite Absatz ist da.'
  text.selectionStart = text.selectionEnd = 11
})
await press('split')
await click(sentence(1, 1))
await opened()
await press('merge')
await click(at(2))
await opened()
await press('delete')
// a translation by hand, and a flagged paragraph with a reason and a note
await click(at(3, 'tr'))
await opened()
const was = await t.run(() => byId('tc-text').value)
await write('Dördüncü paragraf kalıyor.')
await press('save')
await turn('edit')
await t.run((sel) => void TC.details(TC.flag(document.querySelector(sel))), at(4))
await opened()
await t.run(() => {
  byId('tc-reason').value = 'meaning'
  byId('tc-note').value = 'not bad, worse'
})
await press('save')
// a place to look at later is listed, and goes nowhere
await t.run((sel) => void TC.details(TC.flag(document.querySelector(sel))), at(0, 'tr'))
await opened()
await t.run(() => void (byId('tc-reason').value = 'later'))
await press('save')
check('later', 'Look at it later: in the list, but not in what the app, the AI and a copy for the app get', await t.run(() => [TC.later(), TC.count(), sent().flags, correctionsText().includes('TR should be: Dördüncü'), (correctionsText().match(/^## /gm) || []).length]), [1, 5, ['a0-0:4'], true, 5])
check('copied', 'the copied list begins with what to do, understood in a chat that does not know the skill', await t.run(() => correctionsText().split('\n').slice(0, 2)), (v) => /give the corrected sentence in the language named/.test(v[0]) && v[1].startsWith('Text: '))
await t.run(() => TC.remove(TC.items().find(PageCorrections.isLater).id))
check('edits', 'three paragraphs and a translation are corrected, one is flagged', [was, await t.run(list)], [
  '[tr] Vierter Absatz bleibt.',
  ['edit a0-0:0', 'edit a0-0:1', 'edit a0-0:2', 'flag a0-0:4', 'edit a0-0:3'] // the translations stand after the original texts
])
await settle()
await t.shot('corrections-list')
const now = await t.run(() => sent())
check('sent', 'what the app gets: the changed paragraphs as before, the translation and the note beside them', [now.flags, now.edits.map((e) => e.k), now.payload.translations.map((x) => [x.k, x.lang, x.new]), now.payload.notes, now.payload.flags], [
  ['a0-0:4'],
  ['a0-0:0', 'a0-0:1', 'a0-0:2'],
  [['a0-0:3', 'tr', 'Dördüncü paragraf kalıyor.']],
  { 'a0-0:4': 'Wrong meaning. not bad, worse' },
  { 'a0-0:4': stampsOf(t.file)['a0-0:4'] }
])
const links = await t.run(() => {
  const out = []
  const real = inApp
  inApp = (what, o) => out.push([what, Object.keys(o).sort().join()])
  document.querySelector('.tc-list [data-s=apply]').click()
  byId('checkapp').click()
  inApp = real
  return out
})
check('links', 'Apply in Bilingual Reader sends the changes with the flagged paragraphs, Check in Bilingual Reader the flagged ones', links, [
  ['edit', 'edits,paras'],
  ['check', 'edits,keys']
])
await t.run(() => {
  window.SAVED = null
  FolderChoice.download = (name, blob) => void (SAVED = [name, blob])
  document.querySelector('.tc-list [data-s=save]').click()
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
  const info = JSON.parse(page.getElementById('buildinfo').textContent)
  return [SAVED[0], info.edits.edits.length, info.edits.translations.length, info.flags, Object.keys(info.corrections).length]
})
check('copy', 'Save Copy with Corrections… writes a copy that carries them', copy, ['a-corrections.html', 3, 1, ['a0-0:4'], 5])

// -- with the keys alone, and on a phone: a sentence is opened, and the focus comes back to it
await t.run(() => {
  TC.mode(null)
  scrollTo(0, 0)
  getSelection().removeAllRanges()
  TC.mode('edit')
})
const key = (name) => t.run((name) => void (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })), name)
const marked = () => document.querySelector('[data-tc-at]')?.textContent.trim()
await key('ArrowLeft') // the first key marks the sentence at the reading line
for (let n = 0; n < 30 && (await t.run(marked)) !== 'Erster Satz ist neu.'; n++) await key('ArrowLeft')
await key('ArrowRight')
check('keys', 'Edit Text with the keys: → goes from sentence to sentence, the sentence has the focus', await t.run(() => [document.activeElement.textContent.trim(), document.activeElement.className.includes('s')]), ['Zweiter Satz ist WRONG hier.', true])
await settle()
await t.shot('edit-text-keyboard')
await key('Enter')
check('keysOpen', 'Enter opens it', [await opened(), await t.run(() => byId('tc-text').value)], [true, 'Zweiter Satz ist WRONG hier.'])
await write('Zweiter Satz ist WRONG da.')
await press('save')
check('keysBack', 'saved: the focus is at that sentence again', await t.soon(() => document.activeElement.textContent.trim(), 'Zweiter Satz ist WRONG da.'), 'Zweiter Satz ist WRONG da.')
await key('Enter')
await opened()
await write('Zweiter Satz ist WRONG hier.')
await press('save')
await key('Escape') // the player, still open from above, closes first
await key('Escape')
check('keysEnd', 'Esc ends Edit Text', await t.run(() => [TC.modeNow(), document.querySelectorAll('[data-tc-at]').length]), [null, 0])

// -- the app's side: the worker with --edits and --retranslate
const file = join(FOLDER, 'edits.json')
const out = join(FOLDER, 'edited')
writeFileSync(file, JSON.stringify(now.payload))
const r = python(join(REPO, 'make_reader.py'), t.file, '--hedef', out, '--edits', file, '--retranslate', now.flags.join(), '--langs', 'tr', '--engine', 'mock', '--fallback', 'none')
let texts, page
try {
  page = join(
    out,
    readdirSync(out).find((f) => f.endsWith('.html'))
  )
  const { paragraphs } = JSON.parse(python(join(REPO, 'retranslate.py'), '--paragraphs', page, 'a0-0:0,a0-0:1,a0-0:2,a0-0:3').stdout)
  texts = paragraphs.map((p) => [(p.texts.de || '').normalize('NFC'), p.texts.tr || ''])
} catch {
  texts = 'no page: ' + (r.stdout + r.stderr).slice(-600)
}
check('made', 'the file made again: the changed sentences translated, the split and merged ones as cut, the deleted paragraph gone, the translation by hand, the flagged one anew', texts, [
  ['Erster Satz ist neu. Zweiter Satz ist WRONG hier.', '[tr] Erster Satz ist neu. Zweiter Satz ist right hier.'],
  ['Der zweite. Absatz ist da. Er hat zwei Sätze.', '[tr] Der zweite. [tr] Absatz ist da. [tr] Er hat zwei Sätze.'],
  ['Vierter Absatz bleibt.', 'Dördüncü paragraf kalıyor.'],
  ['Fünfter Absatz ist schlecht.', '[tr] Fünfter Absatz ist schlecht.']
])
// the new file in the place of the old one, in the same browser
if (page) {
  copyFileSync(page, t.file)
  await t.anew()
  const said = () => [...document.querySelectorAll('.pc-n .pc-nt')].map((n) => n.textContent).join(' ')
  await t.soon(said, (v) => v.includes('in the page now'))
  check('applied', 'opened in the same browser: what is in the page leaves the list and a notice says so', [await t.run(said), await t.run(list)], [
    '4 corrections are in the page now.',
    ['flag a0-0:4']
  ])
}
done()
