import type { FoundTrack } from "./musicSearch.js";

// Songs already found on YouTube, shared by everyone, so asking for them again costs no search.
// Only songs are kept, never who asked. An Upstash Redis database; without it, or when it fails,
// everything is searched on YouTube.

export type StoredSong = Omit<FoundTrack, "id" | "duration">;

// YouTube's data may be kept 30 days without checking it again. Every use checks it.
const KEEP_SECONDS = 29 * 86400;

const settings = () => ({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});

export const hasStore = () => !!(settings().url && settings().token);

/** Runs several commands in one trip. Their results, or null if the database isn't there. */
async function redis(commands: (string | number)[][]): Promise<any[] | null> {
  const { url, token } = settings();
  if (!url || !token || commands.length === 0) return null;
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const answers = await res.json();
    return Array.isArray(answers) ? answers.map((a) => a?.result ?? null) : null;
  } catch (err: any) {
    console.warn("Song store failed:", err?.message);
    return null;
  }
}

export const words = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Without "(...)" and "feat. ...", which each upload writes in its own way. */
export const titleWords = (title: string) =>
  words(title.replace(/\(.*?\)|\[.*?\]/g, " ").replace(/\b(feat|ft)\b.*/i, " "));

const songKey = (s: { title: string; artist: string }) => `song:${words(s.artist).join(" ")}|${titleWords(s.title).join(" ")}`;

type Kind = "title" | "artist" | "genre";

const normal = (kind: Kind, text: string) =>
  (kind === "title" ? titleWords(text) : words(text.replace(/k[- ]pop/i, "kpop"))).join(" ");

// By country: what "cumbia" means depends on it
const indexKey = (country: string | undefined, kind: Kind, text: string) => `list:${country || "XX"}:${kind}:${normal(kind, text)}`;

const parse = (value: unknown): StoredSong | null => {
  try {
    const song = JSON.parse(String(value));
    return song && /^[\w-]{11}$/.test(song.youtubeId) && song.title && song.artist ? song : null;
  } catch {
    return null;
  }
};

/** These very songs, null for those not kept. */
export async function recallSongs(songs: { title: string; artist: string }[]): Promise<(StoredSong | null)[]> {
  const answer = songs.length ? await redis([["MGET", ...songs.map(songKey)]]) : null;
  return songs.map((_, i) => parse(answer?.[0]?.[i]));
}

/** Kept songs with that title, artist or genre: a random 200 when there are more. */
export async function recallList(kind: Kind, text: string, country?: string): Promise<StoredSong[]> {
  if (!normal(kind, text)) return [];
  const members = (await redis([["SRANDMEMBER", indexKey(country, kind, text), 200]]))?.[0];
  if (!Array.isArray(members) || members.length === 0) return [];
  const values = (await redis([["MGET", ...members]]))?.[0];
  return (Array.isArray(values) ? values : []).map(parse).filter((s): s is StoredSong => !!s);
}

/** Keeps new songs, or renews those just checked on YouTube. */
export async function rememberSongs(tracks: FoundTrack[], country?: string) {
  await redis(tracks.flatMap(({ id, duration, ...song }) => {
    const key = songKey(song);
    const genre = normal("genre", song.genre);
    const genres = genre === "youtube" ? [] : new Set([genre, ...genre.split(" ").filter((w) => w.length > 2)]);
    const lists = [
      indexKey(country, "title", song.title),
      indexKey(country, "artist", song.artist),
      ...[...genres].map((g) => indexKey(country, "genre", g)),
    ];
    return [
      ["SET", key, JSON.stringify(song), "EX", KEEP_SECONDS],
      ...lists.flatMap((list) => [["SADD", list, key], ["EXPIRE", list, KEEP_SECONDS]]),
    ];
  }));
}
