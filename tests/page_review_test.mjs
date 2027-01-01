// page_review_test.mjs - faults found in a review of the reading page, kept from coming back: search in both languages, the order of Esc, single-key shortcuts,
// the history, the display language on the page's parts; on a phone (SIZE=390,844) the read-aloud options fit on the screen.
// Usage: [THEME=dark] [SIZE=390,844] node page_review_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { HEIGHT, THEME, WIDTH, check, checkSoon, done, lesson, openPage } from './page_test.mjs'

const t = await openPage({ file: lesson(), width: WIDTH, height: HEIGHT })
await t.run((mode) => document.querySelector(`.spm-theme [data-mode="${mode}"]`).click(), THEME)
const settingsOpen = () => SET.isOpen()

async function desktop() {
  const two = await t.run(() => {
    SET.set('two', true)
    return [byId('two').getAttribute('role'), byId('two').checked, document.querySelector('label[for=two]').textContent.trim() === T('Two languages')]
  })
  check('switches', 'Two languages is a switch with its name', two, ['switch', true, true])
  const langs = await t.run(() => {
    readOn(document.querySelector('[data-tl=main] .s'))
    const out = [document.querySelector('header').lang === UIL, RA.element().lang === UIL]
    RA.close()
    return out
  })
  check('uiLang', 'the toolbar and the player say which language their texts are in', langs, [true, true])
  const second = await t.run(() => {
    FIND.search('sabır')
    let inSecond = 0
    const n = FIND.hits()
    for (let i = 0; i < n; i++, FIND.next()) inSecond += !!FIND.currentRange()?.startContainer.parentElement.closest('[data-tl=second]')
    FIND.close()
    return [n, inSecond]
  })
  check('searchSecond', 'Find finds a word of the second language, in its column (matches, in the second column)', second, ([n, side]) => n > 0 && side > 0)

  // Esc closes the panel first; the find bar stays
  await t.run(() => {
    FIND.search('Geduld')
    byId('menubtn').click()
    document.querySelector('.spm-panel [role=tab][data-tab="languages"]').focus()
  })
  await t.when(settingsOpen)
  await t.key('Escape')
  await checkSoon(
    t,
    'escSearch',
    'Esc closes Settings only: the find bar stays with its word, the focus is back on ⚙',
    () => [SET.isOpen(), FIND.isOpen(), FIND.query(), document.activeElement === byId('menubtn')],
    [false, true, 'Geduld', true]
  )
  await t.run(() => void FIND.close())

  const layout = await t.run(() => {
    const press = (target) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true, cancelable: true }))
    const was = TL.get().shown
    SET.set('keys', false)
    document.body.focus()
    press(document)
    const off = TL.get().shown === was
    SET.set('keys', true)
    SET.open('appearance')
    byId('two').focus()
    press(byId('two'))
    SET.close()
    return [off, TL.get().shown === was]
  })
  check('keysOff', 'single-key shortcuts do nothing when they are off, nor while a control in Settings has the focus', layout, [true, true])
  await t.run(() => void TL.set({ layout: 'side' }))
  const cycle = [await t.soon(() => TL.get().shown, 'side')]
  for (const next of ['paragraph', 'sentence', 'side']) {
    await t.run(() => document.activeElement?.blur?.())
    await t.key('v')
    cycle.push(await t.soon(() => TL.get().shown, next))
  }
  const owners = await t.run(() => ['a', 's', 'v'].map((c) => PC.keys.all().find((x) => x.key === c && !x.scope)?.id))
  const clashes = await t.run(() => [PC.keys.conflicts(), PC.keys.misused()])
  check(
    'vCycle',
    'V goes through the three layouts; A is Ask AI’s, S the sticky note’s key; no key does two things',
    [cycle, owners, clashes],
    [
      ['side', 'paragraph', 'sentence', 'side'],
      ['reader.ask', 'stickyNote', 'languages.layout'],
      [[], []]
    ]
  )

  await t.run(() => {
    readOn(document.querySelector('[data-tl=main] .s'))
    document.querySelector('.ra-set').click()
  })
  await t.when(settingsOpen)
  await t.key('Escape')
  const backOnGear = () => [SET.isOpen(), [document.querySelector('.ra-set'), byId('menubtn')].includes(document.activeElement)]
  await checkSoon(t, 'escPset', 'Esc closes the read-aloud options and the focus is back on ⚙', backOnGear, [false, true])

  const history_ = await t.run(() => {
    SET.set('view', 'single')
    const first = RV.current()
    RV.next()
    const moved = RV.current() !== first
    history.back()
    window.FIRST = first
    return moved
  })
  check('history', 'Single Page: a text change goes into the history, Back returns', [history_, await t.soon(() => RV.current() === FIRST, true)], [true, true])
  await t.run(() => {
    RV.show(TEXTS[0])
    FIND.search('Kinder')
  })
  const shown = () => {
    const r = FIND.currentRange()
    return !!r && RV.section().el.contains(r.startContainer) && RV.section().el.checkVisibility()
  }
  await checkSoon(t, 'searchSingle', 'Single Page: a word of another text shows that text', shown, true)
  await t.run(() => {
    FIND.close()
    SET.set('view', 'scroll')
  })
  // (the keyboard's focus is what draws the ring: a real Tab, then the style of the control that has it)
  await t.run(() => byId('menubtn').focus())
  await t.key('Tab')
  const ring = await t.run(() => {
    const e = document.activeElement
    return [e.matches(':focus-visible'), getComputedStyle(e).outlineStyle !== 'none' || getComputedStyle(e).boxShadow !== 'none']
  })
  check('focusRing', 'a control reached with Tab shows a focus ring', ring, [true, true])
}

async function phone() {
  await t.run(() => {
    readOn(document.querySelector('[data-tl=main] .s'))
    document.querySelector('.ra-set').click()
  })
  await t.when(settingsOpen)
  await t.run(async () => void (await settled()))
  const panel = await t.run(() => {
    const p = document.querySelector('.spm-panel')
    const r = p.getBoundingClientRect()
    const row = document.querySelector('.spm-item[data-key=continuous] input')
    return { audio: !!row && p.contains(row) && !row.closest('[role=tabpanel]').hidden, top: r.top, bottom: r.bottom, height: r.height, screen: innerHeight }
  })
  check(
    'phonePanelOk',
    'the read-aloud options are a panel inside the screen, at most 79 % of it, and scroll in themselves',
    panel,
    (v) => v.audio && v.top >= 0 && v.bottom <= v.screen + 1 && v.height <= v.screen * 0.79
  )
  await t.shot(`player-options-phone-${THEME}`)
  await t.key('Escape')
  await checkSoon(t, 'phoneEsc', 'Esc closes it', settingsOpen, false)
}

await (WIDTH >= 700 ? desktop() : phone())
done()
