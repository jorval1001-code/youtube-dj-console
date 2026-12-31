import { askGeminiJson, TokenUsage } from "./gemini.js";
import { findMore, findParty, readParty } from "./party.js";
import { hasStore } from "./songStore.js";
import { DEFAULT_COUNT, MAX_CANDIDATES, findKnown, findMusic, FoundTrack, stillAvailable, USER_LIMIT } from "./musicSearch.js";

interface ControlRequest {
  searchesLeft?: number; // YouTube searches this user has left today
  prompt?: string;
  currentState?: any;
  music?: any; // a ready-made search from a quick button: skips the first Gemini call
  refill?: any; // the song on air and the latest ones: brings similar music for Auto DJ, instead of a prompt
  party?: any; // type of party and ages of the guests: brings a whole set of songs
  hasSaved?: boolean; // the DJ has a saved list: return the search without running it, so they can choose
  refresh?: unknown; // YouTube ids to check, instead of a prompt
  exclude?: unknown; // YouTube ids already brought, so asking again gives different songs
}

const clean = (text: unknown) => String(text ?? "").replace(/\s+/g, " ").slice(0, 100);

// One short line per deck, and only the mixer controls that were moved: every word here is paid for
const describeDeck = (name: string, deck: any) =>
  deck?.track
    ? `${name}: "${clean(deck.track.title)}" by ${clean(deck.track.artist)}, ${deck.track.genre ? `${clean(deck.track.genre)}, ` : ""}${deck.track.bpm || "?"} BPM, ${deck.isPlaying ? "playing" : "stopped"}, volume ${deck.volume}, pitch ${deck.pitch}`
    : `${name}: empty`;

const describeMixer = (mixer: any = {}) =>
  `Mixer: crossfader ${mixer.crossfader ?? 0}` +
  ["filterA", "filterB", "eqHighA", "eqHighB", "eqMidA", "eqMidB", "eqLowA", "eqLowB"]
    .filter((key) => mixer[key])
    .map((key) => `, ${key} ${mixer[key]}`)
    .join("");

const buildPrompt = (prompt: string, state: any = {}) => `You control a two-deck DJ console. Answer only with JSON:
{"reasoning":string,"actions":[{"target":string,"action":string,"value":any}],"music":null|{"query":string,"count":number,"longMixes":boolean,"deck":"A"|"B"|null,"play":boolean,"match":{"song":string|null,"artist":string|null,"genre":string|null}}}
reasoning: Spanish, at most 15 words, what you are doing.
actions, target deckA|deckB: play, pause, setVolume 0..100, setPitch -10..10, loadTrack (value: title or artist, only for one song the user says is in their library; otherwise use music).
actions, target mixer: setCrossfader -100(A)..100(B), setGainA|setGainB 0..100, setFilterA|setFilterB -50..50, setEqHighA|setEqHighB|setEqMidA|setEqMidB|setEqLowA|setEqLowB -12..12.
music: whenever the user wants music (genre, artist, song, rhythm, mood, era, "more like this"). The console searches YouTube with it, so any song is possible. query: search text for real songs; for "more like this", its genre and era with other artists. count: 1 for one specific song, else ${DEFAULT_COUNT} unless told (max ${MAX_CANDIDATES}). longMixes: only if they want long sets. deck: only if they name one. play: true to hear it ("pon", "reproduce", "quiero escuchar"), false to only bring it. match: only what they named (genre in one or two words; for "more like this" the genre of what is playing), else null. Leave actions empty unless they also ask for mixer changes. music is null if they only want to mix.
${describeDeck("Deck A", state.deckA)}
${describeDeck("Deck B", state.deckB)}
${describeMixer(state.mixer)}
User: ${JSON.stringify(prompt.slice(0, 500))}`;

/** What to search so Auto DJ can go on with the same style and tempo. */
async function planRefill(refill: any, gemini: string, usage: TokenUsage) {
  const title = clean(refill.title);
  const artist = clean(refill.artist);
  const genre = /^youtube$/i.test(refill.genre) ? "" : clean(refill.genre);
  const bpm = Math.round(Number(refill.bpm)) || 0;
  const recent = (Array.isArray(refill.recent) ? refill.recent : []).slice(0, 12).map(clean).join("; ");
  let query = `${genre || artist} ${genre ? "mejores canciones" : "mix"}`;
  try {
    const answer = await askGeminiJson(`A DJ is playing "${title}" by ${artist}${genre ? ` (${genre})` : ""}${bpm ? `, ${bpm} BPM` : ""}. Already played: ${recent || "nothing else"}.
Write one YouTube search for more well-known songs of the same genre, language and tempo: the genre plus two or three other fitting artists. No BPM numbers, no "mix".
Answer only with JSON: {"query":string}`, gemini, 12000, usage);
    if (typeof answer.query === "string" && answer.query.trim()) query = answer.query;
  } catch (err) {
    console.warn("Gemini could not plan the refill, searching by genre:", err);
  }
  return {
    music: { query, count: DEFAULT_COUNT, longMixes: false, deck: null, play: false },
    bpm,
    prompt: `Songs to mix after "${title}" by ${artist}: same genre${genre ? ` (${genre})` : ""}${bpm ? `, close to ${bpm} BPM` : ""}. Not these: ${recent}`,
  };
}

const REFILLING = "Agregando temas parecidos para que no se corte la música.";

const SAYS_SAVED = /bibliotec|\blista|guardad|ya (escuch|son|pas)|library|playlist|saved/i;
const SAYS_NEW = /nuev|\botr[oa]s?\b|distint|diferent|\bnew\b|different/i;
const SAYS_DECK = /deck|plato|bandeja|\blado\b/i;

const plain = (text: unknown) => String(text ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Whether at least one real word of `value` is in what the DJ wrote
const wasSaid = (value: unknown, prompt: string) =>
  plain(value).split(/[^a-z0-9ñ]+/).some((w) => w.length > 2 && plain(prompt).includes(w));

/** Gemini guesses at things nobody said; these three are taken only from the DJ's own words. */
function keepToRequest(result: any, prompt: string) {
  let music = result.music;
  let actions = Array.isArray(result.actions) ? result.actions : [];

  // A song that wasn't said to be in the library has to be searched for
  const load = actions.find((a: any) => a?.action === "loadTrack" && a.value);
  // "Play my list" names no song: any song Gemini loads for it is its own guess
  const namesSong = load && !SAYS_SAVED.test(load.value) && prompt.toLowerCase().includes(String(load.value).toLowerCase());
  // "Salsa from my list" is a style or an artist, unless it is meant for a deck or the library
  const fromList = !SAYS_DECK.test(prompt) && !/bibliotec|library/i.test(prompt);
  if (SAYS_SAVED.test(prompt) && (!namesSong || fromList) && (load || music?.query)) {
    music = music?.query ? music : {
      query: namesSong ? String(load.value) : prompt,
      count: DEFAULT_COUNT,
      deck: null,
      play: true,
      match: namesSong ? { genre: String(load.value) } : null,
    };
    actions = actions.filter((a: any) => a?.action !== "loadTrack" && a?.action !== "play");
  } else if (load && !SAYS_SAVED.test(prompt)) {
    const plays = (a: any) => a?.action === "play" && a.target === load.target;
    music = music?.query ? music : {
      query: String(load.value),
      count: 1,
      deck: load.target === "deckB" ? "B" : "A",
      play: actions.some(plays),
      match: { song: String(load.value) },
    };
    actions = actions.filter((a: any) => a?.action !== "loadTrack" && !plays(a));
  }

  if (music) {
    const source = SAYS_NEW.test(prompt) ? "new" : SAYS_SAVED.test(prompt) ? "saved" : null;
    const said = (value: unknown) => (wasSaid(value, prompt) ? value : null);
    const { song, artist, genre } = music.match || {};
    // From the saved list only what was asked: "play my list" is all of it, not the style Gemini imagines
    const match = source === "saved" ? { song: said(song), artist: said(artist), genre: said(genre) } : music.match;
    music = { ...music, source, match, deck: SAYS_DECK.test(prompt) ? music.deck : null };
  }
  return { ...result, actions, music };
}

export async function runGeminiControl(
  body: ControlRequest,
  keys: { gemini?: string; youtube?: string },
  country?: string // two-letter code, to skip videos blocked where the DJ is
) {
  if (Array.isArray(body.refresh)) {
    if (!keys.youtube) throw new Error("YOUTUBE_API_KEY is not defined in environment variables");
    const ids = body.refresh.filter((id) => typeof id === "string" && /^[\w-]{11}$/.test(id)).slice(0, 200);
    return { available: await stillAvailable(ids, keys.youtube) };
  }
  if (!keys.gemini) throw new Error("GEMINI_API_KEY is not defined in environment variables");
  const usage: TokenUsage = { calls: 0, input: 0, output: 0, searches: 0 };
  if (Number.isFinite(body.searchesLeft)) usage.maxSearches = Math.max(0, Number(body.searchesLeft));

  // Requests for named songs: a whole party, more of it, or what an empty dance floor needs
  const wantsMore = body.refill?.party || body.refill?.need;
  if (body.party || wantsMore) {
    if (!keys.youtube) throw new Error("YOUTUBE_API_KEY is not defined in environment variables");
    const answer = (tracks: FoundTrack[], error: string | null, reasoning = "", blocks: string[] = []) =>
      ({ reasoning, blocks, actions: [], music: { play: !wantsMore, deck: null, tracks, error }, usage });
    const both = { gemini: keys.gemini, youtube: keys.youtube };
    try {
      // Before asking Gemini in vain. With the shared songs there may be enough without searching.
      if (usage.maxSearches === 0 && !hasStore()) throw new Error(USER_LIMIT);
      const { tracks, blocks, reasoning } = wantsMore
        ? { tracks: await findMore(body.refill, both, usage, country), blocks: [], reasoning: "Eligiendo lo que sigue para la pista." }
        : await findParty(readParty(body.party), both, usage, country);
      console.log(`Gemini usage: ${usage.calls} calls, ${usage.input} in, ${usage.output} out`);
      return answer(tracks, tracks.length ? null : "No encontré temas para la fiesta. Prueba con otras opciones.", reasoning, blocks);
    } catch (err: any) {
      console.error("Party search failed:", err);
      // Gemini's errors carry a status; ours are already written for the DJ
      const message = err.status ? "La IA está saturada en este momento. Intenta de nuevo en unos segundos." : err.message;
      return answer([], err.name === "TimeoutError" ? "La búsqueda tardó demasiado. Intenta de nuevo." : message);
    }
  }

  const exclude = new Set(Array.isArray(body.exclude) ? body.exclude.map(String) : []);
  const playing = [body.currentState?.deckA, body.currentState?.deckB].map((d) => clean(d?.track?.title)).filter(Boolean);

  if (body.refill && keys.youtube) {
    const request = { query: "", count: DEFAULT_COUNT, longMixes: false, exclude, playing, bpm: Math.round(Number(body.refill.bpm)) || undefined };
    const tracks = await findKnown(request, { genre: clean(body.refill.genre) }, null, keys.youtube, country);
    if (tracks) return { reasoning: REFILLING, actions: [], music: { play: false, deck: null, tracks, error: null }, usage };
  }

  const refill = body.refill ? await planRefill(body.refill, keys.gemini, usage) : null;
  const prompt = refill?.prompt ?? String(body.prompt || "").trim();

  const result = refill
    ? { reasoning: REFILLING, actions: [], music: refill.music }
    : body.music
    ? { reasoning: "Buscando música nueva para ti.", actions: [], music: body.music }
    : keepToRequest(await askGeminiJson(buildPrompt(prompt, body.currentState), keys.gemini, 28000, usage), prompt);

  const { music } = result;
  if (typeof music?.query !== "string" || !music.query.trim()) return { ...result, music: null, usage };

  if (body.hasSaved && !refill && !body.music && music.source !== "new") {
    return { ...result, music: null, search: { ...music, query: music.query.trim() }, usage };
  }

  const wanted = { play: music.play === true, deck: music.deck === "A" || music.deck === "B" ? music.deck : null };
  let tracks: FoundTrack[] = [];
  let error: string | null = null;
  if (!keys.youtube) {
    error = "Falta configurar YOUTUBE_API_KEY para buscar música en YouTube.";
  } else {
    try {
      const request = {
        query: music.query.trim().slice(0, 150),
        count: Math.max(1, Math.min(MAX_CANDIDATES, Math.round(Number(music.count)) || DEFAULT_COUNT)),
        longMixes: music.longMixes === true,
        bpm: refill?.bpm || undefined,
        playing,
        exclude,
      };
      const known = refill ? null : await findKnown(request, music.match || {}, prompt, keys.youtube, country);
      tracks = known ?? await findMusic(request, prompt, { gemini: keys.gemini, youtube: keys.youtube }, usage, country);
      if (tracks.length === 0) error = "No encontré videos que se puedan reproducir aquí. Prueba con otro pedido.";
    } catch (err: any) {
      console.error("Music search failed:", err);
      error = err.name === "TimeoutError" ? "YouTube tardó demasiado. Intenta de nuevo." : err.message;
    }
  }
  console.log(`Gemini usage: ${usage.calls} calls, ${usage.input} in, ${usage.output} out`);
  return { ...result, music: { ...wanted, tracks, error }, usage };
}
