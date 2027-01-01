// word_box_text_test.mjs - what the word's box says and what is made of it: the meaning, a term, an abbreviation, the word's own sentence and its translation,
// Add to Word Cards and the cards written by the worker; the marked words in the text; the level only in How This Page Works.
// Usage: node word_box_text_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FOLDER, READER, REPO, TWO_WORDS, check, checkSoon, done, openPage, openWord, python } from './page_test.mjs'

const t = await openPage({ source: TWO_WORDS, name: 'a.txt', words: true, args: ['--level', 'B1', '--word-show', 'dblclick'], width: 1100, height: 800 })

const levelSaid = () => [howHtml().includes('Translated at level B1.'), document.querySelector('main').innerText.includes('B1 ')]
check('level', 'the level of the translation stands in How This Page Works, not in the text', await t.run(levelSaid), [true, false])
const translated = await t.run(() => document.querySelector('main .v[data-v="tr"] p[data-p="0"]').textContent)
check('trB1', 'the engine was asked for the level', translated, (v) => v.startsWith('[tr:B1]'))
await t.run(() => void CP.close())
await t.when(() => CP.state() === '')

// -- the box
await t.run(() => {
  const k = flagKey(document.querySelector('main .v[data-v="de"] p[data-p="1"]'))
  ;(WORDS.items[k] = WORDS.items[k] || []).unshift({ w: 'Garten', m: 'Ort mit Pflanzen', t: 'bahçe', k: 'term' })
})
await openWord(t, 'Garten', 1)
const term = await t.run(() => [WM.part('m').textContent, WM.part('o').textContent])
check('term', 'a technical term: its equivalent in the translation’s language, then its explanation', term, ['bahçe', 'Ort mit Pflanzen'])
await t.shot('word-window-term')
await openWord(t, 'Geduld')
const offers = await t.run(() => {
  const add = WM.box().querySelector('[data-act="wreqadd"]')
  return [byId('wadd')?.hidden, !!add && !add.hidden]
})
check('noMeaning', 'a word without a meaning offers Add Meaning and no Add to Word Cards (a card needs a meaning)', offers, [true, true])
await openWord(t, 'schwierige')
await t.shot('word-window-with-meaning')
// the parts from top to bottom; those of the scrolling part .wpin in its place (the word stands outside it, beside the close button)
const parts = await t.run(() => {
  const all = [...WM.box().children].flatMap((c) => (c.matches('.wpin') ? [...c.children] : [c]))
  return {
    parts: all.map((c) => [...c.classList].find((x) => x.startsWith('wpop-')) || c.className).join(),
    'line over the example': getComputedStyle(WM.part('x')).borderTopStyle,
    overflow: getComputedStyle(WM.box()).overflow,
    popover: WM.box().matches('[popover]'),
    'ids of its own': document.querySelectorAll('#wpop,#wpopW,#wclose').length
  }
})
check('popOrder', 'the box: the word, its meaning, the sentence’s translation, the example; the page core’s popover, no fixed ids', parts, {
  parts: 'wpop-close,wph,wpop-m,wpop-o,wpop-s,wpop-t,wpop-x,lv',
  'line over the example': 'solid',
  overflow: 'visible',
  popover: true,
  'ids of its own': 0
})

// -- cards
const added = await t.run(() => {
  byId('wadd').click()
  return [CARDS.length, CARDS[0]?.w, CARDS[0]?.lang, byId('mCards').textContent.replace(/\D/g, '')]
})
check('added', 'Add to Word Cards puts the word into the list once, and ⋯ More shows the number', added, [1, 'schwierige', 'de', '1'])
const notices = () => [...document.querySelectorAll('.pc-n .pc-nt')].map((x) => x.textContent)
await checkSoon(t, 'addedNote', 'a notice says what was added', notices, (v) => v.some((x) => x.startsWith('Added to Word Cards: schwierige')))
await t.run(() => void WC.open())
await t.when(() => !!document.querySelector('.cpm-panel .wcl-copy'))
await t.shot('word-cards-list')
await t.run(() => {
  PC.copy = (x) => {
    window.COPIED = x
    return Promise.resolve(true)
  }
  document.querySelector('.cpm-panel .wcl-copy').click()
})
await checkSoon(
  t,
  'copy',
  'Copy for an AI copies the list',
  () => window.COPIED,
  (v) => v.includes('- schwierige (de) — ')
)
// the app's side: reader_cards.py with this list into the page's card file beside the reading file
const request = join(FOLDER, 'request.json')
const items = await t.run(() => CARDS)
writeFileSync(request, JSON.stringify({ page: join(FOLDER, 'a.html'), title: 'a', native: 'tr', engines: ['mock'], items }))
const answer = python(join(REPO, 'reader_cards.py'), request)
const written = (JSON.parse(answer.stdout || '{}').added || []).map((x) => x.split(' ').pop())
check('cards', 'the worker writes the card from the page’s list', written, ['schwierige'])
await t.run(() => {
  WM.close()
  CP.close()
})

// -- the word's sentence and its translation
const sentences = await t.run(() => {
  const of = (text, word) => {
    const p = document.createElement('p')
    p.textContent = text
    return sentOf(p, word)
  }
  return [of('Erster Satz hier. Zweiter Satz mit schwierige Sache! Dritter Satz.', 'schwierige'), of('Erster Satz hier. Zweiter Satz.', 'Garten')]
})
check('sentOf', 'only the sentence with the word, no translation when the numbers of sentences differ; a word in no sentence gives none', sentences, [
  ['Zweiter Satz mit schwierige Sache!', '', ''],
  ['', '', '']
])
// the translation comes from the column shown opposite the word: with a third column "en" on screen it is the English one
const pairs = await t.run(() => {
  const a = document.querySelector('main article')
  const en = a.querySelector(':scope>.v[data-v="tr"]').cloneNode(true)
  en.dataset.v = 'en'
  en.setAttribute('lang', 'en')
  en.classList.remove('side')
  en.querySelectorAll('[data-p]').forEach((p) => {
    p.textContent = 'EN eins. EN zwei.'
    p.removeAttribute('lang')
  })
  a.appendChild(en)
  const was = root.dataset.side
  const p = a.querySelector(':scope>.v[data-v="de"] p[data-p="0"]')
  const show = (lang) => {
    root.dataset.side = lang
    sideOf(a)
  }
  const pair = () => [pairOf(p).l, pairOf(p).t.length > 0]
  show('')
  const none = pair()
  show('en')
  const [, translation, lang] = sentOf(p, 'Geduld')
  show('tr')
  const tr = pair()
  en.remove()
  show(was)
  return [none, [lang, translation], tr]
})
check('pairVis', 'the sentence’s translation is the one of the column shown opposite the word', pairs, [
  ['tr', true],
  ['en', 'EN zwei.'],
  ['tr', true]
])

// -- the marks in the text
const firstWhole = await t.run(() => {
  const p = document.createElement('p')
  p.textContent = 'Hausboot Haus'
  const k = 'zz-0:0'
  const was = srcEl
  document.querySelector('main').append(p)
  window.srcEl = (x) => (x === k ? p : was(x))
  WORDS.items[k] = [{ w: 'Haus', m: 'x' }]
  markWords()
  const marks = [...p.querySelectorAll('.wm')]
  const out = marks.map((m) => [m.textContent, WM.wordOf(m).w])
  delete WORDS.items[k]
  window.srcEl = was
  p.remove()
  return out
})
check('wmMulti', 'a word is marked where it stands whole, also after a longer word that begins with it (Hausboot Haus)', firstWhole, [['Haus', 'Haus']])
const mark = await t.run(() => {
  const w = document.querySelector('main .wm.wm1')
  const rgb = (s) => {
    const v = s
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map(Number)
    return s.startsWith('color(') ? v.map((x) => x * 255) : v
  }
  const light = (c) => {
    const f = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
  }
  const p = w.closest('[data-p]')
  let ground = getComputedStyle(p).backgroundColor
  if (/rgba\(0, 0, 0, 0\)|transparent/.test(ground)) ground = getComputedStyle(document.body).backgroundColor
  const contrast = (color) => {
    const [a, b] = [light(rgb(color)), light(rgb(ground))]
    return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10
  }
  const look = getComputedStyle(w)
  return {
    marks: document.querySelectorAll('main .wm').length,
    stroke: parseFloat(look.webkitTextStrokeWidth),
    word: contrast(look.color),
    text: contrast(getComputedStyle(p).color)
  }
})
check(
  'mark',
  'the first mark of a section is bold by a stroke (it takes no room) and at least as far from the ground as the text, 7:1 or more',
  mark,
  (m) => m.marks >= 1 && m.stroke > 0 && m.word >= 7 && m.word >= m.text
)
// inside the sentence being read every marking (word with a meaning, gloss and its language colours, link) has the highlight's text colour, >= 7:1 on the fill, in
// a light theme, a dark one and Quiet (which colours a coloured sentence's text), with the theme's highlight, a dark fill and a light fill
const highlighted = await t.run(() => {
  const s = [...document.querySelectorAll('main .v.on .s')].find((s) => s.querySelector('.wm'))
  if (!s) return ['no marked sentence']
  const gloss = document.createElement('span')
  gloss.className = 'gl'
  gloss.innerHTML = ' (<span lang="tr">bellek</span> <a href="#x">x</a>)'
  s.appendChild(gloss)
  const rgb = (s) => {
    const v = s.match(/[\d.]+/g).map(Number)
    return s.startsWith('color(') ? v.slice(0, 3).map((x) => x * 255) : v.slice(0, 3)
  }
  const highlight = (o) => {
    let p = PALS.find((p) => p.id === 't')
    if (!p) PALS.push((p = { id: 't', name: 'Test' }))
    Object.assign(p, pvals(CF), o)
    palWrite()
    palSelect('t')
  }
  const bad = []
  for (const theme of ['ivory', 'night', 'quiet'])
    for (const fill of ['auto', '#1b2433', '#fff3b0']) {
      root.dataset.theme = theme
      highlight({ fill })
      spText()
      ttsHi({ el: s })
      const text = rgb(getComputedStyle(s).color)
      const f = fillHex(eff())
      const alpha = f.length > 7 ? parseInt(f.slice(7, 9), 16) / 255 : 1
      const ground = cssRgb(cv('--bg')).map((v, i) => Math.round(hexRgb(f)[i] * alpha + v * (1 - alpha)))
      for (const e of s.querySelectorAll('*')) {
        if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue
        const c = rgb(getComputedStyle(e).color)
        if (c.join() !== text.join() || ctr(c, ground) < 7) bad.push(`${theme} ${fill} ${e.className} ${ctr(c, ground).toFixed(2)}`)
      }
    }
  ttsHi(null)
  gloss.remove()
  palSelect('original')
  delete root.dataset.theme
  return bad.slice(0, 5)
})
check(
  'hlMarked',
  'in the sentence being read every marked part has the highlight’s text colour, at least 7:1, in three themes with three fills',
  highlighted,
  []
)

// -- abbreviations, several explanation languages, HTML in the text
const abbreviations = await t.run(() =>
  [
    { w: 'DRAM', k: 'abbr', al: 'en', e: 'Dynamic Random-Access Memory', m: 'Dynamischer Speicher', t: 'dinamik bellek' },
    { w: 'Kfz', k: 'abbr', al: 'de', e: 'kraftfahrzeug', m: 'Kraftfahrzeug', t: 'motorlu taşıt' },
    { w: 'Kfz', k: 'abbr', m: 'Kraftfahrzeug', t: 'Kraftfahrzeug' }
  ].map((e) => WM.abbrText(e, LANGS[0]))
)
check(
  'abbrBox',
  'an abbreviation: its own expansion first, then the text’s language, then the translation; one that says the same is left out',
  abbreviations,
  ['Dynamic Random-Access Memory · Dynamischer Speicher · dinamik bellek', 'Kraftfahrzeug · motorlu taşıt', 'Kraftfahrzeug']
)
const order = await t.run(() => {
  const was = WORDS.langs
  const now = (langs, ui) => {
    WORDS.langs = langs
    setUIL(ui)
    return WM.order().join()
  }
  const out = [now(['tr', 'en'], 'en'), now(['tr', 'en'], 'tr'), now(['tr'], 'en')]
  WORDS.langs = was
  return out
})
check('langOrder', 'of several explanation languages the display language’s stands first', order, ['en,tr', 'tr,en', 'tr'])
const INLINE = 'import sys; sys.path.insert(0, sys.argv[1]); import reader_page as r; print(r.inline("HfO<sub>2</sub> <b>x</b> <sub class=a>3</sub>"))'
const inline = python('-c', INLINE, READER).stdout.trim()
check(
  'inlineHtml',
  'HTML in a text stays text, only <sub> and <sup> without attributes are shown as such',
  inline,
  'HfO<sub>2</sub> &lt;b&gt;x&lt;/b&gt; &lt;sub class=a&gt;3&lt;/sub&gt;'
)
done()
