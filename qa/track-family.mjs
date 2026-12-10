import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function installFamily(mode) {
  const scenario = mode.split('-').at(-1);
  const id = n => String(n).padStart(22, '0');
  const cover = n => ({url:`https://i.scdn.co/image/fixture-${n}`});
  const uri = `spotify:track:${id(1)}`;
  const player = Spicetify.Player;
  const item = {uri, name:'After Hours', artists:[{name:'Weekend Frequency', uri:`spotify:artist:${id(9)}`, genres:['House','Garage Rock','Synth-Pop']}], metadata:{image_url:cover(9).url}};
  if (scenario === 'none') item.artists[0] = {name:'Weekend Frequency'};
  if (scenario === 'unknown') delete item.artists[0].genres;
  if (scenario === 'invalid') item.uri = 'spotify:episode:invalid';
  if (scenario === 'entry') localStorage.removeItem('wtg:family-label');
  if (scenario === 'english') document.documentElement.lang = 'en';
  player.data.item = item;
  localStorage.removeItem('whatsthatgenre:manual');
  localStorage.removeItem('wtg:genre-cache:v1');
  if (!['none','unknown'].includes(scenario)) localStorage.setItem('wtg:genre-cache:v1',JSON.stringify({'hermesGenre:weekend frequency|after hours':{genres:['House','Leftfield','Future Bass','HOUSE'],source:'Discogs',confidence:1,cachedAt:Date.now()}}));
  if (mode.startsWith('pointer-family-chips-')) {
    item.name = 'All I Need (feat. Beth Hirsch)';
    item.artists[0].name = 'Air';
    const source = {none:'',album:'deezer-album',track:'Deezer',artist:'deezer-artist',six:'deezer-album',slow:'deezer-album',alternative:'deezer-album',long:'deezer-album',mixed:'deezer-album',itunes:'Apple Music',showcase:'Apple Music',wide:'deezer-album',brainz:'MusicBrainz',spotify:'album',list:'spotify-playlist'}[scenario];
    // "wide" is the showcase vocabulary (real artist names) with six genres, so
    // the S3 genre column has a list to show. "slow" is "six" with a stalled
    // catalog: the flyout's loading body is measured while it waits.
    const genres = scenario === 'alternative' ? ['Alternative'] : scenario === 'wide'
      ? ['Dance','House','Leftfield','Disco','Techno','Garage']
      : scenario === 'six' || scenario === 'slow'
      ? ['Reggae','Dub','Roots Reggae','Dancehall','Ska','Lovers Rock']
      : scenario === 'long'
        ? ['Progressive Psychedelic Trance','Contemporary Instrumental Post-Rock','Experimental Electronic Ambient','Melodic Progressive House','Symphonic Progressive Metal','Atmospheric Drum and Bass']
        : scenario === 'mixed' ? ['Dub','Contemporary Instrumental Post-Rock','Experimental Electronic Ambient','Melodic Progressive House','Symphonic Progressive Metal','Atmospheric Drum and Bass'] : scenario === 'showcase' ? ['Dance'] : ['Electronic'];
    localStorage.setItem('whatsthatgenre:settings', JSON.stringify({v:1,lang:'tr'}));
    localStorage.removeItem('wtg:family-label');
    localStorage.setItem('wtg:genre-cache:v1', JSON.stringify({'hermesGenre:air|all i need feat beth hirsch':{genres,source,confidence:1,cachedAt:Date.now()}}));
    // 2.95 — K2's subject is long-label *placement*. Since 2.93 a one-provider
    // record is a chip, never the title, and this fixture's artist history
    // (Reggae/Dub/Ska, injected by the flyout test) supplied the row instead, so
    // the turn waited for a label nothing could draw (Jack's decision: fixture
    // rebase, qa/genre-295/P0.md). A settled decision — the product's own
    // `CONSENSUS_REVISION 4` shape, title first — is what the row draws.
    if (scenario === 'long') {
      const key = n => n.trim().normalize('NFKC').toLowerCase().replace(/[-\s]+/g, ' ');
      localStorage.setItem('wtg:genre-consensus:v1:air|all i need (feat. beth hirsch)', JSON.stringify({
        revision: 4, at: Date.now(), until: Date.now() + 7 * 864e5,
        decision: {
          title: genres[0], bucket: key(genres[0]), support: 2,
          sources: ['Deezer', 'MusicBrainz'], order: genres, minority: [],
          nameProviders: Object.fromEntries(genres.map(name => [key(name), ['Deezer', 'MusicBrainz']])),
          voters: 2, settled: true,
        },
      }));
    }
    // Showcase frame only: the shelf reads its one-line note from the cached
    // genre info when the seed dictionary has no entry for "Dance".
    if (scenario === 'showcase' || scenario === 'wide') localStorage.setItem('wtg:genre:v1:tr:dance', JSON.stringify({
      revision: 4, until: Date.now() + 30 * 864e5,
      value: {query:'Dance', lang:'tr', descLang:'tr', fallbackNote:false, title:'Dance',
        description:'Kulüp ve sahne için üretilen, ritmi öne çıkaran elektronik müzik ailesi.',
        descSource:'wikipedia', descUrl:'https://tr.wikipedia.org/wiki/Dance_music',
        artists:[], related:[], attribution:[], tried:[]},
    }));
  }
  const listeners = {songchange:new Set(),onplaypause:new Set()};
  player.addEventListener = (name, fn) => listeners[name]?.add(fn);
  player.removeEventListener = (name, fn) => listeners[name]?.delete(fn);
  player.playUri = async target => {
    qa.familyPlays.push(target);
    player.data.context = {uri:target};
    if (scenario === 'playback' && target.startsWith('spotify:track:')) {
      player.data = {...player.data,item:{uri:target},isPaused:false};
      // Only the playback test simulates songchange; the family navigation
      // test expects the original fixture track to remain the seed.
      listeners.songchange.forEach(fn=>fn());
    }
  };
  const pause = isPaused => {
    player.data = {...player.data,isPaused};
    listeners.onplaypause.forEach(fn=>fn());
  };
  qa.familyPause = () => pause(true);
  qa.familyResume = () => pause(false);
  qa.familyPlaybackListeners = () => listeners.onplaypause.size;
  qa.familyNotices = [];
  Spicetify.showNotification = text => qa.familyNotices.push(text);
  qa.familyPlays = [];
  qa.familyRadioRequests = [];
  const build = Spicetify.Platform.RequestBuilder.build;
  Spicetify.Platform.RequestBuilder.build = () => {
    const request = build();
    const withPath = request.withPath;
    let path;
    request.withPath = value => { path = value; return withPath(value); };
    const send = request.send;
    request.send = async () => {
      if (path?.startsWith('/seed_to_playlist/spotify:track:')) {
        qa.familyRadioRequests.push(path);
        if (path === `/seed_to_playlist/${uri}`) return {status:200,body:{mediaItems:[{uri:`spotify:radio:track:${id(1)}`}]}};
      }
      return send();
    };
    return request;
  };
  qa.familyCalls = [];
  qa.familyChange = () => {
    const next = `spotify:track:${id(2)}`;
    player.data.item = {...item, uri:next, name:'Next Track'};
    localStorage.setItem('whatsthatgenre:manual',JSON.stringify({[next]:'House'}));
    for (const listener of listeners.songchange) listener();
  };
  const previous = Spicetify.GraphQL.Request;
  // Showcase frames reuse the repo's existing fixture vocabulary so the four
  // published images read like a real session instead of "Artist 12".
  const showcaseNames = {
    9: 'Air',
    12: 'The Mothers of Invention',
    11: 'The Pretty Things',
    13: 'Kaleidoscope',
    14: 'Captain Beefheart',
    15: 'The Incredible String Band',
    16: 'Soft Machine',
    19: 'Tomorrow',
    21: 'Kevin Ayers',
  };
  const showcaseTracks = ['Afterglow','Night Transit','Out of Phase','Slow Orbit','First Light','Sixth','Seventh'];
  const shownName = (n) => (scenario === 'showcase' || scenario === 'wide' ? (showcaseNames[n] ?? `Related Artist ${n}`) : `Artist ${n}`);
  Spicetify.GraphQL.Request = async (def, vars, ...rest) => {
    // The slow scenario stalls the whole catalog: the shelf's loading body is
    // measured while the lookup is still in flight.
    if (scenario === 'slow') await new Promise(resolve => setTimeout(resolve, 9000));
    const term = vars.searchTerm;
    const artist = (n) => ({__typename:'Artist', uri:`spotify:artist:${id(n)}`, profile:{name:shownName(n)}, visuals:{avatarImage:{sources:[cover(n)]}}});
    const result = (kind, values) => ({data:{searchV2:{[kind]:{items:values.map(data=>({data}))}}}});
    qa.familyCalls.push([def.name,term ?? vars.uri]);
    if (def.name === 'searchGenres') return result('genres', term === 'HOUSE' ? [] : [{__typename:'Genre',name:term,uri:`spotify:genre:${term.toLowerCase().replaceAll(' ','-')}`}]);
    if (def.name === 'searchArtists') {
      await new Promise(resolve=>setTimeout(resolve,180));
      const entries = {House:[9,12,11,13,14,15,16,19],'Garage Rock':[12,14],Leftfield:[12,15,16],'Synth-Pop':[17,18],'Future Bass':[19,20],Dance:[9,12,11,13,14,15,16,19],Reggae:[9,12,11,13,14,15,16,19]};
      if (scenario === 'partial' && term === 'Leftfield') throw Error('fixture partial search outage');
      const candidates = scenario === 'narrow' ? (term === 'House' ? [12,13] : [])
        : scenario === 'seed' ? (term === 'House' ? [12,9,13] : [])
        : scenario === 'empty' ? [] : (entries[term] ?? []);
      return result('artists', candidates.map(artist));
    }
    if (def.name === 'queryArtistOverview') {
      const n = Number(vars.uri.split(':').at(-1));
      if (scenario === 'empty' || (scenario === 'partial' && n !== 9)) throw Error('fixture overview outage');
      await new Promise(resolve=>setTimeout(resolve,240));
      const album = {uri:`spotify:album:${id(n)}`,name:scenario === 'showcase' || scenario === 'wide' ? 'After Hours Sessions' : `Album ${n}`,coverArt:{sources:[cover(n)]}};
      const positions = scenario === 'narrow' || scenario === 'seed' ? [1,2,3,4,5] : [1,2];
      const items = positions.map(i=>({track:{uri:n === 9 && i === 1 ? uri : `spotify:track:${id(n*10+i)}`, name:scenario === 'showcase' || scenario === 'wide' ? showcaseTracks[(i - 1 + n) % showcaseTracks.length] : `Track ${n}.${i}`, playability:{playable:true}, duration:{totalMilliseconds: scenario === 'showcase' || scenario === 'wide' ? 185000 + ((n * 10 + i) % 7) * 11000 : 185000}, albumOfTrack:album}}));
      const details = artist(n);
      if (n === 9) details.profile.name = item.artists[0].name;
      return {data:{artistUnion:{...details,discography:{topTracks:{items:n === 9 && ['narrow','partial'].includes(scenario) ? [] : items},albums:{items:[{releases:{items:[album]}}]}},relatedContent:{relatedArtists:{items:n === 9 ? (scenario === 'narrow' || scenario === 'seed' || scenario === 'partial' ? [12,13] : [12,11,13,14,15,16,19]).map(artist) : [artist(21)]}}}}};
    }
    return previous(def,vars,...rest);
  };
  const fetchBefore = window.fetch;
  window.fetch = (url, init) => /api\.discogs\.com|itunes\.apple\.com|musicbrainz\.org/.test(String(url)) && !/Radiohead|287dca89/.test(String(url)) ? Promise.reject(new TypeError('fixture: no external track labels')) : fetchBefore(url,init);
}

export async function testFamily({send,evaluate:ev,poll,mouse,base,dest}) {
  const q = JSON.stringify;
  const entry = '.wtg-family-all', panel = '.wtg-family-panel', chip = '.wtg-family-chip', radio = '.wtg-family-radio';
  const dom = (selector,expr) => ev(`(() => { const nodes=[...document.querySelectorAll(${q(selector)})], el=nodes[0]; return ${expr}; })()`);
  const id = n=>String(n).padStart(22,'0');
  async function load(mode) {
    await send('Page.navigate',{url:`${base}/?mode=pointer-family-${mode}`});
    await poll(()=>ev(`location.search.endsWith(${q('-'+mode)}) && !!document.querySelector('.main-trackInfo-genres')`).catch(()=>false));
  }
  async function shot(name) {
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(dest,`${name}.png`),Buffer.from(data,'base64'));
  }
  async function hit(selector) {
    await dom(selector,`el.scrollIntoView({block:'nearest'})`);
    await mouse(selector);
  }
  const only = process.env.WTG_FAMILY_CASE;
  const report = {};
  const names = kind => dom(`.wtg-family-${kind}`, 'nodes.map(x=>x.title)');
  const tracks = () => names('track');
  for (const mode of ['narrow','seed','seedfilters']) {
    if (only && only !== mode) continue;
    await load(mode === 'seedfilters' ? 'seed' : mode);
    await hit(entry);
    await poll(()=>dom('.wtg-family-album','nodes.length >= 2'));
    const rows = await tracks();
    const artists = await names('artist');
    const albums = await names('album');
    console.log(mode, {rows,artists,albums});
    if (mode === 'narrow') {
      assert.deepEqual(rows,['Track 12.1','Track 13.1'],'F1-a: two artists, two track rows with no repeat fill');
      await shot('04-aile-dar-iki-parca');
    } else if (mode === 'seed') {
      assert.equal(rows.filter(row=>row?.startsWith('Track 9.')).length,1,'F1-b: seed artist contributes exactly one eligible track');
      assert.deepEqual(rows,['Track 9.2','Track 12.1','Track 13.1'],'F1-b: seed rung first, without the current track');
    } else {
      assert.deepEqual(artists,['Artist 12','Artist 13'],'F1-c: seed artist excluded from similar artists');
      assert.deepEqual(albums,['Album 12','Album 13'],'F1-c: seed albums excluded');
    }
    assert.deepEqual(await ev('qa.errors'),[]);
    report[mode] = {rows,artists,albums};
  }
  if (!only || only === 'full') {
    await load('full');
    assert.equal(await dom(entry,'nodes.length'),1,'aile çipi eksik');
    assert.deepEqual(await dom(entry,'[el.title,el.textContent,el.getBoundingClientRect().height]'),['Bu parçaya yakın sanatçı, parça ve albümler','Komşular',24]);
    await shot('01-aile-cipi');
    await ev(`document.addEventListener('click', () => {qa.clicked=performance.now();requestAnimationFrame(()=>{qa.firstPaint=performance.now()-qa.clicked;qa.firstBusy=document.querySelector(${q(entry)})?.getAttribute('aria-busy');});},{capture:true,once:true})`);
    await hit(entry);
    await poll(()=>dom('.wtg-family-album','nodes.length === 4'));
    assert.equal(await ev('qa.firstBusy'),'true');
    assert.ok(await ev('qa.firstPaint')<=400);
    const readyMs = await ev('performance.now()-qa.clicked');
    assert.ok(readyMs<=8000);
    assert.deepEqual(await ev('qa.routes'),[]);
    assert.deepEqual(await dom(chip,'nodes.filter(x=>!x.hidden).map(x=>x.textContent.toLowerCase())'),['house · discogs','leftfield · discogs','future bass · discogs','garage rock · spotify']);
    await hit('.wtg-family-more-genres');
    assert.deepEqual(await dom(chip,'nodes.map(x=>x.textContent.toLowerCase())'),['house · discogs','leftfield · discogs','future bass · discogs','garage rock · spotify','synth-pop · spotify']);
    await hit('.wtg-family-more-genres');
    assert.deepEqual(await ev(`qa.familyCalls.filter(([name])=>name==='searchArtists').map(([,term])=>term).sort()`),[],'Related artists require no genre-as-artist search');
    const wideRows = await tracks();
    assert.equal(wideRows.length,8);
    assert.equal(new Set(wideRows.map(row=>row?.split('.')[0])).size,8,'F1-d: eight different track artists in the wide fixture');
    console.log('F1-d',wideRows);
    assert.equal(await dom('.wtg-family-track','el.textContent.includes("Track 9.2") && el.textContent.includes("3:05")'),true);
    assert.equal(await dom('.wtg-family-artist','nodes.filter(x=>!x.hidden).length'),6);
    assert.equal(await dom('.wtg-family-artist','el.textContent.includes("Artist 12")'),true);
    await hit('.wtg-family-more-artists');
    assert.ok(await dom('.wtg-family-artist','nodes.filter(x=>!x.hidden).length')>6);
    await hit('.wtg-family-more-artists');
    assert.equal(await dom(`${panel} .wtg-family-title`,'el.textContent'),'After Hours');
    assert.equal(await dom(`${panel} .wtg-family-cover`,'el.getBoundingClientRect().width'),40);
    assert.equal(await dom(panel,'el.textContent.includes("Profili aç")'),false);
    await dom(`${panel} .wtg-artist-scroll`, 'el.scrollTop = 0');
    await shot('02-aile-paneli');
    await dom(`${panel} .wtg-artist-scroll`, 'el.scrollTop = 120');
    await shot('02b-uc-bolum');
    await hit('.wtg-family-track');
    assert.deepEqual(await ev('qa.familyPlays'),[`spotify:track:${id(92)}`]);
    assert.deepEqual(await ev('qa.routes'),[]);
    await hit(radio);
    const expectedRadio = `spotify:radio:track:${id(1)}`;
    await poll(()=>ev('qa.familyPlays.length > 1'));
    const context = await ev('Spicetify.Player.data.context.uri');
    assert.equal(context,expectedRadio);
    const [trackPlayUri, radioPlayUri, ...unexpectedPlays] = await ev('qa.familyPlays');
    assert.deepEqual([trackPlayUri, radioPlayUri, ...unexpectedPlays],[`spotify:track:${id(92)}`,expectedRadio]);
    const radioRequestPaths = await ev('qa.familyRadioRequests');
    assert.deepEqual(radioRequestPaths,[`/seed_to_playlist/spotify:track:${id(1)}`]);
    assert.deepEqual(await ev('qa.routes'),[]);
    await writeFile(join(dest,'track-family-radio.json'),JSON.stringify({environment:'headless Spotify fixture',radioRequestPaths,playUriArgument:radioPlayUri,fixturePlaybackContext:context},null,2)+'\n');
    await ev(`qa.samePanel=document.querySelector(${q(panel)})`);
    await hit('.wtg-family-artist');
    await poll(()=>dom('.wtg-artist-name','el?.textContent === "Artist 12"'));
    assert.equal(await dom('.wtg-info-artist-panel:not([hidden])','el === qa.samePanel'),true);
    assert.deepEqual(await ev('qa.routes'),[]);
    await hit('.wtg-family-return');
    await hit(chip);
    await poll(()=>dom('.spicetify-popup-title','el?.textContent === "House"'));
    assert.deepEqual(await ev('qa.routes'),[]);
    await hit('.spicetify-popup-closeBtn');
    await hit(entry);
    await poll(()=>dom('.wtg-family-album','nodes.length === 4'));
    await hit('.wtg-family-album');
    assert.deepEqual(await ev('qa.routes'),[`/album/${id(12)}`]);
    // Let the startup restore probe run before the simulated songchange;
    // otherwise it can redraw the new chip while its lookup is pending.
    await poll(()=>ev('performance.now() > 1400'));
    await ev(`qa.previousChip=document.querySelector(${q(entry)}); qa.familyChange()`);
    await poll(()=>dom(entry,'el && el !== qa.previousChip'));
    assert.equal(await dom(entry,'el.title'),'Bu parçaya yakın sanatçı, parça ve albümler');
    await poll(()=>dom(entry,'el?.offsetWidth > 0 && el === document.elementFromPoint(el.getBoundingClientRect().x + el.offsetWidth/2, el.getBoundingClientRect().y + el.offsetHeight/2)'));
    // The fixture records routes without unmounting the modal. Close it like
    // real navigation does before trying to open the next track’s panel.
    if (await dom('.spicetify-popup-closeBtn','!!el')) await hit('.spicetify-popup-closeBtn');
    await hit(entry);
    await poll(()=>dom('.spicetify-popup-title','el?.textContent === "Next Track çevresi"'));
    assert.deepEqual(await ev('qa.errors'),[]);
    report.full = {firstPaintMs: await ev('qa.firstPaint'), readyMs, fixturePlaybackContext:context, pointer:true};
    console.log('PASS full',report.full);
  }
  if (!only || only === 'empty') {
    await load('empty');
    await poll(()=>dom(entry,'!!el'));
    await hit(entry);
    await poll(()=>dom(entry,'!el || !el.hasAttribute("aria-busy")'));
    assert.deepEqual(await ev('qa.familyNotices'),['Bu parça için tür birleşimi yok']);
    assert.equal(await dom(`${panel}:not([hidden])`,'nodes.length'),0,'boş panel açılmamalı');
    assert.equal(await dom(entry,'nodes.length'),0,'Sonuçsuz aile çipi kaldırılmalı');
    await shot('03-aile-bos');
    report.empty = true;
    console.log('PASS empty');
  }
  if (!only || only === 'partial') {
    await load('partial');
    await poll(()=>dom(entry,'!!el'));
    await hit(entry);
    await poll(()=>dom('.wtg-family-artist','nodes.length > 0'));
    await poll(()=>dom(panel,'!el?.querySelector("[aria-busy=true]")'));
    assert.equal(await dom('.wtg-family-track, .wtg-family-album','nodes.length'),0);
    assert.deepEqual(await ev('qa.errors'),[]);
    report.partial = true;
    console.log('PASS partial');
  }
  if (!only || only === 'none') {
    await load('none');
    await poll(()=>dom('.genre-unavailable','!!el'),9500);
    assert.equal(await dom(entry,'nodes.length'),0);
    report.none = true;
    console.log('PASS none');
  }
  await writeFile(join(dest,'track-family.json'),JSON.stringify(report,null,2));
}