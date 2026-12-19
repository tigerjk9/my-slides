/**
 * slides/ 폴더를 읽어 발표용 웹앱을 만든다.
 *
 *   node build.js
 *
 * 하는 일
 *   1. slides/ 안의 HTML 파일을 번호 순으로 모은다
 *   2. 각 파일에서 제목을 뽑아 목차를 만든다
 *   3. 넘겨보는 뷰어(index.html)를 새로 쓴다
 *
 * 설치할 것이 없다. Node 만 있으면 돈다.
 * 슬라이드를 고치거나 추가한 뒤 다시 돌리면 그만큼 반영된다.
 */
const fs = require('fs');
const path = require('path');

// 어느 폴더에서 돌려도(node my-slides/build.js) 이 파일 옆의 슬라이드를 읽는다.
const ROOT = __dirname;
const SLIDES = 'slides';
const CONFIG = 'deck.config.json';
const OUT = 'index.html';
const at = name => path.join(ROOT, name);

function loadConfig() {
  const fallback = {
    title: '발표 제목',
    subtitle: '',
    speaker: '',
    date: '',
    footer: '',
  };
  if (!fs.existsSync(at(CONFIG))) {
    console.warn(`${CONFIG} 파일이 없어 기본값으로 만듭니다.`);
    return fallback;
  }
  let data;
  try {
    // 메모장으로 저장하면 앞에 BOM 이 붙는다. 떼고 읽는다.
    data = JSON.parse(fs.readFileSync(at(CONFIG), 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    console.error(`${CONFIG} 를 읽지 못했습니다 — 쉼표나 따옴표를 확인해 주세요.`);
    console.error(`  ${e.message}`);
    process.exit(1);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    console.error(`${CONFIG} 내용은 { "title": "발표 제목" } 처럼 중괄호로 감싸야 합니다.`);
    process.exit(1);
  }
  // 값이 비었거나(null) 글자가 아니면 기본값을 쓰고, 숫자는 글자로 바꾼다.
  const cfg = { ...fallback };
  for (const key of Object.keys(fallback)) {
    const v = data[key];
    if (typeof v === 'string') cfg[key] = v;
    else if (typeof v === 'number' || typeof v === 'boolean') cfg[key] = String(v);
    else if (v !== undefined && v !== null) console.warn(`  ${CONFIG} 의 "${key}" 값은 글자로 적어 주세요. 기본값을 씁니다.`);
  }
  if (!cfg.title.trim()) cfg.title = fallback.title;
  return cfg;
}

// 슬라이드 파일에서 제목을 찾는다: <h1> → <title> → 파일명 순
// 주석·스크립트·스타일 안의 <h1> 은 화면에 안 보이므로 먼저 걷어 낸다.
function titleOf(file, html) {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '');
  for (const re of [/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i, /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i]) {
    const m = body.match(re);
    const t = m && clean(m[1]);
    if (t) return t;
  }
  const name = file.replace(/\.html?$/i, '');
  return name.replace(/^\d+[-_.\s]*/, '') || name;
}
function clean(s) {
  return decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
// Q&amp;A 가 목차에 그대로 찍히지 않도록 HTML 엔티티를 글자로 되돌린다.
function decode(s) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k[0] !== '#') return named[k];
    const cp = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : m;
  });
}
function esc(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch (_) { return false; }
}

// 슬라이드로 쓸 파일만 고른다. 숨김 파일(.)과 오피스 임시 파일(~$)은 건너뛴다.
function collect() {
  const files = [];
  for (const f of fs.readdirSync(at(SLIDES))) {
    if (!/\.html?$/i.test(f)) continue;
    if (f.startsWith('.') || f.startsWith('~$')) {
      console.log(`  건너뜀: ${f} (숨김·임시 파일)`);
      continue;
    }
    let ok = false;
    try { ok = fs.statSync(path.join(at(SLIDES), f)).isFile(); } catch (_) { /* 깨진 바로가기 */ }
    if (!ok) {
      console.log(`  건너뜀: ${f} (파일이 아님)`);
      continue;
    }
    files.push(f);
  }
  return files.sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
}

function main() {
  if (!isDir(at(SLIDES))) {
    console.error(`${SLIDES}/ 폴더가 없습니다. 만들고 슬라이드 HTML 을 넣어 주세요.`);
    process.exit(1);
  }
  const files = collect();

  if (!files.length) {
    console.error(`${SLIDES}/ 에 슬라이드가 없습니다. 01-표지.html 처럼 번호를 붙여 넣어 주세요.`);
    process.exit(1);
  }

  const cfg = loadConfig();
  const deck = files.map(f => {
    let html = '';
    try { html = fs.readFileSync(path.join(at(SLIDES), f), 'utf8'); } catch (e) {
      console.warn(`  ${f} 파일을 읽지 못해 파일 이름을 제목으로 씁니다. (${e.code || e.message})`);
    }
    return { file: f, title: titleOf(f, html) };
  });

  fs.writeFileSync(at(OUT), render(cfg, deck), 'utf8');

  console.log(`슬라이드 ${deck.length}장으로 발표 웹앱을 만들었습니다.`);
  deck.forEach((d, i) => console.log(`  ${String(i + 1).padStart(2, '0')}  ${d.title}`));
  console.log(`\n${OUT} 을 브라우저로 열어 보세요. 좌우 화살표로 넘깁니다.`);
}

function render(cfg, deck) {
  // 파일 이름의 #·%·?·빈칸이 주소를 깨지 않게 인코딩하고, 제목 속 </script> 가 스크립트를 끊지 않게 한다.
  const slidesJson = JSON.stringify(deck.map(d => ({ f: `${SLIDES}/${encodeURIComponent(d.file)}`, t: d.title })))
    .replace(/</g, '\\u003c');
  const toc = deck.map((d, i) => `
      <button class="toc-item" data-go="${i}">
        <span class="n">${String(i + 1).padStart(2, '0')}</span>
        <span class="t">${esc(d.title)}</span>
      </button>`).join('');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(cfg.title)}</title>
<meta name="description" content="${esc(cfg.subtitle || cfg.title)}">
<style>
  :root { --bg:#1E1B2E; --panel:#2A2640; --ink:#F4F2F8; --ink-2:#B8B2CC; --ink-3:#9D96C4;
          --purple:#6256A2; --magenta:#E75297; --line:rgba(255,255,255,.12);
          --vh:100vh; --top:56px; --bot:56px; --pad:14px;
          --font:'Pretendard',-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',
                 '맑은 고딕','Noto Sans KR','Noto Sans CJK KR',system-ui,sans-serif; }
  /* 휴대폰 주소창이 들어가고 나와도 화면 높이를 정확히 잡는다 */
  @supports (height:100dvh) { :root { --vh:100dvh; } }
  * { box-sizing:border-box; margin:0; padding:0; }
  html, body { height:var(--vh); }
  body { background:var(--bg); color:var(--ink-2); overflow:hidden; font-family:var(--font);
         word-break:keep-all; -webkit-text-size-adjust:100%; }
  [hidden] { display:none !important; }
  :focus-visible { outline:2px solid var(--magenta); outline-offset:2px; }
  .sr { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }

  /* 버튼 — 손가락으로 누르기 쉽게 44px 이상 */
  .btn { display:inline-flex; align-items:center; justify-content:center; min-width:44px; height:44px;
         padding:0 12px; background:transparent; border:1px solid var(--line); color:var(--ink-2);
         border-radius:10px; font:inherit; font-size:13px; cursor:pointer; white-space:nowrap;
         text-decoration:none; }
  .btn:hover { background:var(--panel); color:var(--ink); }

  /* 상단 바 */
  .bar { position:fixed; top:0; left:0; right:0; height:var(--top); z-index:20;
         background:rgba(30,27,46,.94); backdrop-filter:blur(8px);
         border-bottom:1px solid var(--line);
         display:flex; align-items:center; gap:8px; padding:0 10px 0 14px; }
  .bar .title { font-size:14px; font-weight:700; color:var(--ink);
                white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex:1; }
  .bar .meta { font-size:12px; color:var(--ink-3); white-space:nowrap; margin-right:4px; }

  /* 슬라이드 무대 — 16:9 를 화면에 맞춘다 */
  .stage { position:fixed; top:var(--top); bottom:var(--bot); left:0; right:0; display:flex;
           align-items:center; justify-content:center; padding:var(--pad); }
  .frame { position:relative; width:100%;
           max-width:calc((var(--vh) - var(--top) - var(--bot) - 2 * var(--pad)) * 16 / 9);
           aspect-ratio:16/9; background:#fff; border-radius:10px; overflow:hidden;
           box-shadow:0 14px 48px rgba(0,0,0,.45); }
  /* 두 장을 겹쳐 두고, 새 슬라이드가 다 그려진 뒤에 바꿔 보인다. 넘길 때 흰 화면이 번쩍이지 않는다. */
  .frame iframe { position:absolute; inset:0; width:100%; height:100%; border:0; visibility:hidden; }
  .frame iframe.on { visibility:visible; }

  /* 휴대폰 세로 안내 */
  .hint { position:fixed; left:12px; right:12px; bottom:calc(var(--bot) + 12px); z-index:15;
          display:flex; align-items:center; gap:8px; padding:4px 4px 4px 14px;
          background:var(--panel); border:1px solid var(--line); border-radius:12px;
          color:var(--ink); font-size:13.5px; }
  .hint span { flex:1; }
  .hint .btn { border:0; font-size:20px; }

  /* 하단 바 */
  .foot { position:fixed; bottom:0; left:0; right:0; height:var(--bot); z-index:20;
          background:rgba(30,27,46,.94); backdrop-filter:blur(8px);
          border-top:1px solid var(--line);
          display:flex; align-items:center; gap:8px; padding:0 10px; }
  .foot .nav { display:flex; gap:6px; }
  .foot .nav .btn { background:var(--panel); color:var(--ink); font-size:20px; padding:0; width:48px; }
  .foot .nav .btn:hover { background:var(--purple); }
  .foot .page { font-size:13px; color:var(--ink-2); min-width:64px; text-align:center;
                font-variant-numeric:tabular-nums; white-space:nowrap; }
  .foot .cap { font-size:12.5px; color:var(--ink-3); flex:1; min-width:0;
               white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .progress { position:fixed; bottom:var(--bot); left:0; height:2px; background:var(--magenta);
              z-index:21; transition:width .2s ease, bottom .25s ease; }

  /* 단축키 한 줄 */
  .help { position:fixed; left:0; right:0; bottom:calc(var(--bot) + 2px); z-index:19;
          padding:9px 16px; background:rgba(42,38,64,.97); border-top:1px solid var(--line);
          color:var(--ink-2); font-size:12.5px; text-align:center; line-height:1.7; }
  .help kbd { font:inherit; color:var(--ink); background:var(--bg); border:1px solid var(--line);
              border-radius:4px; padding:0 5px; }

  /* 목차·QR 창 */
  .dlg { position:fixed; inset:0; z-index:30; background:rgba(20,18,32,.97); display:none; }
  .dlg.open { display:block; }
  .dlg .x { position:absolute; top:6px; right:10px; border:0; font-size:24px; }
  .toc { padding:20px 20px 24px; overflow:auto; }
  .toc h2 { color:var(--ink); font-size:17px; line-height:44px; margin-bottom:12px; text-align:center; }
  .toc-grid { max-width:760px; margin:0 auto; display:flex; flex-direction:column; gap:7px; }
  .toc-item { display:flex; align-items:center; gap:14px; width:100%; min-height:48px; text-align:left;
              background:var(--panel); border:1px solid var(--line); border-radius:10px;
              padding:12px 15px; color:var(--ink-2); font:inherit; cursor:pointer; }
  .toc-item:hover, .toc-item:focus { border-color:var(--purple); color:var(--ink); }
  .toc-item.now { border-color:var(--magenta); }
  .toc-item .n { color:var(--ink-3); font-size:12.5px; font-weight:700;
                 font-variant-numeric:tabular-nums; }
  .toc-item.now .n { color:var(--magenta); }
  .toc-item .t { font-size:14px; }
  .toc .tip { max-width:760px; margin:14px auto 0; color:var(--ink-3); font-size:12.5px; text-align:center; }

  .qr.open { display:flex; align-items:center; justify-content:center; flex-direction:column; gap:16px;
             padding:20px; }
  .qr .box { background:#fff; padding:18px; border-radius:14px; }
  .qr .box img { display:block; width:232px; height:232px; }
  .qr p { color:var(--ink-2); font-size:13.5px; text-align:center; line-height:1.6; }
  .qr code { color:var(--ink-3); font-size:12px; word-break:break-all; max-width:320px;
             display:block; margin:6px auto 0; }

  /* 인쇄용 — 평소엔 비어 있다가 인쇄할 때 슬라이드를 모두 채운다 */
  .print-deck { display:none; }

  @media (max-width:640px) {
    .bar .meta, .foot .cap, .toc .tip, #btn-help, #btn-print { display:none; }
    :root { --pad:8px; }
    .foot { justify-content:space-between; }
  }
  /* 휴대폰을 가로로 눕히면 높이가 모자란다. 바를 슬라이드 위에 얹고, 잠시 뒤 숨긴다. */
  @media (orientation:landscape) and (max-height:500px) {
    :root { --top:0px; --bot:0px; --pad:4px; }
    .bar, .foot { height:52px; transition:transform .25s ease, opacity .25s ease; }
    .progress { bottom:52px; }
    .help { bottom:54px; }
    .frame { border-radius:6px; }
    .bar .meta, #btn-help, #btn-print { display:none; }
    body.idle .bar { transform:translateY(-100%); opacity:0; }
    body.idle .foot { transform:translateY(100%); opacity:0; }
    body.idle .progress { bottom:0; }
  }
  @media (prefers-reduced-motion:reduce) {
    * { transition:none !important; }
  }

  @media print {
    @page { size:A4 landscape; margin:27mm 10mm; }
    html, body { height:auto; overflow:visible; background:#fff; }
    .bar, .foot, .progress, .help, .hint, .dlg { display:none !important; }
    .stage { position:static; padding:0; display:block; }
    .frame { max-width:none; width:277mm; height:155.8mm; aspect-ratio:auto;
             box-shadow:none; border-radius:0; }
    body.print-ready .stage { display:none; }
    body.print-ready .print-deck { display:block; }
    .print-deck .pg { position:relative; width:277mm; height:155.8mm; overflow:hidden;
                      break-after:page; page-break-after:always; }
    .print-deck .pg:last-child { break-after:auto; page-break-after:auto; }
    .print-deck iframe { width:100%; height:100%; border:0; display:block; }
  }
</style>
</head>
<body>

<div class="bar">
  <span class="title">${esc(cfg.title)}</span>
  <span class="meta">${esc([cfg.speaker, cfg.date].filter(Boolean).join(' · '))}</span>
  <button class="btn" id="btn-toc" aria-haspopup="dialog" aria-controls="toc">목차</button>
  <button class="btn" id="btn-qr" aria-haspopup="dialog" aria-controls="qr">QR</button>
  <button class="btn" id="btn-print">인쇄</button>
  <button class="btn" id="btn-full">전체화면</button>
</div>

<div class="stage">
  <div class="frame">
    <iframe id="slide" class="on" title="슬라이드"></iframe>
    <iframe id="slide-b" title="" aria-hidden="true" tabindex="-1"></iframe>
  </div>
</div>

<div class="hint" id="hint" hidden>
  <span>가로로 돌리면 크게 보입니다</span>
  <button class="btn" id="hint-x" aria-label="안내 닫기">×</button>
</div>

<div class="help" id="help" hidden>
  <kbd>→</kbd> <kbd>Space</kbd> 다음 · <kbd>←</kbd> 이전 · <kbd>Home</kbd> <kbd>End</kbd> 처음·끝 ·
  숫자 + <kbd>Enter</kbd> 그 장으로 · <kbd>T</kbd> 목차 · <kbd>F</kbd> 전체화면 · <kbd>?</kbd> 이 도움말 · <kbd>Esc</kbd> 닫기
</div>

<div class="progress" id="progress"></div>
<div class="foot">
  <div class="nav">
    <button class="btn" id="btn-prev" aria-label="이전 슬라이드">‹</button>
    <button class="btn" id="btn-next" aria-label="다음 슬라이드">›</button>
  </div>
  <span class="page" id="page" aria-live="polite" aria-atomic="true">1 / ${deck.length}</span>
  <span class="cap" id="cap"></span>
  <a class="btn" id="btn-open" target="_blank" rel="noopener">슬라이드만 열기</a>
  <button class="btn" id="btn-help" aria-label="단축키 도움말" aria-expanded="false" aria-controls="help">?</button>
</div>

<div class="dlg toc" id="toc" role="dialog" aria-modal="true" aria-labelledby="toc-h">
  <button class="btn x" data-close aria-label="목차 닫기">×</button>
  <h2 id="toc-h">목차</h2>
  <div class="toc-grid">${toc}
  </div>
  <p class="tip">↑ ↓ 로 고르고 Enter 로 엽니다</p>
</div>

<div class="dlg qr" id="qr" role="dialog" aria-modal="true" aria-labelledby="qr-h">
  <button class="btn x" data-close aria-label="QR 닫기">×</button>
  <div class="box" id="qr-box"><img id="qr-img" alt="이 발표자료 주소 QR"></div>
  <p id="qr-h">휴대폰으로 찍으면 같은 자료가 열립니다<code id="qr-url"></code></p>
</div>

<div class="print-deck" id="print-deck"></div>

<script src="vendor/qrcode.js"></script>
<script>
const SLIDES = ${slidesJson};
let i = -1;

const $ = id => document.getElementById(id);
const frames = [$('slide'), $('slide-b')];
let frame = frames[0];   // 지금 보이는 슬라이드
let pending = null;      // 다 그려지면 바꿔 보일 슬라이드
const isOpen = id => $(id).classList.contains('open');
const anyOpen = () => isOpen('toc') || isOpen('qr');
const LOCAL = location.protocol === 'file:';

// 주소 끝의 #3 은 세 번째 슬라이드. 숫자가 아니면 첫 장, 넘치면 끝 장으로 맞춘다.
function fromHash() {
  const n = parseInt(location.hash.slice(1), 10);
  return Number.isFinite(n) ? n - 1 : 0;
}

// 방문 기록을 쌓지 않고 주소만 바꾼다. 그래야 '뒤로'가 엉뚱한 곳으로 가지 않는다.
function go(fr, url) {
  try { fr.contentWindow.location.replace(url); } catch (_) { fr.src = url; }
}

// 다음 장을 미리 받아 둔다. 넘길 때 기다리지 않는다.
const fetched = new Set();
function prefetch(n) {
  if (LOCAL || n < 0 || n >= SLIDES.length || fetched.has(n)) return;
  fetched.add(n);
  const l = document.createElement('link');
  l.rel = 'prefetch'; l.href = SLIDES[n].f;
  document.head.appendChild(l);
}

function show(n) {
  n = Math.max(0, Math.min(SLIDES.length - 1, Math.floor(Number(n)) || 0));
  cancelDigits();
  if (n !== i) {
    const first = i < 0;
    i = n;
    const url = new URL(SLIDES[i].f, location.href).href;
    if (first) go(frame, url);
    else { pending = frames[0] === frame ? frames[1] : frames[0]; go(pending, url); }
    $('page').textContent = (i + 1) + ' / ' + SLIDES.length;
    $('cap').textContent = SLIDES[i].t;
    frame.title = SLIDES[i].t + ' (슬라이드 ' + (i + 1) + ' / ' + SLIDES.length + ')';
    $('btn-open').href = SLIDES[i].f;
    $('progress').style.width = ((i + 1) / SLIDES.length * 100) + '%';
    document.querySelectorAll('.toc-item').forEach((el, k) => {
      el.classList.toggle('now', k === i);
      if (k === i) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    });
    prefetch(i + 1);
  }
  const h = '#' + (i + 1);
  if (location.hash !== h) {
    try { history.replaceState(null, '', h); } catch (_) { location.replace(h); }
  }
}

// 새 슬라이드가 다 그려지면 앞의 것과 바꾼다.
function swap(next) {
  const old = frame, hadFocus = document.activeElement === old;
  frame = next;
  next.classList.add('on'); old.classList.remove('on');
  next.title = old.title; old.title = '';
  next.removeAttribute('aria-hidden'); next.removeAttribute('tabindex');
  old.setAttribute('aria-hidden', 'true'); old.setAttribute('tabindex', '-1');
  // 뒤로 숨은 슬라이드의 동영상·소리는 멈춘다.
  try { old.contentDocument.querySelectorAll('video, audio').forEach(m => m.pause()); } catch (_) {}
  if (hadFocus) try { next.contentWindow.focus(); } catch (_) {}
}

frames.forEach(fr => fr.addEventListener('load', () => {
  try { if (fr.contentWindow.location.href === 'about:blank') return; } catch (_) {}
  // 슬라이드를 한 번 누르면 키 입력이 슬라이드 안으로 들어간다. 그 안에서도 똑같이 넘어가게 한다.
  try { listen(fr.contentDocument); } catch (_) { /* file:// 처럼 막힌 경우엔 바깥 조작만 쓴다 */ }
  if (fr === pending) { pending = null; swap(fr); }
}));

// ── 목차·QR 창 ──
// 열면 창 안에서만 Tab 이 돌고, 닫으면 열었던 버튼으로 돌아간다.
let opener = null;
function setInert(on) {
  document.querySelectorAll('.bar, .stage, .foot, .help, .hint').forEach(el => {
    if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert');
  });
}
function openDlg(id) {
  cancelDigits();
  if (anyOpen()) closeDlg(true);
  opener = document.activeElement;
  $(id).classList.add('open');
  setInert(true);
  const first = id === 'toc' ? document.querySelector('.toc-item.now') : $(id).querySelector('[data-close]');
  if (first) first.focus();
}
function closeDlg(quiet) {
  if (!anyOpen()) return;
  $('toc').classList.remove('open'); $('qr').classList.remove('open');
  setInert(false);
  let back = opener; opener = null;
  // 슬라이드 안에서 열었으면 지금 보이는 슬라이드로 돌아간다.
  if (back && back.tagName === 'IFRAME') back = frame;
  if (!quiet && back && back !== document.body && document.contains(back)) try { back.focus(); } catch (_) {}
}
function focusables(box) {
  return [...box.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.offsetParent);
}
function trapTab(e) {
  const box = isOpen('toc') ? $('toc') : $('qr');
  const list = focusables(box);
  if (!list.length) return;
  const at = list.indexOf(document.activeElement);
  e.preventDefault();
  const k = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + list.length) % list.length;
  list[k].focus();
}

function toggleToc() { if (isOpen('toc')) closeDlg(); else openDlg('toc'); }

$('btn-prev').onclick = () => show(i - 1);
$('btn-next').onclick = () => show(i + 1);
$('btn-toc').onclick = toggleToc;
document.querySelectorAll('[data-close]').forEach(el => { el.onclick = e => { e.stopPropagation(); closeDlg(); }; });

// 전체화면을 못 쓰는 브라우저(아이폰 등)에서는 버튼을 숨긴다.
const full = $('btn-full');
if (!document.fullscreenEnabled) full.hidden = true;
function toggleFull() {
  if (!document.fullscreenEnabled) return;
  try {
    const p = document.fullscreenElement
      ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(() => {});
  } catch (_) {}
}
full.onclick = toggleFull;
document.addEventListener('fullscreenchange', () => {
  full.textContent = document.fullscreenElement ? '창 모드' : '전체화면';
});

document.querySelectorAll('.toc-item').forEach(el => {
  el.onclick = () => { show(Number(el.dataset.go)); closeDlg(); };
});

// 창 바깥을 눌러도 닫힌다. 안 그러면 화면을 덮은 채로 버튼을 못 누른다.
$('toc').onclick = e => { if (e.target === $('toc')) closeDlg(); };
$('qr').onclick = () => closeDlg();

// QR — 페이지가 스스로 자기 주소를 담는다. 저장소 이름이 바뀌어도 맞는다.
$('btn-qr').onclick = () => {
  if (isOpen('qr')) { closeDlg(); return; }
  const url = location.href.split('#')[0];
  if (LOCAL) {
    // 내 컴퓨터의 파일 주소는 다른 휴대폰에서 열리지 않는다.
    $('qr-box').hidden = true;
    $('qr-h').textContent = '지금은 내 컴퓨터의 파일로 열려 있어 다른 휴대폰에서는 열리지 않습니다. 인터넷 주소로 올린 뒤 쓰세요.';
  } else {
    const q = qrcode(0, 'M');
    q.addData(url); q.make();
    $('qr-img').src = q.createDataURL(6, 8);
    $('qr-url').textContent = url;
  }
  openDlg('qr');
};

// ── 단축키 도움말 ──
function toggleHelp(on) {
  cancelDigits();
  const h = $('help');
  h.hidden = on === undefined ? !h.hidden : !on;
  $('btn-help').setAttribute('aria-expanded', String(!h.hidden));
}
$('btn-help').onclick = () => toggleHelp();

// ── 휴대폰 세로 안내: 한 번 닫거나 가로로 돌려 보면 다시 띄우지 않는다 ──
const HINT_KEY = 'slides-rotate-hint';
const seen = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch (_) { return false; } };
const markSeen = () => { try { localStorage.setItem(HINT_KEY, '1'); } catch (_) {} };
const portrait = matchMedia('(max-width:640px) and (orientation:portrait)');
const compact = matchMedia('(orientation:landscape) and (max-height:500px)');
let hintGone = seen();
function updateHint() {
  const h = $('hint');
  if (!h.hidden && !portrait.matches) { hintGone = true; markSeen(); }
  h.hidden = hintGone || !portrait.matches;
}
$('hint-x').onclick = () => { hintGone = true; markSeen(); updateHint(); };
portrait.addEventListener('change', updateHint);
compact.addEventListener('change', () => wake());
updateHint();

// ── 가로 휴대폰: 바를 잠시 뒤 숨기고, 화면을 건드리면 다시 보인다 ──
let idleTimer = 0;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  if (compact.matches) idleTimer = setTimeout(() => {
    if (anyOpen() || !$('help').hidden) return wake();
    document.body.classList.add('idle');
    // 숨은 바에 포커스가 남지 않게 한다. Tab 으로 다시 들어오면 바가 다시 나온다.
    const a = document.activeElement;
    if (a && a.closest && a.closest('.bar, .foot')) a.blur();
  }, 3000);
}
addEventListener('mousemove', wake, { passive: true });
document.addEventListener('focusin', wake);
wake();

// ── 인쇄: 모든 슬라이드를 A4 가로 한 장씩 ──
let printing = null, printGen = 0;
function preparePrint() {
  if (printing) return printing;
  const deck = $('print-deck'), gen = ++printGen;
  printing = Promise.all(SLIDES.map(s => new Promise(done => {
    const pg = document.createElement('div'); pg.className = 'pg';
    const f = document.createElement('iframe');
    f.title = s.t; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
    f.addEventListener('load', () => {
      try {
        const d = f.contentDocument;
        d.querySelectorAll('video, audio').forEach(m => { m.autoplay = false; m.pause(); });
        // 배경색까지 찍히게 한다. 인쇄 창의 '배경 그래픽'을 켜지 않아도 된다.
        const st = d.createElement('style');
        st.textContent = '*{-webkit-print-color-adjust:exact;print-color-adjust:exact}';
        d.head.appendChild(st);
      } catch (_) {}
      done();
    }, { once: true });
    setTimeout(done, 4000);
    f.src = s.f;
    pg.appendChild(f); deck.appendChild(pg);
  }))).then(() => {
    // 그사이 인쇄가 끝나 치웠으면, 늦게 끝난 준비가 인쇄 상태를 다시 켜지 않게 한다.
    if (gen === printGen) document.body.classList.add('print-ready');
  });
  return printing;
}
function clearPrint() {
  printGen++;
  printing = null;
  document.body.classList.remove('print-ready');
  $('print-deck').textContent = '';
}
function printAll() { preparePrint().then(() => setTimeout(() => window.print(), 50)); }
$('btn-print').onclick = printAll;
// 브라우저 메뉴로 바로 인쇄하면 슬라이드를 불러올 틈이 없어 지금 장만 찍힌다.
addEventListener('afterprint', clearPrint);

// ── 키보드 ──
let digits = '', digitTimer = 0;
// 숫자를 치다가 다른 키를 누르거나 창을 열면 치던 번호는 버린다.
function cancelDigits() {
  clearTimeout(digitTimer);
  if (!digits) return;
  digits = '';
  $('page').textContent = (i + 1) + ' / ' + SLIDES.length;
}
function jumpDigits() {
  const n = digits;
  cancelDigits();
  if (n) show(Number(n) - 1);
}
// 슬라이드 안의 동영상·입력칸이나 data-keys 를 단 곳에 포커스가 있으면 키를 양보한다.
const OWN_KEYS = 'input, textarea, select, video, audio, [contenteditable]:not([contenteditable="false"]), [data-keys]';
function onKey(e) {
  wake();
  const k = e.key;
  // Ctrl+P 는 슬라이드 전체를 인쇄하도록 바꾼다. 나머지 브라우저 단축키는 건드리지 않는다.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyP' || k === 'p' || k === 'P')) {
    e.preventDefault(); printAll(); return;
  }
  if (!/^([0-9]|Enter|Backspace|Shift|Control|Alt|Meta|CapsLock)$/.test(k)) cancelDigits();
  if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
  const t = e.target;
  if (t && (t.isContentEditable || (t.closest && t.closest(OWN_KEYS)))) return;

  if (anyOpen()) {
    if (k === 'Escape') { e.preventDefault(); closeDlg(); return; }
    if (k === 'Tab') { trapTab(e); return; }
    if ((e.code === 'KeyT' || k === 't' || k === 'T') && isOpen('toc')) { closeDlg(); return; }
    if (isOpen('toc') && /^(ArrowDown|ArrowUp|Home|End)$/.test(k)) {
      e.preventDefault();
      const items = [...document.querySelectorAll('.toc-item')];
      const at = items.indexOf(document.activeElement);
      const to = k === 'Home' ? 0 : k === 'End' ? items.length - 1
        : Math.max(0, Math.min(items.length - 1, at + (k === 'ArrowDown' ? 1 : -1)));
      items[to].focus();
    }
    // 목차·QR 이 떠 있으면 뒤의 슬라이드는 그대로 둔다.
    return;
  }
  if (k === 'Escape') { toggleHelp(false); return; }
  // 한글 입력 상태에서도 T·F 자리 키면 된다.
  if (e.code === 'KeyT' || k === 't' || k === 'T') { e.preventDefault(); openDlg('toc'); return; }
  if (e.code === 'KeyF' || k === 'f' || k === 'F') { e.preventDefault(); toggleFull(); return; }
  if (k === '?') { e.preventDefault(); toggleHelp(); return; }
  if (/^[0-9]$/.test(k)) {
    e.preventDefault();
    digits = (digits + k).slice(-3);
    $('page').textContent = digits + ' 번으로…';
    clearTimeout(digitTimer);
    digitTimer = setTimeout(jumpDigits, 1200);
    return;
  }
  if (k === 'Enter' && digits) { e.preventDefault(); jumpDigits(); return; }
  if (k === 'Backspace' && digits) {
    e.preventDefault();
    digits = digits.slice(0, -1);
    if (digits) $('page').textContent = digits + ' 번으로…'; else cancelDigits();
    return;
  }
  if (k === 'ArrowRight' || k === ' ' || k === 'PageDown') { e.preventDefault(); show(i + 1); }
  else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); show(i - 1); }
  else if (k === 'Home') { e.preventDefault(); show(0); }
  else if (k === 'End') { e.preventDefault(); show(SLIDES.length - 1); }
}

// 휴대폰 스와이프 — 세로로 민 것은 넘기지 않는다.
let x0 = null, y0 = 0;
function onTouchStart(e) { wake(); x0 = e.changedTouches[0].clientX; y0 = e.changedTouches[0].clientY; }
function onTouchEnd(e) {
  if (x0 === null) return;
  const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
  x0 = null;
  if (anyOpen()) return;
  if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)) show(i + (dx < 0 ? 1 : -1));
}

function listen(target) {
  target.addEventListener('keydown', onKey);
  target.addEventListener('touchstart', onTouchStart, { passive: true });
  target.addEventListener('touchend', onTouchEnd, { passive: true });
}
listen(window);

// 주소창에서 #번호를 고치거나 '뒤로'를 누르면 그 슬라이드로 간다.
addEventListener('hashchange', () => show(fromHash()));
show(fromHash());
</script>
</body>
</html>
`;
}

main();
