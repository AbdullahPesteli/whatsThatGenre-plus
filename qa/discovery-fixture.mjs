// Field paths transcribed from Spotify 1.2.74's search adapters (modules
// 38705, 79058, 92751). Entry values are synthetic and never enter the dist.
export const id = (n) => String(n).padStart(22, "0");
export const labels = ["Midnight Circuit", "Écho du Club", "Signal Room", "Narrow Groove", "Southbound", "Parallel Press", "After Hours Ensemble", "Mira Bloom"];
export const lists = ["House After Dark", "Warehouse Cuts", "Warm Floors", "Groove Exchange", "Late Night Selections"];
export const relevanceGenres = {
  'relevance-a': 'Breakbeat', 'relevance-b': 'House',
  'relevance-c': 'Deep House', 'relevance-d': 'House',
};
export function installFixture(mode, labels, lists, genre = 'House') {
  const id = (n) => String(n).padStart(22, "0");
  const response = (kind, entries) => ({ data: { searchV2: { [kind]: { items: entries.map((data) => ({ data })), totalCount: entries.length, pagingInfo: { nextOffset: null } } } } });
  const art = (n) => ({ url: `https://i.scdn.co/image/fixture-${n}`, width: 64, height: 64 });
  if (mode.startsWith('pointer-density') || mode === 'pointer-cila') {
    labels[0] = 'Fixture ensemble with an exceptionally long collaborating artist name';
    labels.length = 6;
    localStorage.setItem('wtg:artist-genres:v1', JSON.stringify({[id(101)]: {
      [`spotify:track:${id(501)}`]: { at: Date.now(), result: { genres: ['House', 'Deep House'], source: 'Discogs', confidence: 1 } },
      [`spotify:track:${id(601)}`]: { at: Date.now(), result: { genres: ['House'], source: 'Discogs', confidence: 1 } },
    }}));
  }
  const artists = labels.map((name, i) => ({ __typename: "Artist", uri: `spotify:artist:${id(101+i)}`, profile: { name }, ...(mode.startsWith('pointer-density') && !(mode.endsWith('-partial') && i === 3) ? { stats: { monthlyListeners: [1_200_000, 548_000, 312_000, 124_000, 96_000, 45_000][i] } } : {}), visuals: i === 1 ? {} : { avatarImage: { sources: [art(i)] } } }));
  const playlists = lists.map((name, i) => ({ ...((mode === 'pointer-cila' || mode.startsWith('pointer-density')) ? { content: { totalCount: 64 + i } } : {}), __typename: "Playlist", uri: `spotify:playlist:${id(201+i)}`, name, images: { items: [{ sources: [art(8+i)] }] }, ownerV2: { data: { __typename: "User", name: ["Floor Archives", "Room 909", "Spotify", "Groove Club", "Night Shift"][i] } } }));
  const artist = (n, name, monthlyListeners) => ({__typename:'Artist', uri:`spotify:artist:${id(n)}`, profile:{name}, visuals:{avatarImage:{sources:[art(n)]}}, stats:{monthlyListeners}});
  const playlist = (n, name, type = 'playlist') => ({__typename:'Playlist', uri:`spotify:${type}:${id(n)}`, name, images:{items:[{sources:[art(n)]}]}, ownerV2:{data:{__typename:'User',name:'Fixture Music'}}});
  const pointer = mode.startsWith('pointer-');
  const relevance = mode.startsWith('relevance-');
  const relatedMode = mode.startsWith('related-');
  const relatedNames = ['The Mothers Of Invention', 'The Pretty Things', 'Kaleidoscope', 'Captain Beefheart', 'The Incredible String Band', 'The Soft Machine', 'Tomorrow', 'Kevin Ayers'];
  if (mode === 'related-40' || pointer) {
    while (relatedNames.length < 40) relatedNames.push(`Fixture Artist ${relatedNames.length + 1}`);
  }
  window.qa = { fullPlayback: [], panelCalls: [], panelAborts: 0, overviewResolved: 0, calls: [], routes: [], external: [], errors: [], replies: [], radios: [], hides: 0 };
  addEventListener('error', (e) => { if (e.message) qa.errors.push(e.message); });
  addEventListener('unhandledrejection', (e) => qa.errors.push(String(e.reason)));
  document.documentElement.lang = ['english', 'related-en'].includes(mode) ? "en" : "tr";
  for (const key of Object.keys(localStorage)) if (key.startsWith("wtg:genre:v1:")) localStorage.removeItem(key);
  localStorage.removeItem("wtg:everynoise-playlists:v1");
  if (!mode.startsWith("pointer-map-")) localStorage.removeItem("wtg:genre-map:v1");
  if (mode === 'pointer-overflow') localStorage.removeItem('whatsthatgenre:manual');
  else localStorage.setItem("whatsthatgenre:manual", JSON.stringify({ "spotify:track:fixture": genre }));
  const shell = document.createElement("generic-modal");
  const display = ({ title, content }) => {
    shell.innerHTML = `<div class="GenericModal__overlay"><div class="GenericModal spicetify-popup" role="dialog" aria-label="${title}" tabindex="-1"><div class="spicetify-popup-container"><div class="spicetify-popup-header"><h1 class="spicetify-popup-title">${title}</h1><button class="spicetify-popup-closeBtn" aria-label="Close">×</button></div><div class="spicetify-popup-content"><main></main></div></div></div></div>`;
    shell.querySelector("button").addEventListener("click", hide);
    shell.querySelector("main").append(content);
    document.body.append(shell);
    qa.opened = performance.now();
  };
  function hide() { qa.hides++; shell.remove(); }
  document.addEventListener("click", (event) => {
    const a = event.target.closest?.('.wtg-info-links a[target="_blank"]');
    if (a && !pointer) { qa.external.push({ href: a.href, trusted: event.isTrusted, target: a.target }); event.preventDefault(); }
  });
  window.Spicetify = {
    React: {}, ReactDOM: {}, Locale: { getLocale: () => document.documentElement.lang, getUrlLocale: () => document.documentElement.lang },
    PopupModal: { display, hide },
    Player: { data: { item: { uri: "spotify:track:fixture", name: "After Hours", artists: [{ name: "Weekend Frequency" }], metadata: {} } }, addEventListener() {} },
    CosmosAsync: { get: async () => ({}) }, showNotification() {},
    Platform: {
      History: { push: (path) => qa.routes.push(path) },
      RequestBuilder: { build() {
        const args = {};
        const builder = Object.fromEntries(['withHost','withPath','withEndpointIdentifier','withQueryParameters','withoutMarket'].map(key => [key, value => { args[key] = value; return builder; }]));
        builder.send = async () => { qa.radios.push(args); if (mode === 'radio-error') throw Error('fixture radio failure'); return { status:200, body:{mediaItems:[{uri:`spotify:playlist:${id(700)}`}]}}; };
        return builder;
      } },
      PlaylistAPI: { getMetadata: async (uri) => ({ totalLikes: [12300, 7200, 0, 1, null][Number(uri.slice(-3))-201] }) },
    },
    GraphQL: {
      Definitions: Object.fromEntries(["searchArtists", "searchPlaylists", "searchGenres", "queryArtistRelated"].map((name) => [name, { name }])),
      async Request({ name }, vars, _params, _headers, signal) {
        qa.calls.push({ name, vars });
        if (relatedMode && name === 'queryArtistRelated') return { data:{ artistUnion:{ relatedContent:{ relatedArtists:{ items: mode === 'related-empty' ? [] : relatedNames.map((name, i) => artist(801+i,name)) } } } } };
        if (relatedMode && name === 'searchArtists') {
          const term = vars.searchTerm;
          const i = relatedNames.indexOf(term);
          if (i < 0) return response('artists', [artist(101,'Syd Barrett'), ...artists.slice(1,4)]);
          if (i === 5) {
            signal?.addEventListener('abort', () => qa.replies.push(['photo-abort', performance.now()]));
            qa.photoStarted = performance.now();
            await new Promise(resolve => setTimeout(resolve, 6300));
            qa.replies.push(['photo-late', performance.now()]);
          }
          const similar = artist(801+i, `${term} Tribute`);
          return response('artists', [similar, ...(i === 2 ? [] : [artist(801+i, term)])]);
        }
        if (pointer && name === 'queryArtistRelated') return { data:{ artistUnion:{ relatedContent:{ relatedArtists:{ items:relatedNames.map((name,i)=>artist(801+i,name)) } } } } };
        if (name === 'queryArtistRelated') return { data:{ artistUnion:{ relatedContent:{ relatedArtists:{ items:Array.from({length:8},(_,i)=>({uri:`spotify:artist:${id(801+i)}`,profile:{name:`Related Artist ${i+1}`}})) } } } } };
        const curated = vars.searchTerm === 'The Sound of House';
        const near = vars.searchTerm === "Deep House";
        if (name === 'queryArtistOverview') {
          const i = Number(vars.uri.slice(-3));
          const items = i === 102 || i === 108 ? [] : [i+400,i+500].map(n => ({track:{uri:`spotify:track:${id(n)}`,playability:{playable:true}}}));
          const isPanel = Boolean(document.querySelector('.wtg-info-artist-panel:not([hidden])'));
          if (isPanel) {
            qa.panelCalls.push(vars);
            if (['pointer-panel-slow','pointer-panel-timeout'].includes(mode)) await new Promise(resolve => signal.addEventListener('abort', () => {qa.panelAborts++; resolve();}, {once:true}));
            qa.overviewResolved++;
            if (mode === 'pointer-panel-churn-error' && i === 801 && qa.panelCalls.filter(call => call.uri === vars.uri).length === 1) {
              await new Promise(resolve => { qa.releasePanelError = resolve; });
              throw Error('fixture artist overview failure');
            }
          }
          const empty = mode === 'pointer-panel-empty' || mode === 'related-empty';
          const name = labels[i-101] ?? relatedNames[i-801];
          const similar = mode === 'pointer-panel-history'
            ? [artist(i, name), ...(i < 811 ? [artist(i === 101 ? 801 : i + 1, relatedNames[i === 101 ? 0 : i - 800])] : [])]
            : empty || i >= 801 ? [] : relatedNames.map((name,j)=>j===2 ? {uri:`spotify:artist:${id(801+j)}`,profile:{name}} : artist(801+j,name));
          const top = empty || i === 102 || i === 108 ? [] : Array.from({length:7},(_,j)=>({track:{uri:`spotify:track:${id(i+400+j*100)}`,name:`${['Afterglow','Night Transit','Out of Phase','Slow Orbit','First Light','Sixth','Seventh'][j]}`,playability:{playable:true},duration:{totalMilliseconds:185_000+j*10_000},albumOfTrack:{coverArt:{sources:[art(501+j)]}}}}));
          return {data:{artistUnion:{uri:vars.uri,profile:{name:relatedMode && i===101 ? 'Syd Barrett' : name,biography:{text:'A biography from the overview.'}},stats:{monthlyListeners:123456},visuals:{avatarImage:{sources:[art(i)]}},discography:{topTracks:{items:isPanel ? top : items}},relatedContent:{relatedArtists:{items:similar}}}}};
        }
        if (name === 'searchTracks') {
          if ((mode === 'pointer-cila' || mode.startsWith('pointer-density')) && vars.searchTerm.startsWith('genre:')) {
            const items = ['Afterglow', 'Night Transit', 'Out of Phase'].map((name, i) => ({item:{data:{name,uri:`spotify:track:${id(502+i)}`,albumOfTrack:{name:'After Hours Sessions',coverArt:{sources:[art(501+i)]}}}}}));
            return {data:{searchV2:{tracksV2:{items,totalCount:42}}}};
          }
          const items = vars.searchTerm === labels[1] ? [{item:{data:{uri:`spotify:track:${id(502)}`,artists:{items:[artists[1]]}}}}] : [];
          return {data:{searchV2:{tracksV2:{items}}}};
        }
        const kind = { searchArtists: "artists", searchPlaylists: "playlists", searchGenres: "genres" }[name];
        let entries = kind === "artists" ? artists : kind === "playlists" ? playlists : [{ __typename: "Genre", name: "House", uri: "spotify:genre:house-fixture" }];
        if (mode === "slow") { await new Promise((r) => setTimeout(r, name === 'searchArtists' ? 9000 : 7000)); qa.replies.push(name); }
        if (mode.startsWith('artist-state-')) {
          if (kind === 'artists') {
            const attempt = qa.calls.filter(call => call.name === name).length;
            if (attempt === 1 && mode === 'artist-state-timeout') {
              await new Promise(resolve => { qa.releaseLateArtist = resolve; });
              return response(kind, [artist(799, 'Late Artist')]);
            }
            if (attempt === 1 && mode === 'artist-state-reject') throw Error('fixture artist failure');
            if (attempt === 1 && mode === 'artist-state-graphql') return {errors:[{message:'fixture GraphQL failure'}]};
            if (attempt === 1 && mode === 'artist-state-empty') return response(kind, []);
            if (attempt > 1) await new Promise(resolve => { qa.releaseRetry = resolve; });
          }
          if (kind === 'playlists' && mode === 'artist-state-playlist-error') throw Error('fixture playlist failure');
        }
        if (mode === "error") throw Error("fixture failure");
        if (curated) entries = ((['pointer-full', 'pointer-cila'].includes(mode) || mode.startsWith('pointer-density')) || ['normal','english','radio-error','no-id','tasting'].includes(mode))
          ? [{__typename:'Playlist', name:'The Sound of House',uri:`spotify:playlist:${id(302)}`,ownerV2:{data:{__typename:'User',username:'thesoundsofspotify'}}}] : [];
        if (mode === 'pointer-missing') entries = kind === 'artists' ? [artist(108,'No Play'), {...artist(110,'No URI'),uri:null}] : kind === 'playlists' ? [{...playlist(210,'House Without URI'),uri:null}] : [];
        if (mode === "empty") entries = near && kind === "playlists" ? playlists.slice(0, 2) : kind === "artists" && vars.searchTerm === "Source Artist" ? [artist(701, "Source Artist")] : [];
        if (relevance) {
          const term = vars.searchTerm;
          entries = [];
          if (kind === 'artists') {
            if (mode === 'relevance-a' && term === genre) entries = [artist(711,'Breakbeat',7),artist(712,'Breakbeat Mix'),artist(713,'Breakbeat Remix')];
            if (mode === 'relevance-b') entries = ({Disclosure:[artist(721,'Disclosure Tribute'),artist(722,'Disclosure')],Fisher:[artist(723,'Fisher')],House:[artist(724,'Uncurated Artist')]})[term] ?? [];
            if (mode === 'relevance-c' && term === genre) entries = [artist(731,'Deep House',8000),artist(732,'Kerri Chandler',100000),artist(733,'Low Artist',999),artist(734,'Miguel Migs',1000),artist(735,'Deep House Radio')];
          }
          if (kind === 'playlists' && mode === 'relevance-d' && term === genre) entries = [playlist(741,'House Classics','album'),playlist(742,'House'),playlist(743,'House Remix')];
        }
        if (mode === 'pointer-panel-state' && kind === 'genres') {
          entries = [{__typename:'Genre', name:vars.searchTerm, uri:`spotify:genre:${vars.searchTerm.trim().toLowerCase().replaceAll(' ', '-')}-fixture`}];
        }
        if (mode.startsWith('pointer-map-') && kind === 'genres') {
          const exact = {__typename:'Genre', name:genre, uri:`spotify:genre:fixture-${mode.split('-').at(-1)}`};
          if (mode === 'pointer-map-exact') entries = [exact];
          else if (mode === 'pointer-map-later') entries = [{...exact,name:`${genre} Test Variant`},exact];
          else entries = [];
        }
        return response(kind, entries);
      },
    },
  };
  if (mode === 'tasting' || pointer) {
    const listeners = new Map();
    const player = Spicetify.Player;
    qa.playback = [];
    qa.tastingTimers = {};
    player.addEventListener = (event, callback) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(callback);
    };
    player.removeEventListener = (event, callback) => listeners.get(event)?.delete(callback);
    player.playUri = async (uri, origin, options) => {
      if (options.skipTo) {
        qa.fullPlayback.push([uri,options.skipTo.uri]);
        player.data = {item:{uri:options.skipTo.uri},context:{uri},isPaused:false,playbackId:`full:${qa.fullPlayback.length}`};
        listeners.get('songchange')?.forEach(f=>f());
        return;
      }
      qa.playback.push([uri,options.seekTo]);
      player.data = {item:{uri:uri.includes(':playlist:') ? `spotify:track:${id(601)}` : uri}, context:{uri},isPaused:false};
      listeners.get('songchange')?.forEach(f=>f());
    };
    player.pause = () => {
      qa.playback.push(['pause']);
      player.data = {...player.data,isPaused:true};
      listeners.get('onplaypause')?.forEach(f=>f());
    };
    player.setVolume = () => { throw new Error('global volume must not change'); };
    const nativeSet = window.setTimeout.bind(window), nativeClear = window.clearTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) => {
      const handle = nativeSet(fn,ms,...args);
      if(ms === 30000) qa.tastingTimers[handle] = fn;
      return handle;
    };
    window.clearTimeout = (handle) => { delete qa.tastingTimers[handle]; return nativeClear(handle); };
    window.fastForwardTasting = () => {
      const [handle, fn] = Object.entries(qa.tastingTimers)[0];
      clearTimeout(Number(handle)); fn();
    };
  }
  window.fetch = async (url) => {
    const raw = String(url);
    const ok = (data) => new Response(JSON.stringify(data));
    if (raw.includes('api.discogs.com') && mode === 'pointer-overflow') {
      return ok({results:[{title:'Weekend Frequency - After Hours',style:['House','Progressive Breaks','Chamber Pop','Minimal Techno','Experimental Dub']}]});
    }
    if (raw.includes('raw.githubusercontent.com/hoeci/sort-play/')) {
      return ok((mode === 'pointer-full' || ['normal','english','radio-error'].includes(mode)) ? [{genre:'house',uri:id(301)}] : [{genre:'deep house',uri:id(303)}]);
    }
    if (raw.includes("wbsearchentities")) return ok({ search: [{ id: "Q1" }] });
    if (raw.includes("wbgetentities")) return ok({ entities: { Q1: {
      claims: { P31: [{ mainsnak: { datavalue: { value: { id: "Q188451" } } } }] },
      sitelinks: { trwiki: { title: "House" }, enwiki: { title: "House music" } },
    } } });
    if (relevance && raw.includes('wikipedia.org')) return new Response(null,{status:404});
    if (relevance && raw.includes('lucasoe.github.io')) return ok({pageProps:{genresAdvancedInfo:{description:`${genre} · açıklama test verisi`}, topArtists:mode === 'relevance-b' ? [{name:'Disclosure'},{name:'Fisher'}] : []}});
    if (raw.includes("wikipedia.org")) {
      // The summary mock only stands in for House; any other title 404s so the
      // product falls back to its own shipped description instead of grafting
      // the House extract onto a different genre.
      const asked = decodeURIComponent(raw);
      const named = asked.match(/titles?=([^&]+)/)?.[1] ?? asked.split('/').filter(Boolean).at(-1) ?? '';
      if (!/house/i.test(named)) return new Response(null, { status: 404 });
      return ok({ type: "standard", title: "House", extract: document.documentElement.lang === "tr" ? "House, dört dörtlük ritimleriyle tanınan bir elektronik dans müziği türüdür." : "House is a genre of electronic dance music built on a steady four-on-the-floor beat." });
    }
    if (raw.includes("lucasoe.github.io")) return ok({ pageProps: { relatedGenres: mode === "error" ? [] : [{ genre: "Deep House" }, { genre: "Acid House" }] } });
    if (raw.includes("musicbrainz.org/ws/2/artist") && mode === "empty") return ok({ artists: [{ name: "Source Artist" }] });
    return new Response(null, { status: 404 });
  };
}
