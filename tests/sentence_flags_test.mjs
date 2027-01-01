// sentence_flags_test.mjs - a flag on a sentence stands at the sentence with its words, whatever number the sentence has now: a page opened with flags of an
// earlier version (which cut "am 16. | Dezember" and kept no words) or of an earlier rule; the same for a copy with its flags, for a sentence of the translation
// and for a correction listed in Translation Issues. Usage: node sentence_flags_test.mjs <repo>   -> page_test.mjs
import { check, done, openPage } from './page_test.mjs'

const source =
  '# Bericht\n\nDer Termin ist am 16. Dezember im Amt. Danach gehen wir essen. Zum Schluss lesen wir.\n\nDie erste Zeile. Noch ein Satz.\\\nDie zweite Zeile.\n\nWir warten hier. Dann kommt der Bus.\n'
const tr = () =>
  '# Rapor\n\nRandevu 16 Aralık’ta dairede. Sonra yemeğe gidiyoruz. En sonda okuyoruz.\n\nİlk satır. Bir cümle daha.\\\nİkinci satır.\n\nBurada bekliyoruz. Sonra otobüs geliyor.\n'
const t = await openPage({ source, name: 'bericht.md', translation: { tr } })

// the page opened again with these flags: key -> [the words kept with it, or null; another text's hash instead of the page's own?]
const open = async (kept) => {
  await t.run((kept) => {
    const own = (k) => flagHash(k)
    localStorage.setItem(FK('flags'), JSON.stringify(Object.keys(kept)))
    const hashes = Object.entries(kept).map(([k, [words, other]]) => [k, (other || own(k)) + (words ? '|' + words : '')])
    localStorage.setItem(FK('flagh'), JSON.stringify(Object.fromEntries(hashes)))
  }, kept)
  await t.anew()
  return t.run(() => {
    TL.sentences(true)
    drawFlags()
    const shown = [...document.querySelectorAll('main .v[data-v="de"] .flagged')].map((e) => cleanText(e))
    return { keys: [...flags], shown, stored: JSON.parse(localStorage.getItem(FK('flags'))) }
  })
}
const flagged = (key, text) => ({ keys: [key], shown: [text], stored: [key] })
const DATE = 'Der Termin ist am 16. Dezember im Amt.'
const ALL = DATE + ' Danach gehen wir essen. Zum Schluss lesen wir.'

check('moved', 'the third sentence of an earlier rule is the second one now: the flag goes with its words', await open({ 'a0-0:0.2': ['Danach gehen wir essen.'] }), flagged('a0-0:0.1', 'Danach gehen wir essen.'))
check('joined', 'a piece that is part of a longer sentence now: that sentence', await open({ 'a0-0:0.1': ['Dezember im Amt.'] }), flagged('a0-0:0.0', DATE))
check('begins', 'the first piece of a longer sentence', await open({ 'a0-0:0.0': ['Der Termin ist am 16.'] }), flagged('a0-0:0.0', DATE))
check('same', 'a sentence that did not move keeps its flag', await open({ 'a0-0:0.2': ['Zum Schluss lesen wir.'] }), flagged('a0-0:0.2', 'Zum Schluss lesen wir.'))
check('old', 'a sentence flag of an earlier version, without words, becomes a flag on its paragraph', await open({ 'a0-0:0.2': [null] }), flagged('a0-0:0', ALL))
check('paragraph', 'a flag on a paragraph stays', await open({ 'a0-0:2': [null] }), flagged('a0-0:2', 'Wir warten hier. Dann kommt der Bus.'))
check('line', 'in a paragraph with line breaks the line', await open({ 'a0-0:1.3': ['Die zweite Zeile.'] }), flagged('a0-0:1.1', 'Die zweite Zeile.'))
check('translation', 'a flag on a sentence of the translation', (await open({ 'a0-0:0.0': ['Sonra yemeğe gidiyoruz.'] })).keys, ['a0-0:0.1'])
check('changed', 'the text was corrected since: the flag goes, as before', await open({ 'a0-0:0.1': ['Danach gehen wir essen.', 'x1'] }), { keys: [], shown: [], stored: [] })

// a flag made now keeps the words; a sentence written with Edit Text keeps its flag in a new document
const made = await t.run(async () => {
  flags.clear()
  saveFlags()
  setReview(true)
  sp(srcEl('a0-0:0'))[1].click()
  setReview(false)
  return [[...flags], flagH['a0-0:0.1'].split('|')[1]]
})
check('words', 'a click in Check Translations keeps the words of the sentence', made, [['a0-0:0.1'], 'Danach gehen wir essen.'])
await t.run(async () => {
  const text = 'Dann kommt der Zug.'
  const edit = { old: ['Wir warten hier.', 'Dann kommt der Bus.'], new: [{ t: 'Wir warten hier.', from: [0] }, { t: text, from: [1], changed: true }] }
  localStorage.setItem(FK('edits'), JSON.stringify({ 'a0-0:2': edit }))
  localStorage.setItem(FK('flags'), '["a0-0:2.1"]')
  localStorage.setItem(FK('flagh'), JSON.stringify({ 'a0-0:2.1': flagHash('a0-0:2.1') + '|' + text }))
})
await t.anew()
const edited = await t.run(() => [[...flags], cleanText(flagEls('a0-0:2.1')[0])])
check('edited', 'a flag on a sentence written with Edit Text stays where it is', edited, [['a0-0:2.1'], 'Dann kommt der Zug.'])

// a copy with its flags: the words go along; an old copy has none
const copy = await t.run(async () => {
  localStorage.clear()
  flags.clear()
  flipFlag('a0-0:0.1', (TL.sentences(true), sp(srcEl('a0-0:0'))[1]))
  let saved = null
  const was = FolderChoice.save
  FolderChoice.save = (o, html) => ((saved = html), Promise.resolve(null))
  byId('flagsave').click()
  FolderChoice.save = was
  return JSON.parse(new DOMParser().parseFromString(saved, 'text/html').getElementById('buildinfo').textContent)
})
check('copy', 'Save Copy with Flags… writes the words beside the keys', [copy?.flags, copy?.flagWords], [['a0-0:0.1'], { 'a0-0:0.1': 'Danach gehen wir essen.' }])

// Translation Issues: the key counts the sentences as they were cut when the file was checked
const issues = await t.run(() => {
  const at = (x) => cleanText(issueEl(x))
  return [
    at({ k: 'a0-0:0.3', lang: 'tr', before: 'Yanlış bir cümle.', after: 'En sonda okuyoruz.' }),
    at({ k: 'a0-0:0.2', lang: 'tr', before: 'Sonra yemeğe gidiyoruz.', after: '' }),
    at({ k: 'a0-0:2.1', lang: 'tr', before: 'Yok.', after: 'Hiç yok.' })
  ]
})
check('issues', 'a listed correction leads to its sentence, else to its paragraph', issues, ['En sonda okuyoruz.', 'Sonra yemeğe gidiyoruz.', 'Burada bekliyoruz. Sonra otobüs geliyor.'])
done()
