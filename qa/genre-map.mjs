import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const sample = ['House','Techno','Jazz','Arabesk','Downtempo','Breakbeat','Phonk','Shoegaze','Amapiano','Türk Sanat Müziği'];

export function coverageOf(rows) {
  const fields = Object.keys(rows[0]?.fields ?? {});
  return Object.fromEntries(fields.map(key => {
    const values = rows.map(row => row.fields[key]).filter(value => value !== null && value !== undefined && value !== '');
    return [key,{count:values.length,total:rows.length,example:values[0] ?? null}];
  }));
}

export async function measureGenreMap({send,evaluate:ev,poll,load,tag,dest,mouse}) {
  const seed = JSON.parse(await readFile(new URL('../src/data/genres.json',import.meta.url),'utf8'));
  const names = [...new Set([...sample,...seed.map(x=>x.genre)])].slice(0,process.env.WTG_QA_GENRE_MAP==='sample' ? 10 : 125);
  const rows = [];
  const callCount = () => ev(`qa.calls.filter(c=>c.name==='searchGenres').length`);
  const link = '.wtg-info-links a[href^="https://open.spotify.com/genre/"]';
  const readPath = () => ev(`document.querySelector(${JSON.stringify(link)})?.pathname ?? null`);
  for (const [index,name] of names.entries()) {
    // Deliberately exercise both miss shapes, including an exact result in second place.
    const kind = ['exact','later','empty'][index%3];
    const mode = `pointer-map-${kind}`;
    const expected = kind==='exact' ? '/genre/fixture-exact' : null;
    const open = async () => {
      await mouse(tag);
      await poll(()=>ev(`!!document.querySelector('.wtg-info-card') && !document.querySelector('.wtg-info-card [aria-busy]')`));
    };
    await load(mode,name).catch(err => { throw new Error(`Tür kartı: ${index+1} / ${name}`,{cause:err}); });
    // Clear only the genre map in the isolated profile; the next navigation must persist it.
    await ev(`localStorage.removeItem('wtg:genre-map:v1')`);
    const start = performance.now();
    await open();
    const firstMs = Math.round((performance.now()-start)*10)/10;
    const path = await readPath();
    assert.equal(path,expected,`Tür sayfası DOM: ${kind} / ${name}`);
    const firstCalls = await callCount();
    assert.equal(firstCalls,1,`Soğuk lookup: ${name}`);
    assert.ok(await ev(`localStorage.getItem('wtg:genre-map:v1')`),'Persisted map');
    const fields = await ev(`(() => {
      const val = (s, prop='textContent') => document.querySelector(s)?.[prop]?.trim() || null;
      const href = s => document.querySelector(s)?.getAttribute('href') ?? null;
      const links = '.wtg-info-links a';
      const community = 'section .wtg-info-playlist';
      const curator = '.wtg-info-main > div .wtg-info-playlist';
      return {genre:val('.spicetify-popup-title'),oneLiner:val('.wtg-info-oneliner'),description:val('.wtg-info-description'),lead:val('.wtg-info-lead'),source:val('.wtg-info-attribution'),sourceUrl:href('.wtg-info-attribution a'),artist:val('.wtg-info-artist','ariaLabel'),artistUri:document.querySelector('.wtg-info-artist')?.dataset.artistUri ?? null,artistPhoto:val('.wtg-info-artist img','src'),communityName:val(community+' .wtg-info-playlist-name'),communityUri:href(community),communityCover:val(community+' img','src'),communityOwner:val(community+' .wtg-info-playlist-meta')?.split(' · ')[0] ?? null,followers:[...document.querySelectorAll(community+' .wtg-info-playlist-meta')].map(x=>x.textContent.split(' · ').at(-1)).find(x=>/takipçi/i.test(x)) ?? null,curator:val(curator+' .wtg-info-playlist-name'),curatorUri:href(curator),relatedGenre:val('.wtg-info-related button'),genrePage:${JSON.stringify(path?.slice(7) ?? null)},wiki:href(links+'[href*="wikipedia.org"]'),discogs:href(links+'[href*="discogs.com"]'),spotifySearch:href(links+'[href*="open.spotify.com/search/"]:not([href$="/playlists"])'),official:href(links+'[href*="open.spotify.com/playlist/"]'),playlistSearch:href(links+'[href$="/playlists"]'),tastingUri:null,panelArtist:null,panelPhoto:null,listeners:null,bio:null,track:null,trackRank:null,trackDuration:null,trackCover:null,trackUri:null,relatedArtist:null,relatedArtistPhoto:null,relatedArtistUri:null,profileUri:null,radioUri:null};
    })()`);
    if (fields.artist) {
      const artist = '.wtg-info-artist';
      if (await ev(`!!document.querySelector('.wtg-info-artist-tile .wtg-tasting')`)) {
        await ev(`document.querySelector('.wtg-info-artist-tile .wtg-tasting').click()`);
        fields.tastingUri = await ev(`qa.playback.at(-1)?.[0] ?? null`);
      }
      await ev(`document.querySelector(${JSON.stringify(artist)}).click()`);
      await poll(()=>ev(`qa.overviewResolved > 0 && document.querySelector('.wtg-info-artist-panel:not([hidden])')?.getAttribute('aria-label')`));
      Object.assign(fields,await ev(`(() => {
        const val=(s,p='textContent')=>document.querySelector(s)?.[p]?.trim() || null;
        const related='.wtg-info-related-artist';
        return {panelArtist:val('.wtg-artist-name'),panelPhoto:val('.wtg-artist-header img','src'),listeners:val('.wtg-artist-listeners'),bio:val('.wtg-artist-bio'),track:val('.wtg-artist-track','title'),trackRank:val('.wtg-artist-rank'),trackDuration:val('.wtg-artist-duration'),trackCover:val('.wtg-artist-track img','src'),relatedArtist:val(related+' .wtg-info-related-name'),relatedArtistPhoto:val(related+' img','src'),relatedArtistUri:document.querySelector(related)?.dataset.artistUri ?? null,profileUri:document.querySelector('.wtg-info-related-profile')?.getAttribute('href') ?? null};
      })()`));
      if (fields.track) {
        await ev(`document.querySelector('.wtg-artist-track').click()`);
        fields.trackUri = await ev(`qa.fullPlayback.at(-1)?.[1] ?? null`);
      }
      if (await ev(`!!document.querySelector('.wtg-artist-radio')`)) {
        await ev(`document.querySelector('.wtg-artist-radio').click()`);
        fields.radioUri = await ev(`qa.routes.at(-1) ?? null`);
      }
    }
    await load(mode,name);
    const warm = performance.now();
    await open();
    const secondMs = Math.round((performance.now()-warm)*10)/10;
    const secondCalls = await callCount();
    assert.equal(secondCalls,0,`Sıcak lookup: ${name}`);
    assert.equal(await readPath(),expected,`Sıcak rota: ${name}`);
    assert.deepEqual(await ev('qa.errors'),[]);
    rows.push({name,scenario:kind,path,firstMs,secondMs,firstCalls,secondCalls,fields});
  }
  const coverage = coverageOf(rows);
  const report = {source:'synthetic-Spicetify-fixture',live:false,liveCoverage:null,clock:'card-open-to-ready-ms',total:rows.length,matched:rows.filter(r=>r.path).length,firstCalls:rows.reduce((n,r)=>n+r.firstCalls,0),secondCalls:rows.reduce((n,r)=>n+r.secondCalls,0),coverage,rows};
  await writeFile(join(dest,'genre-map.json'),JSON.stringify(report,null,2)+'\n');
  await ev(`(${function table(rows) {
    document.body.replaceChildren();
    const h=document.createElement('h1'); h.textContent='Spotify tür eşlemesi · başsız fikstür';
    const p=document.createElement('p'); p.textContent='Sentetik Spotify yanıtları; canlı katalog eşlemesi değildir.';
    const table=document.createElement('table'); table.style.cssText='border-spacing:20px 10px;text-align:left';
    for(const data of [['Tür','İlk sonuç / rota','İlk (ms)','Tekrar (ms)','Çağrı'],...rows.map(r=>[r.name,r.path ?? 'Düğme yok',r.firstMs,r.secondMs,`${r.firstCalls} → ${r.secondCalls}`])]) {
      const tr=table.insertRow(); for (const value of data) tr.insertCell().textContent=value;
    }
    const main=document.createElement('main'); main.style.cssText='padding:32px'; main.append(h,p,table); document.body.append(main);
  }.toString()})(${JSON.stringify(rows.slice(0,10))})`);
  const {data} = await send('Page.captureScreenshot',{format:'png'});
  await writeFile(join(dest,'04-tur-tablosu.png'),Buffer.from(data,'base64'));
  console.log(`Fikstür: ${report.matched}/${report.total}, searchGenres ${report.firstCalls} → ${report.secondCalls}`);
}
