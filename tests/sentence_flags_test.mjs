// sentence_flags_test.mjs - the flags and text edits of versions before Corrections are taken over once (the keys flags, flagh, edits of this browser, and the copies
// that carry them inside): a flag on a sentence stands at the sentence with its words, whatever number the sentence has now (an earlier version cut
// "am 16. | Dezember" and kept no words); the same for a sentence of the translation and for a correction of the second engine's check. The old
// keys stay, because a page of an earlier version goes on with them: what it adds later comes over too, what is removed here does not come back. Usage: node sentence_flags_test.mjs <repo>   -> page_test.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { REPO, check, done, emptyStorage, fillStorage, openPage, python } from './page_test.mjs'

const source =
  '# Bericht\n\nDer Termin ist am 16. Dezember im Amt. Danach gehen wir essen. Zum Schluss lesen wir.\n\nDie erste Zeile. Noch ein Satz.\\\nDie zweite Zeile.\n\nWir warten hier. Dann kommt der Bus.\n\n① Öffnen Sie **die Tür**. ② Gehen Sie hinein.\n'
const tr = () =>
  '# Rapor\n\nRandevu 16 Aralık’ta dairede. Sonra yemeğe gidiyoruz. En sonda okuyoruz.\n\nİlk satır. Bir cümle daha.\\\nİkinci satır.\n\nBurada bekliyoruz. Sonra otobüs geliyor.\n\n① Kapıyı açın. ② İçeri girin.\n'
const t = await openPage({ source, name: 'bericht.md', translation: { tr } })

// what a flag hangs on is the same number on the page and in the app (reading_stamps.py): bold words, line breaks, circled numbers, two languages
const onPage = await t.run(() =>
  Object.fromEntries([...document.querySelectorAll('article .v[data-v="de"] [data-p]')].map((e) => [flagKey(e), flagHash(flagKey(e))]))
)
check('stamps', 'the app finds the same stamp for every paragraph', JSON.parse(python(REPO + '/reading_stamps.py', t.file).stdout), onPage)

// what the page has now: each record as "key.sentence@language", the flagged words as they are underlined
const state = () =>
  t.run(async () => {
    await settled()
    const name = (x) => x.key + (x.sentence == null ? '' : '.' + x.sentence) + '@' + x.lang + (x.kind === 'edit' ? ' edit' : '')
    return {
      keys: TC.items().map(name),
      shown: [...(CSS.highlights.get('tc-flag') || [])].map((r) => r.toString().replace(/\s+/g, ' ').trim())
    }
  })
// the page opened again with these flags: key -> [the words kept with it, or null; another text's hash instead of the page's own?]
const open = async (kept) => {
  await t.run((kept) => {
    localStorage.clear()
    localStorage.setItem(FK('flags'), JSON.stringify(Object.keys(kept)))
    const hashes = Object.entries(kept).map(([k, [words, other]]) => [k, (other || flagHash(k.split('.')[0])) + (words ? '|' + words : '')])
    localStorage.setItem(FK('flagh'), JSON.stringify(Object.fromEntries(hashes)))
  }, kept)
  await t.anew()
  return state()
}
const flagged = (key, ...shown) => ({ keys: [key], shown })
const DATE = 'Der Termin ist am 16. Dezember im Amt.'

check('moved', 'the third sentence of an earlier rule is the second one now: the flag goes with its words', await open({ 'a0-0:0.2': ['Danach gehen wir essen.'] }), flagged('a0-0:0.1@de', 'Danach gehen wir essen.'))
check('joined', 'a piece that is part of a longer sentence now: that sentence', await open({ 'a0-0:0.1': ['Dezember im Amt.'] }), flagged('a0-0:0.0@de', DATE))
check('begins', 'the first piece of a longer sentence', await open({ 'a0-0:0.0': ['Der Termin ist am 16.'] }), flagged('a0-0:0.0@de', DATE))
check('same', 'a sentence that did not move keeps its flag', await open({ 'a0-0:0.2': ['Zum Schluss lesen wir.'] }), flagged('a0-0:0.2@de', 'Zum Schluss lesen wir.'))
check('old', 'a sentence flag of an earlier version, without words, becomes a flag on its paragraph', await open({ 'a0-0:0.2': [null] }), flagged('a0-0:0@de'))
check('paragraph', 'a flag on a paragraph stays', await open({ 'a0-0:2': [null] }), flagged('a0-0:2@de'))
check('line', 'in a paragraph with line breaks the line', await open({ 'a0-0:1.3': ['Die zweite Zeile.'] }), flagged('a0-0:1.1@de', 'Die zweite Zeile.'))
check('translation', 'a flag on a sentence of the translation stands there', await open({ 'a0-0:0.0': ['Sonra yemeğe gidiyoruz.'] }), flagged('a0-0:0.1@tr', 'Sonra yemeğe gidiyoruz.'))
check('changed', 'the text was translated again since: the flag goes, as before', await open({ 'a0-0:0.1': ['Danach gehen wir essen.', 'x1'] }), { keys: [], shown: [] })

// a flag and an edit in the same paragraph; an edit whose sentences were kept without their circled numbers, beside a bold word; broken ones are kept aside
const MINE = {
  'a0-0:2': { old: ['Wir warten hier.', 'Dann kommt der Bus.'], new: [{ t: 'Wir warten hier.', from: [0] }, { t: 'Dann kommt der Zug.', from: [1], changed: true }] },
  'a0-0:3': { old: ['Öffnen Sie die Tür.', 'Gehen Sie hinein.'], new: [{ t: 'Öffnen Sie die Tür.', from: [0] }, { t: 'Gehen Sie hinaus.', from: [1], changed: true }] },
  'a0-0:9': { old: ['Stand einmal hier.'], new: [{ t: 'Stand hier.', from: [0], changed: true }] },
  'a0-0:1': { old: 'broken' }
}
await t.run((edits) => {
  localStorage.clear()
  localStorage.setItem(FK('edits'), JSON.stringify(edits))
  localStorage.setItem(FK('flags'), '["a0-0:2.1"]')
  localStorage.setItem(FK('flagh'), JSON.stringify({ 'a0-0:2.1': flagHash('a0-0:2') + '|Dann kommt der Zug.' }))
}, MINE)
await t.anew()
check('edited', 'the text edits are taken over, with a flag on a sentence written in one; one whose text is gone waits in the list', await state(), {
  keys: ['a0-0:2@de edit', 'a0-0:2.1@de', 'a0-0:3@de edit', 'a0-0:9@de edit'],
  shown: ['Dann kommt der Zug.']
})
const drawn = await t.run(() => {
  const p = (n) => paraOf('a0-0:' + n, 'de')
  const broken = Object.keys(localStorage).filter((k) => k.startsWith(FK('edits') + '.unreadable')).length
  return [cleanText(p(2)), p(3).textContent.replace(/\s+/g, ' ').trim(), p(3).querySelector('strong')?.textContent, broken]
})
check('drawn', 'the paragraphs show them, bold words and circled numbers stay, the broken one is kept aside', drawn, [
  'Wir warten hier. Dann kommt der Zug.',
  '① Öffnen Sie die Tür. Gehen Sie hinaus.',
  'die Tür',
  1
])
const sentNow = await t.run(() => sent().edits.map((e) => [e.k, e.old.join('|'), e.new.map((n) => n.t + (n.changed ? '*' : '')).join('|')]))
check('sent', 'the app gets them in the form it knows, without the one that stands nowhere', sentNow, [
  ['a0-0:2', 'Wir warten hier.|Dann kommt der Bus.', 'Wir warten hier.|Dann kommt der Zug.*'],
  ['a0-0:3', '① Öffnen Sie die Tür.|② Gehen Sie hinein.', '① Öffnen Sie die Tür.|Gehen Sie hinaus.*']
])
// one is removed here, and the page of the earlier version, still in the browser, flags another place and changes an edit
const old = (k) => t.run((k) => localStorage.getItem(FK(k)), k)
const before_ = [await old('flags'), await old('edits')]
await t.run(() => TC.remove('a0-0:3@de'))
await t.anew()
const once = [(await state()).keys, [await old('flags'), await old('edits')].join() === before_.join()]
await t.run((edits) => {
  localStorage.setItem(FK('flags'), '["a0-0:2.1","a0-0:0"]')
  edits['a0-0:2'].new[1].t = 'Dann kommt das Taxi.'
  localStorage.setItem(FK('edits'), JSON.stringify(edits))
}, MINE)
await t.anew()
check('once', 'taken over once: what is removed here stays away, the old keys stay, and what the former page adds or changes comes over', [...once, (await state()).keys, await t.run(() => cleanText(paraOf('a0-0:2', 'de')))], [
  ['a0-0:2@de edit', 'a0-0:2.1@de', 'a0-0:9@de edit'],
  true,
  ['a0-0:0@de', 'a0-0:2@de edit', 'a0-0:2.1@de', 'a0-0:9@de edit'],
  'Wir warten hier. Dann kommt das Taxi.'
])

// a full storage: nothing is lost, the old keys stay for the next opening
await t.run(() => {
  localStorage.clear()
  localStorage.setItem(FK('flags'), '["a0-0:2"]')
})
await t.run(fillStorage)
await t.anew()
check('full', 'no room for the new record: the flag shows, and is not taken as kept', [(await state()).keys, await t.run(() => localStorage.getItem(TC.storageKey))], [['a0-0:2@de'], null])
await t.run(emptyStorage)
await t.anew()
check('room', 'with room again it is kept', [(await state()).keys, await t.run(() => Object.keys(JSON.parse(localStorage.getItem(TC.storageKey)).items))], [['a0-0:2@de'], ['a0-0:2@de']])
await t.run(() => localStorage.clear())
await t.anew()

// a flag made now keeps the words of its sentence
const made = await t.run(() => {
  TC.mode('flag')
  sp(paraOf('a0-0:0', 'de'))[1].click()
  TC.mode(null)
  return TC.items().map((x) => [x.key, x.sentence, x.quote])
})
check('words', 'a click with Flag Text on keeps the words of the sentence', made, [['a0-0:0', 1, 'Danach gehen wir essen.']])

// copies: a new one carries the lists of the app and the records themselves; one of an earlier version its flags and edits; opened in another browser they are there
const info = (html) => JSON.parse(html.match(/<script type="application\/json" id="buildinfo">(.*?)<\/script>/s)[1])
const copy = info(await t.run(() => correctedHtml()))
check('copy', 'Save Copy with Corrections… writes the flags as before, and the records', [copy.flags, copy.flagWords, Object.keys(copy.corrections)], [
  ['a0-0:0.1'],
  { 'a0-0:0.1': 'Danach gehen wir essen.' },
  ['a0-0:0@de.1']
])
const html = readFileSync(t.file, 'utf8')
const asCopy = async (more) => {
  await t.run(() => localStorage.clear())
  writeFileSync(t.file, html.replace(/(id="buildinfo">)(.*?)(<\/script>)/s, (_, a, b, c) => a + JSON.stringify({ ...JSON.parse(b), ...more }) + c))
  await t.anew()
  return (await state()).keys
}
const before = { flags: ['a0-0:0.1'], flagWords: { 'a0-0:0.1': 'Danach gehen wir essen.' } }
check('old copy', 'a copy of an earlier version with its flags', await asCopy(before), ['a0-0:0.1@de'])
await t.run(() => TC.remove(TC.items()[0].id))
await t.anew()
check('removed', 'a flag of the copy that was removed does not come back', (await state()).keys, [])
const edits = [{ k: 'a0-0:2', old: MINE['a0-0:2'].old, new: MINE['a0-0:2'].new }]
check('old changes', 'a copy of an earlier version with its changes, with word lists or without', [await asCopy({ edits }), await asCopy({ edits: { edits, words: {} } })], [
  ['a0-0:2@de edit'],
  ['a0-0:2@de edit']
])
check('new copy', 'a copy with its records', await asCopy(copy), ['a0-0:0.1@de'])
writeFileSync(t.file, html)

// Second-Engine Check: the key counts the sentences as they were cut when the file was checked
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
