// 示範資料：全部虛構，id 以 demo 開頭、名稱標有「示範」，使用者主動載入才會出現。
import type { Doc, Episode, Kind } from './model.ts';
import { KINDS, PALETTE } from './model.ts';
import { defaultChecks, make } from './blank.ts';
import { store } from './store.ts';
import { chunkSegs, durationOf, buildIndex, locate, parseTranscript } from './transcript.ts';
import { addDays, countChars, today } from './util.ts';

const SRT = `主持人|歡迎收聽島嶼聲音地圖，我是主持人。今天這一集是示範內容，人物和故事都是虛構的。
主持人|我們請到的來賓是聲音採集者阿樹，請他聊聊怎麼把一座漁港錄下來。
阿樹|大家好，我是阿樹。我大概花了三年的時間，每個月去同一個漁港錄音。
主持人|每個月都去同一個地方，不會膩嗎？
阿樹|不會，因為港口每個月的聲音都不一樣。冬天的風會壓過引擎，夏天反而是人聲比較多。
阿樹|我一開始以為我在錄海，後來才發現我在錄人。
主持人|這句話很有意思，可以多說一點嗎？
阿樹|海的聲音其實很像，換一個港口你不一定聽得出來。可是大家喊價、修網、煮飯的聲音，每個港都不同。
阿樹|所以我後來把麥克風從堤防移到魚市場門口。
主持人|那對剛開始想做聲音採集的人，你會建議準備什麼設備？
阿樹|先不要買設備。用手機錄一個禮拜你每天經過的地方，錄完再聽一次。
阿樹|你會發現你根本不認識自己每天走的那條路。
主持人|先用手機錄一個禮拜，這個門檻很低，大家今天就可以開始。
阿樹|對，而且記得錄的時候不要講話，先安靜聽三十秒。
主持人|我們每次進棚也會先錄三十秒的空氣音，原來是一樣的道理。
阿樹|安靜不是沒有聲音，安靜是你終於聽得到別的東西。
主持人|這段我想直接剪成短影音。最後想問，三年錄下來，你最捨不得刪的是哪一段？
阿樹|是一個阿伯在清船，邊刷邊唱歌，唱到一半忘詞，就自己笑出來。
阿樹|那段只有四十秒，可是我每次聽都覺得那天的太陽還在。
主持人|謝謝阿樹。各位聽眾，今天就找一個地方，安靜聽三十秒。我們下次見。`;

function demoSrt(): string {
  let t = 1200;
  const f = (ms: number) => { const p = (n: number, w = 2) => String(n).padStart(w, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
  return SRT.split('\n').map((l, k) => { const [who, text] = l.split('|'); const a = t, b = a + countChars(text) * 215; t = b + 480; return `${k + 1}\n${f(a)} --> ${f(b)}\n${who}：${text}\n`; }).join('\n');
}

export async function loadDemo() {
  const d = today(), rows: { kind: Kind; doc: Doc }[] = [];
  const add = (kind: Kind, doc: Doc) => { rows.push({ kind, doc }); };
  const t0 = Date.now();
  add('shows', make('shows', { id: 'demoshow1', name: '示範｜島嶼聲音地圖', tagline: '用聲音認識一個地方', kind: 'Podcast', hosts: '示範主持人', cadence: '每週三更新', audience: '喜歡旅行與地方故事的上班族，多半在通勤時收聽', tone: '像朋友聊天，溫和、有畫面感', avoid: '農場標題、過度煽情', cta: '在收聽平台搜尋「島嶼聲音地圖」', hashtags: ['島嶼聲音地圖', '聲音採集'], platforms: [{ name: 'Apple Podcasts', url: '' }, { name: 'Spotify', url: '' }, { name: 'YouTube', url: '' }], createdAt: t0 - 9e8 }));
  add('shows', make('shows', { id: 'demoshow2', name: '示範｜午夜書桌', tagline: '睡前十五分鐘讀一本書', kind: '廣播節目', hosts: '示範主持人', cadence: '週一到週五晚間', color: PALETTE[1].color, accent: PALETTE[1].accent, audience: '想閱讀但沒有時間的人', tone: '安靜、慢、像在耳邊說話', platforms: [{ name: '廣播電台', url: '' }, { name: 'Spotify', url: '' }], createdAt: t0 - 8e8 }));
  const ep = (id: string, p: Partial<Episode>) => add('episodes', make('episodes', { id, checks: defaultChecks(), stageLog: [{ stage: p.stage ?? 'plan', at: t0 }], ...p }));
  ep('demoep1', { showId: 'demoshow1', no: '12', title: '示範：我以為我在錄海', guest: '阿樹（虛構）', stage: 'edit', tags: ['聲音採集', '漁港'], angle: '從「錄風景」變成「錄人」的轉折', recordDate: addDays(d, -2), publishDate: addDays(d, 3), createdAt: t0 - 5e8, publishes: ['Apple Podcasts', 'Spotify', 'YouTube'].map((platform, k) => ({ id: `demop${k}`, platform, url: '', done: false })), questions: [{ id: 'demoq1', text: '每個月去同一個地方錄音，不會膩嗎？', note: '帶出季節差異', asked: true }, { id: 'demoq2', text: '想入門的人該準備什麼？', note: '', asked: true }] });
  ep('demoep2', { showId: 'demoshow1', no: '13', title: '示範：夜市收攤之後', stage: 'outline', tags: ['夜市'], recordDate: addDays(d, 5), publishDate: addDays(d, 10), createdAt: t0 - 4e8 });
  ep('demoep3', { showId: 'demoshow1', no: '14', title: '示範：山屋裡的雨', stage: 'plan', publishDate: addDays(d, 17), createdAt: t0 - 3e8 });
  ep('demoep4', { showId: 'demoshow2', no: '86', title: '示範：重讀一本舊書', stage: 'review', recordDate: addDays(d, -1), publishDate: addDays(d, 1), createdAt: t0 - 2e8 });
  ep('demoep5', { showId: 'demoshow2', no: '85', title: '示範：書桌上的燈', stage: 'done', publishDate: addDays(d, -4), createdAt: t0 - 6e8 });
  const p = parseTranscript('示範逐字稿.srt', demoSrt()), rev = 'demorev';
  chunkSegs(p.segs).forEach((segs, n) => add('tchunks', make('tchunks', { id: `demoep1_${rev}_${n}`, epId: 'demoep1', rev, n, segs })));
  add('transcripts', make('transcripts', { id: 'demoep1', showId: 'demoshow1', fileName: '示範逐字稿.srt', format: 'srt', hasTime: true, segCount: p.segs.length, chars: p.segs.reduce((n, s) => n + countChars(s.t), 0), durationMs: durationOf(p.segs), rev, chunks: 1 }));
  const ix = buildIndex(p.segs), src = { epId: 'demoep1', showId: 'demoshow1', source: 'demo' as const };
  const mk = (id: string, type: 'highlight' | 'quote' | 'cut', q: string, title: string, tags: string[]) => { const h = locate(ix, q)!; add('marks', make('marks', { id, ...src, type, from: h.from, to: h.to, a: p.segs[h.from - 1].a, b: p.segs[h.to - 1].b, text: h.text, title, tags })); return [{ seg: h.from, time: p.segs[h.from - 1].a, quote: h.text }]; };
  const e1 = mk('demomk1', 'quote', '我一開始以為我在錄海，後來才發現我在錄人。', '錄海還是錄人', ['聲音採集']);
  const e2 = mk('demomk2', 'highlight', '先不要買設備。用手機錄一個禮拜你每天經過的地方，錄完再聽一次。', '入門先用手機', ['新手', '器材']);
  mk('demomk3', 'cut', '那對剛開始想做聲音採集的人，你會建議準備什麼設備？', '章節：新手怎麼開始', []);
  add('pieces', make('pieces', { id: 'demopc1', ...src, type: 'short_title', text: '想錄聲音？先不要買設備', evidence: e2, status: 'ready', tags: ['新手'] }));
  add('pieces', make('pieces', { id: 'demopc2', ...src, type: 'hook', text: '先不要買設備。', evidence: e2, status: 'draft' }));
  add('pieces', make('pieces', { id: 'demopc3', ...src, type: 'quote', text: '我一開始以為我在錄海，後來才發現我在錄人。', evidence: e1, status: 'ready', markId: 'demomk1', tags: ['聲音採集'] }));
  add('pieces', make('pieces', { id: 'demopc4', ...src, type: 'knowledge', title: '安靜聽三十秒', text: '錄音前先不講話，安靜聽三十秒，會聽見平常忽略的聲音。進棚前錄空氣音也是同樣的道理。', evidence: [{ seg: 14, time: p.segs[13].a, quote: p.segs[13].t }], tags: ['新手', '錄音技巧'] }));
  add('projects', make('projects', { id: 'demopj1', name: '示範：品牌 Podcast 三集代製', client: '示範客戶', type: 'Podcast 代製', status: 'active', quote: 60000, rate: 600, estHours: 40, startDate: addDays(d, -20), dueDate: addDays(d, 14) }));
  add('money', make('money', { id: 'demomn1', projectId: 'demopj1', dir: 'in', date: addDays(d, -18), amount: 18000, category: '訂金', settled: true }));
  add('money', make('money', { id: 'demomn2', projectId: 'demopj1', dir: 'in', date: addDays(d, 14), amount: 42000, category: '尾款', settled: false }));
  add('money', make('money', { id: 'demomn3', projectId: 'demopj1', dir: 'out', date: addDays(d, -10), amount: 3500, category: '錄音室場租', settled: true }));
  add('timelogs', make('timelogs', { id: 'demotm1', projectId: 'demopj1', date: addDays(d, -15), minutes: 180, task: '企劃' }));
  add('timelogs', make('timelogs', { id: 'demotm2', projectId: 'demopj1', date: addDays(d, -9), minutes: 390, task: '剪輯' }));
  await store.bulk(rows);
}
const isDemo = (id: string) => id.startsWith('demo');
export const demoCount = () => KINDS.reduce((n, k) => n + store.all(k).filter((d) => isDemo(d.id)).length, 0);
export async function removeDemo() {
  const refs = new Map<string, { kind: Kind; id: string }>();
  for (const k of ['shows', 'projects'] as const) for (const d of store.all(k)) if (isDemo(d.id)) for (const r of await store.related(k, d.id)) refs.set(`${r.kind}/${r.id}`, r);
  for (const k of KINDS) for (const d of store.all(k)) if (isDemo(d.id)) refs.set(`${k}/${d.id}`, { kind: k, id: d.id });
  await store.remove([...refs.values()]);
}
