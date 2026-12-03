import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const thankYou = JSON.parse(await readFile(new URL('./cases/thank-you.json', import.meta.url), 'utf8'));

export function installThankYou({input, lookupTerm, songResponse}) {
  localStorage.clear();
  const item = Spicetify.Player.data.item;
  const host = document.querySelector('.main-nowPlayingWidget-trackInfo');
  host.replaceChildren(Object.assign(document.createElement('b'), {textContent:input.title}), Object.assign(document.createElement('div'), {textContent:input.artist}));
  Object.assign(item, {name:input.title, album:{name:input.album}, duration:{milliseconds:input.durationMs}, artists:['Dimitri Vegas & Like Mike', 'Tiësto', 'Dido', 'W&W'].map(name=>({name}))});
  qa.trackCalls=[];
  qa.trackStart=performance.now();
  window.fetch=async (url) => {
    const parsed=new URL(url,location.href);
    const entity=parsed.searchParams.get('entity');
    const term=parsed.searchParams.get('term');
    if (!/Radiohead|287dca89/.test(url)) qa.trackCalls.push({provider:parsed.hostname,entity,term,ms:Math.round(performance.now()-qa.trackStart)});
    return Response.json(parsed.hostname==='itunes.apple.com' && entity==='song' && term===lookupTerm ? songResponse : {results:[],recordings:[],genres:[]});
  };
}

export async function testThankYou({send,evaluate:ev,poll,base,dest}) {
  await send('Page.navigate',{url:`${base}/?mode=pointer-thank-you`});
  const row='.main-trackInfo-genres';
  const result=await poll(()=>ev(`(() => {
    const row=document.querySelector(${JSON.stringify(row)});
    const text=(selector)=>row?.querySelector(selector)?.textContent ?? '';
    const genre=text('.genre-tag'), miss=text('.genre-unavailable');
    if (!(genre || miss)) return null;
    return {genre, miss, badge:text('.genre-source-badge'), errors:qa.errors, calls:qa.trackCalls, ms:Math.round(performance.now()-qa.trackStart)};
  })()`),8500);
  await writeFile(join(dest,'thank-you.json'),JSON.stringify(result,null,2)+'\n');
  const {data}=await send('Page.captureScreenshot',{format:'png'});
  await writeFile(join(dest,'thank-you.png'),Buffer.from(data,'base64'));
  console.log(JSON.stringify(result));
  assert.deepEqual(result.errors,[]);
  assert.equal(result.genre || result.miss,thankYou.expected.genre);
  assert.equal(result.badge,thankYou.expected.badge.toUpperCase());
}
