import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve('.scratch');
mkdirSync(root,{recursive:true});
const work = mkdtempSync(join(root,'track-family-mutants-'));
const app = 'src/app.tsx';
const source = 'src/sources/track-family.ts';
const cases = [
  ['control','full'],
  ['control-narrow','narrow'],
  ['control-seed','seed'],
  ['control-seedfilters','seedfilters'],
  ['no-artist-limit','narrow',source,'trackArtists.has(spotifyId) || seen.has(track.uri)','tracks.length >= 8 || seen.has(track.uri)',/F1-a: two artists, two track rows/],
  ['exclude-seed','seed',source,'const trackCandidates = ranked.slice(0, 8);','const trackCandidates = artists.slice(0, 8);',/F1-b: seed artist contributes exactly one/],
  ['repeat-fill','narrow',source,'  return { genres, artists, tracks, albums };','  const firstPass = tracks.slice();\n  while (firstPass.length && tracks.length < 8) tracks.push(firstPass[tracks.length % firstPass.length]);\n  return { genres, artists, tracks, albums };',/F1-a: two artists, two track rows/],
  ['include-seed-artist','seedfilters',source,'  return { genres, artists, tracks, albums };','  return { genres, artists: ranked, tracks, albums };',/F1-c: seed artist excluded from similar artists/],
  ['include-seed-album','seedfilters',source,'const albumCandidates = artists.slice(0, 8);','const albumCandidates = ranked.slice(0, 8);',/F1-c: seed albums excluded/],
  ['single','full',app,'        names,','        names.slice(0, 1),',/Condition timed out/],
  ['duplicates','full',source,'if (key && !labels.has(key)) labels.set(key, name);','if (key) labels.set(`${labels.size}:${key}`, name);',/deep-equal/],
  ['local-list','full',app,'await Spicetify.Player.playUri(context);','await Spicetify.Player.playUri(radio ? family.tracks[0].uri : context);',/Expected values to be strictly equal[\s\S]*spotify:radio:track:/],
  ['empty-panel','empty',app,'      if (!cached) {','      if (!cached) {\n        showFamily({genres: [], artists: [], tracks: [], albums: []}, item, title, lang, button);',/boş panel açılmamalı/],
];
for (const [name,scenario,file,before,after,expected] of cases) {
  const cwd = join(work,name);
  mkdirSync(cwd);
  for (const path of ['src','package.json','tsconfig.json']) cpSync(path,join(cwd,path),{recursive:true});
  symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
  if (file) {
    const path = join(cwd,file), text = readFileSync(path,'utf8');
    assert.equal(text.split(before).length,2,name);
    cpSync(path,join(cwd,'source.orig'));
    writeFileSync(path,text.replace(before,after));
  }
  const build=spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000,env:{...process.env,TMPDIR:root}});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const dist = join(cwd,'dist/whatsThatGenre-plus.js');
  if (!file) assert.ok(readFileSync(dist).equals(readFileSync('dist/whatsThatGenre-plus.js')),'Kontrol derlemesi adayla bayt-eş');
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{encoding:'utf8',timeout:30000,env:{...process.env,WTG_QA_POINTER:'1',WTG_QA_FAMILY:'1',WTG_FAMILY_CASE:scenario,WTG_QA_DIST:dist}});
  const log = run.stdout + run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,expected?1:0,log);
  if(expected) assert.match(log,expected);
  console.log(`${name}: exit ${run.status}`);
}
