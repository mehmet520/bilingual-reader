// second_language_test.mjs - the second language of the reading page in its three layouts (Side by Side, Under Each Paragraph, Under Each Sentence) and both
// orders of the two languages (the Turkish text is a real one, sentence for sentence): a word of the German original gives the same in all six: the paragraph's
// key, the meaning, its sentence and translation, the card, a request for a word without a meaning, what Ask AI is told, the flag, Edit Text (a click on the
// original in a line under the translation edits the original, one on a translation the translation). With three languages the translation is that of the one shown.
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
      'Bugün zor bir dil öğreniyoruz. Bu her şeyden önce sabır ister.\n\nBahçede birlikte oynuyoruz. Zor iş ondan sonra geliyor.\n\n- Öğretmen soruyor.\n- Kimse cevap vermiyor.\n',
    en: () =>
      'Today we learn a difficult language. Above all that needs patience.\n\nWe play together in the garden. The difficult work comes after that.\n\n- The teacher asks.\n- Nobody answers.\n'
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
    for (const column of document.querySelectorAll('main [data-tl=main],main [data-tl=second]')) {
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
    const box = [wmKey(e), WM.boxPart('w').textContent, WM.boxPart('m')?.textContent || '', /Add Meaning/.test(document.querySelector('.wpop').innerText)]
    const sentence = sentOf(e.closest('.s[data-s],[data-p]'), 'schwierige')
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
    TC.flag()
    const on = TC.items().map((x) => x.key + ' ' + x.lang + ' ' + x.quote)
    TC.flag()
    getSelection().removeAllRanges()
    // a word of the translation, wherever its sentence stands
    const [, tr] = word('ondan')
    const id = TC.flag(tr)
    const shown = [...CSS.highlights.get('tc-flag')].map((x) => x.toString()).join()
    TC.remove(id)
    return [on.join(), shown, TC.count()]
  },
  list: () => {
    const [e] = word('antwortet')
    return flagKey(e)
  },
  edit: async () => {
    const change = async (from, to) => {
      press(from)
      const box = () => document.querySelector('.tc-dlg[open]')
      await waitFor(box, 2000)
      if (!box()) return false
      const was = byId('tc-text').value
      byId('tc-text').value = to
      box().querySelector('[data-do=save]').click()
      await waitFor(() => !box())
      await drawn()
      return was
    }
    TC.mode('edit')
    const was = await change(word('schwierige', 1)[0], 'Die schwere Arbeit kommt danach.')
    const shown = [...document.querySelectorAll('main [data-tl=main],main [data-tl=second]')].map((x) => x.innerText).join(' ')
    const out = {
      was,
      'new sentence shown': /schwere Arbeit/.test(shown),
      'old one shown': /schwierige Arbeit/.test(shown),
      'its translation stays': /Zor iş ondan sonra geliyor/.test(shown),
      changed: sent().edits.map((e) => e.k).join()
    }
    await change(word('schwere')[0], 'Die schwierige Arbeit kommt danach.')
    TC.items().forEach((x) => TC.remove(x.id))
    out['a click on the translation'] = await change(word('ondan')[0], 'Zor iş sonra gelir.')
    out['the translation sent'] = sent().translations.map((e) => [e.k, e.lang, e.new].join())
    TC.items().forEach((x) => TC.remove(x.id))
    document.querySelectorAll('.pc-nx').forEach((b) => b.click()) // 'request' presses every Undo it finds
    TC.mode(null)
    return out
  }
}
const lines = {}
const given = {} // place -> what each of GIVES gave there
for (const [main, side] of [
  ['de', 'tr'],
  ['tr', 'de']
])
  for (const layout of ['side', 'paragraph', 'sentence']) {
    const place = `${main}-${side} ${layout}`
    await t.run(
      (main, side, layout) => {
        TL.set({ main: main })
        TL.set({ second: side })
        SET.set('layout', layout)
      },
      main,
      side,
      layout
    )
    await t.when((main, side, layout) => TL.get().main === main && TL.get().second === side && TL.get().shown === layout, main, side, layout)
    await t.run(async () => void (await settled()))
    // what stands under the main language: nothing side by side, the second language's paragraphs or sentences
    lines[place] = await t.run(() =>
      [...new Set([...document.querySelectorAll('main .tl-sub,main .tl-under')].map((x) => TL.textOf(x).lang + (x.matches('.s') ? ' sentence' : ' block')))].join()
    )
    given[place] = {}
    for (const [name, f] of Object.entries(GIVES)) given[place][name] = await t.run(f)
    await t.shot(`second-${main}-${side}-${layout}`)
  }
check('layouts', 'what stands under the main language: nothing side by side, paragraphs under a paragraph, sentences under a sentence', lines, {
  'de-tr side': '',
  'de-tr paragraph': 'tr block',
  'de-tr sentence': 'tr sentence,tr block',
  'tr-de side': '',
  'tr-de paragraph': 'de block',
  'tr-de sentence': 'de sentence,de block'
})
const first = given['de-tr side']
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
check('flag', '⚑ flags the marked word in its paragraph and takes the flag off', first.flag, ['a0-0:1 de schwierige', 'ondan', 0])
check('list', 'a list item has the key of its own block', first.list, 'a0-0:3')
check(
  'edit',
  'Edit Text opens with the original sentence and changes only it; a click on the translation opens its sentence',
  first.edit,
  {
    was: SENTENCE,
    'new sentence shown': true,
    'old one shown': false,
    'its translation stays': true,
    changed: 'a0-0:1',
    'a click on the translation': 'Zor iş ondan sonra geliyor.',
    'the translation sent': ['a0-0:1,tr,Bahçede birlikte oynuyoruz. Zor iş sonra gelir.']
  }
)

// with three languages: the translation of a word's sentence is that of the language shown beside it; with one language on the screen the meaning's language
const beside = await t.run(() => {
  TL.set({ main: 'de', second: 'en', layout: 'paragraph' })
  const sentence = () => TL.cuts(TL.unit(document.querySelector('main article'), 1, 'de'))[1]
  const [, english, l] = sentOf(sentence(), 'schwierige')
  TL.set({ second: null })
  const alone = sentOf(sentence(), 'schwierige').slice(1)
  return [l, english, alone]
})
check('beside', 'the translation is that of the language shown beside the word; with one language on the screen the meaning’s', beside, ['en', 'The difficult work comes after that.', [ITS_TRANSLATION, 'tr']])
done()
