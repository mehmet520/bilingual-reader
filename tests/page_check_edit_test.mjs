// page_check_edit_test.mjs - the reading page's Check Translations, second-engine check info and Edit Text, end to end with the
// mock engine (headless Edge with a throwaway profile, CDP; nothing on the user's screen): a file made with --check-with mock shows
// no mark on its text, its check only in Translation Issues (closed) and How This Page Works; in review mode a click flags a
// sentence instead of reading it, Flag All flags every paragraph; Edit Text changes, splits, merges and deletes sentences, Save
// Copy with Changes… carries them in buildinfo, and make_reader --edits applies them (only changed sentences translated).
// Usage: node page_check_edit_test.mjs <repo> [folder for screenshots]   -> last line JSON {"ok": bool, ...}
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const K = resolve(process.argv[2]), SHOTS = process.argv[3]
const T = mkdtempSync(join(tmpdir(), 'check-edit-page-'))
const PY = process.env.OKUMA_PYTHON || join(process.env.HOME, 'Agent-Works/00_Ortak/python3')   // the project's Python
const env = { ...process.env, OKUMA_CACHE: 'off', OKUMA_SESSIZ: '1' }
const make = (...a) => spawnSync(PY, [join(K, 'make_reader.py'), ...a], { env, encoding: 'utf8', timeout: 300000 })
const htmlIn = (d) => { try { return join(d, readdirSync(d).find((f) => f.endsWith('.html'))) } catch { return null } }
writeFileSync(join(T, 'a.txt'), 'Erster Satz ist gut. Zweiter Satz ist WRONG hier.\n\nDer zweite Absatz ist da. Er hat zwei Sätze.\n\nDritter Absatz.\n')
make(join(T, 'a.txt'), '--hedef', join(T, 'o'), '--langs', 'tr', '--engine', 'mock', '--fallback', 'none', '--check-with', 'mock')
const FILE = htmlIn(join(T, 'o'))
const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const port = () => +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]   // the browser takes a free port (--remote-debugging-port=0) and writes it into its profile: runs side by side never share one
const prof = mkdtempSync(join(tmpdir(), 'ce-edge-'))
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=0`, `--user-data-dir=${prof}`, '--use-mock-keychain',
  '--window-size=1100,900', '--no-first-run', '--force-device-scale-factor=1', `file://${FILE}`], { stdio: 'ignore', detached: true })
const stop = () => { try { process.kill(-edge.pid, 'SIGKILL') } catch {} ; spawnSync('/bin/rm', ['-rf', prof, T]) }
process.on('exit', stop)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ws, id = 0
const pending = new Map()
for (let i = 0; i < 60 && !ws; i++) {
  try { const p = (await (await fetch(`http://127.0.0.1:${port()}/json`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break } } catch {}
  await sleep(200)
}
if (!ws) { console.log('{"ok": false, "error": "no Edge"}'); process.exit(1) }
if (ws.readyState !== 1) await new Promise((r) => (ws.onopen = r))
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) } }
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const js = async (expr) => { const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result?.exceptionDetails ? 'EXC ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300) : r.result?.result?.value }
const shot = async (name) => { if (SHOTS) writeFileSync(join(SHOTS, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
await sleep(1500)
const out = {}
// the check: nothing on the text; the summary in How This Page Works and in Translation Issues (closed)
out.noMarks = await js(`[(document.querySelector('main').innerText.match(/checked by|corrected|Mock|✎/i)||[null])[0], [...document.querySelectorAll('main .v[data-v="tr"]')].map(v=>v.textContent).join(' ').includes('WRONG')]`)
out.how = await js(`byId('howlist').textContent.includes('Translated by Mock and checked by Mock (')`)
out.ckinfo = await js(`(()=>{const d=byId('ckinfo');return [!d.hidden,d.open,byId('cklist').children.length,byId('cksum').textContent]})()`)
await js(`sideView('flags');byId('ckinfo').open=true;1`); await sleep(300); await shot('translation-issues-check-info')
await js(`byId('ckinfo').open=false;sideView('how');1`); await sleep(200); await shot('how-this-page-works-translated-by')
await js(`sideView('flags');1`)
// review mode: a click flags the sentence and does not read
out.review = await js(`(()=>{byId('review').click();const s=document.querySelector('main .v[data-v="de"] p[data-p="1"] .s[data-s="1"]')||document.querySelector('main .v[data-v="de"] p[data-p="1"]');
  s.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));return [[...flags],!!speakingEl,byId('review').getAttribute('aria-checked'),document.querySelectorAll('main .flagged').length]})()`)
await sleep(300); await shot('review-mode-sentence-flagged')
out.flagAll = await js(`(()=>{byId('flagall').click();return flags.size})()`)
out.retranslateKeys = await js(`[...flags].join(',')`)
await js(`byId('flagclear').click&&0;flags.forEach(k=>flagEls(k).forEach(e=>e.classList.remove('flagged')));flags.clear();saveFlags();showFlags();byId('review').click();1`)
// edit mode: change sentence 0 of paragraph 0, split paragraph 1's first sentence, merge, delete paragraph 2
const click = (sel) => js(`(()=>{const e=document.querySelector('${sel}');e.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));return byId('edbox').open})()`)
await js(`byId('edit').click();1`)
out.editOpen = await click('main .v[data-v="de"] p[data-p="0"] .s[data-s="0"]')
await shot('edit-sentence-dialog')
await js(`byId('edtext').value='Erster Satz ist neu.';byId('edok').click();1`)
// several at once: ⌘ click two neighbours of one paragraph, Edit Selected… opens one dialog with Merge enabled; Cancel changes nothing
out.multi = await js(`(()=>{const c=s=>document.querySelector('main .v[data-v="de"] p[data-p="1"] .s[data-s="'+s+'"]').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,metaKey:true}));
  c(0);c(1);const n=SEL.length,bar=!byId('edsel').hidden;byId('edselgo').click();return [n,bar,byId('edbox').classList.contains('multi'),byId('edmergeall').disabled,byId('edlist').children.length]})()`)
await sleep(200); await shot('edit-several-sentences-dialog')
await js(`byId('edcancel').click();byId('edselx').click();1`)
await click('main .v[data-v="de"] p[data-p="1"] .s[data-s="0"]')
await js(`const x=byId('edtext');x.value='Der zweite Absatz ist da.';x.selectionStart=x.selectionEnd=11;byId('edsplit').click();1`)
await click('main .v[data-v="de"] p[data-p="1"] .s[data-s="1"]')
await js(`byId('edmerge').click();1`)
await click('main .v[data-v="de"] p[data-p="2"]')
await js(`byId('eddel').click();1`)
out.tr_untouched = await js(`document.querySelector('main .v[data-v="tr"] p[data-p="2"]').textContent`)
out.edits = await js(`editList()`)
await sleep(200); await shot('edit-mode-changed')
// Save Copy with Changes…: buildinfo carries them
out.copy = await js(`(async()=>{let got;dlBlob=(b,n)=>{got=[b,n]};byId('edsave').click();const t=await got[0].text();
  const bi=JSON.parse(new DOMParser().parseFromString(t,'text/html').getElementById('buildinfo').textContent);return [got[1],bi.edits.length]})()`)
// the app's side: make_reader --edits with the page's list
const ef = join(T, 'edits.json'); writeFileSync(ef, JSON.stringify(out.edits || []))
const r = make(FILE, '--hedef', join(T, 'e'), '--edits', ef, '--langs', 'tr', '--engine', 'mock', '--fallback', 'none')
const NEW = htmlIn(join(T, 'e'))
const paras = NEW ? JSON.parse(spawnSync(PY, [join(K, 'retranslate.py'), '--paragraphs', NEW, 'a0-0:0,a0-0:1,a0-0:2'], { encoding: 'utf8' }).stdout).paragraphs : []
out.applied = Object.fromEntries(paras.map((p) => [p.key, p.texts]))
if (!NEW) out.applyError = (r.stdout + r.stderr).slice(-300)
const a = out.applied
const N = (x) => (x || '').normalize('NFC')
const checks = {
  noMarks: out.noMarks?.[0] === null && out.noMarks?.[1] === false, how: out.how === true,
  ckinfo: out.ckinfo?.[0] === true && out.ckinfo?.[1] === false && out.ckinfo?.[2] >= 1,
  review: Array.isArray(out.review) && out.review[0].length === 1 && /\.\d$|:1$/.test(out.review[0][0]) && out.review[1] === false && out.review[2] === 'true',
  flagAll: out.flagAll === 4, editOpen: out.editOpen === true, edits: out.edits?.length === 3,
  multi: JSON.stringify(out.multi) === JSON.stringify([2, true, true, false, 2]),
  copy: out.copy?.[1] === 3 && /-changes\.html$/.test(out.copy?.[0] || ''),
  edited: N(a['a0-0:0']?.de) === 'Erster Satz ist neu. Zweiter Satz ist WRONG hier.' && /^\[tr\] Erster Satz ist neu\./.test(a['a0-0:0']?.tr || ''),
  split: N(a['a0-0:1']?.de) === 'Der zweite. Absatz ist da. Er hat zwei Sätze.' && (a['a0-0:1']?.tr || '').startsWith('[tr] Der zweite.'),
  deleted: !a['a0-0:2'] }
out.failed = Object.keys(checks).filter((k) => !checks[k])
out.ok = !out.failed.length
console.log(JSON.stringify(out))
process.exit(0)
