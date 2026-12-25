import { describe, expect, it } from 'vitest';
import { make } from '../src/lib/blank.ts';
import { buildPrompt, missingNumbers, numberForms, parseReply, splitParts, verify } from '../src/lib/analysis.ts';
import { readBackup, writeBackup } from '../src/lib/backup.ts';
import { KINDS, type Doc, type Kind } from '../src/lib/model.ts';
import { projectStats } from '../src/lib/money.ts';
import { buildIndex, chunkSegs, decodeText, locate, normalize, parseTranscript, shortTime, timeToMs, toSrt, toVtt } from '../src/lib/transcript.ts';
import { splitTags, toCsv, weightedLen, dayDiff } from '../src/lib/util.ts';

const SRT = `1
00:00:01,000 --> 00:00:04,250
主持人：歡迎收聽，今天請到阿樹。

2
00:00:04,900 --> 00:00:09,120
阿樹：我花了三年的時間錄音，
大概走過二十個港口。

3
01:02:03,004 --> 01:02:06,500
我一開始以為我在錄海，後來才發現我在錄人。
`;

describe('逐字稿匯入', () => {
  it('SRT 保留原始時間碼字串與多行內容', () => {
    const p = parseTranscript('a.srt', SRT.replace(/\n/g, '\r\n'));
    expect(p.format).toBe('srt');
    expect(p.segs).toHaveLength(3);
    expect(p.segs[0]).toEqual({ i: 1, a: '00:00:01,000', b: '00:00:04,250', s: '主持人', t: '歡迎收聽，今天請到阿樹。' });
    expect(p.segs[1].t).toBe('我花了三年的時間錄音，\n大概走過二十個港口。');
    expect(p.segs[2].a).toBe('01:02:03,004');
    expect(p.warnings).toEqual([]);
  });
  it('SRT 匯出後時間碼逐字相同', () => {
    const p = parseTranscript('a.srt', SRT);
    const again = parseTranscript('b.srt', toSrt(p.segs));
    expect(again.segs).toEqual(p.segs);
  });
  it('SRT 段落間沒有空行也能分段', () => {
    const p = parseTranscript('a.srt', '1\n00:00:01,000 --> 00:00:02,000\n甲乙\n2\n00:00:03,000 --> 00:00:04,000\n丙丁');
    expect(p.segs.map((s) => s.t)).toEqual(['甲乙', '丙丁']);
  });
  it('VTT 處理表頭、NOTE、講者標籤、cue 設定與短時間碼', () => {
    const p = parseTranscript('a.vtt', 'WEBVTT - 標題\nKind: captions\n\nNOTE\n內部備註\n\nintro\n00:01.500 --> 00:04.000 align:start position:10%\n<v 小安>你好 &amp; <i>早安</i>\n\n00:05.000 --> 00:06.000\n第二句');
    expect(p.format).toBe('vtt');
    expect(p.segs).toHaveLength(2);
    expect(p.segs[0]).toEqual({ i: 1, a: '00:01.500', b: '00:04.000', s: '小安', t: '你好 & 早安' });
    expect(parseTranscript('b.vtt', toVtt(p.segs)).segs.map((s) => [s.s, s.t])).toEqual([['小安', '你好 & 早安'], ['', '第二句']]);
  });
  it('TXT 有時間碼', () => {
    const p = parseTranscript('a.txt', '[00:00:03] 小安：第一句\n接續的一行\n(01:05) 第二句\n1:02:03 第三句');
    expect(p.hasTime).toBe(true);
    expect(p.segs.map((s) => [s.a, s.s, s.t])).toEqual([['00:00:03', '小安', '第一句\n接續的一行'], ['01:05', '', '第二句'], ['1:02:03', '', '第三句']]);
  });
  it('TXT「講者＋時間」獨立一行', () => {
    const p = parseTranscript('a.txt', '講者 1  00:00\n你好\n\n講者 2  00:12\n早安\n大家好');
    expect(p.segs.map((s) => [s.a, s.s, s.t])).toEqual([['00:00', '講者 1', '你好'], ['00:12', '講者 2', '早安\n大家好']]);
  });
  it('TXT 沒有時間碼時明確標示，不自行編造', () => {
    const p = parseTranscript('a.txt', '小安：你好\n阿樹：你好\n小安：開始吧\n阿樹：重點是：先安靜');
    expect(p.hasTime).toBe(false);
    expect(p.segs.every((s) => s.a === '' && s.b === '')).toBe(true);
    expect(p.segs[3]).toMatchObject({ s: '阿樹', t: '重點是：先安靜' });
    expect(p.warnings.join()).toContain('沒有時間碼');
  });
  it('只出現一次的冒號不當成講者；句中的時間不當成時間碼', () => {
    const p = parseTranscript('a.txt', '結論是：不要急\n我們 10:30 才開始\n第三句話\n第四句\n第五句\n第六句\n第七句');
    expect(p.segs[0]).toMatchObject({ s: '', t: '結論是：不要急' });
    expect(p.hasTime).toBe(false);
  });
  it('空檔案與壞檔案不會出錯', () => {
    expect(parseTranscript('a.srt', '').segs).toEqual([]);
    expect(parseTranscript('a.vtt', 'WEBVTT').segs).toEqual([]);
  });
  it('時間換算', () => {
    expect(timeToMs('01:02:03,004')).toBe(3723004);
    expect(timeToMs('02:03.5')).toBe(123500);
    expect(timeToMs('abc')).toBeNaN();
    expect(shortTime('00:00:09,900')).toBe('00:09');
    expect(shortTime('01:02:03,004')).toBe('1:02:03');
  });
  it('Big5 與 UTF-16 編碼', () => {
    expect(decodeText(new Uint8Array([0xa7, 0x41, 0xa6, 0x6e]).buffer)).toEqual({ text: '你好', encoding: 'Big5' });
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x60, 0x4f, 0x7d, 0x59]).buffer).text).toBe('你好');
  });
  it('長逐字稿切塊後可完整還原，每塊低於上限', () => {
    const segs = Array.from({ length: 4000 }, (_, k) => ({ i: k + 1, a: '00:00:01,000', b: '00:00:02,000', s: '主持人', t: '這是一段測試用的文字內容'.repeat(3) }));
    const c = chunkSegs(segs);
    expect(c.length).toBeGreaterThan(1);
    expect(c.flat()).toEqual(segs);
    for (const x of c) expect(new TextEncoder().encode(JSON.stringify(x)).length).toBeLessThan(200_000);
    expect(splitParts(segs).flat()).toEqual(segs);
  });
});

const segs = parseTranscript('a.srt', SRT).segs;
const show = make('shows', { name: '聲音地圖', hashtags: ['聲音地圖'], tone: '溫和' });
const ep = make('episodes', { title: '錄海', no: '12' });

describe('原文比對', () => {
  it('忽略標點與全半形，但回傳原文', () => {
    const ix = buildIndex(segs);
    expect(locate(ix, '我一開始以為我在錄海 後來才發現我在錄人')).toEqual({ from: 3, to: 3, text: '我一開始以為我在錄海，後來才發現我在錄人' });
    expect(locate(ix, '後來才發現我在錄人。')?.text).toBe('後來才發現我在錄人。');
    expect(locate(ix, '今天請到阿樹我花了三年')).toMatchObject({ from: 1, to: 2 });
    expect(locate(ix, '節目沒說過的話')).toBeNull();
    expect(normalize('ＡＢＣ，１２３！')).toBe('abc123');
  });
  it('標記：真實引文通過，捏造引文擋下，段落編號錯誤會修正', () => {
    const { findings } = verify({ marks: [
      { type: 'highlight', from: 1, to: 2, quote: '我花了三年的時間錄音', title: '三年', reason: '' },
      { type: 'quote', from: 1, to: 1, quote: '後來才發現我在錄人' },
      { type: 'quote', from: 3, to: 3, quote: '大海教會我謙卑' },
      { type: 'unknown', from: 1, to: 1, quote: 'x' },
    ] }, segs, show, ep);
    expect(findings.map((f) => f.verdict)).toEqual(['pass', 'warn', 'fail']);
    expect(findings[0]).toMatchObject({ from: 1, to: 2, a: '00:00:01,000', b: '00:00:09,120' });
    expect(findings[1]).toMatchObject({ from: 3, a: '01:02:03,004', text: '後來才發現我在錄人' });
  });
  it('內容：檢查依據、金句逐字、數字、引號與標籤', () => {
    const { findings: f, skipped } = verify({ pieces: [
      { type: 'short_title', text: '花三年錄音的人', evidence: [{ seg: 2, quote: '我花了三年的時間錄音' }] },
      { type: 'quote', text: '我以為我在錄海，其實在錄人', evidence: [{ seg: 3, quote: '後來才發現我在錄人' }] },
      { type: 'post', platform: 'Instagram', text: '他走過 20 個港口，拿過 5 座獎', evidence: [{ seg: 2, quote: '大概走過二十個港口' }] },
      { type: 'summary', text: '沒有依據的摘要', evidence: [] },
      { type: 'post', text: '他說「聲音是我的宗教信仰」', evidence: [{ seg: 2, quote: '我花了三年' }] },
      { type: 'hashtag', text: '#聲音地圖 #港口 #金鐘獎' },
      { type: 'post', text: '' },
    ] }, segs, show, ep);
    expect(f.map((x) => x.verdict)).toEqual(['pass', 'fail', 'warn', 'fail', 'warn', 'warn']);
    expect(f[2].issues.join()).toContain('5');
    expect(f[2].issues.join()).not.toContain('20');
    expect(f[5].issues.join()).toContain('#金鐘獎');
    expect(f[5].issues.join()).not.toContain('#港口');
    expect(skipped).toBe(1);
  });
  it('阿拉伯數字對應口語寫法', () => {
    expect(numberForms('20')).toContain('二十');
    expect(numberForms('200')).toContain('兩百');
    expect(numberForms('15')).toContain('十五');
    expect(numberForms('2024')).toContain('二零二四');
    expect(numberForms('10500')).toContain('一萬零五百');
    expect(numberForms('3.5')).toContain('三點五');
    expect(numberForms('30000')).toContain('三萬');
    expect(missingNumbers('從 1999 年開始', normalize('一九九九年'))).toEqual([]);
    expect(missingNumbers('共 1,200 人', normalize('大概一千兩百人'))).toEqual([]);
  });
  it('讀取各種回覆格式，壞的給出明確訊息', () => {
    expect(parseReply('好的：\n```json\n{"marks":[{"from":1}]}\n```\n以上').marks).toHaveLength(1);
    expect(parseReply('[{"type":"post","text":"a"}]').pieces).toHaveLength(1);
    expect(parseReply('{"pieces":[{"type":"post","text":"a{b}"},{"type":"post","te')).toMatchObject({ truncated: true, pieces: [{ text: 'a{b}' }] });
    expect(() => parseReply('抱歉，我無法')).toThrow('讀不出 JSON');
    expect(() => parseReply(' ')).toThrow('沒有內容');
  });
  it('指令包含規則、節目設定與帶編號的逐字稿', () => {
    const p = buildPrompt(show, ep, segs, { focus: 'pieces', types: ['hook'], platforms: [], extra: '' });
    expect(p).toContain('只能使用逐字稿裡真的說過的內容');
    expect(p).toContain('語氣：溫和');
    expect(p).toContain('[#3 01:02:03,004]');
    expect(p).not.toContain('- post：');
  });
});

describe('備份', () => {
  const empty = () => Object.fromEntries(KINDS.map((k) => [k, [] as Doc[]])) as Record<Kind, Doc[]>;
  it('匯出再匯入完全一致', () => {
    const data = { ...empty(), shows: [show], episodes: [ep] };
    const r = readBackup(writeBackup(data));
    expect(r.data.shows).toEqual([show]);
    expect(r.data.episodes).toEqual([ep]);
    expect(r.total).toBe(2);
  });
  it('擋下別的檔案與新版格式，略過壞資料並補齊欄位', () => {
    expect(() => readBackup('{')).toThrow('JSON');
    expect(() => readBackup('{"a":1}')).toThrow('不是 Creator Lab');
    expect(() => readBackup(JSON.stringify({ app: 'sound-journey-creator-lab', schema: 99, data: {} }))).toThrow('較新版本');
    const r = readBackup(JSON.stringify({ app: 'sound-journey-creator-lab', schema: 1, data: { shows: [{ id: 'a', name: '甲', color: 'red;}', hashtags: 'x' }, { id: '../x' }, null], episodes: [{ id: 'e', stage: '亂寫', questions: null }] } }));
    expect(r.data.shows).toHaveLength(1);
    expect(r.data.shows[0]).toMatchObject({ name: '甲', color: '#1233C4', hashtags: [] });
    expect(r.data.episodes[0]).toMatchObject({ stage: 'plan', questions: [] });
    expect(r.warnings[0]).toContain('2 筆');
  });
});

describe('損益與工具', () => {
  it('未入帳不算利潤，工時成本會扣掉', () => {
    const p = make('projects', { quote: 60000, rate: 600, status: 'active' });
    const m = (dir: 'in' | 'out', amount: number, settled = true) => make('money', { projectId: p.id, dir, amount, settled });
    const s = projectStats(p, [make('timelogs', { projectId: p.id, minutes: 600 }), make('timelogs', { projectId: 'x', minutes: 60 })], [m('in', 18000), m('in', 42000, false), m('out', 3500)]);
    expect(s).toMatchObject({ received: 18000, incoming: 42000, unpaid: 42000, cost: 3500, minutes: 600, labor: 6000, cash: 14500, real: 8500, expected: 50500, perHour: 1450 });
    expect(projectStats(p, [], []).perHour).toBeNull();
  });
  it('CSV 逸出與公式防護', () => {
    expect(toCsv([['a,b', '他說"好"', '=1+1', -5]])).toBe('\uFEFF"a,b","他說""好""",\'=1+1,-5');
  });
  it('標籤、字數、日期', () => {
    expect(splitTags('#聲音 聲音、錄音，＃港口')).toEqual(['聲音', '錄音', '港口']);
    expect(weightedLen('ab你好')).toBe(6);
    expect(dayDiff('2026-12-30', '2027-01-02')).toBe(3);
  });
});
