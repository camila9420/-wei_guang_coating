// 端對端測試：以真的瀏覽器操作打包後的檔案。
// 執行：npm run build && npm run e2e（需要 playwright，可用 npm i -D playwright 安裝）
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = await readFile(join(root, 'dist/index.html'));
const server = createServer((_q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }).listen(0);
const url = `http://localhost:${server.address().port}/`;
const tmp = await mkdtemp(join(tmpdir(), 'cl-'));
const SRT = `1\n00:00:01,000 --> 00:00:04,250\n主持人：歡迎收聽，今天請到阿樹。\n\n2\n00:00:04,900 --> 00:00:09,120\n阿樹：我花了三年的時間錄音，走過二十個港口。\n\n3\n00:00:10,000 --> 00:00:15,500\n阿樹：我一開始以為我在錄海，後來才發現我在錄人。\n\n4\n00:00:16,000 --> 00:00:19,000\n主持人：謝謝阿樹，我們下次見。\n`;

// 沒有設定 UTF-8 語系的容器裡，Chromium 會把中文下載檔名換成 download
const browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
let failed = 0;
const errors = [];
async function test(name, opts, fn) {
  const { init, ...ctx } = opts;
  const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...ctx });
  // 測試環境不依賴外部字型
  await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  if (init) await c.addInitScript(init);
  const p = await c.newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  try { await fn(p, c); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${String(e.stack ?? e).split('\n').slice(0, 9).join('\n  ')}`); await p.screenshot({ path: join(tmp, `${name}.png`) }).catch(() => {}); console.log(`  截圖：${join(tmp, `${name}.png`)}`); }
  await c.close();
}
const nav = (p, h) => p.evaluate((x) => { location.hash = x; }, h);
const saved = (p) => p.waitForFunction(() => /已存/.test(document.querySelector('.save').textContent));
const count = async (loc, n) => { let c; for (let i = 0; i < 60; i++) { c = await loc.count(); if (c === n) return; await new Promise((r) => setTimeout(r, 50)); } assert.equal(c, n, `數量應為 ${n}，實際 ${c}`); };
const submit = (p) => p.locator('dialog[open] footer .btn.solid').click();
const btn = (p, name, scope = 'main') => p.locator(scope).getByRole('button', { name, exact: true });
const save = async (p, act) => { const [d] = await Promise.all([p.waitForEvent('download'), act()]); const f = join(tmp, `${Math.random()}`.slice(2)); await d.saveAs(f); return { name: d.suggestedFilename(), text: await readFile(f, 'utf8'), path: f }; };

async function seed(p) {
  await p.goto(url);
  await p.click('#home-new-show');
  await p.fill('#sh-name', '海聲');
  await p.fill('#sh-tone', '溫和');
  await submit(p);
  await p.waitForSelector('h1:text("海聲")');
  await btn(p, '新增單集').first().click();
  await p.fill('#ep-title', '錄海的人');
  await p.fill('#ep-guest', '阿樹');
  await submit(p);
  await p.waitForSelector('h1:text("錄海的人")');
}
async function importSrt(p) {
  await p.locator('nav[aria-label="單集工作面"] a', { hasText: '逐字稿' }).click();
  await btn(p, '匯入逐字稿').click();
  await p.setInputFiles('#tr-file', { name: '測試.srt', mimeType: 'application/x-subrip', buffer: Buffer.from(SRT) });
  await p.waitForSelector('text=讀到 4 段，含時間碼');
  await submit(p);
  await p.waitForSelector('#seg-4');
}

const GOOD = JSON.stringify({ pieces: [
  { type: 'short_title', text: '花三年錄下二十個港口', evidence: [{ seg: 2, quote: '我花了三年的時間錄音，走過二十個港口' }] },
  { type: 'quote', text: '我一開始以為我在錄海，後來才發現我在錄人。', evidence: [{ seg: 3, quote: '後來才發現我在錄人' }] },
  { type: 'post', platform: 'Threads', text: '阿樹拿過 7 座金鐘獎', evidence: [{ seg: 2, quote: '阿樹拿過七座金鐘獎' }] },
] });

await Promise.all([
  test('完整流程：節目到內容再製、資產庫、備份還原', {}, async (p) => {
    await seed(p);
    // 企劃與訪綱
    await p.fill('#f-angle', '從錄風景到錄人');
    await p.locator('.rail button', { hasText: '訪綱' }).click();
    for (const q of ['為什麼錄海？', '怎麼開始？']) { await p.fill('#q-add', q); await p.press('#q-add', 'Enter'); }
    await btn(p, '下移').first().click();
    assert.equal(await p.getByLabel('第 1 題', { exact: true }).inputValue(), '怎麼開始？');
    // 階段推進會提醒未勾選項目
    await p.click('#advance');
    await p.waitForSelector('text=項沒勾選');
    await p.click('#confirm-yes');
    await p.waitForSelector('#advance:text("完成訪綱，進入錄音")');
    await importSrt(p);
    // 時間碼與選取
    assert.match(await p.locator('#seg-2 .tc').getAttribute('title'), /00:00:04,900 到 00:00:09,120/);
    await p.click('#seg-2 .tc'); await p.click('#seg-3 .tc');
    assert.match(await p.locator('.pick p').textContent(), /第 2 到 3 段，00:04 起，11 秒/);
    await btn(p, '精華', '.pick').click();
    await p.fill('#mk-title', '三年錄音'); await p.fill('#mk-tags', '港口 錄音');
    await submit(p);
    await p.click('#seg-3 .tc'); await btn(p, '金句', '.pick').click(); await submit(p);
    await count(p.locator('.side .clip'), 2);
    // 搜尋與修字（時間碼不變）
    await p.fill('#seg-q', '錄人'); await p.waitForSelector('text=1/1');
    await p.fill('#seg-q', '');
    await p.click('#seg-1 .tc'); await btn(p, '改字', '.pick').click();
    await p.fill('#sg-text', '歡迎收聽，今天請到阿樹老師。'); await submit(p);
    await p.waitForSelector('#seg-1:has-text("阿樹老師")');
    const srt = await save(p, () => btn(p, '匯出 SRT').click());
    assert.match(srt.text, /00:00:01,000 --> 00:00:04,250\n主持人：歡迎收聽，今天請到阿樹老師。/);
    const cut = await save(p, () => btn(p, '匯出剪輯單 CSV').click());
    assert.match(cut.text, /精華,三年錄音,"00:00:04,900","00:00:15,500",10\.6/);
    // 從金句建立內容
    await p.locator('.side .clip', { hasText: '金句' }).getByRole('button', { name: '做成內容' }).click();
    await submit(p);
    // AI：獨立部署時沒有直接呼叫，必須走複製指令與匯入
    await p.locator('nav[aria-label="單集工作面"] a', { hasText: '內容再製' }).click();
    await count(p.locator('.piece'), 1);
    await p.click('#remix-ai');
    await p.waitForSelector('#an-pieces-raw');
    assert.equal(await p.locator('#an-pieces-run').count(), 0);
    await p.fill('#an-pieces-raw', '不是 JSON'); await p.click('#an-pieces-import');
    await p.waitForSelector('text=讀不出 JSON');
    await p.fill('#an-pieces-raw', '```json\n' + GOOD + '\n```'); await p.click('#an-pieces-import');
    await p.waitForSelector('text=相符 2、需留意 0、找不到依據 1');
    await btn(p, '採用 2 項相符的').click();
    await btn(p, '採用並標為待查證').click();
    await p.waitForSelector('.piece .flag:has-text("待查證")');
    await count(p.locator('.piece'), 4);
    // 就地編輯會自動儲存
    const post = p.locator('.lane', { hasText: '社群貼文' }).locator('textarea').first();
    await post.fill('改過的貼文 #1'); await saved(p);
    // 資產庫
    await nav(p, 'library');
    assert.match(await p.locator('.sechead p').textContent(), /6 筆/);
    await p.fill('#lib-q', '港口'); await count(p.locator('.pieces .piece'), 2);
    await p.locator('.pieces .piece').first().getByRole('button', { name: '記錄使用' }).click();
    await p.fill('#us-where', 'Threads'); await submit(p);
    await p.waitForSelector('text=用過 1 次，最近 Threads');
    await p.getByRole('button', { name: /逐字稿全文/ }).click();
    await p.fill('#full-q', '三年'); await p.press('#full-q', 'Enter');
    await p.waitForSelector('text=出現於 1 段');
    await p.locator('.clip a').click();
    await p.waitForSelector('#seg-2.sel');
    // 重新整理後仍在
    await saved(p); await p.reload(); await p.waitForSelector('#seg-1:has-text("阿樹老師")');
    // 備份、清空、還原
    await nav(p, 'backup');
    const bk = await save(p, () => p.click('#export-json'));
    assert.match(bk.name, /CreatorLab備份_\d{4}-\d\d-\d\d\.json/);
    const data = JSON.parse(bk.text).data;
    assert.deepEqual([data.shows.length, data.episodes.length, data.transcripts.length, data.tchunks.length, data.marks.length, data.pieces.length], [1, 1, 1, 1, 2, 4]);
    await btn(p, '清空全部資料').click();
    assert.equal(await p.locator('#confirm-yes').isDisabled(), true);
    await p.fill('#confirm-typed', '清空'); await p.click('#confirm-yes');
    await p.waitForSelector('text=已清空'); await saved(p); await p.reload();
    await p.waitForSelector('text=還沒有下載過備份');
    await p.setInputFiles('#bk-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await p.waitForSelector('text=不是 Creator Lab 的備份檔');
    await p.setInputFiles('#bk-file', bk.path); await p.click('#bk-merge');
    await p.waitForSelector('.toast:has-text("已匯入")');
    // 再匯入一次不會重複，也不會用舊備份蓋掉後來修的字
    const ep = data.episodes[0].id;
    await nav(p, `transcript-${ep}`); await p.click('#seg-4 .tc'); await btn(p, '改字', '.pick').click();
    await p.fill('#sg-text', '備份之後才修的字。'); await submit(p); await p.waitForSelector('#seg-4:has-text("備份之後才修的字")');
    await saved(p); await nav(p, 'backup');
    await p.setInputFiles('#bk-file', bk.path); await p.click('#bk-merge');
    await p.waitForSelector('text=沒有需要更新的');
    await saved(p); await p.reload(); await nav(p, `transcript-${ep}`); await p.waitForSelector('#seg-4:has-text("備份之後才修的字")');
    // 「取代」則完整回到備份當時
    await nav(p, 'backup'); await p.setInputFiles('#bk-file', bk.path); await p.click('#bk-replace');
    await p.fill('#confirm-typed', '取代');
    await p.click('#confirm-yes'); await p.waitForSelector('.toast:has-text("已匯入")'); await saved(p);
    await nav(p, `transcript-${ep}`); await p.waitForSelector('#seg-4:has-text("謝謝阿樹")');
    await nav(p, 'transcripts');
    await p.locator('.item a').first().click(); await p.waitForSelector('#seg-1:has-text("阿樹老師")');
    await count(p.locator('.side .clip'), 2);
    // 刪除節目會連帶刪除，復原後完整回來
    await nav(p, 'shows'); await p.locator('.rack a').click();
    await btn(p, '刪除').click(); await p.waitForSelector('text=單集 1 筆'); await p.click('#confirm-yes');
    await p.waitForSelector('text=還沒有節目'); await btn(p, '復原', '.toasts').click();
    await p.waitForSelector('.rack a'); await saved(p); await p.reload();
    await nav(p, 'transcripts'); await p.locator('.item a').first().click(); await p.waitForSelector('#seg-4');
  }),

  test('商業管理：報價、收支、工時、計時器', {}, async (p) => {
    await p.goto(url); await nav(p, 'business');
    await p.locator('#new-project').click();
    await p.fill('#pj-name', '品牌節目代製'); await p.fill('#pj-quote', '60,000'); await p.fill('#pj-r', '-5');
    await submit(p); await p.waitForSelector('text=請填 0 以上的數字');
    await p.fill('#pj-r', '600'); await p.selectOption('#pj-status', 'active'); await submit(p);
    await p.waitForSelector('h1:text("品牌節目代製")');
    await p.click('#add-in'); await p.fill('#mn-x', '18000'); await submit(p);
    await p.click('#add-in'); await p.fill('#mn-x', '42000'); await p.uncheck('#mn-s'); await submit(p);
    await p.click('#add-out'); await p.fill('#mn-x', '3500'); await submit(p);
    await p.click('#add-time'); await p.fill('#tm-h', '10'); await submit(p);
    const real = p.locator('.cover dd').first();
    await p.waitForFunction(() => document.querySelector('.cover dd').textContent === 'NT$8,500');
    await btn(p, '已入帳').click();
    await p.waitForFunction(() => document.querySelector('.cover dd').textContent === 'NT$50,500');
    assert.equal(await real.textContent(), 'NT$50,500');
    // 計時器重新整理後繼續
    await p.click('#timer-start'); await p.waitForSelector('[role=timer]'); await saved(p); await p.reload();
    await btn(p, '停止並記錄').click(); await p.waitForSelector('text=已記錄 1 分鐘');
    const csv = await save(p, () => btn(p, '匯出明細').click());
    assert.match(csv.text, /成本,[\d-]+,來賓車馬費,3500/);
    await nav(p, 'business'); await p.fill('#biz-q', '不存在'); await p.waitForSelector('text=沒有符合的專案');
  }),

  test('手機版：目錄、各頁不橫向溢出、點選標記', { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }, async (p) => {
    await p.goto(url); await p.click('#home-demo'); await p.waitForSelector('text=七天內有 2 集要上線');
    for (const h of ['home', 'shows', 'show-demoshow1', 'episodes', 'episode-demoep1', 'transcripts', 'transcript-demoep1', 'remix-demoep1', 'library', 'business', 'project-demopj1', 'backup']) {
      await nav(p, h); await p.waitForTimeout(60);
      const w = await p.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(w <= 360, `${h} 寬度 ${w}`);
    }
    await p.click('.toc-btn'); await p.locator('.spine nav a', { hasText: '逐字稿' }).click();
    await p.waitForSelector('h1:text("逐字稿")');
    await p.locator('.item a', { hasText: '錄海' }).click();
    await p.locator('#seg-5 .tc').tap(); await btn(p, '精華', '.pick').tap(); await submit(p);
    await p.locator('.only-narrow').getByRole('button', { name: /標記/ }).tap();
    await count(p.locator('.side .clip'), 4);
    await nav(p, 'backup'); await p.click('#demo-off'); await p.waitForSelector('text=示範資料已移除'); await nav(p, 'home');
    await p.waitForSelector('h1:text("從第一個節目開始")');
  }),

  ...['ok', 'deny', 'nodb', 'reject'].map((mode) => test(`claude.ai 環境（測試替身）：${mode}`, { init: `(${fakeHost})(${JSON.stringify(mode)}, ${JSON.stringify(GOOD)})` }, async (p) => {
    await p.goto(url);
    if (mode === 'nodb') { await p.waitForSelector('text=這次沒有連上雲端空間'); await seedShort(p); await saved(p); assert.match(await p.locator('.save').textContent(), /瀏覽器/); return; }
    if (mode === 'reject') { await p.click('#home-new-show'); await p.fill('#sh-name', '甲'); await submit(p); await p.waitForSelector('text=可能是你對這個頁面只有檢視權限'); return; }
    await seed(p); await importSrt(p); await saved(p);
    assert.match(await p.locator('.save').textContent(), /雲端/);
    await p.reload(); await p.waitForSelector('#seg-4');
    const paths = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('fake-db'))));
    assert.ok(paths.every((x) => x.startsWith('data/users/u_test/ws/')), paths.join());
    await p.locator('nav[aria-label="單集工作面"] a', { hasText: '內容再製' }).click();
    await p.click('#remix-ai'); await p.click('#an-pieces-run');
    if (mode === 'deny') { await p.waitForSelector('text=你沒有允許這個頁面使用 Claude'); await p.waitForSelector('#an-pieces-raw'); return; }
    await p.waitForSelector('text=相符 2、需留意 0、找不到依據 1');
    await btn(p, '採用 2 項相符的').click();
    await p.waitForSelector('.piece:has-text("Claude 產出")');
    const n = await p.evaluate(() => window.__prompt); assert.match(n, /\[#2 00:00:04,900\] 阿樹：我花了三年/); assert.match(n, /語氣：溫和/);
    await nav(p, `transcript-${(await p.evaluate(() => location.hash)).split('-')[1]}`);
    await btn(p, '匯出 SRT').click(); await p.waitForSelector('text=.srt.zip');
  })),
]);
async function seedShort(p) { await p.click('#home-new-show'); await p.fill('#sh-name', '離線節目'); await submit(p); await p.waitForSelector('h1:text("離線節目")'); }

/** 只供測試：模擬 claude.ai 提供的 db／user／sample／downloads 介面。 */
function fakeHost(mode, answer) {
  const read = () => JSON.parse(localStorage.getItem('fake-db') ?? '{}');
  const subs = [];
  const snap = (col, filter) => ({ docs: Object.entries(read()).filter(([k]) => k.startsWith(`${col}/`)).map(([k, v]) => ({ id: k.slice(col.length + 1), exists: true, data: () => Object.freeze(v) })).filter((d) => !filter || d.data()[filter[0]] === filter[1]), metadata: { fromCache: false } });
  const write = async (col, id, v) => {
    if (mode === 'reject') throw { code: 'invalid_argument', message: 'x' };
    if (v && new TextEncoder().encode(JSON.stringify(v)).length > 262144) throw { code: 'invalid_argument', message: 'too big' };
    await new Promise((r) => setTimeout(r, 15));
    const all = read(); if (v) all[`${col}/${id}`] = v; else delete all[`${col}/${id}`]; localStorage.setItem('fake-db', JSON.stringify(all));
    for (const s of subs) if (s.col === col) s.next(snap(col));
  };
  const q = (col, f) => ({ where: (a, _o, b) => q(col, [a, b]), get: async () => snap(col, f), onSnapshot: (next) => { subs.push({ col, next }); setTimeout(() => next(snap(col)), 20); return () => {}; }, doc: (id) => ({ set: (v) => write(col, id, v), delete: () => write(col, id, null) }) });
  const caps = {
    db: mode === 'nodb' ? null : { collection: (p) => { if (p.split('/').length % 2 === 0) throw new TypeError('parity'); return q(p); } },
    user: { id: async () => 'u_test' },
    downloads: { save: async ({ filename }) => { if (!/\.(zip|json|csv|md|txt)$/.test(filename)) throw { code: 'rejected_extension' }; return { status: 'saved' }; } },
    sample: async (input, o) => { window.__prompt = input; if (mode === 'deny') throw { code: 'not_granted', message: '' }; await new Promise((r) => setTimeout(r, 100)); o.onText({ text: answer.slice(0, 20), delta: '' }); return { text: answer, truncated: false }; },
  };
  window.claude = { use: async (n) => caps[n] ?? null };
}

if (errors.length) { failed++; console.log(`✗ 主控台錯誤\n  ${[...new Set(errors)].join('\n  ')}`); }
await browser.close(); server.close();
console.log(failed ? `\n${failed} 項失敗` : '\n全部通過');
process.exit(failed ? 1 : 0);
