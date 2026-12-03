import { spotifyImage } from "./genre-info";
import {
  artistOverview,
  entityId,
  withinDiscoveryBudget,
  type DiscoveryGraphQL,
} from "./genre-discovery";

export interface PanelArtist {
  spotifyId: string;
  name: string;
  image?: string;
  monthlyListeners?: number;
}

const rows = (value: unknown): any[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const number = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
const image = (sources: unknown) =>
  rows(sources)
    .map((source) => spotifyImage(source?.url))
    .find(Boolean);

export function readArtistPanel(
  api: DiscoveryGraphQL | undefined,
  artist: PanelArtist,
  locale: string,
  lifetime: AbortSignal,
) {
  return withinDiscoveryBudget(async (budget) => {
    const signal = AbortSignal.any([lifetime, budget]);
    if (signal.aborted) return;
    const response: any = await api?.Request?.(
      api.Definitions?.queryArtistOverview ?? artistOverview,
      { uri: `spotify:artist:${artist.spotifyId}`, locale },
      undefined,
      undefined,
      signal,
    );
    if (signal.aborted || response?.errors?.length) return;
    const value = response?.data?.artistUnion;
    if (
      !value ||
      (value.uri && entityId(value.uri, "artist") !== artist.spotifyId)
    )
      return;
    const seenTracks = new Set<string>();
    const tracks = rows(value.discography?.topTracks?.items)
      .flatMap((item) => {
        const track = item?.track;
        const uri = track?.uri;
        const name = text(track?.name);
        if (
          typeof uri !== "string" ||
          !/^spotify:track:[a-zA-Z0-9]{22}$/.test(uri) ||
          !name ||
          seenTracks.has(uri) ||
          track.playability?.playable === false
        )
          return [];
        seenTracks.add(uri);
        return [
          {
            uri,
            name,
            ...(text(track.albumOfTrack?.name)
              ? { albumName: text(track.albumOfTrack.name) }
              : {}),
            image: image(track.albumOfTrack?.coverArt?.sources),
            duration: number(track.duration?.totalMilliseconds),
          },
        ];
      })
      .slice(0, 5);
    const albums = rows(value.discography?.albums?.items)
      .flatMap((item) =>
        rows(item?.releases?.items).flatMap((album) => {
          const uri = album?.uri;
          const name = text(album?.name);
          if (
            typeof uri !== "string" ||
            !/^spotify:album:[a-zA-Z0-9]{22}$/.test(uri) ||
            !name
          )
            return [];
          return [{ uri, name, image: image(album.coverArt?.sources) }];
        }),
      )
      .slice(0, 2);
    const seenArtists = new Set([artist.spotifyId]);
    const related = rows(value.relatedContent?.relatedArtists?.items).flatMap(
      (item) => {
        const spotifyId = entityId(item?.uri, "artist");
        const name = text(item?.profile?.name);
        if (!spotifyId || !name || seenArtists.has(spotifyId)) return [];
        seenArtists.add(spotifyId);
        return [
          {
            spotifyId,
            name,
            image: image(item.visuals?.avatarImage?.sources),
            monthlyListeners: number(item.stats?.monthlyListeners),
          },
        ];
      },
    );
    return {
      artist: {
        ...artist,
        name: text(value.profile?.name) || artist.name,
        image: image(value.visuals?.avatarImage?.sources) ?? artist.image,
        monthlyListeners:
          number(value.stats?.monthlyListeners) ?? artist.monthlyListeners,
      },
      biography: text(value.profile?.biography?.text),
      tracks,
      albums,
      related,
    };
  });
}
