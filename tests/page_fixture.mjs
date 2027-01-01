// page_fixture.mjs - a page several tests open, made once for all of them (test_all.sh gives it to them as PAGE or PALETTE_PAGE; a test started alone makes its
// own). Usage: node page_fixture.mjs <repo> lesson|palettes <the .html to write>
import { copyFileSync } from 'node:fs'
import { lesson, palettePage } from './page_test.mjs'

const [what, to] = process.argv.slice(3)
copyFileSync({ lesson, palettes: palettePage }[what](), to)
