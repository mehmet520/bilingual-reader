// contents_panel_test.mjs - the reading page's Contents (the contents module icindekiler-modulu, CP; ui-template.md 2): one ☰ (no ⌄ peek button) opens the panel
// in its last state; 📌 Keep Sidebar Open in its head switches between Keep Open (beside the text, ⌃ ⌘ S, remembered) and Peek (over the text, C; closes on a
// chosen text, a click on the text, Esc); in a narrow window only Peek; the notices are the page core's (the Notices setting, ▶ drawn as the page's icon); the
// page's stored Keep Open choice ("navKeep") is carried over once. Usage: node contents_panel_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { check, checkSoon, done, openPage } from './page_test.mjs'

const source =
  '# Erstes Kapitel\n\n## Erster Text\n\nHeute lernen wir eine neue Sprache.\n\n## Zweiter Text\n\nWir spielen im Garten.\n\n# Zweites Kapitel\n\n## Dritter Text\n\nDie Kinder malen Bilder.\n'
const t = await openPage({ source, name: 's.md', langs: '' })
// the panel: kept (beside the text), peek (over it), '' closed
const state = () => CP.state()
// with 📌 (pressed, shown) and the remembered choice
const whole = () => {
  const pin = document.querySelector('.cpm-keep')
  return { panel: CP.state(), pinned: pin?.getAttribute('aria-pressed'), 'pin shown': !!pin?.offsetParent, remembered: SET.get('contentsKeep') }
}
const KEPT = { panel: 'kept', pinned: 'true', 'pin shown': true, remembered: true }
const click = (sel) => t.run((sel) => document.querySelector(sel).click(), sel)

await checkSoon(t, 'start', 'the contents stand beside the text at first', whole, KEPT)
const one = await t.run(() => [
  !!byId('navbtn')?.querySelector('svg'),
  !byId('navpeek'),
  document.querySelectorAll(`header button[aria-controls="${document.querySelector('.cpm-panel').id}"]`).length
])
check('oneButton', 'one ☰ with its icon opens them, no ⌄ beside it', one, [true, true, 1])
const head = await t.run(() => {
  const h = document.querySelector('.cpm-panel .cpm-hd')
  const buttons = [...h.querySelectorAll('.cpm-right button')].filter((b) => b.offsetParent)
  return [h.querySelector('h2')?.textContent, buttons.map((b) => b.className.replace('cpm-btn ', ''))]
})
check('header', 'the panel’s head: Contents, 📌 and ×', head, ['Contents', ['cpm-keep', 'cpm-x']])
await t.shot('contents-kept')

await click('.cpm-keep')
await checkSoon(t, 'pinToPeek', '📌 turns the kept panel into one over the text, and this is remembered', whole, {
  ...KEPT,
  panel: 'peek',
  pinned: 'false',
  remembered: false
})
await t.shot('contents-peek')
await t.run(() => {
  const p = document.querySelector('main p')
  const r = p.getBoundingClientRect()
  const at = { bubbles: true, clientX: r.right - 4, clientY: r.top + 4, button: 0, pointerId: 1, isPrimary: true }
  p.dispatchEvent(new PointerEvent('pointerdown', at))
  p.dispatchEvent(new PointerEvent('pointerup', at))
  p.dispatchEvent(new MouseEvent('click', { ...at, detail: 1 }))
})
await checkSoon(t, 'outside', 'a click on the text closes the panel over it', state, '')
await t.key('c')
await checkSoon(t, 'cKey', 'C opens it over the text', state, 'peek')
await t.run(() => document.querySelectorAll('.cpm-panel a.cpm-a')[1].click())
await checkSoon(t, 'link', 'a chosen text closes it', state, '')
await t.key('s', 2 | 4)
await checkSoon(t, 'ctrlCmdS', '⌃ ⌘ S keeps it beside the text, and this is remembered', whole, KEPT)
await click('.cpm-panel .cpm-x')
await checkSoon(t, 'close', '× closes it and the remembered choice stays', whole, (v) => v.panel === '' && v.remembered === true)
await click('#navbtn')
await checkSoon(t, 'button', '☰ opens it in its last state', state, 'kept')
await click('.cpm-keep')
const esc = [await t.soon(state, 'peek')]
await t.key('Escape')
esc.push(await t.soon(state, ''))
check('esc', 'Esc closes it over the text', esc, ['peek', ''])

// notices: the page core's (4 s + 0.4 s a word; Settings > General > Notices: Longer twice as long, Until Closed stays)
const times = await t.run(() => {
  const ms = (notices, text) => {
    SET.set('notices', notices)
    return String(note(text).ms)
  }
  const out = [ms('standard', 'one two three'), ms('longer', 'one two three'), ms('closed', 'x')]
  SET.set('notices', 'standard')
  const n = note('a')
  out.push(!!n.el.closest('.pc-ns'))
  n.close()
  return out
})
check('notice', 'a notice stays 4 s and 0.4 s a word, twice as long with Longer, until closed with Until Closed', times, ['5200', '10400', 'Infinity', true])
const icon = await t.run(() => {
  const text = note('Press ▶ again.').el.querySelector('.pc-nt')
  return [text.querySelector('use')?.getAttribute('href'), text.querySelector('.sr')?.textContent, text.textContent.includes('▶')]
})
check('icons', '▶ in a notice is the page’s icon with its name for a screen reader', icon, ['#i-play', 'Play', false])

await t.view(800, 860)
await t.when(() => innerWidth === 800)
const narrow = [await t.soon(state, '')]
await click('#navbtn')
narrow.push(await t.soon(whole, (v) => v.panel === 'peek'))
check(
  'narrow',
  'in a narrow window the contents only open over the text, without 📌',
  narrow,
  ([before, v]) => before === '' && v.panel === 'peek' && v['pin shown'] === false
)
await t.shot('contents-narrow-peek')
await t.run(() => {
  localStorage.clear()
  localStorage.setItem('navKeep', '0')
})
await t.reload()
const migrated = await t.run(() => [SET.get('contentsKeep'), localStorage.getItem('reading-page.migrated:navKeep')])
check('migrate', 'the page’s own earlier Keep Open choice is carried over once', migrated, [false, '1'])
done()
