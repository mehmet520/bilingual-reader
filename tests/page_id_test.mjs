// page_id_test.mjs - the lasting id of a reading file (<meta name="page-id">, buildinfo "page_id", meta.json "page_id" in the folder layout): a file made for the
// first time gets one, another file another one; made again (both layouts), translated again, with Edit Text applied and in the copies saved from the page it stays;
// a file made before it had one gets one when it is made again; build_reader.py over its own file keeps it. Mock engine, a hidden browser (browser.mjs).
// A page that opens in a layout of its own (settings "layout") keeps that too when it is made again.
// Usage: node page_id_test.mjs <repo>   -> last line JSON {"ok": bool, ...}
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { browser } from '../vendor/sayfa-cekirdegi/tests/browser.mjs'

const K = resolve(process.argv[2]), T = mkdtempSync(join(tmpdir(), 'page-id-'))
const PY = process.env.OKUMA_PYTHON || join(process.env.HOME, 'Agent-Works/00_Ortak/python3'), READER = process.env.OKUMA_READER || join(K, 'vendor/bilingual-reader/scripts')
const env = (layout) => ({ ...process.env, OKUMA_CACHE: 'off', OKUMA_SESSIZ: '1', OKUMA_LAYOUT: layout, OKUMA_READER: READER })
const make = (layout, ...a) => spawnSync(PY, [join(K, 'make_reader.py'), ...a, '--engine', 'mock', '--fallback', 'none'], { env: env(layout), encoding: 'utf8', timeout: 300000 })
const files = (d) => existsSync(d) ? readdirSync(d, { recursive: true }).filter((f) => f.endsWith('.html')).sort().map((f) => join(d, f)) : []
// the id where it stands: in the page's head, in buildinfo; "differ" when the two are not the same
const idOf = (t) => { const m = (t.match(/<meta name="page-id" content="([^"]*)">/) || [])[1], b = JSON.parse((t.match(/<script type="application\/json" id="buildinfo">([^]*?)<\/script>/) || [, '{}'])[1]).page_id; return m === b ? m || 'none' : `differ: ${m} ${b}` }
const id = (f) => f ? idOf(readFileSync(f, 'utf8')) : 'no file', metaId = (f) => JSON.parse(readFileSync(join(f, '..', 'meta.json'), 'utf8')).page_id
const out = {}, src = join(T, 'a.txt')
writeFileSync(src, 'Erster Satz ist gut. Zweiter Satz ist hier.\n\nDer zweite Absatz ist da. Er hat zwei Sätze.\n')
make('file', src, '--hedef', join(T, 'f'), '--langs', 'tr'); make('folder', src, '--hedef', join(T, 'd'), '--langs', 'tr')
const F = files(join(T, 'f'))[0], D = files(join(T, 'd'))[0], A = id(F), B = id(D)
out.first = [A, B, D && metaId(D)]
// made again, each from its page, in both layouts; with another language; translated again; with a sentence changed
const again = (layout, page, dir, ...a) => { make(layout, page, '--hedef', join(T, dir), ...a); return files(join(T, dir))[0] }
const d2 = again('folder', D, 'd2', '--langs', 'tr'), fd = again('folder', F, 'fd', '--langs', 'tr')
out.again = [id(again('file', F, 'f2', '--langs', 'tr')), id(again('file', F, 'f3', '--langs', 'tr,en')), id(fd), fd && metaId(fd)]
out.againFolder = [id(d2), d2 && metaId(d2), id(again('file', D, 'df', '--langs', 'tr'))]
out.retranslated = id(again('file', F, 'r', '--langs', 'tr', '--retranslate', 'a0-0:0'))
const ef = join(T, 'edits.json'); writeFileSync(ef, JSON.stringify([{ k: 'a0-0:0', old: ['Erster Satz ist gut.', 'Zweiter Satz ist hier.'], new: [{ t: 'Erster Satz ist neu.', from: [0], changed: true }, { t: 'Zweiter Satz ist hier.', from: [1], changed: false }] }]))
const E = again('file', F, 'e', '--langs', 'tr', '--edits', ef); out.edited = [id(E), !!E && readFileSync(E, 'utf8').includes('Erster Satz ist neu.')]
// a file made before the id: none in it; made again it gets one, then keeps it
const old = join(T, 'old.html'); writeFileSync(old, readFileSync(F, 'utf8').replace(/<meta name="page-id"[^>]*>\n/, '').replace(/, "page_id": "[^"]*"/, ''))
const o1 = again('file', old, 'o1', '--langs', 'tr'); out.old = [id(old), id(o1), id(again('file', o1, 'o2', '--langs', 'tr'))]
// build_reader.py from a source without an id, twice to the same file; the source has it then
const s = join(T, 'src'); mkdirSync(s); writeFileSync(join(s, 'de.md'), '# Titel\n\nEin Satz.\n'); const plain = JSON.stringify({ title: 'Titel', source_lang: 'de', name: 't' })
const build = () => { spawnSync(PY, [join(READER, 'build_reader.py'), s, '--out-dir', join(T, 'b')], { encoding: 'utf8' }); return id(files(join(T, 'b'))[0]) }
writeFileSync(join(s, 'meta.json'), plain); out.built = [build(), JSON.parse(readFileSync(join(s, 'meta.json'), 'utf8')).page_id]; writeFileSync(join(s, 'meta.json'), plain); out.built.push(build())
// a page that opens with the translation under each sentence
writeFileSync(join(s, 'tr.md'), '# Titel\n\nBir cümle.\n'); writeFileSync(join(s, 'meta.json'), JSON.stringify({ title: 'Titel', source_lang: 'de', name: 'l', settings: { layout: 'sentence' } }))
spawnSync(PY, [join(READER, 'build_reader.py'), s, '--out-dir', join(T, 'l')], { encoding: 'utf8' }); const layoutOf = (f) => f ? JSON.parse(readFileSync(f, 'utf8').match(/id="buildinfo">([^]*?)<\/script>/)[1]).layout : 'no file'
const L = files(join(T, 'l'))[0]; out.layout = [layoutOf(L), layoutOf(again('file', L, 'l2', '--langs', 'tr'))]
// the copies saved from the page: with flags, with changes, without audio (only a file with recorded audio offers it)
const W = join(T, 'audio.html'); writeFileSync(W, readFileSync(F, 'utf8').replace('<script type="application/json" id="buildinfo"', () => '<script id="audmap" type="application/json">{}</script><script type="text/plain" id="aud-de">QUJD</script><script type="application/json" id="buildinfo"'))
const { js } = await (await browser({ dirs: [T] })).tab('file://' + W)
const copies = await js(`(async()=>{const o=[noAudioHtml()],was=saveCopy;saveCopy=(n,h)=>o.push(h);flags.add('a0-0:0');saveFlags();showFlags();byId('flagsave').click();
  EDITS['a0-0:0']={old:['a'],new:[{t:'b',from:[0],changed:true}]};saveEdits();byId('edsave').click();saveCopy=was;return o})()`)
out.copies = Array.isArray(copies) ? copies.map(idOf) : copies
const same = (L, x) => L.every((y) => y === x)
const checks = { first: /^[a-z0-9]{10}$/.test(A) && /^[a-z0-9]{10}$/.test(B) && A !== B && out.first[2] === B, again: same(out.again, A), againFolder: same(out.againFolder, B), retranslated: out.retranslated === A,
  edited: out.edited[0] === A && out.edited[1], old: out.old[0] === 'none' && /^[a-z0-9]{10}$/.test(out.old[1]) && out.old[1] !== A && out.old[2] === out.old[1], built: /^[a-z0-9]{10}$/.test(out.built[0]) && same(out.built, out.built[0]), layout: same(out.layout, 'sentence'), copies: out.copies.length === 3 && same(out.copies, A) }
const failed = Object.keys(checks).filter((k) => !checks[k])
console.log(JSON.stringify({ ok: !failed.length, failed, ...out })); process.exit(0)
