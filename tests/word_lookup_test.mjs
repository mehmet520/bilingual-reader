// word_lookup_test.mjs - ⋯ More > Word Cards on the reading page and the level line (headless Edge with a throwaway profile,
// mock engine): a page made with --level B1 names the level only in How This Page Works; with Look Up Words on a click on a
// word opens the small window with the word, its sentence and the translated sentence; a word without a meaning offers Add Meaning
// and no Add to Word Cards (a card needs a meaning), a word with one Add to Word Cards, which puts it in the list (once), the app link carries the list, and the list goes to reader_cards.py (the word cards module) as the app would send it.
// Usage: node word_lookup_test.mjs <repo> [folder for screenshots]   -> last line JSON {"ok": bool, "failed": [...]}
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openEdge, report } from './edge.mjs'

const K = resolve(process.argv[2]), SHOTS = process.argv[3]
const T = mkdtempSync(join(tmpdir(), 'lookup-page-'))
const PY = process.env.OKUMA_PYTHON || join(process.env.HOME, 'Agent-Works/00_Ortak/python3')
const env = { ...process.env, OKUMA_CACHE: 'off', OKUMA_SESSIZ: '1', OKUMA_UI_LANG: 'en' }
writeFileSync(join(T, 'a.txt'), 'Heute lernen wir eine schwierige Sprache. Das braucht vor allem Geduld.\n\nWir spielen gemeinsam im Garten.\n')
spawnSync(PY, [join(K, 'make_reader.py'), join(T, 'a.txt'), '--hedef', join(T, 'o'), '--langs', 'tr', '--engine', 'mock', '--fallback', 'none', '--level', 'B1', '--word-meanings', '--word-range', '100-150', '--word-show', 'dblclick'], { env, encoding: 'utf8', timeout: 300000 })
const FILE = join(T, 'o', readdirSync(join(T, 'o')).find((f) => f.endsWith('.html')))
const { cdp, js, view, sleep, go } = await openEdge({ width: 1100, height: 800, clean: [T] })
const shot = async (n) => { if (SHOTS) writeFileSync(join(SHOTS, n + '.png'), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')) }
await go(FILE)
const out = {}
out.level = await js(`howHtml().includes('Translated at level B1.') && !document.querySelector('main').innerText.includes('B1 ')`)
out.trB1 = await js(`document.querySelector('main .v[data-v="tr"] p[data-p="0"]').textContent.startsWith('[tr:B1]')`)
out.defaultOn = await js(`LOOKUP===true&&byId('lookup').checked`)   // on by default
// the one-time note at the bottom: shown on the first page with meanings, closed once and remembered
await shot('word-meanings-note')
out.tip = await js(`(()=>{const b=document.querySelector('.wm-tip'),r=[!!b,b.textContent.includes('Words with a dotted underline')];document.querySelector('.wm-tip button').click();return r.concat([!b.isConnected,store.get('wordsTip')])})()`)
out.help = await js(`howHtml().includes('A double-click')&&keyGroups().some(g=>g.rows.some(r=>r[0]==='Word box'))`)
await js(`setTts(true);1`)
await js(`CP.close();1`); await sleep(400)   // the panel would cover the text
// a real pointer click on the word "Geduld": its position from a text range
const pos = await js(`(()=>{const p=document.querySelector('main .v[data-v="de"] p[data-p="0"]');const w=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const i=n.textContent.indexOf('Geduld');if(i>=0){const r=document.createRange();r.setStart(n,i+2);r.setEnd(n,i+3);const b=r.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2];}}return null})()`)
// a single click does not open it (it reads aloud when Read aloud is on); a double-click does
for (const t of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type: t, x: pos[0], y: pos[1], button: 'left', clickCount: 1 })
await sleep(400)
out.singleClosed = await js(`!WM.isOpen()`)
out.singleReads = await js(`!!speakingEl`)                 // the single click read aloud after the double-click interval
await js(`stopSpeak();ttsHi(null);1`); await sleep(200)
for (const n of [1, 2]) for (const t of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type: t, x: pos[0], y: pos[1], button: 'left', clickCount: n })
await sleep(400)
out.pop = await js(`[!WM.isOpen(),WM.part('w').textContent,WM.part('m').textContent,WM.part('t').textContent,document.activeElement===WM.box()]`)
out.dblNoRead = await js(`!speakingEl`)                   // the double-click did not start reading
out.meaning = await js(`(()=>{const p=document.querySelector('main .v[data-v="de"] p[data-p="0"]');return meaningOf('schwierige',p)?.m})()`)
// a technical term: its equivalent in the target language, then its explanation
out.term = await js(`(()=>{WM.close();const p=document.querySelector('main .v[data-v="de"] p[data-p="1"]'),k=flagKey(p);(WORDS.items[k]=WORDS.items[k]||[]).unshift({w:'Garten',m:'Ort mit Pflanzen',t:'bahçe',k:'term'});
  const w=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const i=n.textContent.indexOf('Garten');if(i>=0){const r=document.createRange();r.setStart(n,i+2);r.setEnd(n,i+3);const b=r.getBoundingClientRect();WM.open(b.left+b.width/2,b.top+b.height/2,n.parentElement);break;}}
  return WM.part('m').textContent+'|'+WM.part('o').textContent})()`)
await sleep(300); await shot('word-window-term'); await js(`WM.close();1`)
// the window for a marked word (with its meaning), for the screenshot
await js(`(()=>{WM.close();const w=document.querySelector('main .v[data-v="de"] .wm');const b=w.getBoundingClientRect();WM.open(b.left+b.width/2,b.top+b.height/2,w);return 1})()`)
await sleep(300); await shot('word-window-with-meaning'); await js(`WM.close();1`)
await shot('word-lookup-window')
// closing: Esc (focus back to the sentence), a click outside; × is there for touch
out.close = await js(`(async()=>{const r=[];document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));r.push(!WM.isOpen(),!!document.activeElement?.closest('main [data-p]'));
  const w=document.querySelector('main .v[data-v="de"] .wm'),b=w.getBoundingClientRect();WM.open(b.left+b.width/2,b.top+b.height/2,w);const h=document.querySelector('header');
  h.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,isPrimary:true,button:0}));h.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,isPrimary:true,button:0}));r.push(!WM.isOpen(),!!WM.part('close'));return r})()`)
// a marked word that stands first in its section: bold by a stroke (it takes no room), one tone further from the background than the text, a dotted underline; contrast stays >= 7:1
out.mark = await js(`(()=>{const w=document.querySelector('main .wm.wm1');if(!w)return null;const c=s=>{const v=s.match(/[\\d.]+/g).slice(0,3).map(Number);return s.startsWith('color(')?v.map(x=>x*255):v},L=([r,g,b])=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)};
  const cs=getComputedStyle(w),bgEl=w.closest('[data-p]');let bg=getComputedStyle(bgEl).backgroundColor;if(/rgba\\(0, 0, 0, 0\\)|transparent/.test(bg))bg=getComputedStyle(document.body).backgroundColor;
  const a=L(c(cs.color)),b=L(c(bg)),ct=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05),pc=getComputedStyle(bgEl).color;const a2=L(c(pc)),ct2=(Math.max(a2,b)+0.05)/(Math.min(a2,b)+0.05);
  return [document.querySelectorAll('main .wm').length,parseFloat(cs.webkitTextStrokeWidth),Math.round(ct*10)/10,Math.round(ct2*10)/10,w.textContent]})()`)
// a double tap (touch) opens it too
await js(`WM.close();1`)
// (the two taps are sent together: waiting for the answer in between made them two single taps on a slow machine)
await Promise.all([1, 2].flatMap(() => [cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pos[0], y: pos[1] }] }), cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })]))
await sleep(400)
out.tap = await js(`[!WM.isOpen(),WM.part('w').textContent]`)
// a word without a meaning (Geduld): no Add to Word Cards, Add Meaning instead (the word meanings module's requests); a marked word is added
out.noMeaning = await js(`[byId('wadd')?.hidden===true,(()=>{const b=WM.box().querySelector('[data-act="wreqadd"]');return !!b&&!b.hidden})()]`)
await js(`(()=>{WM.close();const w=[...document.querySelectorAll('main .v[data-v="de"] .wm')].find(x=>x.textContent==='schwierige');const b=w.getBoundingClientRect();WM.open(b.left+b.width/2,b.top+b.height/2,w);return 1})()`); await sleep(300)
out.added = await js(`(()=>{byId('wadd').click();return [CARDS.length,CARDS[0]?.w,CARDS[0]?.lang,byId('mCards').textContent.replace(/\\D/g,'')]})()`)
out.addedNote = await js(`[...document.querySelectorAll('.pc-n .pc-nt')].some(x=>x.textContent.startsWith('Added to Word Cards: schwierige'))`)   // the page core's notice
await js(`WC.open();1`); await sleep(300); await shot('word-cards-list')
out.link = await js(`(()=>{let u='';const d=Object.getOwnPropertyDescriptor(Location.prototype,'href');return CARDS.length})()`)
out.copy = await js(`(async()=>{let t='';PC.copy=x=>{t=x;return Promise.resolve(true)};document.querySelector('.cpm-panel .wcl-copy').click();await new Promise(r=>setTimeout(r,50));return t})()`)   // the word cards module's list
// the app's side: reader_cards.py with this list (mock engine) into the page's card file beside the reading file
const req = join(T, 'req.json')
writeFileSync(req, JSON.stringify({ page: join(T, 'a.html'), title: 'a', native: 'tr', engines: ['mock'], items: JSON.parse(await js(`JSON.stringify(CARDS)`)) }))
const r = spawnSync(PY, [join(K, 'reader_cards.py'), req], { encoding: 'utf8', env })
out.cards = (JSON.parse(r.stdout || '{}').added || []).map(x => x.split(' ').pop())
// Show meaning, hover (WCAG 1.4.13): opens after the pointer rests 500 ms on a marked word, takes no focus, stays while the
// pointer moves into the window, closes after it left both or with Esc; with ⌥ (alt mode) only while Alt is held
await js(`WM.close();CP.close();WORDS.show='hover';scrollTo(0,0);1`); await sleep(400)
const wmPos = await js(`(()=>{const b=document.querySelector('main .v[data-v="de"] .wm').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`)
const move = (x, y, modifiers = 0) => cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers })
await move(wmPos[0], wmPos[1]); await sleep(200)
out.hover = [await js(`!WM.isOpen()`)]; await sleep(500)
out.hover.push(await js(`[!WM.isOpen(),WM.part('w').textContent,document.activeElement!==WM.box()]`))
const popPos = await js(`(()=>{const b=WM.box().getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`)
await move(popPos[0], popPos[1]); await sleep(500); out.hover.push(await js(`!WM.isOpen()`))
await move(5, 700); await sleep(450); out.hover.push(await js(`!WM.isOpen()`))
await move(wmPos[0], wmPos[1]); await sleep(700)
out.hover.push(await js(`(()=>{const a=!WM.isOpen();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return [a,!WM.isOpen()]})()`))
await move(5, 700); await js(`WORDS.show='alt';1`); await sleep(200)
await move(wmPos[0], wmPos[1]); await sleep(700); out.alt = [await js(`!WM.isOpen()`)]
await move(wmPos[0] + 1, wmPos[1], 1); await sleep(300); out.alt.push(await js(`!WM.isOpen()`))
// another marked word while a hover window is open: the old one closes at once, the new one opens without waiting
await move(5, 700); await js(`WM.close();WORDS.show='hover';1`); await sleep(200)
const wm2 = await js(`(()=>{const b=document.querySelector('main .v[data-v="de"] p[data-p="1"] .wm').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`)
await move(wm2[0], wm2[1]); await sleep(700); out.swap = [await js(`WM.part('w').textContent`)]   // the window opens under it
await move(wmPos[0], wmPos[1]); await sleep(80); out.swap.push(await js(`[!WM.isOpen(),WM.part('w').textContent]`))
await move(5, 700); await sleep(450)
// single-key shortcuts (ui-template.md 10.13): they work with the focus on a link or button, pause inside a dialog
// (the page core's registry: ? on the Skip to Text link opens Keyboard Shortcuts; inside the open Settings panel it waits)
out.keysBtn = await js(`(()=>{CP.show('toc');const k=b=>b.dispatchEvent(new KeyboardEvent('keydown',{key:'?',bubbles:true}));const s=byId('skip');s.focus();k(s);const a=CP.view();CP.show('toc');
  SET.open('general');const x=document.querySelector('.spm-panel .spm-x');x.focus();k(x);const b=CP.view();SET.close();CP.show('toc');CP.close();document.activeElement?.blur();return [a,b]})()`); await sleep(400)
// the box's sentence: a paragraph without sentence spans is split; only the sentence with the word, no translation when the counts differ
out.sentOf = await js(`(()=>{const d=document.createElement('p');d.textContent='Erster Satz hier. Zweiter Satz mit schwierige Sache! Dritter Satz.';return sentOf(d,'schwierige')})()`)
// a word in no sentence of its paragraph gives no sentence (not the paragraph)
out.sentNone = await js(`(()=>{const d=document.createElement('p');d.textContent='Erster Satz hier. Zweiter Satz.';return sentOf(d,'Garten')})()`)
// the sentence's translation comes from the column shown opposite the word: a third column "en" on screen gives the English sentence
out.pairVis = await js(`(()=>{const a=document.querySelector('main article'),tr=a.querySelector(':scope>.v[data-v="tr"]'),en=tr.cloneNode(true);en.dataset.v='en';en.setAttribute('lang','en');en.classList.remove('side');
  en.querySelectorAll('[data-p]').forEach(p=>{p.textContent='EN eins. EN zwei.';p.removeAttribute('lang');});a.appendChild(en);const s0=root.dataset.side;
  const el=a.querySelector(':scope>.v[data-v="de"] p[data-p="0"]'),r=[],side=l=>{root.dataset.side=l;sideOf(a)};side('');let x=pairOf(el);r.push([x.l,x.t.length>0]);
  side('en');x=sentOf(el,'Geduld');r.push([x[2],x[1]]);side('tr');x=pairOf(el);r.push([x.l,x.t.length>0]);
  en.remove();side(s0);return r})()`)
// a marked word: the first whole-word match in a text part, also after a part-word match ("Krankenhaus … Haus"); Enter opens it with its entry
out.wmMulti = await js(`(()=>{const p=document.createElement('p');p.textContent='Hausboot Haus';const k='zz-0:0';document.querySelector('main').append(p);
  const save=srcEl;window.srcEl=x=>x===k?p:save(x);WORDS.items[k]=[{w:'Haus',m:'x'}];markWords();const m=p.querySelector('.wm'),r=[m&&m.textContent,p.querySelectorAll('.wm').length,m&&WM.wordOf(m).w];
  delete WORDS.items[k];window.srcEl=save;p.remove();return r})()`)
// Word box position (ui-template.md 10.8): Auto opens the box under the whole sentence, 8 px away; Above the Word over the word's
// line; the reader's choice in ⚙ Settings > General; the box shows the engine's example sentence and its translation
// the word popover is placed asynchronously (Floating UI, before the next frame): WM.placed() waits for the last placing
out.pos = await js(`(async()=>{WM.close();const w=document.querySelector('main .v[data-v="de"] p[data-p="0"] .wm'),u=w.closest('.s[data-s]')||w.closest('[data-p]'),b=w.getBoundingClientRect();
  WM.open(b.left+b.width/2,b.top+b.height/2,w,true);await WM.placed?.();const P=WM.box().getBoundingClientRect(),U=u.getBoundingClientRect(),r=[Math.round(P.top-U.bottom),WM.part('x').textContent];WM.close();
  const sel=byId('wpos');sel.value='above';sel.dispatchEvent(new Event('change'));const y0=scrollY;scrollTo(0,0);await new Promise(r=>setTimeout(r,60));const pad=document.createElement('div');pad.style.height='400px';document.querySelector('main').prepend(pad);   // room above the word: the box keeps clear of the toolbar
  const c=w.getBoundingClientRect();WM.open(c.left+c.width/2,c.top+c.height/2,w,true);await WM.placed?.();const Q=WM.box().getBoundingClientRect();
  r.push(Math.round(c.top-Q.bottom),store.get('wordPos'),!byId('wposrow').hidden,WM.box().dataset.side,getComputedStyle(WM.box(),'::before').display);WM.close();pad.remove();scrollTo(0,y0);store.set('wordPos','');return r})()`)
// Show meaning in ⚙ Settings > General: the reader's choice, kept in this browser, before the file's
out.wshow = await js(`(()=>{SET.open('words');SET.close();const r=[!byId('wshowrow').hidden,byId('wshow').value===wShow()];const s=byId('wshow');s.value='alt';s.dispatchEvent(new Event('change'));r.push(store.get('wordShow'),wShow());store.set('wordShow','');r.push(wShow());return r})()`)
await js(`WM.close();WORDS.show='dblclick';1`); await move(5, 700)
// Words ↔ Off-list words (transfer lists): ↓ in Words takes an entry out at once (its mark goes) and the off-list appears with it;
// in the off-list ⌥↓ and dragging ≡ reorder, × (a real click) removes, Undo and ⌘Z take each change back, ↑ puts an entry back into
// Words; the edits (order, removed, count) are what the lists' one Apply in Bilingual Reader sends
out.wall = await js(`(()=>{const c=document.querySelector('.wallbtn[data-list="word"]');if(c.getAttribute('aria-expanded')!=='true')c.click();
  const mv=()=>document.querySelector('#wl-word-p .wmv');mv().click();mv().click();
  const b=document.querySelector('.wallbtn[data-kind="word"]');if(b.getAttribute('aria-expanded')!=='true')b.click();
  return [[...byId('wall-word-l').children].map(x=>x.dataset.id),document.querySelectorAll('main .wm[data-k="word"]').length,!!document.querySelector('.wallbtn[data-list="word"]'),
    JSON.stringify(editPayload().words.count),document.querySelectorAll('.wall .wallapp').length]})()`)
out.wallKey = await js(`(()=>{const li=byId('wall-word-l').children[0];li.focus();li.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true}));
  return [[...byId('wall-word-l').children].map(x=>x.dataset.id),document.activeElement.dataset.id]})()`)
await js(`byId('wall-word-l').scrollIntoView({block:'center'});1`); await sleep(300)
const xPos = await js(`(()=>{const b=byId('wall-word-l').children[0].querySelector('.wdel').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`)
for (const t of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type: t, x: xPos[0], y: xPos[1], button: 'left', clickCount: 1 })
await sleep(200)
out.wallDel = await js(`[byId('wall-word-l').children.length,WM.ed.removed.slice(),!byId('wall-word-u').hidden]`)
await shot('off-list-words')
out.wallUndo = await js(`(()=>{byId('wall-word-u').click();return [[...byId('wall-word-l').children].map(x=>x.dataset.id),WM.ed.removed.length]})()`)
out.wallDrag = await js(`(()=>{const l=byId('wall-word-l'),a=l.children[0],b=l.children[1],dt=new DataTransfer(),r=a.getBoundingClientRect();
  b.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));a.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.left+5,clientY:r.top+2}));
  b.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return [...l.children].map(x=>x.dataset.id)})()`)
// Undo is a stack per kind: its label names the change it undoes; ⌘Z / Ctrl+Z in the list undoes too; ↑ marks the word again
out.undo = await js(`(()=>{const L=()=>byId('wall-word-l'),u=()=>byId('wall-word-u'),ids=()=>[...L().children].map(x=>x.dataset.id).join(),start=ids(),r=[];
  L().querySelector('[data-id="a0-0:1|gemeinsam"] .wdel').click();r.push(u().textContent);
  L().dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,ctrlKey:true,bubbles:true,cancelable:true}));r.push(ids()===start);
  L().querySelector('[data-id="a0-0:0|schwierige"] .wmv').click();r.push(document.querySelectorAll('main .wm[data-k="word"]').length,u().textContent.startsWith('Undo Move of “'));
  u().click();r.push(document.querySelectorAll('main .wm[data-k="word"]').length);return r})()`)
// Clear This File's Browser Data… (the RESET list): the lists and the marks follow at once
out.reset = await js(`(()=>{store.set(FK('wordEdits'),'');RESET.forEach(f=>{try{f(true)}catch(e){}});
  return [!!document.querySelector('.wallbtn[data-list="word"]'),!document.querySelector('.wallbtn[data-kind="word"]'),document.querySelectorAll('main .wm[data-k="word"]').length]})()`)
// a new display language draws the open lists again (the move button's name)
out.relang = await js(`(()=>{const c=document.querySelector('.wallbtn[data-list="word"]');if(c.getAttribute('aria-expanded')!=='true')c.click();setUIL('de');const t=document.querySelector('#wl-word-p .wmv')?.getAttribute('aria-label');setUIL('en');return t})()`)
// a closed notice is inert (not in the tab order)
out.noteInert = await js(`(()=>{const n=note('x');n.close();return !n.el.isConnected})()`)   // a closed notice leaves the page (the page core's notices)
await js(`store.set(FK('wordEdits'),'');WM.reloadEdits();1`)
await js(`SET.open('general');1`); await sleep(300); await shot('settings-general'); await js(`SET.close();1`)

// The lists at the end of the file (the module's chips): Words opens with rows as the word window writes them, listed in the
// contents; ↩ marks the sentence, + adds the word to Word Cards with its meaning; the chip follows the display language; printing
// takes the lists chosen in the PDF dialog's Include in print
await js(`CP.show('toc');1`); await sleep(200)
// One list component: Words one column at every width, every row the same card parts (word, body)
out.wcols = await js(`(()=>{const c=document.querySelector('.wallbtn[data-list="word"]');if(c.getAttribute('aria-expanded')!=='true')c.click();const d=byId('wl-word-p'),u=d.querySelector('ul'),n=()=>getComputedStyle(u).gridTemplateColumns.split(' ').length;
  const wl=u,one=wl.children.length>0&&new Set([...wl.children].map(li=>Math.round(li.getBoundingClientRect().left))).size===1&&getComputedStyle(wl).columnCount==='auto';
  d.style.width='1000px';const wide=n();d.style.width='700px';const narrow=n();d.style.width='';const parts=l=>[...l.querySelector('.wlt').children].map(c=>c.classList[0]).join();
  return [one,wide,narrow,parts(d.querySelector('li'))==='whw,wbd']})()`)
// the word box: word — meaning, then the translation of the text's sentence, then the example and its translation in an inner box,
// each line in its language's colour
// the parts of the box from top to bottom, those of the scrolling part .wpin in its place (the word stands outside it, beside the close button)
out.popOrder = await js(`[[...WM.box().children].flatMap(c=>c.matches('.wpin')?[...c.children]:[c]).map(c=>[...c.classList].find(x=>x.startsWith('wpop-'))||c.className).join(),getComputedStyle(WM.part('x')).borderTopStyle,getComputedStyle(WM.box()).overflow,WM.box().matches('[popover]'),!document.querySelector('#wpop,#wpopW,#wclose')]`)
// inline HTML in a text stays text, only attribute-less <sub>/<sup> pairs are shown as such
out.inlineHtml = spawnSync(PY, ['-c', 'import sys; sys.path.insert(0, sys.argv[1]); import reader_page as r; print(r.inline("HfO<sub>2</sub> <b>x</b> <sub class=a>3</sub>"))',
  process.env.OKUMA_READER || join(K, 'vendor/bilingual-reader/scripts')], { encoding: 'utf8' }).stdout.trim()
// abbreviations (k "abbr"): the same row as the word box writes them; their own list, never counted in Words
out.abbr = await js(`(()=>{const k='a0-0:0',L=WORDS.items[k],e={w:'IEDM',k:'abbr',al:'en',e:'International Electron Devices Meeting',m:'Langform',t:'uzun biçim'};
  const rw=WM.row(e,false,'de'),h=[rw.querySelector('.whw').textContent+'|'+rw.querySelector('.whw').lang,[...rw.querySelectorAll('.wmn span')].map(x=>x.lang+':'+x.textContent),/\\((en|de|tr)\\)/.test(rw.textContent)],kk=WORDS.kinds;WORDS.kinds=['abbr','term','word'];L.push(e);const r=[WM.marked('abbr').length,WM.marked('word').every(x=>x.e.k!=='abbr'),h];L.pop();WORDS.kinds=kk;return r})()`)
out.wlist = await js(`(()=>{const d=byId('wl-word-p');return [!d.hidden,[...d.querySelectorAll('li .wlt')].map(x=>x.querySelector('.whw').textContent+' | '+x.querySelector('.wmn').textContent),[...d.querySelectorAll('li .wex span:first-child')].map(x=>x.textContent+'|'+x.lang),!!document.querySelector('.cpm-panel [data-id="wl-word"]'),d.closest('article')?.id]})()`)
out.wlex = await js(`document.querySelector('.wrows .wex')?.textContent`)
out.wgo = await js(`(()=>{document.querySelectorAll('#wl-word-p .wgo')[1].click();const p=srcEl('a0-0:1');return !!(p.classList.contains('flash')||p.querySelector('.flash'))})()`)
await js(`CP.close();byId('wm-lists').scrollIntoView({block:'center'});1`); await sleep(400); await shot('words-and-terms')
out.wplus = await js(`(()=>{document.querySelectorAll('#wl-word-p .wract')[0].click();const c=CARDS.find(x=>x.w==='schwierige');return c?[c.m,c.s]:null})()`)
out.wlang = await js(`(async()=>{SET.set('uiLang','de');CP.open('peek');await new Promise(r=>setTimeout(r,200));const r=[document.querySelector('.wallbtn[data-list="word"]').textContent,document.querySelector('#wl-word-p .whw').textContent,document.querySelector('.cpm-panel [data-id="wl-word"] .cpm-t').textContent];SET.set('uiLang','en');CP.close();return r})()`)
// the list left out in Print… (kept with Print…, the print window itself not opened here) is hidden in print; Cancel would keep the stored choice;
// the word lists are parts of Print…'s one Include in print list (the word meanings module's printWith)
out.wprint = await js(`(async()=>{const w=ms=>new Promise(f=>setTimeout(f,ms)),go=async()=>{document.querySelector('dialog[open] .prn-go').click();await w(250);};window.print=()=>{};
  const d=byId('wl-word-p');d.hidden=true;dispatchEvent(new Event('beforeprint'));const a=!d.hidden;dispatchEvent(new Event('afterprint'));const r=[a,!d.hidden];
  const cb=()=>document.querySelector('dialog[open] input[data-id="words-wl-word"]');PRN.open();cb().click();await go();dispatchEvent(new Event('beforeprint'));r.push(!d.hidden);dispatchEvent(new Event('afterprint'));PRN.open();cb().click();await go();return r})()`)
// a window up to 600 px wide (mouse, no touch): the word box is a bottom sheet, 8 px from the sides and above the player, without the notch
await view(600, 800); await sleep(400)
out.sheet = await js(`(()=>{WM.close();scrollTo(0,0);const w=document.querySelector('main .v[data-v="de"] .wm');if(!w)return null;w.scrollIntoView({block:'center'});const b=w.getBoundingClientRect();WM.open(b.left+2,b.top+b.height/2,w);
  const P=WM.box().getBoundingClientRect(),r=[Math.abs(innerHeight-8-(document.body.classList.contains('player')?byId('player').offsetHeight:0)-P.bottom)<2,Math.round(P.left),!!WM.box().dataset.side];WM.close();
  // a word low in the window: the box stands at the top, not over the word
  const pad=document.createElement('div');pad.style.height='900px';document.querySelector('main').prepend(pad);scrollBy({top:w.getBoundingClientRect().top-innerHeight*.8,behavior:'instant'});const c=w.getBoundingClientRect();WM.open(c.left+2,c.top+c.height/2,w);const Q=WM.box().getBoundingClientRect();r.push(WM.box().dataset.sheet,Q.bottom<c.top&&Q.top>=8);WM.close();pad.remove();return r})()`)
await view(390, 800, true); await sleep(500)
await js(`byId('wl-word-p').hidden=false;byId('wm-lists').scrollIntoView({block:'center'});1`); await sleep(300); await shot('words-and-terms-phone')
out.wphone = await js(`(()=>{const l=document.querySelector('.wrows li'),t=l.querySelector('.wlt').getBoundingClientRect(),b=l.querySelector('.wlb').getBoundingClientRect();return b.top>=t.bottom-1})()`)
await view()
// inside the sentence being read every marking (word with a meaning, gloss and its language colours, link) has the highlight's text
// colour, >= 7:1 on the fill, in a light theme, a dark one and Quiet (which colours a coloured sentence's text), with the theme's
// highlight, a dark fill and a light fill
out.hlMarked = await js(`(()=>{const e=[...document.querySelectorAll('main .v.on .s')].find(s=>s.querySelector('.wm'));if(!e)return 'no marked sentence';
  const g=document.createElement('span');g.className='gl';g.innerHTML=' (<span lang="tr">bellek</span> <a href="#x">x</a>)';e.appendChild(g);const P=s=>{const v=s.match(/[\\d.]+/g).map(Number);return s.startsWith('color(')?v.slice(0,3).map(x=>x*255):v.slice(0,3)};
  const set=o=>{let t=PALS.find(p=>p.id==='t');if(!t){t={id:'t',name:'Test'};PALS.push(t);}Object.assign(t,pvals(CF),o);palWrite();palSelect('t');};const bad=[];
  for(const th of ['ivory','night','quiet'])for(const o of [{fill:'auto'},{fill:'#1b2433'},{fill:'#fff3b0'}]){root.dataset.theme=th;set(o);spText();ttsHi({el:e});
   const sp=P(getComputedStyle(e).color),f=fillHex(eff()),bg=cssRgb(cv('--bg')),fr=hexRgb(f),al=f.length>7?parseInt(f.slice(7,9),16)/255:1,m=bg.map((v,i)=>Math.round(fr[i]*al+v*(1-al)));
   e.querySelectorAll('*').forEach(x=>{if(![...x.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))return;const c=P(getComputedStyle(x).color);if(c.join()!==sp.join()||ctr(c,m)<7)bad.push(th+' '+o.fill+' '+x.className+' '+ctr(c,m).toFixed(2));});}
  ttsHi(null);g.remove();palSelect('original');delete root.dataset.theme;return bad.length?bad.slice(0,5):true})()`)
// an abbreviation in the word box: its own expansion and language code first when it comes from another language, then the text's
// language, then the translation; an expansion equal to an earlier one is left out
out.abbrBox = await js(`[(e=>WM.abbrText(e,LANGS[0]))({w:'DRAM',k:'abbr',al:'en',e:'Dynamic Random-Access Memory',m:'Dynamischer Speicher',t:'dinamik bellek'}),(e=>WM.abbrText(e,LANGS[0]))({w:'Kfz',k:'abbr',al:'de',e:'kraftfahrzeug',m:'Kraftfahrzeug',t:'motorlu taşıt'}),(e=>WM.abbrText(e,LANGS[0]))({w:'Kfz',k:'abbr',m:'Kraftfahrzeug',t:'Kraftfahrzeug'})]`)
// several explanation languages (Settings > Words > Explanation language): the box and the rows show the display language's first
out.langOrder = await js(`(()=>{const was=WORDS.langs;WORDS.langs=['tr','en'];const r=[];setUIL('en');r.push(WM.order().join());setUIL('tr');r.push(WM.order().join());setUIL('en');
  WORDS.langs=['tr'];r.push(WM.order().join());WORDS.langs=was;return r})()`)
// light dismiss (ui-template.md §10.8): with ⋯ More, ⚙ Settings or the word box open, the first click on the text only closes it (the
// page gets no click: no reading starts); the next click is the page's again
const clickAt = async (sel) => { const q = await js(`(()=>{const b=document.querySelector('${sel}').getBoundingClientRect();return [b.left+6,b.top+Math.min(10,b.height/2)]})()`)
  for (const t of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type: t, x: q[0], y: q[1], button: 'left', clickCount: 1 }); await sleep(200) }
await js(`(()=>{WM.close();window.__pc=0;document.addEventListener('click',e=>{if(e.target.closest('main'))window.__pc++;});scrollTo(0,0);return 1})()`)
out.dismiss = []
out.dismiss.push(await js(`(()=>{byId('morebtn').click();return !byId('moremenu').hidden})()`))
await clickAt('main .v[data-v="de"] [data-p]'); out.dismiss.push(await js(`[!byId('moremenu').hidden,window.__pc]`))
out.dismiss.push(await js(`(()=>{byId('menubtn').click();return SET.isOpen()})()`))
await clickAt('main .v[data-v="de"] [data-p]'); out.dismiss.push(await js(`[SET.isOpen(),window.__pc]`))
await js(`(()=>{const m=document.querySelector('main .wm');const r=m.getBoundingClientRect();WM.open(r.left+2,r.top+2,m,false);return 1})()`)
await clickAt('h1, header .ttl, main article h2'); out.dismiss.push(await js(`[!WM.isOpen(),window.__pc]`))
await clickAt('main .v[data-v="de"] [data-p]'); out.dismiss.push(await js(`window.__pc`))
// a word that stands in the text three times (twice in one paragraph): every place is marked and opens with its own sentence, bold only the first in the
// section; the lists, Words (n) and "Words per 1000 words" count the word once
{ writeFileSync(join(T, 'b.txt'), 'Heute lernen wir eine schwierige Sprache. Wir spielen gemeinsam im Garten.\n\nDie schwierige Prüfung kommt morgen. Danach fragt niemand nach der schwierige Sache.\n')
  spawnSync(PY, [join(K, 'make_reader.py'), join(T, 'b.txt'), '--hedef', join(T, 'o2'), '--langs', 'tr', '--engine', 'mock', '--fallback', 'none', '--word-meanings', '--word-range', '100-150'], { env, encoding: 'utf8', timeout: 300000 })
  await go(join(T, 'o2', readdirSync(join(T, 'o2')).find((f) => f.endsWith('.html')))); await sleep(300)
  out.every = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),M=[...document.querySelectorAll('main .v[data-v="de"] .wm')].filter(x=>x.textContent==='schwierige'),r=[M.length,M.map(x=>+x.matches('.wm1')).join('')];
    for(const m of M){m.scrollIntoView({block:'center'});await w(100);const b=m.getBoundingClientRect();WM.open(b.left+b.width/2,b.top+b.height/2,m);await w(200);byId('wadd').hidden||byId('wadd').click();await w(100);r.push([WM.part('w').textContent,(WC.items[0]||{}).s]);WM.close();WC.clear()}return r})()`)
  out.once = await js(`(()=>{const b=document.querySelector('.wallbtn[data-list="word"]');if(b.getAttribute('aria-expanded')!=='true')b.click();const L=[...document.querySelectorAll('#wl-word-p li .whw')].map(x=>x.textContent);return [L.filter(x=>x==='schwierige').length,L.length,+b.textContent.replace(/\\D/g,''),WM.marked('word').length,howHtml().includes('opens at each of these places')]})()`)
  // "Words per 1000 words" shows the entries, not the marks, and a smaller number takes a word away with all its marks
  out.per = await js(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),D=()=>[...new Set([...document.querySelectorAll('main .wm')].map(x=>x.dataset.id))].length;SET.open('words');await w(300);const i=byId('wper-word'),W=WM.wordCount(),r=[+i.value===Math.round(2000/W),WM.marked('word').length,D()];
    i.value=Math.round(1000/W);i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));await w(300);r.push(WM.marked('word').length,D());SET.close();return r})()`) }
const checks = {
  every: JSON.stringify(out.every) === JSON.stringify([3, '100', ['schwierige', 'Heute lernen wir eine schwierige Sprache.'], ['schwierige', 'Die schwierige Prüfung kommt morgen.'], ['schwierige', 'Danach fragt niemand nach der schwierige Sache.']]),
  per: JSON.stringify(out.per) === '[true,2,2,1,1]',
  once: Array.isArray(out.once) && out.once[0] === 1 && out.once[1] === out.once[2] && out.once[2] === out.once[3] && out.once[4] === true,
  langOrder: JSON.stringify(out.langOrder) === JSON.stringify(['en,tr', 'tr,en', 'tr']),
  abbrBox: JSON.stringify(out.abbrBox) === JSON.stringify(['Dynamic Random-Access Memory · Dynamischer Speicher · dinamik bellek', 'Kraftfahrzeug · motorlu taşıt', 'Kraftfahrzeug']),
  hlMarked: out.hlMarked === true,
  sentOf: JSON.stringify(out.sentOf) === JSON.stringify(['Zweiter Satz mit schwierige Sache!', '', '']) && JSON.stringify(out.sentNone) === '["","",""]',
  pairVis: JSON.stringify(out.pairVis) === JSON.stringify([['tr', true], ['en', 'EN zwei.'], ['tr', true]]),
  wmMulti: JSON.stringify(out.wmMulti) === JSON.stringify(['Haus', 1, 'Haus']),
  undo: JSON.stringify(out.undo) === JSON.stringify(['Undo Removal of “gemeinsam”', true, 1, true, 0]),
  reset: JSON.stringify(out.reset) === JSON.stringify([true, true, 2]),
  relang: out.relang === '„schwierige“ aus der Liste nehmen', addedNote: out.addedNote === true, noteInert: out.noteInert === true,
  sheet: JSON.stringify(out.sheet) === JSON.stringify([true, 8, false, 'top', true]),
  keysBtn: JSON.stringify(out.keysBtn) === '["keys","toc"]',
  pos: Array.isArray(out.pos) && out.pos[0] >= 7 && out.pos[0] <= 9 && out.pos[1].startsWith('Beispiel mit schwierige hier.') && out.pos[2] >= 6 && out.pos[2] <= 10 && out.pos[3] === 'above' && out.pos[4] === true && out.pos[5] === 'above' && out.pos[6] === 'block',
  swap: JSON.stringify(out.swap) === JSON.stringify(['gemeinsam', [false, 'schwierige']]),
  wshow: JSON.stringify(out.wshow) === JSON.stringify([true, true, 'alt', 'alt', 'hover']),   // the Words tab (in the settings module's panel) shows the choice in use
  wall: JSON.stringify(out.wall) === JSON.stringify([['a0-0:1|gemeinsam', 'a0-0:0|schwierige'], 0, false, '{"word":0}', 1]),
  wallKey: JSON.stringify(out.wallKey) === JSON.stringify([['a0-0:0|schwierige', 'a0-0:1|gemeinsam'], 'a0-0:1|gemeinsam']),
  wallDel: JSON.stringify(out.wallDel) === JSON.stringify([1, ['a0-0:0|schwierige'], true]),
  wallUndo: JSON.stringify(out.wallUndo) === JSON.stringify([['a0-0:0|schwierige', 'a0-0:1|gemeinsam'], 0]),
  wallDrag: JSON.stringify(out.wallDrag) === JSON.stringify(['a0-0:1|gemeinsam', 'a0-0:0|schwierige']),
  hover: JSON.stringify(out.hover) === JSON.stringify([true, [false, 'schwierige', true], false, true, [false, true]]),
  alt: JSON.stringify(out.alt) === '[true,false]',
  wcols: JSON.stringify(out.wcols) === JSON.stringify([true, 1, 1, true]),
  popOrder: JSON.stringify(out.popOrder) === JSON.stringify(['wpop-close,wph,wpop-m,wpop-o,wpop-s,wpop-t,wpop-x,lv', 'solid', 'visible', true, true]),   // the page core's popover (top layer), no fixed ids
  inlineHtml: out.inlineHtml === 'HfO<sub>2</sub> &lt;b&gt;x&lt;/b&gt; &lt;sub class=a&gt;3&lt;/sub&gt;',
  abbr: JSON.stringify(out.abbr) === JSON.stringify([1, true, ['IEDM|en', ['en:International Electron Devices Meeting', 'de:Langform', 'tr:uzun biçim'], false]]),
  wlist: JSON.stringify(out.wlist) === JSON.stringify([true, ['schwierige | schwierige', 'gemeinsam | gemeinsam'], ['Beispiel mit schwierige hier.|de', 'Beispiel mit gemeinsam hier.|de'], true, 'a0-0']),
  wlex: out.wlex === 'Beispiel mit schwierige hier.örnek: schwierige',
  wgo: out.wgo === true, wplus: JSON.stringify(out.wplus) === JSON.stringify(['schwierige', 'Heute lernen wir eine schwierige Sprache.']),
  wlang: JSON.stringify(out.wlang) === JSON.stringify(['Wörter (2)', 'schwierige', 'Wörter']),
  wprint: JSON.stringify(out.wprint) === '[true,false,false]', wphone: out.wphone === true,
  level: out.level === true, trB1: out.trB1 === true,
  // the box shows one sentence's translation only: the mock's "[tr] …" paragraph is one sentence for the segmenter, so none here
  pop: JSON.stringify(out.pop) === JSON.stringify([false, 'Geduld', '', '', true]) && out.meaning === 'schwierige',
  term: out.term === 'bahçe|Ort mit Pflanzen',
  dismiss: JSON.stringify(out.dismiss) === '[true,[false,0],true,[false,0],[true,0],1]',
  close: JSON.stringify(out.close) === '[true,true,true,true]',
  mark: Array.isArray(out.mark) && out.mark[0] >= 1 && out.mark[1] > 0 && out.mark[2] >= 7 && out.mark[2] >= out.mark[3],
  tip: JSON.stringify(out.tip) === '[true,true,true,"1"]', help: out.help === true, singleReads: out.singleReads === true, dblNoRead: out.dblNoRead === true,
  defaultOn: out.defaultOn === true, singleClosed: out.singleClosed === true, tap: JSON.stringify(out.tap) === '[false,"Geduld"]',
  added: JSON.stringify(out.added) === JSON.stringify([1, 'schwierige', 'de', '1']), noMeaning: JSON.stringify(out.noMeaning) === '[true,true]',
  copy: typeof out.copy === 'string' && out.copy.includes('- schwierige (de) — '),
  cards: JSON.stringify(out.cards) === JSON.stringify(['schwierige']) }
report(out, Object.keys(checks).filter((k) => !checks[k]))
