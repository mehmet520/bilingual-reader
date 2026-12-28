// single_lang_test.mjs — TEK DILLI okuma dosyasini (make_reader.py ciktisi) gorunmez Edge'de dener (30.10.2026).
// 36_HTML-Okuma-Dosyasi/smoke_test.mjs en az iki dil varsayar (ikinci dil olmadan "other" tanimsiz kalip cokuyor); bu test
// ayni yontemle (CDP) tek dilde gereken her seyi dener: hata yok, oteki dil tuslari zararsiz, renkler, sesli okuma (taklit),
// yazi boyu, arama, ⚑ isareti, yatay tasma yok, baski (PDF) metinli.
// Kullanim: node single_lang_test.mjs <html dosyasi, tam yol> [genislik]   Cikis 0 = hepsi gecti.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const FILE = resolve(process.argv[2])
const WIDTH = Number(process.argv[3] || 1280)
const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
const port = () => +readFileSync(join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]   // the browser takes a free port (--remote-debugging-port=0) and writes it into its profile: runs side by side never share one
const prof = mkdtempSync(join(tmpdir(), 'okuma-single-edge-'))   // its own profile: no other run's browser is touched
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=0`, `--user-data-dir=${prof}`,
  `--window-size=${Math.max(WIDTH, 500)},900`, '--no-first-run', '--incognito', '--use-mock-keychain', '--password-store=basic', `file://${FILE}`], { stdio: 'ignore', detached: true,
  env: { ...process.env, HOME: (await import('node:os')).userInfo().homedir } })   // real home: no keychain prompt
// Edge yardimci surecleriyle birlikte kapanir (surec grubu); test takilirsa 90 sn sonra kendini kapatir
const stopEdge = () => { try { process.kill(-edge.pid, 'SIGKILL') } catch {} ; spawnSync('/bin/rm', ['-rf', prof]) }
process.on('exit', stopEdge)
setTimeout(() => { console.log('ZAMAN ASIMI'); process.exit(3) }, 90000).unref()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let ws, id = 0
const pending = new Map(), errors = []
for (let i = 0; i < 60 && !ws; i++) {
  try {
    const p = (await (await fetch(`http://127.0.0.1:${port()}/json`)).json()).find((t) => t.type === 'page')
    if (p) ws = new WebSocket(p.webSocketDebuggerUrl)
  } catch {}
  if (!ws) await sleep(200)
}
if (!ws) { console.log('Edge acilmadi'); process.exit(3) }
await new Promise((r) => (ws.onopen = r))
ws.onmessage = (m) => {
  const d = JSON.parse(m.data)
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(JSON.stringify(d.params.args))
}
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value
async function key(k) {
  const code = /\d/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase()
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: k, code, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) })
}
const log = [], fails = []
const check = (label, ok, info) => { log.push(`${ok ? 'OK  ' : 'FAIL'} ${label}: ${JSON.stringify(info)}`); if (!ok) fails.push(label) }

await send('Runtime.enable'); await send('Page.enable'); await sleep(1200)
if (WIDTH < 500) await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 900, deviceScaleFactor: 1, mobile: false })
// Sayfa hazir olana kadar bekle (yavas CI makinesinde sabit bekleme yetmedi: LANGS henuz tanimsizdi)
async function ready() { for (let i = 0; i < 100; i++) { if (await ev(`document.readyState === 'complete' && typeof LANGS !== 'undefined' && !!document.querySelector('article')`)) return true; await sleep(200) } return false }
await ev('localStorage.clear()'); await send('Page.reload'); await sleep(300)
if (!await ready()) { console.log('Sayfa 20 sn icinde hazir olmadi'); process.exit(1) }

// 1) Sayfa: tek dil, her metinde gorunen bir dil kutusu, yuklemede hata yok
const ST = `({lang:root.dataset.lang,side:root.dataset.side||'',two:document.body.classList.contains('two'),langs:LANGS,src:document.documentElement.lang,
  art:document.querySelectorAll('article').length,on:document.querySelectorAll('article .v.on').length,sideV:document.querySelectorAll('.v.side').length,
  ilc:document.querySelectorAll('.ilc').length,sbs:document.querySelectorAll('article.sbs').length,words:(document.querySelector('main').innerText.match(/\\w{2,}/g)||[]).length})`
const s0 = await ev(ST)
check('page: one language, every text shown', s0.langs.length === 1 && s0.lang === s0.src && s0.art > 0 && s0.on === s0.art && s0.words > 10 && !s0.two && !s0.side, s0)
check('no errors on load', errors.length === 0, errors.slice())

// 2) Ikinci dil isteyen tuslar ve dugme zararsiz: yan yana / alt alta acilmaz, hata yok
const before = errors.length
// S and A are the sticky note's and Ask AI's keys (the shared modules): left out; V and X are the second language's
for (const k of ['v', 'x', '2', '3', 't', 'd', 'e', 'i', 'l', '1']) { await key(k); await sleep(120) }
await ev(`document.getElementById('two').click()`); await sleep(200)
await ev(`setLay('s')`); await sleep(150); await ev(`setLay('p')`); await sleep(150); await ev(`setLay('sbs')`); await sleep(150)
const s1 = await ev(ST)
s1.dlg = await ev(`!!document.querySelector('dialog[open]')`)
check('second-language keys (V X 2 3 T D E I L) and "Show two languages" harmless', errors.length === before && s1.lang === s0.lang && !s1.sideV && !s1.ilc && !s1.two && s1.on === s0.on && !s1.dlg, s1)
const tb = await ev(`({shown:getComputedStyle(document.getElementById('twobox')).display!=='none',opts:[...document.getElementById('side').options].map(o=>o.value)})`)
log.push(`INFO "Show two languages" box visible with one language: ${JSON.stringify(tb)}`)

// 3) Renkler (cumle ve paragraf)
await ev(`setCol('s')`); await sleep(200)
const cs = await ev(`(()=>{const s=document.querySelector('main .v.on .s');return s?getComputedStyle(s).backgroundColor:null})()`)
await ev(`setCol('p')`); await sleep(200)
const cp = await ev(`(()=>{const p=document.querySelector('main .v.on p[data-p]');return p?getComputedStyle(p).backgroundColor:null})()`)
await ev(`setCol('')`)
// Tek cumlelik paragraflar cumlelere bolunmez: cumle rengi yalniz cok cumleli paragraf varsa beklenir
const multi = await ev(`[...document.querySelectorAll('main .v.on p[data-p]')].some(p=>sents(p.innerText,root.dataset.lang).length>=2)`)
check('colours: sentences and paragraphs', (!multi || (!!cs && cs !== 'rgba(0, 0, 0, 0)')) && !!cp && cp !== 'rgba(0, 0, 0, 0)', { cs, cp, multi })

// 4) Sesli okuma: speechSynthesis taklit; tik o cumleyi okur, Continuous ile sonraki cumleye gecer, Esc durdurur
await ev(`window.__u=[];speechSynthesis.speak=u=>{__u.push(u);setTimeout(()=>u.onstart&&u.onstart({}))};speechSynthesis.cancel=()=>{};
  window.__end=()=>{const u=__u[__u.length-1];u&&u.onend&&u.onend({})}`)
await ev(`setTts(true)`); await sleep(200)
await ev(`(()=>{const c=document.getElementById('pContin');c.checked=true;c.dispatchEvent(new Event('change'))})()`)
// Ilk iki cumle belge sirasiyla (ayni ya da sonraki paragrafta); tek cumlelik paragraf <span class=s>'e bolunmez, kendisi okunur
// with Look Up Words on (the default) a click reads only after the double-click time (250 ms mouse, 350 ms touch): a double
// click opens the word popover instead, as in Apple Books; the check waits 400 ms after the click
const t1 = await ev(`(async()=>{const S=[...document.querySelectorAll('main .v.on p[data-p], main .v.on li[data-p]')].flatMap(p=>{const s=sp(p);return s.length?s:[p]});if(S.length<2)return {none:true};
  S[0].scrollIntoView({block:'center'});S[0].click();await new Promise(r=>setTimeout(r,400));return {first:__u.length?__u.at(-1).text:'',want:cleanText(S[0]),second:cleanText(S[1]),lang:__u.length?__u.at(-1).lang:''}})()`)
await sleep(150); await ev('__end()'); await sleep(150)
const t2 = await ev(`({n:__u.length,last:__u.length?__u.at(-1).text:'',st:TS.st})`)
for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
await sleep(150)
const t3 = await ev(`({st:TS.st})`)
await ev(`setTts(false)`)
check('read aloud: click reads the sentence in the page language, continues, Esc stops', !t1.none && t1.first === t1.want && t1.lang.startsWith(s0.lang) &&
  t2.n >= 2 && t2.last === t1.second && t3.st === 'idle', { t1, t2, t3 })

// 5) Yazi boyu, arama, ⚑ isareti
const FS = `parseFloat(getComputedStyle(document.querySelector('main .v.on p[data-p]')).fontSize)`
const fs0 = await ev(FS)
await ev(`document.getElementById('fsp').click()`); await sleep(100)
const fs1 = await ev(FS)
await ev(`document.getElementById('fsm').click()`)
check('text size A+', fs1 > fs0, { fs0, fs1 })
const word = await ev(`(document.querySelector('main .v.on p[data-p]')?.innerText.match(/\\p{L}{5,}/u)||[''])[0]`)
// Find is the find module (bul-modulu, FIND): the matches are highlights (CSS Custom Highlight API), "1 / n" in its bar
await ev(`FIND.search(${JSON.stringify('')}+document.querySelector('main .v.on p[data-p]').innerText.match(/\\p{L}{5,}/u)[0])`)
await sleep(400)
const hits = await ev(`({hits:FIND.hits(),open:FIND.isOpen(),status:(document.querySelector('.fnd-bar [role=status]')||{}).textContent||''})`)
await ev(`FIND.close()`)
check('search', hits.hits > 0 && hits.open, { word, ...hits })
// Paragraf secimle belirlenir (okuma cizgisi kisa sayfada ve dar ekranda bir basliga denk gelebiliyor)
const SEL = `(()=>{const p=document.querySelector('main .v.on p[data-p]');p.scrollIntoView({block:'center'});const r=document.createRange();r.selectNodeContents(p);const g=getSelection();g.removeAllRanges();g.addRange(r)})()`
await ev(SEL); await sleep(200); await key('f'); await sleep(150)
const fl = await ev(`({n:document.querySelectorAll('.flagged').length,txt:flagText()})`)
await ev(SEL); await sleep(200); await key('f'); await sleep(150); await ev('getSelection().removeAllRanges()')
const fl2 = await ev(`document.querySelectorAll('.flagged').length`)
check('flag F: one paragraph, copy text has the source line, F again removes', fl.n === 1 && (fl.txt.match(/ \(source\): /g) || []).length === 1 && fl2 === 0, { n: fl.n, fl2, txt: fl.txt.slice(0, 160) })

// 6) Yatay tasma yok, baslik tam gorunur
const lay = await ev(`({sw:document.documentElement.scrollWidth,w:innerWidth})`)
check('no horizontal overflow', lay.sw <= lay.w, lay)

// 7) Baski: tarayicinin PDF'i metinli (sayfadaki "Save as PDF" ayni baski stilini kullanir)
const dir = mkdtempSync(join(tmpdir(), 'okuma-pdf-'))
const pdfr = await send('Page.printToPDF', { printBackground: true, paperWidth: 8.27, paperHeight: 11.69 })
const pdf = join(dir, 'p.pdf')
writeFileSync(pdf, Buffer.from(pdfr.result?.data || '', 'base64'))
const txt = spawnSync('/opt/homebrew/bin/pdftotext', [pdf, '-'], { encoding: 'utf8' }).stdout || ''
const pw = (txt.match(/\p{L}{2,}/gu) || []).length
check('print to PDF has the text', pw >= Math.min(20, s0.words * 0.5), { words: pw, page: s0.words })
spawnSync('/usr/bin/trash', [dir])

check('no errors at the end', errors.length === 0, errors.slice(0, 3))
console.log(log.join('\n'))
console.log(`FAILS: ${fails.length}${fails.length ? '\n' + fails.join('\n') : ''}`)
ws.close(); process.exit(fails.length ? 1 : 0)
