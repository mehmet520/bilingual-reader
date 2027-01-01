// ai_questions_test.mjs - Ask AI on the reading page (a German text with Turkish, English, Spanish and Dutch): the six ready questions for a language learner,
// all of them at every place in one order, the ones that suit what is marked recommended; their texts in every language of the page and of the interface, with and
// without the reader's level; what the three ways (Save for the AI, Ask ChatGPT, Copy) tell the AI about the page and the level; the default question; the answer
// styles; the list in Settings > AI. Usage: node ai_questions_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { SHOTS, check, done, openPage } from './page_test.mjs'

const source =
  'Gestern musste ich einen Bericht schreiben. Mein Chef wollte ihn bis Mittag haben.\n' +
  '\nWir spielen gemeinsam im Garten. Danach essen wir zusammen.\n'.repeat(12)
const t = await openPage({ source, name: 'Bericht.txt', langs: 'tr,en,es,nl' })
await t.run(() => {
  SET.set('uiLang', 'en')
  window.dlg = () => document.querySelector('dialog.aib-dlg[open],dialog[open]')
  window.URLS = []
  window.open = (u) => (URLS.push(u), {})
  // marks a part of the first German paragraph (nothing: the paragraph being read)
  window.markIt = (text) => {
    getSelection().removeAllRanges()
    const p = document.querySelector('main .v[data-v="de"] [data-p]')
    p.scrollIntoView({ block: 'center' })
    if (!text) return
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
    const nodes = [] // [text node, where it begins in the paragraph]
    let whole = ''
    for (let n; (n = walk.nextNode()); whole += n.nodeValue) nodes.push([n, whole.length])
    const i = whole.indexOf(text)
    if (i < 0) throw new Error('not found: ' + text)
    const at = (k) => {
      const [n, from] = [...nodes].reverse().find((x) => x[1] <= k)
      return [n, k - from]
    }
    const r = document.createRange()
    r.setStart(...at(i))
    const [last, offset] = at(i + text.length - 1)
    r.setEnd(last, offset + 1)
    getSelection().addRange(r)
  }
})
const PLACES = {
  word: 'Bericht',
  phrase: 'einen Bericht',
  sentence: 'Gestern musste ich einen Bericht schreiben.',
  paragraph: 'Gestern musste ich einen Bericht schreiben. Mein Chef wollte ihn bis Mittag haben.',
  nothing: ''
}
const ask = async (text) => {
  await t.run((text) => {
    markIt(text)
    AI.ask('save')
  }, text)
  await t.when(() => !!dlg()?.querySelector('.aib-q'))
  await t.frames()
}
const close = async () => {
  await t.run(() => {
    dlg()?.querySelector('.aib-no')?.click()
    document.querySelectorAll('.pc-n').forEach((n) => n.remove())
  })
  await t.when(() => !dlg())
  await t.frames()
}
const press = (sel) => t.run((sel) => dlg().querySelector(sel).click(), sel)
// what the AI would get, once it is there
const sent = async () => {
  await t.when(() => !!AI.lastCopy)
  return t.run(() => AI.lastCopy)
}
const forget = () => t.run(() => void (AI.lastCopy = ''))

// -- the row of questions for each kind of place, * a recommended one, and the answer styles
const rows = {}
let styles
for (const [place, text] of Object.entries(PLACES)) {
  await ask(text)
  rows[place] = await t.run(() => [...dlg().querySelectorAll('.aib-q')].map((b) => b.textContent + (b.matches('.aib-suits') ? '*' : '')).join())
  if (place === 'word') styles = await t.run(() => [...dlg().querySelectorAll('.aib-chip')].map((b) => b.textContent.replace('✓ ', '')).join())
  await close()
}
const FOR_WORDS = 'Simpler,Grammar,Word map*,Five sentences*,Short story*,My turn'
const FOR_TEXT = 'Simpler*,Grammar,Word map*,Five sentences,Short story,My turn'
check('row', 'the six ready questions stand at every place in one order, the fitting ones recommended (*)', rows, {
  word: FOR_WORDS,
  phrase: FOR_WORDS,
  sentence: 'Simpler*,Grammar*,Word map,Five sentences,Short story,My turn',
  paragraph: FOR_TEXT,
  nothing: FOR_TEXT
})
check('styles', 'three styles of an answer', styles, 'Briefly,In detail,With an example')
// 6 questions x 4 kinds of place x 5 languages x with and without a level x 3 display languages
const texts = await t.run(() => {
  const bad = []
  let n = 0
  const aboutLevel = /level|seviye|Niveau/i
  for (const ui of ['en', 'tr', 'de']) {
    SET.set('uiLang', ui)
    for (const lang of LANGS) {
      for (const level of ['', 'B1']) {
        SET.set('level.' + lang, level)
        const p = document.querySelector(`main .v[data-v="${lang}"] [data-p]`)
        for (const kind of ['word', 'phrase', 'sentence', 'paragraph'])
          for (const q of AI.questions({ el: p, text: 'x', kind })) {
            n++
            const faults = {
              unfilled: /[{}]|  | [.,;:)]|undefined/.test(q.text),
              'no language': !q.text.includes(langName(lang)),
              'wrong level': q.text.includes('(B1)') !== (level === 'B1' && aboutLevel.test(q.text)),
              'no level': q.id !== 'grammar' && !aboutLevel.test(q.text)
            }
            for (const [fault, is] of Object.entries(faults)) if (is) bad.push([fault, ui, lang, level, kind, q.id, q.text.slice(0, 90)].join(' | '))
          }
      }
      SET.set('level.' + lang, '')
    }
  }
  SET.set('uiLang', 'en')
  return [n, bad.slice(0, 3)]
})
check('texts', 'every question names the language and the level when it is set, and nothing in it is left unfilled (texts read, the faulty ones)', texts, [
  720,
  []
])

// -- Settings > AI: the same six, with texts that hold for every file: no language, no placeholder
await t.run(() => {
  SET.set('level.de', 'B1')
  SET.open('ai')
})
await t.when(() => !!document.querySelector('.spm-panel [data-list="questions"] .aib-li'))
const list = await t.run(() => {
  const names = (kind) => [...document.querySelectorAll(`.spm-panel [data-list="${kind}"] .aib-lname`)].map((x) => x.textContent).join()
  const filled = [...document.querySelectorAll('.spm-panel [data-list="questions"] textarea')].map((x) => x.value).filter((v) => !v || /[{}]|German|B1/.test(v))
  const out = [names('questions'), filled, names('styles')]
  SET.close()
  return out
})
check('list', 'Settings > AI lists the same questions and styles; their texts name no language and no level', list, [
  'Simpler,Grammar,Word map,Five sentences,Short story,My turn',
  [],
  'Briefly,In detail,With an example'
])

// -- what the AI is told on the three ways, with a level (German B1) and without one
const ABOUT = 'This is a reading file with translations; the reader is learning the language of the text.'
const LEVEL = "The reader's level: German B1."
const NO_LEVEL = "The reader's level is not known"
const BUILD = 'In translations show how the language of the text builds the expression'
const ways = async () => {
  const out = {}
  for (const way of ['save', 'send', 'copy']) {
    await forget()
    if (way === 'copy')
      await t.run(() => {
        markIt('Bericht')
        AI.ask('copy')
      })
    else {
      await ask('Bericht')
      await press('.aib-q[data-q="five"]')
      await press(`[data-act="${way}"]`)
    }
    out[way] = await sent()
    await close()
  }
  return out
}
const withLevel = await ways()
await t.run(() => void SET.set('level.de', ''))
const without = await ways()
// what is missing in a text, or what should not stand in it
const missing = (text, has, hasNot) => [...has.filter((s) => !text.includes(s)), ...hasNot.filter((s) => text.includes(s)).map((s) => 'not: ' + s)]
const faults = {}
for (const way of ['save', 'send', 'copy']) {
  faults[way] = missing(withLevel[way], [ABOUT, LEVEL, BUILD], [NO_LEVEL])
  faults[way + ', no level'] = missing(without[way], [ABOUT, NO_LEVEL, BUILD], [LEVEL])
}
const urls = await t.run(() => URLS.map((u) => decodeURIComponent(u.replace(/\+/g, ' '))))
faults['the tab of ChatGPT'] = [urls.length, urls[0]?.includes(LEVEL)] // opened once; after that the text is on the clipboard for the open tab
const nothing = Object.fromEntries(Object.keys(faults).map((k) => [k, []]))
check('ways', 'every way tells the AI about the page and the reader’s level, or that it is not known (what is missing)', faults, {
  ...nothing,
  'the tab of ChatGPT': [1, true]
})
const asked = { level: [], none: [] }
for (const way of ['save', 'send']) {
  asked.level.push(...missing(withLevel[way], ['Write five sentences in German with the marked word', 'at my level (B1)'], []))
  asked.none.push(...missing(without[way], ['at my level. Each shows'], []))
}
check('asked', 'the chosen question is in it, with the level in words when it is known (what is missing)', asked, { level: [], none: [] })

// -- the default question fits what is marked; My turn is answered in the chat, whatever the answer file setting says
const defaults = {}
for (const place of ['word', 'sentence', 'paragraph', 'nothing']) {
  await forget()
  await ask(PLACES[place])
  await press('[data-act="send"]')
  defaults[place] = ((await sent()).match(/Question: (.*)/) || [])[1]
  await close()
}
defaults['in a file'] = await t.run(() => {
  markIt('Mein Chef wollte ihn bis Mittag haben.')
  return AI.preamble(AI.target()).includes('What does the marked')
})
const ABOUT_PARAGRAPH = 'What does the marked paragraph mean, and how are its sentences built?'
check('def', 'without a question of the reader the default one fits what is marked', defaults, {
  word: 'What does the marked word mean here, and how is it formed?',
  sentence: 'What does the marked sentence mean, and how is it built?',
  paragraph: ABOUT_PARAGRAPH,
  nothing: ABOUT_PARAGRAPH,
  'in a file': true
})
const turn = {}
for (const question of ['turn', 'map']) {
  await t.run(() => void (AI.lastRecord = ''))
  await ask('Bericht')
  await press(`.aib-q[data-q="${question}"]`)
  await t.frames()
  const said = await t.run(() => !dlg().querySelector('.aib-only').hidden)
  await press('[data-act="save"]')
  await t.when(() => !!AI.lastRecord)
  turn[question] = [said, await t.run(() => (AI.lastRecord.match(/answer_mode: .*/) || [])[0])]
  await close()
}
check('turn', 'My turn is answered in the chat and the window says so; the others go into the answer file', turn, {
  turn: [true, 'answer_mode: chat'],
  map: [false, 'answer_mode: html']
})

if (SHOTS) {
  await t.run(() => void SET.set('level.de', 'B1'))
  for (const [width, height] of [
    [1280, 860],
    [390, 844]
  ])
    for (const mode of ['light', 'dark']) {
      await t.view(width, height, width < 500, 2)
      await t.run((mode) => void SET.set('theme', { ...SET.get('theme'), mode }), mode)
      for (const place of ['word', 'sentence', 'paragraph']) {
        await ask(PLACES[place])
        if (place === 'word') await press('.aib-q[data-q="map"]')
        await t.run(async () => void (await settled()))
        await t.shot(`ask-${place}-${width}-${mode}`)
        await close()
      }
    }
}
done()
