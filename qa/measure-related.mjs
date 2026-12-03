import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const data = JSON.parse(await readFile(process.argv[2], 'utf8')).parcalar;
const {outputFiles:[bundle]} = await build({stdin:{contents:`export { deezerRelatedNames } from './src/utils.ts';`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {deezerRelatedNames} = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`);
const results = new Map();
for (const track of data) {
  const name = track.sanatci;
  if (results.has(name)) continue;
  const requests = [];
  try {
    const names = await deezerRelatedNames(name, {signal:AbortSignal.timeout(5000),fetch:async (url, init) => {
      const response = await fetch(url, init); requests.push(response.status); return response;
    }});
    results.set(name,{names,requests});
  } catch(error) { results.set(name,{names:[],requests,error:String(error)}); }
  await new Promise(r=>setTimeout(r,130));
}
const rows = data.map(({id,sanatci}) => ({id, artist:sanatci,...results.get(sanatci)}));
const summary = {tracks:rows.length,artists:results.size,tracksWithCandidates:rows.filter(r=>r.names.length).length,tracksWithSix:rows.filter(r=>r.names.length>=6).length, note:'Public Deezer candidates only; not playable Spotify rows or an authenticated Cosmos test.'};
console.log(JSON.stringify(summary));
await writeFile(resolve('qa/fix/deezer-candidate-coverage.json'),JSON.stringify({summary,rows},null,2)+'\n');
