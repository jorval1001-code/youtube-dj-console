import { askGeminiJson, TokenUsage } from "./gemini.js";
import { findMusic, FoundTrack } from "./musicSearch.js";

export interface Party {
  type: string;
  ages: [number, number][]; // age ranges of the guests; empty: all ages
  notes: string; // the DJ's own words
}

interface Block {
  name: string;
  query: string;
  years?: unknown;
}

const BLOCKS = 4; // one YouTube search each, of the 100 a day
const SONGS_PER_BLOCK = 10;

const clean = (text: unknown, max: number) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const readParty = (raw: any): Party => ({
  type: clean(raw?.type, 60) || "Fiesta",
  ages: (Array.isArray(raw?.ages) ? raw.ages : [])
    .filter((r: any) => Array.isArray(r) && r.length === 2 && r.every((n: any) => Number.isInteger(n) && n >= 0 && n <= 110))
    .slice(0, 6),
  notes: clean(raw?.notes, 200),
});

const hasMinors = ({ ages }: Pick<Party, "ages">) => ages.some(([from]) => from < 18);

// People dance most to what they heard when they were about 12 to 25
const describe = ({ type, ages, notes }: Party, country?: string) => {
  const year = new Date().getFullYear();
  const groups = ages.map(([from, to]) => {
    const start = Math.min(year, year - to + 12);
    const peak = Math.min(year, year - Math.round((from + to) / 2) + 18);
    return `${from}-${to} years old (their hits: ${start}-${Math.min(year, year - from + 25)}, above all around ${peak})`;
  });
  return `Party: ${JSON.stringify(type)}${country ? ` in country ${country}` : ""}, year ${year}. Guests: ${groups.join("; ") || "all ages"}.` +
    (notes ? ` The DJ said: ${JSON.stringify(notes)}.` : "") +
    (hasMinors({ ages }) ? " There are minors: no explicit songs." : "");
};

const RULES = `The type of party decides the style and the guests decide the eras. Use what is really played at such parties in that country.
A query names a genre and era plus two or three fitting artists, to find videos of single songs: never "mix", "enganchado", "megamix" or BPM.`;

const readYears = (years: unknown): [number, number] | undefined => {
  if (!Array.isArray(years) || years.length !== 2) return undefined;
  const [from, to] = years.map(Number);
  return from >= 1940 && from <= to && to <= new Date().getFullYear() ? [from, to] : undefined;
};

const isBlock = (b: any): b is Block => typeof b?.query === "string" && !!b.query.trim();

/** Plans the party in blocks, from warm-up to the end, and finds the songs of each one. */
export async function findParty(
  party: Party, keys: { gemini: string; youtube: string }, usage: TokenUsage, country?: string
): Promise<{ tracks: FoundTrack[]; blocks: string[]; reasoning: string }> {
  const about = describe(party, country);
  let blocks: Block[] = [];
  let reasoning = "";
  try {
    const plan = await askGeminiJson(`You are a party DJ. ${about}
Plan ${BLOCKS} blocks in playing order, from warm-up to the peak and the closing, sharing them among the guests' eras: every group gets at least one block of its own best years.
years: when the songs of the block came out, at most 12 years apart. The artists in its query had their hits in those years, not later.
${RULES}
Answer only with JSON: {"reasoning":string (Spanish, at most 20 words),"blocks":[{"name":string (Spanish, at most 4 words),"query":string,"years":[from,to]}]}`, keys.gemini, 15000, usage);
    if (Array.isArray(plan.blocks)) blocks = plan.blocks.filter(isBlock).slice(0, BLOCKS);
    reasoning = clean(plan.reasoning, 200);
  } catch (err) {
    console.warn("Gemini could not plan the party, searching by its type:", err);
  }
  if (blocks.length === 0) blocks = [{ name: party.type, query: `canciones para bailar ${party.type}` }];

  const results = await Promise.allSettled(blocks.map((block) =>
    findMusic(
      { query: block.query.slice(0, 150), count: SONGS_PER_BLOCK, longMixes: false, exclude: new Set(), playing: [],
        years: readYears(block.years), mustReview: hasMinors(party) },
      `Block "${clean(block.name, 40)}". ${about}`, keys, usage, country
    )
  ));
  const found = results.map((r) => (r.status === "fulfilled" ? r.value : []));
  const failure = results.find((r) => r.status === "rejected");
  if (failure && found.every((tracks) => tracks.length === 0)) throw (failure as PromiseRejectedResult).reason;

  const tracks = found.flat();
  return {
    tracks: tracks.filter((t, i) => tracks.findIndex((o) => o.id === t.id) === i),
    blocks: blocks.filter((_, i) => found[i].length > 0).map((b) => clean(b.name, 40)),
    reasoning,
  };
}

/** One more search for a party that is running out of songs. */
export async function planPartyRefill(party: Party, recent: string, gemini: string, usage: TokenUsage, country?: string) {
  const about = describe(party, country);
  let query = `canciones para bailar ${party.type}`;
  try {
    const answer = await askGeminiJson(`You are a party DJ. ${about}
Latest songs, newest first: ${recent || "none"}.
Write one YouTube search for what comes next, with other artists; change era or genre if the latest are all alike.
${RULES}
Answer only with JSON: {"query":string}`, gemini, 12000, usage);
    if (isBlock(answer)) query = answer.query;
  } catch (err) {
    console.warn("Gemini could not plan more of the party, searching by its type:", err);
  }
  return { query, mustReview: hasMinors(party), prompt: `More songs for this party. ${about}` };
}
