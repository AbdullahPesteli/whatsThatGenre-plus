import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

const scratch = resolve('.scratch');
mkdirSync(scratch, {recursive:true});
const work = mkdtempSync(join(scratch, 'artist-churn-mutants-'));
const cases = [
  ['control', [], null],
  ['card-identity', [[
    'if (!isOpen()) return;\n    if (from && from !== opener)',
    'if (!isOpen() || !originalCard.isConnected) return;\n    if (from && from !== opener)',
  ], [
    'let hostCard: HTMLElement | undefined;',
    'let hostCard: HTMLElement | undefined;\n  const originalCard = popupCard()!;',
  ]], 'Popup yeniden çiziminden sonra gerçek tıklama başlığı değiştirmeli', true],
  ['body-observer', [[
    'const debug = artistPanelDebug();',
    `const debug = artistPanelDebug();
  const originalCard = popupCard()!;
  const globalObserver = new MutationObserver(() => {
    if (!originalCard.isConnected) dismiss("popup-detached");
  });
  globalObserver.observe(document.body, {childList:true,subtree:true});`,
  ]], ['Yeniden çizimden sonra, tıklama öncesi seçilen sanatçı görünür', 'Popup yeniden çiziminden sonra gerçek tıklama başlığı değiştirmeli'], true],
  ['row-listener', [[
    `  panel.addEventListener("click", (event) => {
    const row = (event.target as Element | null)?.closest?.<HTMLElement>(
      "button.wtg-info-related-artist[data-artist-id]",
    );
    if (!row || !content.contains(row)) return;
    if (debug) debug.click++;
    const id = row.dataset.artistId;
    const artist =
      selected?.spotifyId === id ? selected : similarArtists.get(id ?? "");
    if (artist) return select(artist);
  });
`, '',
  ], [
    '  rows: PanelArtist[],\n  lang: Lang,\n  current: () => boolean,',
    '  rows: PanelArtist[],\n  lang: Lang,\n  current: () => boolean,\n  onSelect: (artist: PanelArtist) => void,',
  ], [
    '    button.dataset.artistId = row.spotifyId;',
    '    button.dataset.artistId = row.spotifyId;\n    button.addEventListener("click", () => onSelect(row));',
  ], [
    'renderRelatedArtists(panel, result.related, lang, active)',
    'renderRelatedArtists(panel, result.related, lang, active, select)',
  ]], 'Klonlanan benzer satırda delegasyon çalışmalı'],
  ['silent-dismiss', [[
    '    if (!result) {\n      const failure',
    '    if (!result) dismiss("close");\n    if (!result) {\n      const failure',
  ]], 'Veri hatası panelde görünür ve yeniden denenebilir olmalı'],
];
for (const [name, edits, error, onlyChurn] of cases) {
  const cwd = join(work,name);
  mkdirSync(cwd);
  for (const path of ['src','package.json','tsconfig.json']) cpSync(path, join(cwd,path), {recursive:true});
  symlinkSync(resolve('node_modules'),join(cwd,'node_modules'),'dir');
  if (edits.length) {
    const file = join(cwd,'src/app.tsx');
    cpSync(file,`${file}.orig`);
    let source = readFileSync(file,'utf8');
    for (const [before,after] of edits) {
      assert.equal(source.split(before).length,2,`Tek mutant noktası: ${name}`);
      source = source.replace(before,after);
    }
    writeFileSync(file,source);
  }
  const build = spawnSync('npm',['run','build-local'],{cwd,encoding:'utf8',timeout:30000,env:{...process.env,TMPDIR:scratch}});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const dist = join(cwd,'dist/whatsThatGenre-plus.js');
  if (!error) assert.ok(readFileSync(dist).equals(readFileSync('dist/whatsThatGenre-plus.js')),'Kontrol dist bayt bayt aynı');
  const env = {...process.env,WTG_QA_PANEL_CHURN:'1',WTG_QA_CHURN_NO_IMAGES:'1',WTG_QA_DIST:dist};
  if (onlyChurn) env.WTG_QA_CHURN_ONLY = '1';
  else delete env.WTG_QA_CHURN_ONLY;
  const run = spawnSync(process.execPath,['qa/discovery-headless.mjs',join(cwd,'out')],{encoding:'utf8',timeout:45000,env});
  const log = run.stdout + run.stderr;
  writeFileSync(join(cwd,'result.log'),log);
  assert.equal(run.status,error ? 1 : 0,log);
  const expected = [error].flat();
  const matched = expected.find(message => log.includes(`AssertionError [ERR_ASSERTION]: ${message}`));
  if (error) assert.ok(matched,log);
  console.log(`${name}: exit ${run.status} · ${matched ?? 'bayt bayt aynı; kabul yeşil'}`);
}
