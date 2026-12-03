import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve('.');
await mkdir('.scratch', {recursive:true});
const work = await mkdtemp(resolve('.scratch/deezer-mutants-'));
const cachedBundle = await readFile('dist/whatsThatGenre-plus.js');
const mutants = [
  ['no-deezer','candidate','utils.ts','lookupDeezerTrack(t, d, p, v, albumIds)','Promise.resolve(undefined)', 'genre'],
  ['ignore-album-genres','candidate','utils.ts','return album?.id === id ? deezerGenres(album.genres) : [];','return [];','genre'],
  ['cors-error-box','cors','app.tsx','      message.className = "genre-unavailable";','      if (typeof Spicetify.CosmosAsync?.get !== "function") {\n        const alert = document.createElement("div");\n        alert.setAttribute("role", "alert");\n        alert.textContent = "Deezer CORS error";\n        document.body.appendChild(alert);\n      }\n      message.className = "genre-unavailable";','alert'],
  ['wrong-badge','candidate','settings/store.ts','case "deezer-album":\n      return `${lang === "tr" ? "Albüm" : "Album"} · Deezer`;','case "deezer-album":\n      return "iTunes";','badge'],
];
for (const [label, mode, file, before, after, field] of [['control','candidate'],['control-cors','cors'],...mutants]) {
  const folder = join(work,label);
  await mkdir(folder);
  await cp('src',join(folder,'src'),{recursive:true});
  await cp('package.json',join(folder,'package.json'));
  await cp('tsconfig.json',join(folder,'tsconfig.json'));
  await symlink(join(root,'node_modules'),join(folder,'node_modules'),'dir');
  if (file) {
    const path = join(folder,'src',file);
    const src = await readFile(path,'utf8');
    assert.equal(src.split(before).length,2,`Unique mutation anchor: ${label}`);
    await writeFile(`${path}.original`,src);
    await writeFile(path,src.replace(before,after));
  }
  const build = spawnSync(join(root,'node_modules/.bin/spicetify-creator'),['--out=dist','--minify'],{cwd:folder,encoding:'utf8',timeout:30000});
  assert.equal(build.status,0,build.stderr);
  const bundle = join(folder,'dist/whatsThatGenre-plus.js');
  assert.equal((await readFile(bundle)).equals(cachedBundle),!file);
  const result = spawnSync(process.execPath,['qa/discovery-headless.mjs',folder],{env:{...process.env,WTG_QA_MATADOR:mode,WTG_QA_DIST:bundle},encoding:'utf8',timeout:20000});
  const log = result.stdout + result.stderr;
  await writeFile(join(folder,'result.log'),log);
  assert.equal(result.status,file ? 1 : 0,log);
  const observed = JSON.parse(await readFile(join(folder,`matador-${mode}.json`),'utf8'));
  assert.deepEqual(observed.errors,[]);
  if (field === 'genre') assert.equal(observed.miss,'Tür bulunamadı');
  if (field === 'alert') assert.deepEqual(observed.alert,['Deezer CORS error']);
  if (field === 'badge') assert.deepEqual([observed.genre,observed.badge],['Pop','ITUNES']);
  if (file) assert.match(log,/ERR_ASSERTION/);
  console.log(`${label}: ${file ? 'KIRMIZI' : 'YEŞİL'}`);
  await rm(join(folder,'src'),{recursive:true});
  await rm(join(folder,'dist'),{recursive:true});
}
console.log(work);
