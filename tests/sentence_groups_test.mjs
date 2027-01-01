// sentence_groups_test.mjs - colours by sentence in a file with several texts: every text gets its sentence groups, also when its sentences were first wrapped
// while a later text (a paragraph with line breaks) was laid out; the sentence read and its counterpart are both framed. Light and dark.
// Usage: node sentence_groups_test.mjs <repo> [folder for screenshots]   -> page_test.mjs
import { check, done, lesson, openPage } from './page_test.mjs'

const t = await openPage({ file: lesson(), width: 1100, height: 900 })
for (const mode of ['light', 'dark']) {
  await t.run((mode) => {
    document.querySelector(`.spm-theme [data-mode="${mode}"]`).click()
    setCol('s')
  }, mode)
  const groups = () =>
    [...document.querySelectorAll('article')].map((a) => ['[data-tl=main] p.tl-has-s', '[data-tl=main] .tl-split', '[data-tl=main] span.s[data-g]'].map((sel) => a.querySelectorAll(sel).length))
  const whole = (v) => v.length > 1 && v.every(([wrapped, grouped, sentences]) => wrapped === 0 || (grouped === wrapped && sentences > 0))
  check(
    mode,
    `${mode}: in every text each paragraph split into sentences has its groups (paragraphs, grouped ones, sentences)`,
    await t.soon(groups, whole),
    whole
  )
  await t.shot(`colours-by-sentence-${mode}`)
  const frames = await t.run(() => {
    const e = document.querySelector('article [data-tl=main] p.tl-split span.s[data-g="1"]')
    e.scrollIntoView({ block: 'center' })
    ttsHi({ el: e })
    const all = hlBox.filter((b) => b.classList.contains('hlf'))
    const mates = all.filter((b) => b.classList.contains('hlf2'))
    return [all.length - mates.length, mates.length, !!mates[0]?.querySelector('.hfr') && !mates[0].querySelector('.hfr').getAttribute('stroke-dasharray')]
  })
  check(
    mode + 'Frame',
    `${mode}: the sentence read and its counterpart are framed, both with a solid line`,
    frames,
    ([own, mates, solid]) => own > 0 && mates > 0 && solid
  )
  await t.shot(`highlight-both-columns-${mode}`)
  await t.run(() => void ttsHi(null))
}
done()
