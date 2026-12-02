import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function installGenreTiming(mode) {
  const scenario = mode.split('-').at(-1);
  localStorage.clear();
  localStorage.setItem('whatsthatgenre:settings', JSON.stringify({v:1,lang:'tr'}));
  const item = Spicetify.Player.data.item;
  Object.assign(item, {name:'Night Crossing',artists:[{name:'Harbour Lights'}]});
  delete Spicetify.CosmosAsync;
  const start = performance.now();
  const timing = qa.timing = { marks:{}, calls:[], aborts:[], errorSeen:false };
  const sample = () => {
    const row = document.querySelector('.main-trackInfo-genres');
    if (!row) return;
    const visible = (selector) => {
      const el = row.querySelector(selector);
      return el?.getBoundingClientRect().height && getComputedStyle(el).visibility === 'visible' ? el : null;
    };
    const ms = performance.now() - start;
    const loading = visible('.genre-loading');
    const tag = visible('.genre-tag');
    const error = visible('.genre-unavailable');
    timing.errorSeen ||= Boolean(error || row.querySelector('.genre-error, [role=alert]'));
    if (loading && !timing.marks.loading)
      timing.marks.loading = { ms, text:loading.textContent, animation:getComputedStyle(loading).animationName };
    if (tag && !timing.marks.tag)
      timing.marks.tag = {ms, text:tag.textContent,badge:visible('.genre-source-badge')?.textContent};
    if (error && !timing.marks.error)
      timing.marks.error = {ms,text:error.textContent,retry:visible('.genre-retry')?.textContent,border:getComputedStyle(error).borderTopWidth};
    if (timing.marks.loading && !loading && !tag && !error && !timing.marks.empty)
      timing.marks.empty = {ms};
  };
  // First frame with actual visible geometry, not a provider completion timestamp.
  const frame = () => { sample(); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  window.fetch = async (address, {signal} = {}) => {
    const u = new URL(address);
    if (/Radiohead|287dca89/.test(address)) return Response.json({results:[], genres:[]});
    const {hostname, pathname} = u;
    const ms = performance.now() - start;
    timing.calls.push({hostname,pathname,ms});
    const reply = (value, delay) => new Promise((resolve, reject) => {
      const stop = () => {
        clearTimeout(timer);
        timing.aborts.push({hostname,pathname,ms:performance.now()-start});
        reject(signal.reason);
      };
      const timer = delay === Infinity ? undefined : setTimeout(() => {
        signal?.removeEventListener('abort', stop);
        resolve(Response.json(value));
      }, delay);
      if (signal?.aborted) stop();
      else signal?.addEventListener('abort',stop,{once:true});
    });
    const apple = hostname === 'itunes.apple.com';
    const deezer = hostname === 'api.deezer.com';
    const song = apple && u.searchParams.get('entity') === 'song';
    const hit = {data:[{title:item.name,artist:{name:item.artists[0].name},album:{id:42}}]};
    if (scenario === 'fast' && song) return reply({results:[{trackName:item.name,artistName:item.artists[0].name,primaryGenreName:'Downtempo'}]}, 650);
    if (scenario === 'ladder' && song) return reply({results:[]}, 775);
    if (scenario === 'ladder' && deezer && pathname === '/search') return reply(u.searchParams.get('q') === 'Night Crossing Harbour Lights' ? hit : {data:[]}, 225);
    if (scenario === 'ladder' && deezer && pathname === '/album/42') return reply({id:42,genres:{data:[{name:'Jazz'}]}}, 585);
    if (scenario === 'nothing') return reply(null, Infinity);
    return Response.json({results:[],recordings:[],artists:[],data:[]});
  };
}

export async function testGenreTiming({send,evaluate:ev,poll,base,dest}) {
  const failures = [], report = {};
  const repeats = Number(process.env.WTG_TIMING_REPEATS ?? 1);
  const totalMs = Number(process.env.WTG_TIMING_TOTAL_MS ?? 8000);
  for (const scenario of ['fast','ladder','nothing','immediate']) {
    if (process.env.WTG_TIMING_CASE && process.env.WTG_TIMING_CASE !== scenario) continue;
    report[scenario] = [];
    for (let i=0; i<repeats; i++) {
      try {
        await send('Page.navigate',{url:`${base}/?mode=pointer-timing-${scenario}`});
        await poll(()=>ev(`location.search.endsWith('-${scenario}') && !!window.qa?.timing`));
        const time = () => ev('qa.timing');
        const data = await poll(async()=>{
          const t = await time();
          return t.marks.tag || t.marks.error ? t : null;
        }, 9300);
        report[scenario].push(data);
        assert.deepEqual(await ev('qa.errors'),[]);
        const {loading,tag,error} = data.marks;
        if (scenario === 'nothing' || scenario === 'immediate') {
          assert.ok(error?.ms >= totalMs && error.ms < totalMs + 500, `error rendered at ${error?.ms} ms`);
          assert.equal(error.text,'Tür bulunamadı');
          assert.equal(error.retry,'Tekrar dene');
          assert.equal(error.border,'0px');
          assert.equal(tag,undefined);
          if (scenario === 'nothing') {
            assert.ok(data.aborts.length >= 4);
            assert.ok(data.aborts.at(-1).ms < 6200, 'network outlived ladder deadline');
          }
        } else {
          assert.equal(tag?.text, scenario === 'fast' ? 'Downtempo' : 'Jazz');
          assert.equal(data.errorSeen,false);
          assert.equal(tag.badge, scenario === 'fast' ? 'ITUNES' : 'ALBÜM · DEEZER');
          assert.ok(scenario === 'fast' ? tag.ms <= 2500 : tag.ms >= 2500 && tag.ms <= 6000, `label rendered at ${tag.ms} ms`);
        }
        assert.equal(data.marks.empty,undefined,'blank frame between lookup and result');
        assert.match(loading?.text ?? '', /aranıyor/);
        assert.ok(loading.ms < 500, `loading rendered at ${loading.ms} ms`);
        assert.notEqual(loading.animation,'none','loading pulse absent');
        console.log(`PASS ${scenario}`, JSON.stringify(data.marks));
      } catch (error) {
        failures.push({scenario,message:error.message});
        console.error(`FAIL ${scenario}: ${error.message}`);
      }
    }
  }
  await writeFile(join(dest,'genre-timing.json'),JSON.stringify({report,failures},null,2));
  assert.deepEqual(failures,[]);
}
