import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const matador = JSON.parse(await readFile(new URL('./cases/matador.json', import.meta.url), 'utf8'));

export function installMatador(mode, {input, search, album}) {
  localStorage.clear();
  localStorage.setItem('whatsthatgenre:settings', JSON.stringify({v:1,lang:'tr'}));
  const host = document.querySelector('.main-nowPlayingWidget-trackInfo');
  host.replaceChildren(Object.assign(document.createElement('b'),{textContent:input.title}), Object.assign(document.createElement('div'),{textContent:input.artist}));
  Object.assign(Spicetify.Player.data.item, {name:input.title,album:{name:input.album},duration:{milliseconds:input.durationMs},artists:[{name:input.artist}]});
  qa.deezer = [];
  qa.start = performance.now();
  if (mode === 'pointer-matador-cors') delete Spicetify.CosmosAsync;
  else Spicetify.CosmosAsync = {async get(address) {
    const u = new URL(address);
    qa.deezer.push(`cosmos:${u.pathname}`);
    if (u.hostname !== 'api.deezer.com') throw new Error('Unexpected Cosmos host');
    if (u.pathname === '/search' && u.searchParams.get('q') === 'Matador ARY') return search;
    if (u.pathname === `/album/${album.id}`) return album;
    return {data:[]};
  }};
  window.fetch = async (address) => {
    const u = new URL(address);
    if (u.hostname === 'api.deezer.com') {
      qa.deezer.push(`fetch:${u.pathname}`);
      throw new TypeError('Failed to fetch (fixture: CORS)');
    }
    return Response.json({results:[],recordings:[],artists:[],genres:[]});
  };
}

export async function testMatador({send,evaluate,poll,base,dest}, edition) {
  const cors = edition === 'cors';
  await send('Page.navigate',{url:`${base}/?mode=pointer-matador${cors ? '-cors' : ''}`});
  const result = await poll(() => evaluate(`(() => {
    const row = document.querySelector('.main-trackInfo-genres');
    const text = (s) => row?.querySelector(s)?.textContent ?? '';
    if (text('.genre-loading') || !row || !qa.deezer) return null;
    const genre = text('.genre-tag'), miss = text('.genre-unavailable');
    const alert = [...document.querySelectorAll('[role=alert], .genre-error, .wtg-genre-error')].map(e => e.textContent);
    const unexpectedText = row?.innerText.replace(genre,'').replace(miss,'').replace(text('.genre-source-badge'),'').replace(text('.genre-retry'),'').trim();
    if (!(genre || miss || alert.length)) return null;
    return {genre, miss, badge:text('.genre-source-badge'), retry:text('.genre-retry'), alert, unexpectedText, errors:qa.errors, calls:qa.deezer, ms:Math.round(performance.now()-qa.start)};
  })()`),9500);
  await writeFile(join(dest,`matador-${edition}.json`),JSON.stringify(result,null,2)+'\n');
  const {data} = await send('Page.captureScreenshot',{format:'png'});
  await writeFile(join(dest,`matador-${edition}.png`),Buffer.from(data,'base64'));
  console.log(JSON.stringify(result));
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.alert,[]);
  assert.equal(result.unexpectedText,'');
  if (cors || edition === 'baseline') {
    assert.equal(result.miss,'Tür bulunamadı');
    assert.equal(result.genre,'');
    assert.equal(result.badge,'');
    assert.equal(result.retry,'Tekrar dene');
    if (cors) assert.ok(result.calls.includes('fetch:/search'));
    else assert.deepEqual(result.calls,[]);
  } else {
    assert.equal(result.genre,matador.expected.genre);
    assert.equal(result.badge,matador.expected.badge.toUpperCase());
    assert.equal(result.miss,'');
    assert.deepEqual(result.calls,['cosmos:/search','cosmos:/search',`cosmos:/album/${matador.album.id}`]);
  }
}
