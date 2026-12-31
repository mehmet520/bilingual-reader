// ai_questions_test.mjs - Ask AI on the reading page (headless Edge, network blocked, mock engine; a German text with Turkish, English, Spanish and
// Dutch): the six ready questions for a language learner, all of them at every place in one order, the ones that suit what is marked recommended; their texts in every language of the page and of the
// interface, with and without the reader's level; what the three ways (Save for the AI, Ask ChatGPT, Copy) tell the AI about the page and the
// level; the default question; the answer styles; the list in Settings > AI. Usage: node ai_questions_test.mjs <repo> [folder for screenshots]
//   -> last line JSON {"ok": bool, "failed": [...]}
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openEdge, report } from './edge.mjs'

const K = resolve(process.argv[2]), SHOTS = process.argv[3], T = mkdtempSync(join(tmpdir(), 'ai-questions-'))
const PY = process.env.OKUMA_PYTHON || join(process.env.HOME, 'Agent-Works/00_Ortak/python3')
writeFileSync(join(T, 'Bericht.txt'), 'Gestern musste ich einen Bericht schreiben. Mein Chef wollte ihn bis Mittag haben.\n' + '\nWir spielen gemeinsam im Garten. Danach essen wir zusammen.\n'.repeat(12))
const made = spawnSync(PY, [join(K, 'make_reader.py'), join(T, 'Bericht.txt'), '--hedef', join(T, 'o'), '--langs', 'tr,en,es,nl', '--engine', 'mock', '--fallback', 'none'],
  { env: { ...process.env, OKUMA_CACHE: 'off', OKUMA_SESSIZ: '1', OKUMA_UI_LANG: 'en', OKUMA_LAYOUT: 'file' }, encoding: 'utf8', timeout: 300000 })
const FILE = join(T, 'o', (readdirSync(join(T, 'o')).find((f) => f.endsWith('.html')) || (console.error(made.stderr), 'none')))
const errors = []
const { cdp, js, view, sleep, go } = await openEdge({ width: 1280, height: 860, clean: [T], args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  onEvent: (d) => { if (d.method === 'Runtime.exceptionThrown') errors.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200)) } })
await go(FILE)
// marks a part of the first German paragraph (nothing: the paragraph being read) and opens the window
await js(`window.markIt=t=>{getSelection().removeAllRanges();const p=document.querySelector('main .v[data-v="de"] [data-p]');p.scrollIntoView({block:'center'});if(!t)return;const w=document.createTreeWalker(p,4),N=[];let s='',n;while(n=w.nextNode()){N.push([n,s.length]);s+=n.nodeValue}
  const i=s.indexOf(t),at=k=>{const e=[...N].reverse().find(x=>x[1]<=k);return [e[0],k-e[1]]};if(i<0)throw new Error('not found: '+t);const r=document.createRange();r.setStart(...at(i));const b=at(i+t.length-1);r.setEnd(b[0],b[1]+1);getSelection().addRange(r)};
  window.dlg=()=>document.querySelector('dialog.aib-dlg[open],dialog[open]');window.URLS=[];window.open=u=>{URLS.push(u);return {}};1`)
const WHAT = { word: 'Bericht', phrase: 'einen Bericht', sentence: 'Gestern musste ich einen Bericht schreiben.', paragraph: 'Gestern musste ich einen Bericht schreiben. Mein Chef wollte ihn bis Mittag haben.', nothing: '' }
const ask = async (t) => { await js(`(()=>{markIt(${JSON.stringify(t)});AI.ask('save');return 1})()`); await sleep(250) }
const close = async () => { await js(`(()=>{dlg()?.querySelector('.aib-no')?.click();document.querySelectorAll('.pc-n').forEach(n=>n.remove());return 1})()`); await sleep(150) }
const shot = async (n) => { if (SHOTS) writeFileSync(join(SHOTS, n + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
const out = {}
await js(`SET.set('uiLang','en');1`); await sleep(200)
// the row for each kind of place, * a recommended question, and the styles
out.row = {}
for (const k of Object.keys(WHAT)) { await ask(WHAT[k]); out.row[k] = await js(`[...dlg().querySelectorAll('.aib-q')].map(b=>b.textContent+(b.matches('.aib-suits')?'*':'')).join()`); if (k === 'word') out.styles = await js(`[...dlg().querySelectorAll('.aib-chip')].map(b=>b.textContent.replace('✓ ','')).join()`); await close() }
// every text: the language named, the level only when it is set, nothing left unfilled
out.texts = await js(`(()=>{const bad=[],seen=new Set();let n=0;for(const u of ['en','tr','de']){SET.set('uiLang',u);for(const l of LANGS)for(const lv of ['','B1']){SET.set('level.'+l,lv);const p=document.querySelector('main .v[data-v="'+l+'"] [data-p]');
  for(const kind of ['word','phrase','sentence','paragraph'])for(const q of AI.questions({el:p,text:'x',kind})){n++;seen.add(q.text);const t=q.text;if(/[{}]|  | [.,;:)]|undefined/.test(t)||!t.includes(langName(l))||t.includes('(B1)')!==(lv==='B1'&&/level|seviye|Niveau/i.test(t))||(q.id!=='grammar'&&!/level|seviye|Niveau/i.test(t)))bad.push([u,l,lv,kind,q.id,t.slice(0,90)])}SET.set('level.'+l,'')}}SET.set('uiLang','en');return [n,seen.size,bad.slice(0,3)]})()`)
// Settings > AI: the six in the list, texts that hold for every file: no language, no placeholder
out.list = await js(`(async()=>{SET.set('level.de','B1');SET.open('ai');await new Promise(r=>setTimeout(r,300));const b=document.querySelector('.spm-panel [data-list="questions"]'),L=[...b.querySelectorAll('.aib-li')];const r=[L.map(l=>l.querySelector('.aib-lname').textContent).join(),L.filter(l=>{const t=l.querySelector('textarea').value;return !t||/[{}]|German|B1/.test(t)}).length,[...document.querySelectorAll('.spm-panel [data-list="styles"] .aib-lname')].map(x=>x.textContent).join()];SET.close();return r})()`)
// what the AI is told: with a level (German B1), without one
const ABOUT = 'This is a reading file with translations; the reader is learning the language of the text.', LEVEL = "The reader's level: German B1.", NONE = "The reader's level is not known", TR = 'In translations show how the language of the text builds the expression'
const press = (sel) => js(`(()=>{const b=dlg().querySelector(${JSON.stringify(sel)});b.click();return 1})()`)
const ways = async () => { const r = []
  for (const w of ['save', 'send', 'copy']) { await js(`(()=>{AI.lastCopy='';return 1})()`)
    if (w === 'copy') await js(`(()=>{markIt('Bericht');AI.ask('copy');return 1})()`); else { await ask('Bericht'); await press('.aib-q[data-q="five"]'); await press(`[data-act="${w}"]`) }
    await sleep(400); r.push(await js(`(()=>{return AI.lastCopy})()`)); await close() }
  return r }
const told = (t, lv) => [ABOUT, lv ? LEVEL : NONE, TR].every((s) => t.includes(s)) && t.includes(lv ? NONE : LEVEL) === false
const withLevel = await ways(); await js(`SET.set('level.de','');1`); const without = await ways()
out.url = await js(`URLS.length===1&&decodeURIComponent(URLS[0].replace(/\\+/g,' ')).includes("The reader's level: German B1.")`)   // the tab is opened once; after that the text is on the clipboard for the open tab
out.ways = [...withLevel.map((t) => told(t, true)), ...without.map((t) => told(t, false))]
out.asked = [withLevel[0], withLevel[1]].map((t) => t.includes('Write five sentences in German with the marked word') && t.includes('at my level (B1)')).concat([without[0], without[1]].map((t) => t.includes('at my level. Each shows')))
// the default question fits what is marked; My turn is answered in the chat, whatever the answer file setting says
out.def = []
for (const k of ['word', 'sentence', 'paragraph', 'nothing']) { await js(`AI.lastCopy='';1`); await ask(WHAT[k]); await press('[data-act="send"]'); await sleep(300); out.def.push(await js(`(AI.lastCopy.match(/Question: (.*)/)||[])[1]`)); await close() }
out.defFile = await js(`(()=>{markIt('Mein Chef wollte ihn bis Mittag haben.');return AI.preamble(AI.target()).includes('What does the marked')})()`)
out.turn = []
for (const q of ['turn', 'map']) { await ask('Bericht'); await press(`.aib-q[data-q="${q}"]`); out.turn.push(await js(`!dlg().querySelector('.aib-only').hidden`)); await press('[data-act="save"]'); await sleep(300); out.turn.push(await js(`(AI.lastRecord.match(/answer_mode: .*/)||[])[0]`)); await close() }
if (SHOTS) { await js(`(()=>{SET.set('level.de','B1');return 1})()`)
  for (const [w, h] of [[1280, 860], [390, 844]]) for (const mode of ['light', 'dark']) { await view(w, h, w < 500, 2); await js(`SET.set('theme',{...SET.get('theme'),mode:'${mode}'});1`); await sleep(300)
    for (const k of ['word', 'sentence', 'paragraph']) { await ask(WHAT[k]); if (k === 'word') await press('.aib-q[data-q="map"]'); await sleep(200); await shot(`ask-${k}-${w}-${mode}`); await close() } } }
out.errors = errors.slice(0, 3)
const checks = {
  row: JSON.stringify(out.row) === JSON.stringify({ word: 'Simpler,Grammar,Word map*,Five sentences*,Short story*,My turn', phrase: 'Simpler,Grammar,Word map*,Five sentences*,Short story*,My turn', sentence: 'Simpler*,Grammar*,Word map,Five sentences,Short story,My turn', paragraph: 'Simpler*,Grammar,Word map*,Five sentences,Short story,My turn', nothing: 'Simpler*,Grammar,Word map*,Five sentences,Short story,My turn' }),
  styles: out.styles === 'Briefly,In detail,With an example',
  texts: Array.isArray(out.texts) && out.texts[0] === 720 && out.texts[2].length === 0,   // 6 questions x 4 kinds x 5 languages x 2 levels x 3 display languages
  list: JSON.stringify(out.list) === JSON.stringify(['Simpler,Grammar,Word map,Five sentences,Short story,My turn', 0, 'Briefly,In detail,With an example']),
  ways: out.ways.length === 6 && out.ways.every(Boolean) && out.url === true, asked: out.asked.every(Boolean),
  def: JSON.stringify(out.def) === JSON.stringify(['What does the marked word mean here, and how is it formed?', 'What does the marked sentence mean, and how is it built?', 'What does the marked paragraph mean, and how are its sentences built?', 'What does the marked paragraph mean, and how are its sentences built?']) && out.defFile === true,
  turn: JSON.stringify(out.turn) === JSON.stringify([true, 'answer_mode: chat', false, 'answer_mode: html']),
  errors: out.errors.length === 0 }
const failed = Object.keys(checks).filter((k) => !checks[k])
if (failed.some((k) => k === 'ways' || k === 'asked')) out.samples = withLevel.map((t) => String(t).slice(0, 1500))
report(out, failed)
