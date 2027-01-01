// page_fixture.mjs - makes a page that several tests open, once for all of them, into the folder MADE of a run of test_all.sh: lesson.html and palettes.html
// (given to the tests as PAGE and PALETTE_PAGE), german and two_words (makePage finds them by what they are made of). A test started alone makes its own.
// Usage: MADE=<folder> node page_fixture.mjs <repo> lesson|palettes|german|two_words
import { copyFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { GERMAN, TWO_WORDS, lesson, makePage, palettePage, sharedPage } from './page_test.mjs'

const { MADE } = process.env
const words = ['--level', 'B1', '--word-show', 'dblclick']
const made = {
  lesson: () => [lesson(), join(MADE, 'lesson.html')],
  palettes: () => [palettePage(), join(MADE, 'palettes.html')],
  german: () => [makePage({ source: GERMAN, name: 'a.txt', words: true }), sharedPage([GERMAN, 'a.txt', 'tr', true, []])],
  two_words: () => [makePage({ source: TWO_WORDS, name: 'a.txt', words: true, args: words }), sharedPage([TWO_WORDS, 'a.txt', 'tr', true, words])]
}
const [page, to] = made[process.argv[3]]()
copyFileSync(page, to + '.part')
renameSync(to + '.part', to) // whole or not there
