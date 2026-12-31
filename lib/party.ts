import { askGeminiJson, TokenUsage } from "./gemini.js";
import { findMusic, findSongs, FoundTrack, WantedSong } from "./musicSearch.js";

export interface Party {
  type: string;
  ages: [number, number][]; // age ranges of the guests; empty: all ages
  notes: string; // the DJ's own words
}

type Keys = { gemini: string; youtube: string };

const BLOCKS = 4; // one YouTube search each, of the 100 a day
const SONGS_PER_BLOCK = 12;

const clean = (text: unknown, max: number) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const readParty = (raw: any): Party => ({
  type: clean(raw?.type, 60) || "Fiesta",
  ages: (Array.isArray(raw?.ages) ? raw.ages : [])
    .filter((r: any) => Array.isArray(r) && r.length === 2 && r.every((n: any) => Number.isInteger(n) && n >= 0 && n <= 110))
    .slice(0, 6),
  notes: clean(raw?.notes, 200),
});

const hasMinors = ({ ages }: Party) => ages.some(([from]) => from < 18);

// People dance most to what they heard when they were about 12 to 25
const describe = (party: Party, country?: string) => {
  const { type, ages, notes } = party;
  const year = new Date().getFullYear();
  const groups = ages.map(([from, to]) => {
    const start = Math.min(year, year - to + 12);
    const peak = Math.min(year, year - Math.round((from + to) / 2) + 18);
    return `${from}-${to} years old (their hits: ${start}-${Math.min(year, year - from + 25)}, above all around ${peak})`;
  });
  return `Party: ${JSON.stringify(type)}${country ? ` in country ${country}` : ""}, year ${year}. Guests: ${groups.join("; ") || "all ages"}.` +
    (notes ? ` The DJ said: ${JSON.stringify(notes)}.` : "") +
    (hasMinors(party) ? " There are minors: no songs with sexual, drug or explicit lyrics." : "");
};

const SONGS = `Name real, well-known songs you are sure exist, in their original version, at most 2 per artist.
songs: ["title","main artist","short genre",bpm people dance to (reggaeton about 90, not 180),energy 1-5 on the dance floor,fame 1-5 among these guests]`;

const readSongs = (raw: unknown): WantedSong[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((s) => Array.isArray(s) && clean(s[0], 80) && clean(s[1], 60))
    .slice(0, SONGS_PER_BLOCK)
    .map(([title, artist, genre, bpm, energy, fame]) => ({
      // Quotes and bars have a meaning in the search
      title: clean(String(title).replace(/["|]/g, " "), 80),
      artist: clean(String(artist).replace(/["|]/g, " "), 60),
      genre, bpm, energy, fame,
    }));

const unique = (tracks: FoundTrack[]) => tracks.filter((t, i) => tracks.findIndex((o) => o.id === t.id) === i);

/** Chooses the songs of the party in blocks, from warm-up to the end, and finds them on YouTube. */
export async function findParty(
  party: Party, keys: Keys, usage: TokenUsage, country?: string
): Promise<{ tracks: FoundTrack[]; blocks: string[]; reasoning: string }> {
  let plan: any = {};
  try {
    plan = await askGeminiJson(`You are a party DJ. ${describe(party, country)}
Choose ${BLOCKS} blocks of ${SONGS_PER_BLOCK} songs in playing order, from warm-up to the peak and the closing. The type of party decides the style and the guests decide the eras: every group gets at least one block of its own best years. Use what is really played at such parties in that country.
${SONGS}
Answer only with JSON: {"reasoning":string (Spanish, at most 20 words),"blocks":[{"name":string (Spanish, at most 4 words),"songs":[[...]]}]}`, keys.gemini, 28000, usage);
  } catch (err) {
    console.warn("Gemini could not plan the party:", err);
  }
  const blocks = (Array.isArray(plan.blocks) ? plan.blocks : [])
    .map((b: any) => ({ name: clean(b?.name, 40), songs: readSongs(b?.songs) }))
    .filter((b: any) => b.songs.length > 0)
    .slice(0, BLOCKS);

  if (blocks.length === 0) {
    if (hasMinors(party)) throw new Error("La IA no pudo elegir los temas. Intenta de nuevo en unos segundos.");
    const request = { query: `canciones para bailar ${party.type}`, count: 20, longMixes: false, exclude: new Set<string>(), playing: [] };
    return { tracks: await findMusic(request, describe(party, country), keys, usage, country), blocks: [party.type], reasoning: "" };
  }

  const results = await Promise.allSettled(blocks.map((b: any) => findSongs(b.songs, keys.youtube, country)));
  const found = results.map((r) => (r.status === "fulfilled" ? (r.value as FoundTrack[]) : []));
  const failure = results.find((r) => r.status === "rejected");
  if (failure && found.every((tracks) => tracks.length === 0)) throw (failure as PromiseRejectedResult).reason;
  return {
    tracks: unique(found.flat()),
    blocks: blocks.filter((_: any, i: number) => found[i].length > 0).map((b: any) => b.name),
    reasoning: clean(plan.reasoning, 200),
  };
}

const NEEDS: Record<string, string> = {
  energy: "The dance floor is emptying: choose the most danceable, highest-energy songs of this style.",
  genre: "The dance floor is emptying: change to a clearly different genre from the latest songs, one that these people also dance to.",
  hit: "The dance floor is emptying: choose safe hits that nearly everyone knows and sings.",
};

/** One more search, for a party that runs out of songs or a dance floor that needs something else. */
export async function findMore(refill: any, keys: Keys, usage: TokenUsage, country?: string): Promise<FoundTrack[]> {
  const list = (raw: unknown, max: number) => (Array.isArray(raw) ? raw : []).slice(0, max).map((t) => clean(t, 100)).join("; ");
  const onAir = `"${clean(refill.title, 100)}" by ${clean(refill.artist, 100)} (${clean(refill.genre, 30)})`;
  const liked = list(refill.liked, 8);
  const disliked = list(refill.disliked, 8);
  const answer = await askGeminiJson(`You are a party DJ. ${refill.party ? describe(readParty(refill.party), country) : `A DJ session${country ? ` in country ${country}` : ""}.`}
On air: ${onAir}. Played before, newest first: ${list(refill.recent, 12) || "nothing"}.${liked ? ` People liked: ${liked}.` : ""}${disliked ? ` People did not like: ${disliked}; avoid that kind.` : ""}
${NEEDS[refill.need] ?? "Choose what comes next; change era or genre if the latest are all alike."} Not those already played.
Choose ${SONGS_PER_BLOCK} songs, best first. ${SONGS}
Answer only with JSON: {"songs":[[...]]}`, keys.gemini, 15000, usage);
  const songs = readSongs(answer.songs);
  return songs.length ? unique(await findSongs(songs, keys.youtube, country)) : [];
}
