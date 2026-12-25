// 端對端測試：以真的瀏覽器操作打包後的檔案，涵蓋第一階段的十項驗收標準。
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
const tmp = await mkdtemp(join(tmpdir(), 'rere-'));
const YEAR = new Date().getFullYear(), MONTH = new Date().getMonth() + 1, Q = Math.ceil(MONTH / 3), P = (n) => String(n).padStart(2, '0');
const day = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${P(d.getMonth() + 1)}-${P(d.getDate())}`; };

// 沒有設定 UTF-8 語系的容器裡，Chromium 會把中文下載檔名換成 download
const browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
let failed = 0;
const errors = [];
const only = process.argv[2];
async function test(name, opts, fn) {
  if (only && !name.includes(only)) return;
  const { init, ...ctx } = opts;
  const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...ctx });
  // 測試環境不依賴外部字型
  await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  if (init) await c.addInitScript(init);
  const p = await c.newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  try { await p.goto(url); await p.waitForSelector('main'); await fn(p, c); console.log(`✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${String(e.stack ?? e).split('\n').slice(0, 9).join('\n  ')}`); await p.screenshot({ path: join(tmp, `${name}.png`) }).catch(() => {}); console.log(`  截圖：${join(tmp, `${name}.png`)}`); }
  await c.close();
}
const nav = async (p, h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForSelector(`main.p-${h.split('-')[0]}`); };
const saved = (p) => p.waitForFunction(() => /已存/.test(document.querySelector('.save').textContent));
const count = async (loc, n) => { let c; for (let i = 0; i < 80; i++) { c = await loc.count(); if (c === n) return; await new Promise((r) => setTimeout(r, 50)); } assert.equal(c, n, `數量應為 ${n}，實際 ${c}`); };
const submit = async (p) => { await p.locator('dialog[open] footer .btn.solid').click(); };
const btn = (p, name, scope = 'main') => p.locator(scope).getByRole('button', { name, exact: true });
const save = async (p, act) => { const [d] = await Promise.all([p.waitForEvent('download'), act()]); const f = join(tmp, `${Math.random()}`.slice(2)); await d.saveAs(f); return { name: d.suggestedFilename(), text: await readFile(f, 'utf8') }; };
const star = async (p, text = '把日子過好') => { await p.click('#start'); await p.fill('#st-year', String(YEAR)); await p.fill('#st-star', text); await submit(p); await p.waitForSelector('.field-top .mandala'); };
const file = (text, name = 'b.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
async function project(p, name, o = {}) {
  await nav(p, 'projects'); await p.click('#new-project'); await p.fill('#pj-name', name);
  for (const [k, v] of Object.entries({ tpl: o.tpl, status: o.status, brand: o.brand && { label: o.brand } })) if (v) await p.selectOption(`#pj-${k}`, v);
  if (o.goal) await p.selectOption('#pj-goal', await p.locator('#pj-goal option', { hasText: o.goal }).getAttribute('value'));
  if (o.start) await p.fill('#pj-start', o.start); if (o.due) await p.fill('#pj-due', o.due);
  if (o.growth !== undefined) await p.setChecked('#pj-growth', o.growth);
  await submit(p);
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

await Promise.all([
  test('驗收一到七與九：目標、事業、專案、時間、首頁、重新開啟', {}, async (p) => {
    await star(p);
    await count(p.locator('.mandala button.cell'), 9);
    await p.click('.mandala .cell:has-text("財務與富足")');
    await p.click('#area-new-goal'); await p.fill('#go-title', '存到緊急預備金'); await p.selectOption('#go-measure', 'number');
    await p.fill('#go-unit', 'NT$'); await p.fill('#go-to', '100,000'); await p.fill('#go-now', '25000'); await submit(p);
    await p.waitForSelector('.tree >> text=目前 NT$25,000，目標 NT$100,000'); await p.waitForSelector('.mandala .cell:has-text("25%")');
    await nav(p, 'strategy'); await p.click('.mandala .cell:has-text("事業與使命")'); await p.click('#area-new-goal'); await p.fill('#go-title', '讓副業能養活自己'); await submit(p);
    await btn(p, '拆解').click(); for (const q of [1, 2, 3, 4]) await p.fill(`#sp-${YEAR}-Q${q}`, `第${q}季成果`); await submit(p);
    await count(p.locator('.branch.quarter'), 4);
    await p.locator('.branch.quarter', { hasText: `第${Q}季成果` }).getByRole('button', { name: '拆解' }).click(); await p.fill(`#sp-${YEAR}-${P(MONTH)}`, '簽下第一個客戶'); await submit(p);
    await count(p.locator('.branch.month'), 1);
    await nav(p, 'strategy'); await btn(p, '設為重點').click(); await btn(p, '重點').waitFor();
    for (const n of ['聲音工作室', '原創節目']) { await nav(p, 'brands'); await p.click('#new-brand'); await p.fill('#br-name', n); await submit(p); await p.waitForSelector(`h1:text("${n}")`); }
    await p.locator('#b-pot').fill('8'); await p.check('#b-est'); await p.fill('#b-ein', '15,000'); await p.fill('#b-eout', '2000');
    await p.waitForSelector('h2:text("建議：加碼")');
    await nav(p, 'brands'); await count(p.locator('.table tbody tr'), 2); await count(p.locator('.bubble'), 1);
    await project(p, '第一位客戶', { tpl: 'deal', status: 'active', brand: '聲音工作室', goal: '簽下第一個客戶', start: day(), due: day(30) });
    await count(p.locator('.task'), 6); await p.waitForSelector('.crumb >> text=讓副業能養活自己 → ');
    await p.fill('#quick-task', '寫感謝信'); await p.keyboard.press('Enter'); await count(p.locator('.task'), 7);
    await p.locator('.task:has(.name:text-is("執行"))').locator('select').selectOption('w'); // 8 小時，排進這週
    await nav(p, 'week'); await p.fill('#plan-side', '6'); await p.waitForSelector('#week-verdict.full:has-text("副業超出 2 小時")');
    await p.fill('#plan-side', '10'); await p.waitForSelector('#week-verdict:has-text("沒有超額")');
    await p.fill('#used-side', '3'); await p.waitForSelector('#week-verdict:has-text("副業超出 1 小時")');
    await p.click('#save-default');
    await nav(p, 'home'); await count(p.locator('.three li'), 2);
    const first = await p.locator('.three li').first().textContent(); assert.match(first, /釐清對方需求/); assert.match(first, /月重點「簽下第一個客戶」/);
    await p.waitForSelector('.notices >> text=這週的副業超出 1 小時');
    await p.locator('.three .tick').first().click(); await p.waitForSelector('.goal:has-text("第一位客戶") >> text=14%');
    await saved(p); await p.reload(); await p.waitForSelector('.goal:has-text("第一位客戶") >> text=14%');
    await nav(p, 'week'); assert.equal(await p.inputValue('#used-side'), '3'); await p.click('button[aria-label="下一週"]'); assert.equal(await p.inputValue('#plan-side'), '10');
  }),

  test('驗收八：快速收集與收件匣', {}, async (p) => {
    await star(p); await nav(p, 'brands');
    await p.keyboard.press('c'); await p.waitForFunction(() => document.activeElement?.id === 'cap-text');
    await submit(p); await p.waitForSelector('text=先寫一點內容再存');
    const cap = async (type, text, amount) => { await p.locator('dialog .chips button', { hasText: type }).click(); await p.fill('#cap-text', text); if (amount) await p.fill('#cap-amount', amount); await submit(p); };
    await cap('待處理', '回覆廠商'); await cap('靈感', '海邊特輯'); await cap('支出', '麥克風', '1,250'); await cap('決策', '要不要換設備');
    await p.waitForSelector('text=已存 4 筆'); await btn(p, '關閉', 'dialog[open]').click();
    await p.waitForSelector('.side .n:text("4")'); await nav(p, 'inbox'); await count(p.locator('.inbox li'), 4);
    await p.locator('.inbox li', { hasText: '回覆廠商' }).getByRole('button', { name: '變成任務' }).click();
    await p.locator('.inbox li', { hasText: '麥克風' }).getByRole('button', { name: '記到收支' }).click();
    await p.locator('.inbox li', { hasText: '要不要換設備' }).getByRole('button', { name: '留著' }).click();
    await p.locator('.inbox li', { hasText: '海邊特輯' }).getByRole('button', { name: '變成專案' }).click(); assert.equal(await p.inputValue('#pj-name'), '海邊特輯'); await submit(p); await p.waitForSelector('h1:text("海邊特輯")');
    await nav(p, 'inbox'); await p.waitForSelector('text=收件匣是空的'); await p.click('.tabs button:has-text("已處理")'); await count(p.locator('.inbox li'), 3);
    await nav(p, 'ledger'); await p.waitForSelector('dd:has-text("NT$1,250")');
    await p.keyboard.press('/'); await p.fill('#find', '廠商'); await count(p.locator('.hits li'), 1); await p.locator('.hits button', { hasText: '任務' }).first().click(); await p.waitForSelector('dialog h2:text("編輯任務")');
    assert.equal(await p.inputValue('#tk-title'), '回覆廠商');
  }),

  test('驗收十：完整備份、清空、還原、合併', {}, async (p) => {
    await star(p, '備份測試'); await project(p, '要留下的專案', { tpl: 'podcast', status: 'active' }); await p.waitForSelector('h1:text("要留下的專案")'); const at = await p.evaluate(() => location.hash);
    await nav(p, 'data'); const b = await save(p, () => p.click('#export-json')); assert.match(b.name, /^RERE備份_\d{4}-\d\d-\d\d\.json$/);
    const j = JSON.parse(b.text); assert.equal(j.data.projects.length, 1); assert.equal(j.data.tasks.length, 7); assert.equal(j.data.areas.length, 8); assert.equal(j.data.meta[0].star, '備份測試');
    await nav(p, at.slice(1)); await p.fill('#pj-notes', '備份之後才寫的'); await saved(p);
    await nav(p, 'data'); await p.setInputFiles('#bk-file', file(b.text)); await p.click('#bk-merge'); await p.waitForSelector('text=沒有需要更新的');
    await nav(p, at.slice(1)); assert.equal(await p.inputValue('#pj-notes'), '備份之後才寫的');
    await nav(p, 'data'); await p.click('#clear-all'); assert.ok(await p.locator('#confirm-yes').isDisabled()); await p.fill('#confirm-typed', '清空'); await p.click('#confirm-yes'); await p.waitForSelector('text=已清空');
    await nav(p, 'home'); await p.waitForSelector('#start'); await p.reload(); await p.waitForSelector('#start');
    await nav(p, 'data');
    await p.setInputFiles('#bk-file', file('{"app":"x"}')); await p.waitForSelector('text=這不是 RERE OS 的備份檔'); await p.setInputFiles('#bk-file', file('{壞掉')); await p.waitForSelector('text=不是有效的 JSON');
    await p.setInputFiles('#bk-file', file(b.text)); await p.waitForSelector('text=任務 7'); await p.click('#bk-merge'); await p.waitForSelector('text=已匯入 17 筆');
    await saved(p); await p.reload(); await nav(p, 'home'); await p.waitForSelector('.cell.core:has-text("備份測試")'); await count(p.locator('.three li'), 1);
    await nav(p, 'projects'); await p.click('#new-project'); await p.fill('#pj-name', '會被取代'); await submit(p); await p.waitForSelector('h1:text("會被取代")');
    await nav(p, 'data'); await p.setInputFiles('#bk-file', file(b.text)); await p.click('#bk-replace'); await p.fill('#confirm-typed', '取代'); await p.click('#confirm-yes'); await p.waitForSelector('text=已匯入 17 筆');
    await nav(p, 'projects'); await count(p.locator('.proj'), 1);
    const csv = await save(p, () => btn(p, '匯出任務 CSV').click()); assert.ok(csv.text.startsWith('\uFEFF')); assert.equal(csv.text.trim().split('\r\n').length, 8); assert.match(csv.text, /剪輯,要留下的專案/);
  }),

  test('成長型專案上限與資源衝突提醒', {}, async (p) => {
    await star(p);
    for (const n of ['甲', '乙', '丙']) { await project(p, n, { status: 'active', growth: true }); await p.waitForSelector(`h1:text("${n}")`); }
    await project(p, '丁', { status: 'active', growth: true });
    await p.waitForSelector('text=注意力已經滿了'); await p.waitForSelector('dialog >> text=已經有 3 個成長型專案進行中'); await btn(p, '取消', 'dialog[open]:last-of-type').click();
    await p.selectOption('#pj-status', 'idea'); await submit(p); await p.waitForSelector('h1:text("丁")');
    await p.locator('main select.mini').first().selectOption('active'); await p.click('#confirm-yes');
    await nav(p, 'home'); await p.waitForSelector('text=同時推進 4 個成長型專案，上限是 3 個');
    await nav(p, 'data'); await p.fill('#st-limit', '5'); await nav(p, 'home'); await p.waitForSelector('dd:has-text("4 / 5")'); await p.waitForSelector('text=目前沒有需要特別留意的事');
  }),

  test('專案工作室：四種檢視、計時、里程碑、收支、復原', {}, async (p) => {
    await star(p); await project(p, '春季節目', { tpl: 'podcast', status: 'active', start: day(-2), due: day(9) }); await p.waitForSelector('h1:text("春季節目")'); const at = (await p.evaluate(() => location.hash)).slice(1);
    await p.locator('.task:has(.name:text-is("寫訪綱"))').getByRole('button', { name: /開始計時/ }).click(); await p.waitForSelector('.timer'); await saved(p); await p.reload(); await p.waitForSelector('.timer >> text=寫訪綱'); await p.click('#stop-timer'); await p.waitForSelector('text=已記錄 1 分鐘');
    await p.locator('.task:has(.name:text-is("確定主題與來賓"))').locator('.tick').click(); await p.locator('.toast button:has-text("記 1 小時")').click(); await p.waitForSelector('dd:has-text("1 小時")');
    await p.fill('#ms-title', '宣傳上線'); await btn(p, '加入').nth(1).click(); await p.waitForSelector('text=宣傳上線');
    await p.fill('#link-url', 'javascript:alert(1)'); await btn(p, '加入').nth(2).click(); await p.waitForSelector('text=連結要以 http'); await p.fill('#link-url', 'https://example.com/a'); await btn(p, '加入').nth(2).click(); await p.waitForSelector('a[href="https://example.com/a"]');
    await p.click('#add-cost'); await submit(p); await p.waitForSelector('text=金額請填大於 0'); await p.fill('#mn-amount', '1,800'); await p.fill('#mn-note', '場租'); await submit(p); await p.waitForSelector('dd:has-text("NT$1,800")');
    await btn(p, '加收入').click(); await p.fill('#mn-amount', '9000'); await p.uncheck('#mn-settled'); await p.fill('#mn-date', day(5)); await p.fill('#mn-who', '出版社'); await submit(p); await p.waitForSelector('text=待收 NT$9,000');
    await p.click('.tabs button:has-text("看板") >> nth=0'); await p.locator('.board select').first().selectOption('waiting'); await count(p.locator('.board section').nth(2).locator('article'), 1);
    await nav(p, 'ledger'); await btn(p, '已入帳').click(); await p.waitForSelector('dl.now div:first-child dd:has-text("NT$9,000")');
    await nav(p, 'projects'); await p.click('.tabs button:has-text("看板")'); await p.locator('.board article').dragTo(p.locator('.board section').nth(2)); await count(p.locator('.board section').nth(2).locator('article'), 1);
    await p.click('.tabs button:has-text("時間軸")'); await count(p.locator('.tl-bar'), 1); await p.click('.tabs button:has-text("行事曆")'); await p.waitForSelector('.ev');
    await nav(p, at); await p.click('#edit-project'); await btn(p, '刪除', 'dialog[open]').click(); await p.waitForSelector('text=會一起刪除 7 筆任務'); await p.click('#confirm-yes'); await p.waitForSelector('main.p-projects');
    await p.click('.tabs button:has-text("清單")'); await p.locator('.toast:has-text("已刪除專案") button').click(); await count(p.locator('.proj'), 1); await nav(p, at); await p.waitForSelector('text=7 件任務完成 1 件'); await count(p.locator('.board article'), 7);
    await nav(p, 'ledger'); await count(p.locator('.table tbody tr'), 2);
  }),

  test('排序規則：模式、權重、指定與今天不做', {}, async (p) => {
    await star(p); await nav(p, 'projects');
    const task = async (t, o) => { await btn(p, '新增任務').click(); await p.fill('#tk-title', t); if (o.due) await p.fill('#tk-due', o.due); await p.click('dialog summary'); if (o.cat) await p.selectOption('#tk-cat', o.cat); if (o.money) await p.selectOption('#tk-money', o.money); await submit(p); await p.waitForSelector(`.task:has-text("${t}")`); };
    await task('繳費', { due: day(1), money: '3' }); await task('寫一首歌', { cat: 'create' }); await task('整理書桌', {}); await task('聯絡老師', { cat: 'learn' }); await task('擦窗戶', {}); await task('洗衣服', {});
    await nav(p, 'home'); const first = () => p.locator('.three .big').first().textContent();
    await p.click('.modes button:has-text("生存")'); assert.equal(await first(), '繳費'); await p.click('.modes button:has-text("創造")'); assert.equal(await first(), '寫一首歌'); await p.click('.modes button:has-text("成長")');
    await count(p.locator('.wait li'), 3);
    await p.click('.under'); await p.locator('.task', { hasText: '擦窗戶' }).getByRole('button', { name: '今天要做' }).click(); assert.equal(await first(), '擦窗戶'); await p.waitForSelector('text=你指定今天要做');
    await btn(p, '今天不做').first().click(); assert.notEqual(await first(), '擦窗戶'); await p.click('.toast button:has-text("復原")'); assert.equal(await first(), '擦窗戶');
    await nav(p, 'data'); await p.fill('#w-create-fit', '0'); await p.fill('#w-create-deadline', '10'); await nav(p, 'home'); await btn(p, '取消指定').click(); await p.click('.modes button:has-text("創造")'); assert.equal(await first(), '繳費');
  }),

  test('示範資料：標示、不覆蓋、一鍵移除並保留自己的內容', {}, async (p) => {
    await star(p, '我自己的核心'); await nav(p, 'data'); await p.click('#demo-on'); await p.waitForSelector('text=畫面中包含示範資料'); await saved(p);
    await nav(p, 'project-demo-p1'); await p.fill('#quick-task', '我自己加的'); await p.keyboard.press('Enter'); await p.waitForSelector('.task:has-text("我自己加的")');
    await nav(p, 'home'); assert.match(await p.locator('.cell.core').textContent(), /我自己的核心/);
    await p.click('#demo-clear'); await p.waitForSelector('text=示範資料已移除'); await count(p.locator('.banner'), 0); await nav(p, 'projects'); await count(p.locator('.proj'), 0); await count(p.locator('.task'), 1); await nav(p, 'strategy'); await count(p.locator('.mandala button.cell'), 9);
    await saved(p); await p.reload(); await nav(p, 'data'); await p.waitForSelector('#demo-on');
  }),

  ...[[360, 'light'], [390, 'dark'], [768, 'light'], [1280, 'dark']].map(([width, scheme]) => test(`版面 ${width}px ${scheme}：沒有水平捲動，主要頁面可開啟`, { viewport: { width, height: 800 }, colorScheme: scheme }, async (p) => {
    assert.ok((await overflow(p)) <= 0); await p.click('#demo'); await p.waitForSelector('.three li');
    for (const h of ['home', 'strategy', 'area-demo-area0', 'brands', 'brand-demo-b1', 'projects', 'project-demo-p1', 'week', 'inbox', 'ledger', 'data']) { await nav(p, h); await p.waitForTimeout(80); const o = await overflow(p); assert.ok(o <= 0, `${h} 超出 ${o}px`); }
    await nav(p, 'projects'); for (const v of ['看板', '時間軸', '行事曆']) { await p.click(`.tabs button:has-text("${v}")`); await p.waitForTimeout(60); assert.ok((await overflow(p)) <= 0, v); }
    if (width < 981) { await p.click('.dock button'); await p.click('.more button:has-text("收支")'); await p.waitForSelector('h1:text("收支")'); await p.click('.fab'); await p.fill('#cap-text', '手機記的'); await submit(p); await p.waitForSelector('text=已存 1 筆'); }
  })),

  test('兩個分頁同步', {}, async (p, c) => {
    await star(p); await saved(p); const b = await c.newPage(); await b.goto(`${url}#projects`); await b.waitForSelector('#new-project'); await project(p, '另一頁建立', {}); await b.waitForSelector('.proj:has-text("另一頁建立")');
  }),

  ...['ok', 'nodb', 'reject'].map((mode) => test(`claude.ai 環境（測試替身）：${mode}`, { init: `(${fakeHost})(${JSON.stringify(mode)})` }, async (p) => {
    if (mode === 'nodb') { await p.waitForSelector('text=這次沒有連上雲端空間'); await star(p); await saved(p); assert.match(await p.locator('.save').textContent(), /瀏覽器/); return; }
    if (mode === 'reject') { await p.click('#start'); await p.fill('#st-star', '甲'); await submit(p); await p.waitForSelector('text=可能是你對這個頁面只有檢視權限'); return; }
    await star(p); await project(p, '雲端專案', { tpl: 'short' }); await p.waitForSelector('h1:text("雲端專案")'); await saved(p); assert.match(await p.locator('.save').textContent(), /雲端/);
    const paths = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('fake-db')))); assert.ok(paths.length > 15 && paths.every((x) => x.startsWith('data/users/u_test/ws/')), paths.join());
    await p.reload(); await count(p.locator('.task'), 6); await nav(p, 'data'); await p.click('#export-json'); await p.waitForSelector('text=已輸出 RERE備份');
  })),
]);

/** 只供測試：模擬 claude.ai 提供的 db／user／downloads 介面。 */
function fakeHost(mode) {
  const read = () => JSON.parse(localStorage.getItem('fake-db') ?? '{}');
  const subs = [];
  const snap = (col) => ({ docs: Object.entries(read()).filter(([k]) => k.startsWith(`${col}/`)).map(([k, v]) => ({ id: k.slice(col.length + 1), exists: true, data: () => Object.freeze(v) })), metadata: { fromCache: false } });
  const write = async (col, id, v) => {
    if (mode === 'reject') throw { code: 'invalid_argument', message: 'x' };
    await new Promise((r) => setTimeout(r, 15));
    const all = read(); if (v) all[`${col}/${id}`] = v; else delete all[`${col}/${id}`]; localStorage.setItem('fake-db', JSON.stringify(all));
    for (const s of subs) if (s.col === col) s.next(snap(col));
  };
  const caps = {
    db: mode === 'nodb' ? null : { collection: (col) => { if (col.split('/').length % 2 === 0) throw new TypeError('parity'); return { onSnapshot: (next) => { subs.push({ col, next }); setTimeout(() => next(snap(col)), 20); return () => {}; }, doc: (id) => ({ set: (v) => write(col, id, v), delete: () => write(col, id, null) }) }; } },
    user: { id: async () => 'u_test' },
    downloads: { save: async ({ filename }) => { if (!/\.(json|csv|md|txt)$/.test(filename)) throw { code: 'rejected_extension' }; return { status: 'saved' }; } },
  };
  window.claude = { use: async (n) => caps[n] ?? null };
}

if (errors.length) { failed++; console.log(`✗ 主控台錯誤\n  ${[...new Set(errors)].join('\n  ')}`); }
await browser.close(); server.close();
console.log(failed ? `\n${failed} 項失敗` : '\n全部通過');
process.exit(failed ? 1 : 0);
