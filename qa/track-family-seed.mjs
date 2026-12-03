import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const modjo = JSON.parse(await readFile(new URL('./cases/modjo.json', import.meta.url), 'utf8'));

export function installSeed(mode, modjo, thankYou) {
  localStorage.clear();
  const thank = mode.endsWith('thank');
  const mbOnly = mode.endsWith('mb');
  const broad = mode.endsWith('broad');
  const albumOnly = mode.endsWith('album');
  const config = thank ? thankYou : modjo;
  const {input} = config;
  const id = n => String(n).padStart(22,'0');
  const uri = (kind,n) => `spotify:${kind}:${id(n)}`;
  const mbid = n => `12345678-1234-1234-1234-${String(n).padStart(12,'0')}`;
  const names = thank ? ['Dimitri Vegas & Like Mike','Tiësto','Dido','W&W','Example Label Artist'] : modjo.artists;
  const titles = thank ? ['Mammoth','The Business','White Flag','Bigfoot','Label Recording'] : modjo.tracks;
  const image = n => ({url:`https://i.scdn.co/image/fixture-${n}`});
  const item = Spicetify.Player.data.item;
  const artist = n => ({__typename:'Artist',uri:uri('artist',n), profile:{name:names[n-1]}, visuals:{avatarImage:{sources:[image(n)]}}});
  const seeds = thank ? [1,2,3,4] : [1];
  Object.assign(item,{name:input.title,uri:uri('track',101),album:{name:input.album,uri:uri('album',91)}, duration:{milliseconds:input.durationMs}, artists:seeds.map(n=>({name:names[n-1],uri:uri('artist',n)})), metadata:{image_url:image(1).url}});
  document.querySelector('.main-nowPlayingWidget-trackInfo').replaceChildren(Object.assign(document.createElement('b'),{textContent:input.title}),Object.assign(document.createElement('div'),{textContent:input.artist}));
  const album = n => ({uri:uri('album',n+10),name:`Release: ${names[n-1]}`,coverArt:{sources:[image(n)]}});
  const track = n => ({uri:uri('track',n),name:titles[n-1],artists:{items:[artist(n)]},albumOfTrack:album(n),duration:{totalMilliseconds:225000}});
  const search = (kind, items) => ({data:{searchV2:{[kind]:{items}}}});
  qa.seedSearches=[];
  Spicetify.GraphQL.Request=async ({name}, {searchTerm,uri}) => {
    qa.seedSearches.push([name,searchTerm ?? uri]);
    if (name==='searchGenres') return search('genres',[]);
    if (name==='searchArtists') {
      const ns=names.flatMap((name,index)=>name===searchTerm ? [index+1] : []);
      return search('artists',ns.map(n=>({data:artist(n)})));
    }
    if (name==='searchTracks') return search('tracksV2', [1,2,3,4,5].filter(n=>searchTerm.includes(titles[n-1])).map(n=>({item:{data:track(n)}})));
    if (name==='queryArtistOverview') {
      const n=Number(uri.split(':').at(-1));
      if (n===1 && (broad || albumOnly)) return {};
      return {data:{artistUnion:{...artist(n),discography:{topTracks:{items:[{track:track(n)}]},albums:{items:[{releases:{items:[album(n)]}}]}}}}};
    }
    return {};
  };
  const label = {id:mbid(8), name:'Example Imprint',type:'Original Production'};
  const credit = n => [{'name':names[n-1],artist:{name:names[n-1]}}];
  qa.seedRequests=[];
  window.fetch=async (url, {signal}={}) => {
    const parsed=new URL(url,location.href), {hostname,path}= {hostname:parsed.hostname,path:parsed.pathname};
    if (['musicbrainz.org','api.deezer.com','api.discogs.com'].includes(hostname)) {
      const call={host:hostname,path,query:parsed.search,time:Math.round(performance.now())};
      qa.seedRequests.push(call);
      signal?.addEventListener('abort',()=>{call.signalEnded=Math.round(performance.now());},{once:true});
    }
    const params=parsed.searchParams;
    if (hostname==='itunes.apple.com' && params.get('entity')==='song') return Response.json(thank ? (params.get('term')===thankYou.lookupTerm ? thankYou.songResponse : {results:[]}) : {results:[{trackName:input.title,artistName:input.artist,collectionName:input.album,trackTimeMillis:input.durationMs,primaryGenreName:modjo.itunes}]});
    if (hostname==='api.discogs.com' && !thank && !mbOnly && !broad && params.get('release_title')===input.album) return Response.json(modjo.discogs);
    if (hostname==='musicbrainz.org' && path==='/ws/2/artist' && params.get('query')?.startsWith('tag:')) {
      const tag=params.get('query').slice(5,-1);
      const ids=tag.toLowerCase()==='french house' ? [2,3,4,5] : tag.toLowerCase()==='pop' ? [6] : [];
      return Response.json({artists:ids.map(n=>({name:names[n-1],tags:[{name:tag,count:3}]}))});
    }
    if (hostname==='musicbrainz.org' && path==='/ws/2/recording') return Response.json({recordings:[{id:mbid(1),title:input.title,score:100,length:input.durationMs,'artist-credit':credit(1),releases:[{id:mbid(2),title:input.album,status:'Official'}]}]});
    if (hostname==='musicbrainz.org' && path===`/ws/2/recording/${mbid(1)}`) return Response.json({title:input.title,genres:thank||broad?[]:[{name:'house',id:mbid(11),count:3},{name:'french house',id:mbid(10),count:1}]});
    if (hostname==='musicbrainz.org' && path===`/ws/2/release/${mbid(2)}`) return Response.json({title:input.album,'label-info':thank?[{label}]:[],media:[{tracks:[{title:input.title,recording:{id:mbid(1),title:input.title,'artist-credit':credit(1)}},...(!thank&&!broad?[{title:titles[albumOnly?1:0],recording:{id:mbid(3),title:titles[albumOnly?1:0],'artist-credit':credit(albumOnly?2:1)}}]:[])]}]});
    if (hostname==='musicbrainz.org' && path==='/ws/2/release') return Response.json({releases:[{id:mbid(4),title:'Label Example',status:'Official','label-info':[{label}],media:[{tracks:[{title:titles[4],recording:{id:mbid(5),title:titles[4],'artist-credit':credit(5)}}]}]}]});
    if (hostname==='musicbrainz.org' && path===`/ws/2/release/${mbid(4)}`) return Response.json({id:mbid(4),title:'Label Example','label-info':[{label}],media:[{tracks:[{title:titles[4],recording:{id:mbid(5),title:titles[4],'artist-credit':credit(5)}}]}]});
    return Response.json({results:[],recordings:[],genres:[]});
  };
}

export async function testFamilySeed({send,evaluate:ev,poll,mouse,base,dest}) {
  const cases = process.env.WTG_QA_SEED_CASE ? [process.env.WTG_QA_SEED_CASE] : ['modjo','thank','mb','broad','album'];
  const expectBase = process.env.WTG_QA_SEED_BASE === '1';
  // 993a38c still fetched anonymous Discogs in the panel, removed in 2.27.
  const legacyDiscogs = process.env.WTG_QA_SEED_LEGACY_DISCOGS === '1';
  const failures=[];
  if (process.env.WTG_QA_SEED_NARROW) await send('Emulation.setDeviceMetricsOverride',{width:320,height:720,deviceScaleFactor:1,mobile:false});
  for (const mode of cases) {
    await send('Page.navigate',{url:`${base}/?mode=pointer-seed-${mode}`});
    await poll(()=>ev(`location.search.endsWith('-${mode}') && document.querySelector('.genre-tag')?.textContent === '${mode==='thank'?'Dance':'Pop'}'`),8000);
    const bar=await ev(`document.querySelector('.main-trackInfo-genres').textContent`);
    const entry = expectBase ? '.wtg-family-trigger' : '.wtg-family-all';
    if (process.env.WTG_QA_SEED_SETTLE === '1') await new Promise(resolve=>setTimeout(resolve,3500));
    await ev('qa.seedClicked=Math.round(performance.now())');
    try {
      await mouse(entry);
      await poll(()=>ev(`document.querySelector('.wtg-family-panel:not([hidden])') ? true : false`),10000);
    } catch (error) {
      const trace=await ev('({clicked:qa.seedClicked,requests:qa.seedRequests,searches:qa.seedSearches,errors:qa.errors})');
      await writeFile(join(dest,`${mode}.json`),JSON.stringify({bar,...trace,failure:error.message},null,2)+'\n');
      console.log(mode,JSON.stringify(trace));
      failures.push(`${mode}: ${error.message}`);
      continue;
    }
    await ev(`Promise.all((document.querySelector('.wtg-family-panel')?.getAnimations() ?? []).map(a=>a.finished.catch(()=>{}))).then(()=>true)`);
    const result=await ev(`(() => {
      const chips=[...document.querySelectorAll('.wtg-family-chip')].map(x=>({text:x.textContent, muted:x.classList.contains('wtg-family-chip--broad')}));
      const rows=[...document.querySelectorAll('.wtg-family-track')].map(x=>({title:x.title,source:x.querySelector('.wtg-family-source')?.textContent}));
      const sources=[...document.querySelectorAll('.wtg-family-track,.wtg-family-album,.wtg-family-artist')].map(x=>x.querySelector('.wtg-family-source')?.textContent ?? null);
      const panel=document.querySelector('.wtg-family-panel');
      const scroll=panel?.querySelector('.wtg-artist-scroll');
      const shell=panel?.closest('.spicetify-popup-container')?.getBoundingClientRect();
      const box=panel?.getBoundingClientRect();
      const clip=box && shell ? Math.max(0,Math.round(box.right-shell.right)) : 0;
      const clippedSources=[...document.querySelectorAll('.wtg-family-row-detail .wtg-family-source')].filter(x=>x.clientWidth && x.scrollWidth>x.clientWidth).length;
      return {chips,rows,sources,searches:qa.seedSearches,requests:qa.seedRequests,clicked:qa.seedClicked,errors:qa.errors,clip,clippedSources,overflow:scroll ? scroll.scrollWidth-scroll.clientWidth : 0};
    })()`);
    result.bar=bar;
    await writeFile(join(dest,`${mode}.json`),JSON.stringify(result,null,2)+'\n');
    await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(dest,`${mode}.png`),Buffer.from(data,'base64'));
    console.log(mode,JSON.stringify(result));
    try {
      assert.deepEqual(result.errors,[]);
      assert.equal(result.overflow,0);
      assert.equal(result.clip,0);
      if (process.env.WTG_QA_SEED_NARROW) assert.equal(result.clippedSources,0);
      if (expectBase) {
        if(mode==='modjo') {
          assert.deepEqual(result.chips,[{text:'Pop',muted:false}]);
          assert.deepEqual(result.rows,[{title:'Shake It Off'}]);
        } else if(mode==='thank') {
          assert.match(bar,/Dance.*ITUNES/);
          assert.deepEqual(result.rows,[]);
        }
        continue;
      }
      if (mode==='broad') {
        assert.deepEqual(result.chips,[{text:'Pop · iTunes',muted:true}]);
        assert.deepEqual(result.rows,[{title:'Shake It Off',source:'Geniş · MusicBrainz'}]);
      } else if (mode==='album') {
        assert.deepEqual(result.rows[0],{title:modjo.tracks[1],source:'Albüm · MusicBrainz'});
      } else if (mode==='thank') {
        assert.match(bar,/Dance.*ITUNES/);
        assert.equal(result.chips[0]?.text,'Dance · iTunes');
        assert.equal(result.rows[0]?.title,'Mammoth');
        assert.match(result.rows[0].source,/Sanatçı · Spotify/);
        assert.ok(result.rows.some(x=>x.title==='Label Recording' && x.source==='Plak şirketi · MusicBrainz'));
      } else {
        const source = mode==='modjo' && legacyDiscogs ? 'Discogs' : 'MusicBrainz';
        assert.equal(result.chips[0]?.text,`French House · ${source}`);
        assert.deepEqual(result.chips.find(x=>x.text.startsWith('Pop')),{text:'Pop · iTunes',muted:true});
        assert.equal(result.rows[0]?.title,modjo.tracks[0]);
        assert.ok(!result.rows.slice(0,8).some(x=>x.title==='Shake It Off'));
        assert.ok(result.rows.slice(0,8).filter(x=>modjo.tracks.slice(1,5).includes(x.title)).length>=3);
        assert.ok(!result.searches.some(([kind,term])=>kind==='searchArtists' && term==='Pop'));
      }
      assert.ok(result.sources.length && result.sources.every(Boolean),'Her öneri satırında kaynak olmalı');
    } catch (e) {failures.push(`${mode}: ${e.message}`);}
  }
  assert.deepEqual(failures,[]);
}