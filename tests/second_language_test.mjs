// second_language_test.mjs - the second language of the reading page in its three layouts (Side by Side, Under Each Paragraph, Under Each Sentence) and both
// orders of the two languages (headless Edge, network blocked, mock engine; the Turkish text is a real one, sentence for sentence): a word of the German original
// gives the same in all six: the paragraph's key, the meaning, its sentence and translation, the card, a request for a word without a meaning, what Ask AI is
// told, the flag, Edit Text (a click on the original in a line copy edits the original, one on a translation does not). A text's own tab may show another
// second language than the menu. Usage: node second_language_test.mjs <repo> [folder for screenshots]   -> last line JSON {"ok": bool, "failed": [...]}
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { openEdge, report } from './edge.mjs'

const K = resolve(process.argv[2]), SHOTS = process.argv[3], T = mkdtempSync(join(tmpdir(), 'second-lang-')), LV = mkdtempSync(join(tmpdir(), 'second-levels-'))
const PY = process.env.OKUMA_PYTHON || join(process.env.HOME, 'Agent-Works/00_Ortak/python3'), READER = process.env.OKUMA_READER || join(K, 'vendor/bilingual-reader/scripts')
const env = { ...process.env, OKUMA_READER: READER, OKUMA_CACHE: 'off', OKUMA_SESSIZ: '1', OKUMA_UI_LANG: 'en', OKUMA_LAYOUT: 'folder', WORD_LEVELS_DIR: LV }
writeFileSync(join(T, 'b.txt'), 'Heute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten. Die schwierige Arbeit kommt danach.\n\n- Der Lehrer fragt.\n- Niemand antwortet.\n')
spawnSync(PY, [join(K, 'make_reader.py'), join(T, 'b.txt'), '--hedef', join(T, 'o'), '--langs', 'tr,en', '--engine', 'mock', '--fallback', 'none', '--word-meanings', '--word-range', '100-150'], { env, encoding: 'utf8', timeout: 300000 })
const find = (d) => readdirSync(d, { recursive: true }).filter((f) => f.endsWith('.html')).map((f) => join(d, f))[0], dir = dirname(find(join(T, 'o')))
writeFileSync(join(dir, 'tr.md'), 'Bugün zor bir dil öğreniyoruz. Bu her şeyden önce sabır ister.\n\nBahçede birlikte oynuyoruz. Zor iş ondan sonra geliyor.\n\n- Öğretmen soruyor.\n- Kimse cevap vermiyor.\n')
const made = spawnSync(PY, [join(READER, 'build_reader.py'), dir, '--out-dir', dir], { env, encoding: 'utf8', timeout: 300000 }); if (made.status) console.error(made.stderr)
const errors = []
const { cdp, js, sleep, go } = await openEdge({ width: 1280, height: 900, clean: [T, LV], args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  onEvent: (d) => { if (d.method === 'Runtime.exceptionThrown') errors.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200)) } })
await go(find(dir))
await js(`SET.set('uiLang','en');window.W=ms=>new Promise(r=>setTimeout(r,ms));window.said='';{const n=note;note=t=>{said=t;n(t)}}
 // a word of the German text on screen: the element it stands in and the middle of the word
 window.word=(w,nth=0)=>{const R=[];for(const h of document.querySelectorAll('main .v.on,main .v.side')){const t=document.createTreeWalker(h,4);let n;while(n=t.nextNode()){const i=n.nodeValue.indexOf(w);if(i<0||n.parentElement.closest('.gl')||!n.parentElement.checkVisibility())continue;const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+w.length);R.push([n.parentElement,r])}}return R[nth]};
 window.openAt=async(w,nth)=>{const [e,r]=word(w,nth);e.scrollIntoView({block:'center'});await W(60);const b=r.getBoundingClientRect();WM.close();e.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:b.left+b.width/2,clientY:b.top+b.height/2,detail:2}));await W(250);return e};1`)
const out = {}, shot = async (n) => { if (SHOTS) writeFileSync(join(SHOTS, n + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
const same = {}
for (const [main, side] of [['de', 'tr'], ['tr', 'de']]) for (const lay of ['sbs', 'p', 's']) {
  await js(`(()=>{setLang('${main}');setSide('${side}');SET.set('layout','${lay}');return 1})()`); await sleep(400); const at = `${main}-${side} ${lay}`, r = same[at] = {}
  // which lines are copies: none side by side, the second language's under a paragraph or a sentence
  out[at + ' copy'] = await js(`[...new Set([...document.querySelectorAll('main .ilc')].map(x=>x.dataset.ilv+(x.matches('.s')?' sentence':' block')))].join()`)
  r.word = await js(`(async()=>{WC.clear();const e=await openAt('schwierige',1),q=n=>(WM.part(n)?.textContent||'');const o=[wmKey(e),WM.part('w').textContent,q('m'),!/Add Meaning/.test(document.querySelector('.wpop').innerText)];const s=sentOf(e.closest('.ilc,.s[data-s],[data-p]'),'schwierige');
    const b=byId('wadd');if(b&&!b.hidden&&!b.disabled)b.click();await W(120);const c=WC.items[0]||{};o.push(s[0],s[1],s[2],c.w||'',c.s||'',c.lang||'');return o})()`)
  await shot(`word-${main}-${side}-${lay}`); await js(`WM.close();1`)
  r.request = await js(`(async()=>{const e=await openAt('Geduld');const b=[...document.querySelectorAll('.wpop button')].find(x=>x.checkVisibility()&&/Add Meaning/.test(x.textContent));if(!b)return 'no Add Meaning';b.click();await W(200);WM.close();
    const q=(WM.requests?WM.requests():[]).map(x=>[x.key||x.k,x.w,x.s||x.sentence||'']);document.querySelectorAll('.pc-n').forEach(n=>[...n.querySelectorAll('button')].find(b=>/Undo/.test(b.textContent))?.click());await W(100);return [wmKey(e),q]})()`)
  r.ask = await js(`(()=>{const [e,r]=word('schwierige',1),p=AI.placeOf({el:e,range:r,text:'schwierige'});return [p.extra.text_language,p.extra.paragraph,p.context,p.sections.map(s=>s.text)]})()`)
  r.flag = await js(`(()=>{const [e,r]=word('schwierige',1);getSelection().removeAllRanges();getSelection().addRange(r);toggleFlag();const o=[...flags].join();toggleFlag();getSelection().removeAllRanges();return [o,[...flags].join()]})()`)
  r.list = await js(`(()=>{const [e]=word('antwortet');return [flagKey(e),sKey(e).split('.')[0]]})()`)
  r.edit = await js(`(async()=>{setEditing(true);const [e]=word('schwierige',1);e.dispatchEvent(new MouseEvent('click',{bubbles:true}));await W(80);const o=[byId('edbox').open,byId('edtext').value];if(!byId('edbox').open){setEditing(false);return o}
    byId('edtext').value='Die schwere Arbeit kommt danach.';byId('edok').click();await W(200);const v=[...document.querySelectorAll('main .v.on,main .v.side')].map(x=>x.innerText).join(' ');o.push(/schwere Arbeit/.test(v),!/schwierige Arbeit/.test(v),/Zor iş ondan sonra geliyor/.test(v),Object.keys(EDITS).join());
    const [f]=word('schwere');f.dispatchEvent(new MouseEvent('click',{bubbles:true}));await W(80);byId('edtext').value='Die schwierige Arbeit kommt danach.';byId('edok').click();await W(150);Object.keys(EDITS).forEach(k=>delete EDITS[k]);saveEdits();
    said='';const [t]=word('ondan');t.dispatchEvent(new MouseEvent('click',{bubbles:true}));await W(80);o.push(byId('edbox').open,/original language/.test(said));byId('edbox').open&&byId('edbox').close();setEditing(false);return o})()`)
}
// main Turkish, second German; the text's own tab shows German: its second language is Turkish then, whatever the menu says
await js(`(()=>{setLang('tr');setSide('de');SET.set('layout','p');return 1})()`); await sleep(300)
out.tab = await js(`(()=>{const a=document.querySelector('main article');show(a,'de');const c=a.querySelector('.ilc'),s=c.querySelector('.s')||c,p=pairOf(s);return [root.dataset.side,c.dataset.ilv,wmKey(s),p.l,p.t]})()`)
out.errors = errors.slice(0, 3)
const want = JSON.stringify(same['de-tr sbs']), differs = Object.keys(same).filter((k) => JSON.stringify(same[k]) !== want)
out.same = same['de-tr sbs']; for (const k of differs) out[k] = Object.fromEntries(Object.keys(same[k]).filter((n) => JSON.stringify(same[k][n]) !== JSON.stringify(same['de-tr sbs'][n])).map((n) => [n, same[k][n]]))
const s = out.same, P1 = 'Die schwierige Arbeit kommt danach.', P1T = 'Zor iş ondan sonra geliyor.'
const checks = { layouts: JSON.stringify(['de-tr sbs', 'de-tr p', 'de-tr s', 'tr-de sbs', 'tr-de p', 'tr-de s'].map((k) => out[k + ' copy'])) === JSON.stringify(['', 'tr block', 'tr sentence,tr block', '', 'de block', 'de sentence,de block']),
  everywhere: differs.length === 0,
  word: JSON.stringify(s.word) === JSON.stringify(['a0-0:1', 'schwierige', 'schwierige', true, P1, P1T, 'tr', 'schwierige', P1, 'de']),
  request: Array.isArray(s.request) && s.request[0] === 'a0-0:0' && JSON.stringify(s.request[1]).includes('Geduld'),
  ask: s.ask[0] === 'de' && s.ask[1] === 'a0-0:1' && s.ask[2].includes(P1) && s.ask[3].some((t) => t.includes(P1T)),
  flag: JSON.stringify(s.flag) === '["a0-0:1",""]', list: JSON.stringify(s.list) === '["a0-0:3","a0-0:3"]',
  edit: JSON.stringify(s.edit) === JSON.stringify([true, P1, true, true, true, 'a0-0:1', false, true]),
  tab: JSON.stringify(out.tab.slice(0, 4)) === JSON.stringify(['de', 'tr', 'a0-0:0@tr', 'de']) && out.tab[4].startsWith('Heute lernen'),
  errors: errors.length === 0 }
report(out, Object.keys(checks).filter((k) => !checks[k]))
