import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import Fastify from 'fastify';
import sharp from 'sharp';
import { XMLValidator } from 'fast-xml-parser';

const dir = mkdtempSync('tmp/features-');
Object.assign(process.env, {
  DATA_DIR: dir, TZ: 'Asia/Shanghai', ADMIN_TOKEN: '', OPENAI_API_KEY: '',
  QWEATHER_API_KEY: 'offline', QWEATHER_API_HOST: 'example.invalid', RSS_BLOCK_PRIVATE_IP: 'false',
  KINDLE_WIDTH: '1680', KINDLE_HEIGHT: '1264', KINDLE_NIGHT_MODE: 'off',
});
const { registerRoutes, disposeCaches, imageKey } = await import('../src/routes.ts');
const { Profiles, defaults, validate } = await import('../src/profiles.ts');
const { upcoming, localDay } = await import('../src/countdowns.ts');
const { News, parseFeed, clean, wrapText, fetchFeed } = await import('../src/news.ts');
const { Summaries } = await import('../src/summary.ts');
const app = Fastify();
await registerRoutes(app);
const request = (url, method = 'GET', payload, headers) => app.inject({ url, method, payload, headers });
const list = async () => (await request('/api/profiles')).json();
const rss = '<rss version="2.0"><channel><item><title>城市 &amp; 阅读😀</title><description><![CDATA[<b>新&nbsp;书</b> 📚]]></description><link>https://example.org/a</link></item></channel></rss>';
const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>日报</title><summary>今天 &lt;b&gt;放晴&lt;/b&gt;</summary><link href="https://example.org/b"/></entry></feed>';
let aiCalls = 0;
const server = createServer((req, res) => {
  if (req.url === '/rss') return res.end(rss);
  if (req.url === '/atom') return res.end(atom);
  if (req.url === '/big') return res.end('x'.repeat(2097153));
  if (req.url === '/loop') return res.writeHead(302, { location: '/loop' }).end();
  if (req.url.endsWith('/chat/completions')) {
    aiCalls++;
    if (req.url.startsWith('/slow')) return;
    if (req.url.startsWith('/fail')) return res.writeHead(429).end();
    assert.equal(req.headers.authorization, 'Bearer test-key');
    return res.end(JSON.stringify({ choices: [{ message: { content: '压缩摘要✅' } }] }));
  }
  res.writeHead(500).end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
after(async () => {
  server.closeAllConnections();
  server.close();
  await app.close();
  disposeCaches();
  rmSync(dir, { recursive: true });
});

test('all ten layouts produce valid XML, Kindle grayscale PNG and upright 800×600 previews', async () => {
  const { templates } = await list();
  assert.equal(Object.keys(templates).length, 10);
  for (const [id, orientation] of Object.entries(templates)) {
    const query = '?mock=1&template=' + id;
    const svg = await request('/preview.svg' + query);
    assert.equal(svg.statusCode, 200);
    assert.equal(XMLValidator.validate(svg.body), true, id);
    assert.doesNotMatch(svg.body, /NaN|undefined/);
    if (id !== 'classic') {
      assert.match(svg.body, /农历[^月<]{1,3}月(?!月)/, id);
      assert.doesNotMatch(svg.body, /农历[^<]*月月/, id);
    }
    if (id === 'portrait') assert.match(svg.body, /东南风 <tspan/);
    const portrait = orientation === 'portrait';
    for (const [extra, width, height] of [['',1264,1680], ['&norotate=1',portrait?1264:1680,portrait?1680:1264],
      ['&width=600&height=800&norotate=1',portrait?600:800,portrait?800:600]]) {
      const r = await request('/screensaver.png' + query + extra);
      const meta = await sharp(r.rawPayload).metadata();
      assert.deepEqual([meta.format,meta.width,meta.height,meta.channels], ['png',width,height,1], id);
    }
  }
  assert.equal((await request('/preview.svg?mock=1&template=other')).statusCode, 400);
  const long = await request('/api/preview.svg?mock=1&long=1','POST',defaults('weather-news'));
  assert.match(long.body, /clipPath/);
  assert.match(long.body, /…/);
  assert.equal(XMLValidator.validate(long.body), true);
});

test('atomic profile round trip, corruption backup, schema limits and default preservation', () => {
  const path = dir + '/store';
  const store = new Profiles(path);
  assert.deepEqual(Object.keys(store.all), ['landscape','portrait']);
  const p = defaults('classic');
  store.change('desk', p);
  assert.equal(new Profiles(path).get('desk').configVersion, 1);
  assert.deepEqual(readdirSync(path), ['profiles.json']);
  store.change('portrait');
  assert.throws(() => store.change('landscape'));
  for (const raw of ['{bad', '{"landscape":{}}']) {
    writeFileSync(store.file, raw);
    assert.equal(new Profiles(path).get('portrait').template, 'portrait');
    assert.ok(readdirSync(path).some(file=>file.includes('.bak-') && readFileSync(path+'/'+file,'utf8')===raw));
  }
  for (const bad of [{limit:6},{summaryLines:3},{cacheTtlMinutes:59},{feeds:Array(4).fill({url:base})},
    {feeds:[{url:'file:///foo'}]}]) assert.throws(()=>validate({...p,news:{...p.news,...bad}}));
  assert.throws(()=>validate({...p,countdowns:Array(11).fill({})}));
});

test('profile and legacy routes, save invalidates cached image, draft stays isolated, token protects writes', async () => {
  const path = '/api/profiles/desk';
  const p = defaults('classic');
  assert.equal((await request(path,'PUT',p)).json().configVersion,1);
  const png = () => request('/p/desk/screensaver.png?mock=1');
  const first = await png();
  assert.equal(first.statusCode,200);
  assert.equal((await request('/p/desk/preview.svg?mock=1')).statusCode,200);
  const draft = await request('/api/preview.png?mock=1','POST',{...p,width:800,height:600});
  assert.equal((await sharp(draft.rawPayload).metadata()).width,800);
  assert.deepEqual((await png()).rawPayload,first.rawPayload);
  process.env.ADMIN_TOKEN='secret-token';
  process.env.OPENAI_API_KEY='test-key';
  assert.equal((await request(path,'PUT',p)).statusCode,401);
  assert.equal((await request(path,'DELETE')).statusCode,401);
  assert.equal((await request('/api/rss/test','POST',{url:base})).statusCode,401);
  const headers={authorization:'Bearer secret-token'};
  const updated = await request(path,'PUT',{...p,night:'on',OPENAI_API_KEY:'test-key'},headers);
  assert.equal(updated.json().configVersion,2);
  assert.notDeepEqual((await png()).rawPayload,first.rawPayload);
  assert.doesNotMatch(JSON.stringify(await list())+readFileSync(dir+'/profiles.json','utf8'),/test-key|secret-token/);
  assert.equal((await request(path,'DELETE',undefined,headers)).statusCode,200);
  assert.equal((await png()).statusCode,404);
  process.env.ADMIN_TOKEN=process.env.OPENAI_API_KEY='';
});

test('local midnight, leap day, pinned top three, expired visibility and image key isolation', () => {
  const before=new Date('2026-02-28T15:59:59Z'), now=new Date('2026-02-28T16:00:00Z');
  assert.equal(localDay(now),'2026-03-01');
  const key=(d,v)=>imageKey('desk',v,{},d);
  assert.notEqual(key(before,1),key(now,1));
  assert.notEqual(key(now,1),key(now,2));
  const cd=(targetDate,repeat='none',pinned=false)=>({targetDate,repeat,pinned,title:'测试'});
  const leap=cd('2024-02-29','yearly');
  assert.equal(upcoming([leap],before)[0].daysLeft,0);
  assert.equal(upcoming([leap],now)[0].targetDate,'2027-02-28');
  assert.equal(upcoming([leap],new Date(2027,3,1))[0].targetDate,'2028-02-29');
  const items=[cd('2026-02-28'),cd('2026-02-28','countup'),cd('2026-03-10','none',true),
    cd('2026-03-01'),cd('2026-03-06')];
  assert.deepEqual(upcoming(items,now).map(c=>c.daysLeft),[9,0,-1]);
});

test('RSS, Atom, cleanup, clipping, transport limits and private IP blocking', async () => {
  assert.equal(clean('  A&#x26;B\x00 🇨🇳 👨‍👩‍👦  '),'A&B');
  assert.deepEqual(wrapText('中国abcde',2,2),['中国','a…']);
  assert.deepEqual(wrapText('a',2,0),[]);
  const a=await fetchFeed(base+'/rss'), b=await fetchFeed(base+'/atom');
  assert.equal(a[0].title,'城市 & 阅读');
  assert.equal(a[0].summary,'新 书');
  assert.equal(b[0].summary,'今天 放晴');
  assert.equal(b[0].link,'https://example.org/b');
  await assert.rejects(fetchFeed('file:///etc/hosts'));
  await assert.rejects(fetchFeed(base+'/loop'),/重定向/);
  await assert.rejects(fetchFeed(base+'/big'),/过大/);
  for (const url of [base,'http://[::1]','http://[::ffff:127.0.0.1]','http://192.168.1.1','http://localhost'])
    await assert.rejects(fetchFeed(url,true),/私网/);
  const report=(await request('/api/rss/test','POST',{url:base+'/rss'})).json();
  assert.equal(report.items[0].summary,'新 书');
  assert.ok(report.elapsedMs>=0);
});

test('RSS interleave, partial failure, deduplication, TTL and stale fallback', async t => {
  let calls=0, down=false, clock=0;
  t.mock.method(Date,'now',()=>clock);
  const reader=new News(async url=>{
    calls++;
    if(down || url==='broken') throw Error();
    return url==='a'?parseFeed(rss):[...parseFeed(atom),...parseFeed(rss)];
  });
  const n={...defaults('weather-news').news,feeds:['a','broken','b'].map(url=>({url}))};
  assert.equal((await reader.read(n)).length,2);
  down=true;
  clock=61*60000;
  assert.equal((await reader.read(n)).length,2);
  assert.equal(calls,4);
  assert.equal((await reader.read({...n,cacheTtlMinutes:60})).length,2);
  assert.equal(calls,7);
  assert.deepEqual(await reader.read({...n,feeds:[{url:'broken'}]}),[]);
});

test('failed RSS with offline weather still returns a rendered image and placeholder', async t => {
  t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({
    code:'200',now:{text:'晴',temp:22,feelsLike:22,humidity:50,pressure:1000,icon:100,
      windScale:'2',windDir:'北',obsTime:'2026-05-01T08:00+08:00'},hourly:[],daily:[],
    sunrise:'2026-05-01T05:00+08:00',sunset:'2026-05-01T18:00+08:00',moonPhase:[{name:'望月',value:'0.5'}],
  })}));
  const p=defaults('weather-news');
  p.news.feeds=[{url:base+'/broken'}];
  const svg=await request('/api/preview.svg','POST',p);
  assert.match(svg.body,/暂无新闻/);
  const png=await request('/api/preview.png','POST',p);
  assert.equal((await sharp(png.rawPayload).metadata()).channels,1);
});

test('AI opt-in, compatible endpoint, disk reuse, 429 and timeout fallback',async()=>{
  const articles=parseFeed(rss);
  const service=new Summaries(dir);
  process.env.OPENAI_BASE_URL=base+'/v1';
  assert.deepEqual(await service.apply(articles,true),articles);
  process.env.OPENAI_API_KEY='test-key';
  assert.deepEqual(await service.apply(articles,false),articles);
  assert.equal(aiCalls,0);
  assert.equal((await service.apply(articles,true))[0].summary,'压缩摘要');
  assert.equal((await new Summaries(dir).apply(articles,true))[0].summary,'压缩摘要');
  assert.equal(aiCalls,1);
  assert.doesNotMatch(readFileSync(dir+'/ai-summary-cache.json','utf8'),/test-key/);
  for(const path of ['/fail','/slow']){
    process.env.OPENAI_BASE_URL=base+path;
    process.env.OPENAI_TIMEOUT_MS='100';
    assert.deepEqual(await service.apply(parseFeed(atom),true),parseFeed(atom));
  }
  assert.equal(aiCalls,3);
});

test('all 14 panel presets have upright and rotated grayscale output for every distinct resolution', async () => {
  const html = (await request('/')).body;
  const models = [...html.matchAll(/id:"(\w+)",\s+name:"[^"]+",\s+w:(\d+),\s+h:(\d+)/g)];
  assert.equal(models.length, 14);
  const tested = new Set();
  for (const [, id, width, height] of models) {
    const pair = width + 'x' + height;
    if (tested.has(pair)) continue;
    tested.add(pair);
    for (const template of ['dashboard', 'portrait']) {
      const query = new URLSearchParams({ template, width, height, mock: '1', night: 'on' });
      const image = await request('/screensaver.png?' + query);
      const meta = await sharp(image.rawPayload).metadata();
      assert.deepEqual([meta.width, meta.height, meta.channels], [+height, +width, 1], id);
      assert.ok(image.rawPayload.length < 5 * 1024 * 1024);
    }
  }
  assert.equal(tested.size, 6);
});

test('draft uses the requested city bits, local countdown, and safe XML escaping', async () => {
  const p = defaults('weather-countdown-portrait');
  p.locationId = '101210910';
  p.displayTag = 'C';
  p.countdowns = [{ title:'读书 & 旅行', targetDate:'2000-01-01', repeat:'countup', pinned:true }];
  const preview = () => request('/api/preview.svg?mock=1','POST',p);
  const svg = (await preview()).body;
  assert.match(svg, /金东</);
  assert.doesNotMatch(svg, /金华市/);
  assert.match(svg, /读书 &amp; 旅行/);
  assert.match(svg, /已过 \d+ 天/);
  assert.equal(XMLValidator.validate(svg), true);
  p.displayTag = '3';
  assert.match((await preview()).body, /金东区 · 金华市/);
});
