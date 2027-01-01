// source_line_test.mjs - the line with the source file, "Source file: book.epub; left out: cover, …", stands in the page's display language: after each change of it
// and when the page is opened again. All the parts of a book that document_source.py can leave out. Usage: node source_line_test.mjs <repo>   -> page_test.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { READER, REPO, check, done, makePage, openPage, python } from './page_test.mjs'

const ALL = ['cover', 'title page', 'copyright page', 'contents', 'index', 'bibliography']
const LINES = {
  en: 'Source file: book.epub; left out: cover, title page, copyright page, contents, index, bibliography',
  tr: 'Kaynak dosya: book.epub; alınmayanlar: kapak, iç kapak, künye, içindekiler, dizin, kaynakça',
  de: 'Quelldatei: book.epub; weggelassen: Umschlag, Titelseite, Impressum, Inhaltsverzeichnis, Register, Literaturverzeichnis'
}
// the app's own words for it, put into a page that is built again
const said = python('-c', 'import sys; sys.path.insert(0, sys.argv[1]); import document_source as d; print(d.left_out_note(sys.argv[2:]))', REPO, ...ALL)
const file = makePage({ source: 'Der Garten ist still.\n', args: ['--layout', 'folder'] })
const folder = resolve(file, '..')
const meta = JSON.parse(readFileSync(join(folder, 'meta.json'), 'utf8'))
writeFileSync(join(folder, 'meta.json'), JSON.stringify({ ...meta, footer: 'Source file: book.epub' + said.stdout.trim() }))
const built = python(join(READER, 'build_reader.py'), folder, '--out-dir', folder)
check('built', 'the page is built again with the line', [built.status, built.stderr.slice(-300)], [0, ''])

const t = await openPage({ file })
const line = () => [...document.querySelectorAll('p.muted')].map((e) => e.textContent.split(' · ')[0]).find((x) => x.includes('book.epub'))
const seen = {}
for (const lang of ['tr', 'de', 'en', 'de', 'tr', 'en']) {
  await t.run((l) => void SET.set('uiLang', l), lang)
  const live = await t.soon(line, LINES[lang])
  if (live !== LINES[lang]) seen[lang + ' after the change'] = live
  await t.reload()
  const opened = await t.soon(line, LINES[lang])
  if (opened !== LINES[lang]) seen[lang + ' opened'] = opened
}
check('line', 'the source line and every part that was left out are in the display language, after a change and when the page is opened (the lines that differ)', seen, {})
done()
