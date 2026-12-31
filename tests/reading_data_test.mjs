// reading_data_test.mjs - what the reader keeps in the browser, and start-up with data that is damaged or unusual (headless Edge, network blocked, mock engine):
// each file of a reader page (web/, ?f=<file>) has its own notes and choices, what the files shared before is copied once and never lost; a file name with a
// combined letter is one file; damaged read marks, flags or edits do not stop the page; Clear This File's Browser Data… puts edited paragraphs back and forgets the chosen folder (the notes in its file stay there and do not come back); an arrow key
// chooses once in the page's radio groups and leaves the modules' groups to them; bold text with a marked word is split into sentences in every order; a link or a
// level cannot write HTML; a quote (sticky note, Ask AI) holds no line of the second language, and a note is found in every layout.
// Usage: node reading_data_test.mjs <repo>   -> last line JSON {"ok": bool, "failed": [...]}
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { openEdge, report } from './edge.mjs'

const K = resolve(process.argv[2]), T = mkdtempSync(join(tmpdir(), 'reading-data-')), LV = mkdtempSync(join(tmpdir(), 'reading-levels-'))
const PY = process.env.OKUMA_PYTHON || join(process.env.HOME, 'Agent-Works/00_Ortak/python3'), READER = process.env.OKUMA_READER || join(K, 'vendor/bilingual-reader/scripts')
const env = { ...process.env, OKUMA_READER: READER, OKUMA_CACHE: 'off', OKUMA_SESSIZ: '1', OKUMA_UI_LANG: 'en', OKUMA_LAYOUT: 'folder', WORD_LEVELS_DIR: LV }
writeFileSync(join(T, 'b.md'), '# Bericht\n\nHeute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten. Die Arbeit kommt danach.\n\nWir lesen **jeden Tag. Eine schwierige Frage kommt** immer.\n')
spawnSync(PY, [join(K, 'make_reader.py'), join(T, 'b.md'), '--hedef', join(T, 'o'), '--langs', 'tr', '--engine', 'mock', '--fallback', 'none', '--word-meanings', '--word-range', '100-150', '--level', 'B1'], { env, encoding: 'utf8', timeout: 300000 })
const find = (d) => readdirSync(d, { recursive: true }).filter((f) => f.endsWith('.html')).map((f) => join(d, f))[0], dir = dirname(find(join(T, 'o')))
writeFileSync(join(dir, 'tr.md'), readFileSync(join(dir, 'tr.md'), 'utf8').replace(/\[tr[^\]]*\] Heute[^\n]*/, 'Bugün zor bir dil öğreniyoruz. Bu her şeyden önce sabır ister.').replace(/\[tr[^\]]*\] Wir spielen[^\n]*/, 'Bahçede birlikte oynuyoruz. İş ondan sonra geliyor.'))
spawnSync(PY, [join(READER, 'build_reader.py'), dir, '--out-dir', dir], { env, encoding: 'utf8', timeout: 300000 })
const FILE = find(dir), HTML = readFileSync(FILE, 'utf8'), errors = []
const server = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(HTML) }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); const WEB = `http://127.0.0.1:${server.address().port}/web/`
const { cdp, js, sleep, until, go } = await openEdge({ width: 1280, height: 900, clean: [T, LV], args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  onEvent: (d) => { if (d.method === 'Runtime.exceptionThrown') errors.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200)) } })
const web = async (u) => { await js('window.OLDPAGE=1'); await cdp('Page.navigate', { url: WEB + u }); await until(`!window.OLDPAGE&&document.readyState==='complete'&&typeof TMR!=='undefined'&&!!TMR`, 15000); await sleep(300) }
const key = async (k) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: { ArrowRight: 39, ArrowLeft: 37 }[k] }); await sleep(120) }
const NOTE = (t) => `(async()=>{NOTES.addAt(document.querySelector('main .v.on [data-p]'));await new Promise(r=>setTimeout(r,250));const t=document.querySelector('dialog.pnt-dlg textarea');t.value='${t}';t.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.pnt-done').click();await new Promise(r=>setTimeout(r,700));return NOTES.notes().length})()`
const out = {}, mine = `[NOTES.notes().map(n=>n.text).join(),SET.get('two')]`
// a reader page: one address, ?f=<file>
await web('index.html?f=a.html'); await js(`SET.set('uiLang','en');1`); out.web = [await js(NOTE('of a'))]; await js(`SET.set('two',false);1`); await sleep(200)
await web('index.html?f=b.html'); out.web.push(await js(mine)); await js(NOTE('of b')); await js(`(()=>{SET.confirmClearPage();return 1})()`); await sleep(200); await js(`document.querySelector('dialog[open] .pc-danger').click();1`); await sleep(500); out.web.push(await js(mine))
await web('index.html?f=a.html'); out.web.push(await js(mine))
// what the files kept together before: every file gets a copy, once; the shared one stays
await js(`(()=>{const k=Object.keys(localStorage).find(k=>k.endsWith('.notes')&&k.includes('a.html'));window.V=localStorage.getItem(k)||localStorage.getItem('reading-page@/web/index.html.notes');localStorage.clear();localStorage.setItem('reading-page@/web/index.html.notes',V);return 1})()`)
await web('index.html?f=c.html'); out.carry = [await js(mine + '[0]')]; await js(`(()=>{SET.confirmClearPage();return 1})()`); await sleep(200); await js(`document.querySelector('dialog[open] .pc-danger').click();1`); await sleep(400)
await web('index.html?f=c.html'); out.carry.push(await js(mine + '[0]')); await web('index.html?f=d.html'); out.carry.push(await js(mine + '[0]'), await js(`!!localStorage.getItem('reading-page@/web/index.html.notes')`))
// Übung.html as macOS hands it over (u and two dots) and as typed: the same marks
await js(`(()=>{localStorage.clear();localStorage.setItem('f:/web/U%CC%88bung.html:readMarks',JSON.stringify([document.querySelector('main article').id]));return 1})()`)
await web('U%CC%88bung.html'); out.nfc = [await js(`read.size`)]; await web('%C3%9Cbung.html'); out.nfc.push(await js(`[read.size,Object.keys(localStorage).filter(k=>k.endsWith(':readMarks')).join()]`))
await js(`localStorage.clear();1`)
// damaged data
out.broken = []; await go(FILE); await js(`SET.set('uiLang','en');1`)
for (const v of ['{broken', '{}', '7', '"x"', 'null']) { const n = errors.length; await js(`(()=>{for(const k of ['readMarks','flags','flagh','edits'])localStorage.setItem(FK(k),${JSON.stringify(v)});return 1})()`); await cdp('Page.navigate', { url: 'about:blank' }); await sleep(150); await cdp('Page.navigate', { url: 'file://' + encodeURI(FILE) }); await sleep(1300)
  out.broken.push(await js(`(()=>{try{markRead(document.querySelector('main article').id,true);const o=[!!TMR,!!NOTES,read.size,flags.size,Object.keys(EDITS).length];markRead(document.querySelector('main article').id,false);return o.join()}catch(e){return 'stopped: '+e.message}})()`)); errors.length = n }
// Clear This File's Browser Data… with an edited paragraph
await js(`localStorage.clear();1`); await go(FILE); await js(`SET.set('uiLang','en');1`)
const EDIT = (p, t) => `(async()=>{setEditing(true);document.querySelector('main .v[data-v="de"] [data-p="${p}"] .s').click();await new Promise(r=>setTimeout(r,100));byId('edtext').value='${t}';byId('edok').click();await new Promise(r=>setTimeout(r,200));setEditing(false);return Object.keys(EDITS).length})()`
const marks0 = await js(`srcEl('a0-0:0').querySelectorAll('.wm').length`); out.clear = [await js(EDIT(0, 'Geändert.'))]; await js(`(()=>{SET.confirmClearPage();return 1})()`); await sleep(200); await js(`document.querySelector('dialog[open] .pc-danger').click();1`); await sleep(500)
out.clear.push(await js(`[Object.keys(EDITS).length,cleanText(srcEl('a0-0:0')),srcEl('a0-0:0').querySelectorAll('.wm').length===${marks0}&&${marks0}>0,srcEl('a0-0:0').querySelectorAll(':scope>.s').length,byId('edsave').disabled]`)); await js(EDIT(1, 'Neu.')); out.clear.push(await js(`Object.keys(JSON.parse(localStorage.getItem(FK('edits')))).join()`))
// Clear… with a folder chosen (a real folder handle: the browser's own file system for this address): the page forgets the folder, its notes file stays, the notes do not come back
await web('index.html?f=folder.html'); await js(`(async()=>{SET.set('uiLang','en');const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('Folder',{create:true});await FolderChoice.db.set('ai:'+PageCore.safeDecode(location.href.split('#')[0]).normalize('NFC'),d);return 1})()`)
const FILES = `(async()=>{const o=[],walk=async(d,p)=>{for await(const [n,h] of d.entries())if(h.kind==='directory')await walk(h,p+n+'/');else o.push([p+n,(await (await h.getFile()).text()).includes('kept in the folder')])};await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('Folder'),'');return o.filter(x=>x[0].startsWith('notes/'))})()`
await web('index.html?f=folder.html'); await until(`AI.folder().state==='live'`, 5000); await js(NOTE('kept in the folder')); await until(FILES + `.then(o=>o.some(x=>x[1]))`, 8000)
out.folder = [await js(`[AI.folder().state,NOTES.notes().length]`)]; await js(`(()=>{SET.confirmClearPage();return 1})()`); await sleep(200); await js(`document.querySelector('dialog[open] .pc-danger').click();1`); await sleep(1200); out.folder.push(await js(`[AI.folder().state,NOTES.notes().length]`))
await web('index.html?f=folder.html'); await sleep(2500); out.folder.push(await js(`[AI.folder().state,NOTES.notes().length]`), (await js(FILES)).some((x) => x[1]))
// arrow keys: one choice for one key in the language buttons; the timer's kinds are the timer's own (a kind that is off is passed over)
await js(`localStorage.clear();1`); await go(FILE); await js(`(()=>{SET.set('uiLang','en');window.CL=0;document.querySelector('.tabs').addEventListener('click',()=>CL++);document.querySelector('.tabs [aria-checked="true"]').focus();return 1})()`); await key('ArrowRight'); out.arrows = [await js(`[CL,document.querySelector('.tabs [aria-checked="true"]').dataset.v]`)]
await js(`(()=>{TMR.open();window.PD=0;document.querySelector('.ptm-modes').addEventListener('keydown',()=>PD++);document.querySelector('.ptm-modes [aria-checked="true"]').focus();return 1})()`); await key('ArrowRight'); out.arrows.push(await js(`[PD,document.querySelector('.ptm-modes [aria-checked="true"]').dataset.mode]`)); await js(`TMR.close();1`)
// bold text over a sentence end with a marked word in it: two sentences, whether the words are marked before or after the split
out.bold = []
for (const c of ['s', 'p']) { await js(`(()=>{localStorage.clear();SET.set('coloring','${c}');return 1})()`); await go(FILE); if (c === 'p') { await js(`SET.set('coloring','s');1`); await sleep(300) }
  out.bold.push(await js(`(()=>{const p=document.querySelector('main .v[data-v="de"] [data-p="2"]');return [[...p.querySelectorAll(':scope>.s')].map(s=>s.textContent.trim()).join(' | '),p.querySelectorAll('strong').length,p.querySelectorAll('.wm').length]})()`)) }
// no HTML from a link target or the level line
out.html = [spawnSync(PY, ['-c', `import sys;sys.path.insert(0,${JSON.stringify(READER)});import reader_page as r;print([r._href(u) for u in ("java\\nscript:alert(1)","\\x01javascript:alert(1)","java&#10;script:alert(1)","https://a.b/c?d=e","#x")])`], { env, encoding: 'utf8' }).stdout.trim()]
out.html.push(await js(`(()=>{const b=byId('buildinfo'),d=JSON.parse(b.textContent);d.level={level:'<img src=x onerror=1>',mode:'x'};b.textContent=JSON.stringify(d);const e=document.createElement('div');e.innerHTML=howHtml();return e.querySelectorAll('img').length})()`))
// quotes in Under Each Sentence, and the notes in the other layouts
await js(`localStorage.clear();1`); await go(FILE)
out.quote = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),out=[];SET.set('uiLang','en');setLang('de');setSide('tr');SET.set('layout','s');await w(400);
  const mk=async(a,b,name)=>{const r=document.createRange();r.setStart(a,0);r.setEnd(b,b.childNodes.length);getSelection().removeAllRanges();getSelection().addRange(r);NOTES.barExtras()[0].run({text:String(r),el:a,range:r});await w(250);const t=document.querySelector('dialog.pnt-dlg textarea');t.value=name;t.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.pnt-done').click();await w(600);out.push(NOTES.notes().find(n=>n.text===name)?.quote)};
  const p=document.querySelector('main .v.on [data-p="0"]'),s=[...p.querySelectorAll(':scope>.s:not(.ilc)')];await mk(s[0],s[1],'two');const c=p.querySelector('.ilc');if(c)await mk(c,c,'line');
  const r=document.createRange();r.selectNodeContents(p);out.push(AI.record({el:p,range:r,text:String(r)},'q','').split('\\n').filter(l=>l.startsWith('>')).join());
  const l=[];for(const x of ['sbs','p','s']){SET.set('layout',x);await w(900);l.push(NOTES.notes().filter(n=>n.lost).length)}out.push(l.join());return out})()`)
out.errors = errors.slice(0, 3); server.close()
const DE = 'Heute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.'
const checks = { web: JSON.stringify(out.web) === JSON.stringify([1, ['', true], ['', true], ['of a', false]]), carry: JSON.stringify(out.carry) === JSON.stringify(['of a', '', 'of a', true]),
  nfc: JSON.stringify(out.nfc) === JSON.stringify([1, [1, 'f:/web/%C3%9Cbung.html:readMarks']]), broken: out.broken.every((x) => x === 'true,true,1,0,0'),
  clear: JSON.stringify(out.clear) === JSON.stringify([1, [0, DE, true, 2, true], 'a0-0:1']), arrows: JSON.stringify(out.arrows) === JSON.stringify([[1, 'tr'], [1, 'up']]),
  folder: JSON.stringify(out.folder) === JSON.stringify([['live', 1], ['none', 0], ['none', 0], true]),
  bold: out.bold.every((b) => JSON.stringify(b) === JSON.stringify(['Wir lesen jeden Tag. | Eine schwierige Frage kommt immer.', 2, 1])),
  html: out.html[0] === "[None, None, None, 'https://a.b/c?d=e', '#x']" && out.html[1] === 0,
  quote: JSON.stringify(out.quote) === JSON.stringify([DE, 'Bugün zor bir dil öğreniyoruz.', '> ' + DE, '0,0,0']), errors: errors.length === 0 }
report(out, Object.keys(checks).filter((k) => !checks[k]))
