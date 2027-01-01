// second_language_test.mjs - the second language of the reading page in its three layouts (Side by Side, Under Each Paragraph, Under Each Sentence) and both
// orders of the two languages (the Turkish text is a real one, sentence for sentence): a word of the German original gives the same in all six: the paragraph's
// key, the meaning, its sentence and translation, the card, a request for a word without a meaning, what Ask AI is told, the flag, Edit Text (a click on the
// original in a line copy edits the original, one on a translation does not). A text's own tab may show another second language than the menu.
// Usage: node second_language_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { check, done, openPage } from './page_test.mjs'

const t = await openPage({
  name: 'b.txt',
  langs: 'tr,en',
  words: true,
  width: 1280,
  height: 900,
  source:
    'Heute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten. Die schwierige Arbeit kommt danach.\n\n- Der Lehrer fragt.\n- Niemand antwortet.\n',
  translation: {
    tr: () =>
      'Bugün zor bir dil öğreniyoruz. Bu her şeyden önce sabır ister.\n\nBahçede birlikte oynuyoruz. Zor iş ondan sonra geliyor.\n\n- Öğretmen soruyor.\n- Kimse cevap vermiyor.\n'
  }
})
await t.run(() => {
  SET.set('uiLang', 'en')
  window.SAID = '' // the newest notice
  const was = note
  window.note = (text) => {
    SAID = text
    return was(text)
  }
  // the n-th place of a word on screen: [the element it stands in, its range]
  window.word = (w, nth = 0) => {
    const places = []
    for (const column of document.querySelectorAll('main .v.on,main .v.side')) {
      const walk = document.createTreeWalker(column, NodeFilter.SHOW_TEXT)
      for (let n; (n = walk.nextNode());) {
        const i = n.nodeValue.indexOf(w)
        if (i < 0 || n.parentElement.closest('.gl') || !n.parentElement.checkVisibility()) continue
        const r = document.createRange()
        r.setStart(n, i)
        r.setEnd(n, i + w.length)
        places.push([n.parentElement, r])
      }
    }
    return places[nth]
  }
  window.openAt = async (w, nth) => {
    const [e, r] = word(w, nth)
    e.scrollIntoView({ block: 'center', behavior: 'instant' })
    await drawn()
    const b = r.getBoundingClientRect()
    WM.close()
    const at = { bubbles: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, detail: 2 }
    e.dispatchEvent(new MouseEvent('dblclick', at))
    await waitFor(() => WM.isOpen())
    await drawn()
    return e
  }
  window.press = (e) => e.dispatchEvent(new MouseEvent('click', { bubbles: true }))
})

// each of these gives the same value in every layout and order
const GIVES = {
  word: async () => {
    WC.clear()
    const e = await openAt('schwierige', 1)
    const box = [wmKey(e), WM.part('w').textContent, WM.part('m')?.textContent || '', /Add Meaning/.test(document.querySelector('.wpop').innerText)]
    const sentence = sentOf(e.closest('.ilc,.s[data-s],[data-p]'), 'schwierige')
    byId('wadd').click()
    await waitFor(() => WC.items.length > 0)
    const card = WC.items[0] || {}
    WM.close()
    return { box, sentence, card: [card.w, card.s, card.lang] }
  },
  request: async () => {
    const e = await openAt('Geduld')
    const add = [...document.querySelectorAll('.wpop button')].find((b) => b.checkVisibility() && /Add Meaning/.test(b.textContent))
    if (!add) return 'no Add Meaning'
    add.click()
    await waitFor(() => WM.requests().length > 0)
    const asked = WM.requests().map((x) => [x.key || x.k, x.w, x.s || x.sentence || ''])
    WM.close()
    const undo = () => [...document.querySelectorAll('.pc-n button')].filter((b) => /Undo/.test(b.textContent))
    await waitFor(() => undo().length > 0)
    undo().forEach((b) => b.click())
    await waitFor(() => WM.requests().length === 0)
    return { key: wmKey(e), asked }
  },
  ask: () => {
    const [e, r] = word('schwierige', 1)
    const place = AI.placeOf({ el: e, range: r, text: 'schwierige' })
    return { language: place.extra.text_language, paragraph: place.extra.paragraph, context: place.context, sections: place.sections.map((s) => s.text) }
  },
  flag: () => {
    const [, r] = word('schwierige', 1)
    getSelection().removeAllRanges()
    getSelection().addRange(r)
    toggleFlag()
    const on = [...flags].join()
    toggleFlag()
    getSelection().removeAllRanges()
    return [on, [...flags].join()]
  },
  list: () => {
    const [e] = word('antwortet')
    return [flagKey(e), sKey(e).split('.')[0]]
  },
  edit: async () => {
    const change = async (from, to) => {
      press(from)
      await waitFor(() => byId('edbox').open, 2000)
      const was = byId('edbox').open && byId('edtext').value
      if (was === false) return was
      byId('edtext').value = to
      byId('edok').click()
      await waitFor(() => !byId('edbox').open)
      await drawn()
      return was
    }
    setEditing(true)
    const was = await change(word('schwierige', 1)[0], 'Die schwere Arbeit kommt danach.')
    const shown = [...document.querySelectorAll('main .v.on,main .v.side')].map((x) => x.innerText).join(' ')
    const out = {
      was,
      'new sentence shown': /schwere Arbeit/.test(shown),
      'old one shown': /schwierige Arbeit/.test(shown),
      'its translation stays': /Zor iş ondan sonra geliyor/.test(shown),
      changed: Object.keys(EDITS).join()
    }
    await change(word('schwere')[0], 'Die schwierige Arbeit kommt danach.')
    Object.keys(EDITS).forEach((k) => delete EDITS[k])
    saveEdits()
    SAID = ''
    press(word('ondan')[0])
    await waitFor(() => SAID !== '' || byId('edbox').open)
    out['a click on the translation'] = [byId('edbox').open, /original language/.test(SAID)]
    if (byId('edbox').open) byId('edbox').close()
    setEditing(false)
    return out
  }
}
const copies = {}
const given = {} // place -> what each of GIVES gave there
for (const [main, side] of [
  ['de', 'tr'],
  ['tr', 'de']
])
  for (const layout of ['sbs', 'p', 's']) {
    const place = `${main}-${side} ${layout}`
    await t.run(
      (main, side, layout) => {
        setLang(main)
        setSide(side)
        SET.set('layout', layout)
      },
      main,
      side,
      layout
    )
    await t.when((main, side, layout) => root.dataset.lang === main && root.dataset.side === side && effLay() === layout, main, side, layout)
    await t.run(async () => void (await settled()))
    // which lines are copies: none side by side, the second language's under a paragraph or a sentence
    copies[place] = await t.run(() =>
      [...new Set([...document.querySelectorAll('main .ilc')].map((x) => x.dataset.ilv + (x.matches('.s') ? ' sentence' : ' block')))].join()
    )
    given[place] = {}
    for (const [name, f] of Object.entries(GIVES)) given[place][name] = await t.run(f)
    await t.shot(`second-${main}-${side}-${layout}`)
  }
check('layouts', 'which lines are copies of the second language: none side by side, blocks under a paragraph, sentences under a sentence', copies, {
  'de-tr sbs': '',
  'de-tr p': 'tr block',
  'de-tr s': 'tr sentence,tr block',
  'tr-de sbs': '',
  'tr-de p': 'de block',
  'tr-de s': 'de sentence,de block'
})
const first = given['de-tr sbs']
const differs = {}
for (const [place, all] of Object.entries(given))
  for (const [name, v] of Object.entries(all)) if (JSON.stringify(v) !== JSON.stringify(first[name])) differs[place + ', ' + name] = v
check('everywhere', 'a word of the original gives the same in all three layouts and both orders (what differs from German | Turkish side by side)', differs, {})

const SENTENCE = 'Die schwierige Arbeit kommt danach.'
const ITS_TRANSLATION = 'Zor iş ondan sonra geliyor.'
check('word', 'a word’s box, its sentence with the translation, and its card', first.word, {
  box: ['a0-0:1', 'schwierige', 'schwierige', false],
  sentence: [SENTENCE, ITS_TRANSLATION, 'tr'],
  card: ['schwierige', SENTENCE, 'de']
})
check(
  'request',
  'a word without a meaning is asked for with its paragraph and sentence',
  first.request,
  (v) => v.key === 'a0-0:0' && v.asked.length === 1 && v.asked[0].includes('Geduld')
)
check(
  'ask',
  'Ask AI is told the language, the paragraph, the sentence and its translation',
  first.ask,
  (v) =>
    v.language === 'de' &&
    v.paragraph === 'a0-0:1' &&
    v.context.includes('Die schwierige Arbeit kommt danach.') &&
    v.sections.some((s) => s.includes('Zor iş ondan sonra geliyor.'))
)
check('flag', '⚑ marks the paragraph and takes the mark off', first.flag, ['a0-0:1', ''])
check('list', 'a list item has the key of its own block', first.list, ['a0-0:3', 'a0-0:3'])
check(
  'edit',
  'Edit Text opens with the original sentence and changes only it; a click on the translation says that only the original can be edited',
  first.edit,
  {
    was: SENTENCE,
    'new sentence shown': true,
    'old one shown': false,
    'its translation stays': true,
    changed: 'a0-0:1',
    'a click on the translation': [false, true]
  }
)

// main Turkish, second German; the text's own tab shows German: its second language is Turkish then, whatever the menu says
await t.run(() => {
  setLang('tr')
  setSide('de')
  SET.set('layout', 'p')
})
await t.when(() => root.dataset.lang === 'tr' && effLay() === 'p')
await t.run(async () => void (await settled()))
const tab = await t.run(() => {
  const a = document.querySelector('main article')
  show(a, 'de')
  const copy = a.querySelector('.ilc')
  const s = copy.querySelector('.s') || copy
  const pair = pairOf(s)
  return { menu: root.dataset.side, copy: copy.dataset.ilv, key: wmKey(s), 'opposite it': [pair.l, pair.t.slice(0, 12)] }
})
check('tab', 'a text whose own tab shows the menu’s second language has the other one under it', tab, {
  menu: 'de',
  copy: 'tr',
  key: 'a0-0:0@tr',
  'opposite it': ['de', 'Heute lernen']
})
done()
