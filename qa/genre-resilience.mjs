import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export function installResilience(mode) {
  const name = mode.split('-').at(-1);
  localStorage.clear();
  localStorage.setItem('wtg:diag','1');
  const item = Spicetify.Player.data.item;
  const known = name === 'dictionary';
  item.name = known ? 'Deeper Soul' : 'Night Crossing';
  item.artists = [{name: known ? 'Flamingo Pier' : 'Harbour Lights'}];
  const key = 'hermesGenre:harbour lights|night crossing';
  if (['cache','stale'].includes(name)) {
    localStorage.setItem('wtg:genre-cache:v1', JSON.stringify({[key]: {genres:['House'],source:'Discogs',confidence:1,cachedAt:Date.now()-(name === 'stale' ? 31*864e5 : 0)}}));
  }
  qa.online = !['dictionary','offline','retry','reconnect'].includes(name);
  Object.defineProperty(navigator,'onLine',{get:()=>qa.online});
  if (name.startsWith('card') || name.startsWith('map')) {
    localStorage.setItem('whatsthatgenre:manual', JSON.stringify({'spotify:track:fixture':'House'}));
    if (name === 'cardoffline') qa.online = false;
    localStorage.setItem('wtg:genre:v1:tr:house', JSON.stringify({revision:4,until:Date.now()-1,value:{lang:'tr',descLang:'tr',description:'Kayıtlı kart açıklaması.',artists:[],related:[],attribution:[]}}));
    if (name === 'mapstale') localStorage.setItem('wtg:genre-map:v1', JSON.stringify({house:{ad:'House',id:'saved-house',ts:Date.now()-31*864e5}}));
    qa.mapCalls=0;
    qa.cardCalls=0;
    const request=Spicetify.GraphQL.Request;
    Spicetify.GraphQL.Request=async (def,...args)=>{
      if (def.name !== 'searchGenres') return request(def,...args);
      qa.mapCalls++;
      if (name === 'mapretry' && qa.mapCalls === 2) return request(def,...args);
      throw new TypeError('fixture graph outage');
    };
  }
  qa.trackCalls = [];
  qa.aborts = [];
  qa.success = false;
  qa.trackStart = performance.now();
  const previous = window.fetch;
  window.fetch = async (url, init) => {
    const parsed = new URL(url,location.href);
    const source = {'api.discogs.com':'discogs','itunes.apple.com':'itunes','musicbrainz.org':'musicbrainz'}[parsed.hostname];
    if ((name.startsWith('card') || name.startsWith('map')) && /wikipedia|wikidata|spicetify-genres|musicbrainz/.test(url) && !/287dca89/.test(url)) {
      qa.cardCalls++;
      throw new TypeError('fixture metadata outage');
    }
    if (!source || /Radiohead|287dca89/.test(url)) return previous(url,init);
    qa.trackCalls.push({source,at:performance.now()});
    if (name === 'budget' || (name === 'race' && source !== 'itunes') || (name === 'stale' && !qa.success)) {
      return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>{qa.aborts.push(source);reject(init.signal.reason);},{once:true}));
    }
    if (name === 'race' || (name === 'automatic' && qa.trackCalls.filter(x=>x.source==='itunes').length >= 2) || qa.success) {
      if (source === 'itunes') return Response.json({results:[{trackName:item.name,artistName:item.artists[0].name,primaryGenreName:'Downtempo'}]});
    }
    throw new TypeError('fixture DNS outage');
  };
}

export async function testResilience({send,evaluate:ev,poll,mouse,base,dest}) {
  const report = {}, failures = [];
  const row = '.main-trackInfo-genres';
  const message = `${row} .genre-unavailable`;
  const button = `${row} .genre-retry`;
  const tag = `${row} .genre-tag`;
  const q = JSON.stringify;
  const text = css=>ev(`document.querySelector(${q(css)})?.textContent ?? ''`);
  const count = ()=>ev('qa.trackCalls.length');
  const diag = ()=>ev(`JSON.parse(localStorage.getItem('wtg:diag:v1') ?? '{}')`);
  const noError = ()=>ev(`!document.querySelector(${q(`${row} .genre-error, ${message}, ${button}`)})`);
  const hit = value=>poll(async()=> (await text(tag)) === value,1600);
  const sleep = ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const legacy = Boolean(process.env.WTG_LEGACY_RESILIENCE);
  const missTimeout = legacy ? 1300 : 8750;
  async function check(name, run) {
    if (process.env.WTG_RESILIENCE_CASE && name !== process.env.WTG_RESILIENCE_CASE) return;
    try {
      await send('Page.navigate',{url:`${base}/?mode=pointer-resilience-${name}`});
      await poll(()=>ev(`location.search.endsWith(${q(`-${name}`)}) && !!qa?.trackCalls`).catch(()=>false));
      await run();
      assert.deepEqual(await ev('qa.errors'),[]);
      report[name] = {calls:await count(),diagnostics:await diag(),aborts:await ev('qa.aborts'),cardCalls:await ev('qa.cardCalls ?? 0'),mapCalls:await ev('qa.mapCalls ?? 0')};
      console.log(`PASS ${name}`,JSON.stringify(report[name]));
    } catch (error) {
      failures.push(name);
      console.error(`FAIL ${name}: ${error.message}; satır=${await text(row)}; istek=${await count()}`);
    }
  }
  await check('cache', async()=>{
    await hit('House');
    await poll(async()=> (await diag())['Apple Music']?.fail >= 2);
    // Other providers can remain in the budget queue after Apple's retry.
    // Observe past the shared lookup deadline to catch a late error render.
    await poll(()=>ev('performance.now()-qa.trackStart >= 6150'),6500);
    assert.equal(await text(tag),'House');
    assert.equal(await noError(),true);
  });
  await check('dictionary',async()=>{
    await hit('Disco');
    assert.match(await text(`${row} .genre-local-note`),/dans/i);
    assert.equal(await count(),0);
    assert.equal(await noError(),true);
  });
  await check('offline',async()=>{
    await poll(async()=> (await text(message)) === 'Tür bulunamadı',missTimeout);
    assert.equal(await text(button),'Tekrar dene');
    assert.equal(await ev(`getComputedStyle(document.querySelector(${q(message)})).borderTopWidth`),'0px');
    assert.equal(await count(),0);
  });
  await check('retry',async()=>{
    // Start offline, then let only the manual action initiate the request.
    await poll(async()=> (await text(button)) === 'Tekrar dene',missTimeout);
    const before = await count();
    await ev('qa.online = qa.success = true');
    await mouse(button);
    await hit('Downtempo');
    assert.ok(await count() > before);
    assert.equal((await diag())['Apple Music']?.ok,1);
    assert.equal(await noError(),true);
  });
  await check('stale',async()=>{
    await hit('House');
    await poll(async()=>await count()>0,1000);
    assert.equal(await noError(),true);
    await ev('qa.success = true');
    await poll(async()=> (await text(tag)) === 'Downtempo',4700);
    assert.equal(await ev(`Object.values(JSON.parse(localStorage.getItem('wtg:genre-cache:v1')))[0].genres[0]`),'Downtempo');
  });
  await check('race',async()=>{
    await hit('Downtempo');
    if (process.env.WTG_LEGACY_RESILIENCE) {
      assert.deepEqual((await ev('qa.aborts')).sort(),['discogs','musicbrainz']);
    } else {
      assert.deepEqual(await ev('qa.trackCalls.map(x=>x.source)'),['itunes']);
      assert.deepEqual(await ev('qa.aborts'),[]);
    }
    const counters = await diag();
    assert.equal(counters['Apple Music']?.ok,1);
    assert.equal(counters.Discogs?.fail ?? 0,0);
  });
  await check('automatic',async()=>{
    await hit('Downtempo');
    const calls = await ev(`qa.trackCalls.filter(x=>x.source==='itunes')`);
    assert.equal(calls.length,2);
    assert.ok(calls[1].at-calls[0].at>=760);
  });
  await check('reconnect',async()=>{
    await poll(async()=> (await text(button)) === 'Tekrar dene',missTimeout);
    await ev(`qa.online = qa.success = true; dispatchEvent(new Event('online'))`);
    await hit('Downtempo');
    assert.ok(await count()>0);
  });
  await check('budget',async()=>{
    await poll(async()=> (await text(message)) === 'Tür bulunamadı',legacy ? 5500 : missTimeout);
    const elapsed = await ev('performance.now()-qa.trackStart');
    assert.ok(elapsed >= (legacy ? 4700 : 8000) && elapsed <= (legacy ? 5500 : missTimeout),`deadline ${elapsed}`);
    const aborts = await ev('qa.aborts');
    assert.ok(aborts.length>=3);
    assert.equal((await diag())['Apple Music']?.fail,2);
    if (!legacy) {
      const calls = await ev('qa.trackCalls');
      assert.equal(calls[0].source,'itunes');
      assert.ok(calls[1].at-calls[0].at >= 1400 && calls[1].at-calls[0].at <= 1650);
      assert.deepEqual([...new Set(aborts)].sort(), ['discogs','itunes','musicbrainz']);
    }
    const current = await count();
    await sleep(350);
    assert.equal(await count(),current,'No network work after the deadline');
  });
  const mapButton = '.wtg-info-links a[href*="/genre/"]';
  for (const mode of ['cardoffline','cardstale','mapstale','mapretry','mapfailure']) {
    await check(mode,async()=>{
      await hit('House');
      await mouse(tag);
      await poll(async()=> (await text('.wtg-info-description')) === 'Kayıtlı kart açıklaması.',950);
      assert.match(await text('.wtg-info-oneliner'),/\S/);
      if (mode === 'cardoffline') {
        assert.equal(await ev('qa.cardCalls + qa.mapCalls'),0);
      } else {
        await poll(async()=> (await diag()).Wikipedia?.fail >= 2,4400);
        assert.equal(await text('.wtg-info-description'),'Kayıtlı kart açıklaması.');
      }
      if (mode.startsWith('map')) {
        assert.equal(await ev('qa.mapCalls'),2);
        const pathname = await ev(`document.querySelector(${q(mapButton)})?.pathname ?? null`);
        assert.equal(pathname, {mapstale:'/genre/saved-house',mapretry:'/genre/house-fixture',mapfailure:null}[mode]);
        assert.equal(await ev(`!!document.querySelector('.genre-error')`),false);
      }
    });
  }
  await writeFile(join(dest,'genre-resilience.json'),JSON.stringify({report,failures},null,2));
  assert.deepEqual(failures,[]);
}
