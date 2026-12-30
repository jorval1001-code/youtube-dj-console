import { askGeminiJson } from "./gemini.js";
import { findMusic } from "./musicSearch.js";

export async function runGeminiControl(
  currentState: any,
  prompt: string,
  keys: { gemini?: string; youtube?: string },
  country?: string // two-letter code, to skip videos blocked where the DJ is
) {
  if (!keys.gemini) throw new Error("GEMINI_API_KEY is not defined in environment variables");

  const systemPrompt = `You are "Gemini DJ AI Co-Pilot", a professional, smart assistant integrated directly into our virtual DJ console.
Your job is to analyze the current state of the DJ console and output exact, valid control commands to transition, blend, adjust, or mix the tracks according to the user's request.

You MUST respond strictly with a JSON object. Do not include any markdown fences (like \`\`\`json) or extra text.

The JSON response MUST have exactly this schema:
{
  "reasoning": "A short, stylish, and professional explanation in Spanish of what changes you are making and why, e.g. 'Reduciendo la ganancia del Deck A y cruzando progresivamente al Deck B para una transición suave y armónica.'",
  "actions": [
    // A list of actions to perform. You can include multiple actions. Each action must be one of the following:
    { "target": "deckA" | "deckB", "action": "play" | "pause" }
    { "target": "deckA" | "deckB", "action": "setVolume", "value": number } // range [0, 100]
    { "target": "deckA" | "deckB", "action": "setPitch", "value": number } // range [-10, 10]
    { "target": "deckA" | "deckB", "action": "loadTrack", "value": string } // value is the exact title or id of a track to load. ONLY load from the provided track list.
    { "target": "mixer", "action": "setCrossfader", "value": number } // range [-100, 100]
    { "target": "mixer", "action": "setGainA" | "setGainB", "value": number } // range [0, 100]
    { "target": "mixer", "action": "setFilterA" | "setFilterB", "value": number } // range [-50, 50]
    { "target": "mixer", "action": "setEqHighA" | "setEqHighB" | "setEqMidA" | "setEqMidB" | "setEqLowA" | "setEqLowB", "value": number } // range [-12, 12]
  ],
  "music": null | {
    "query": string,       // YouTube search text for real songs: artist, song, genre, mood, rhythm, era...
    "count": number,       // songs to bring: 1 for one specific song, otherwise 8 unless the user says how many (max 15)
    "longMixes": boolean,  // true only if the user wants long sets or compilations
    "deck": "A" | "B" | null, // only if the user names a deck
    "play": boolean        // true if the user wants to hear it ("pon", "reproduce", "quiero escuchar"), false if only to bring or search it
  }
}

Use "music" whenever the user asks for music that is not in the library: a genre, singer, band, song, rhythm, BPM, mood or era.
You CAN bring any song: the console searches YouTube with your query. Then leave "actions" empty unless the user also asks for mixer
changes, never use loadTrack for that music, and make "reasoning" say what you are looking for (you have not seen the results yet).
Use null when the user only wants to mix or adjust what is loaded.

Available tracks in Library:
${JSON.stringify(currentState.library || [])}

Current Deck A State:
- Loaded Track: ${currentState.deckA?.track ? `"${currentState.deckA.track.title}" by ${currentState.deckA.track.artist} (BPM: ${currentState.deckA.track.bpm}, ID: ${currentState.deckA.track.id})` : "None"}
- Is Playing: ${currentState.deckA?.isPlaying || false}
- Current Volume: ${currentState.deckA?.volume || 0}
- Current Pitch: ${currentState.deckA?.pitch || 0}%

Current Deck B State:
- Loaded Track: ${currentState.deckB?.track ? `"${currentState.deckB.track.title}" by ${currentState.deckB.track.artist} (BPM: ${currentState.deckB.track.bpm}, ID: ${currentState.deckB.track.id})` : "None"}
- Is Playing: ${currentState.deckB?.isPlaying || false}
- Current Volume: ${currentState.deckB?.volume || 0}
- Current Pitch: ${currentState.deckB?.pitch || 0}%

Current Mixer State:
- Crossfader: ${currentState.mixer?.crossfader || 0} (-100 to 100, where -100 is pure Deck A, 100 is pure Deck B, 0 is center)
- Gain A: ${currentState.mixer?.gainA || 50} | Gain B: ${currentState.mixer?.gainB || 50}
- Filter A: ${currentState.mixer?.filterA || 0} | Filter B: ${currentState.mixer?.filterB || 0} (-50 to 50, 0 is bypass)
- EQ High A: ${currentState.mixer?.eqHighA || 0} | EQ High B: ${currentState.mixer?.eqHighB || 0} (-12 to 12)
- EQ Mid A: ${currentState.mixer?.eqMidA || 0} | EQ Mid B: ${currentState.mixer?.eqMidB || 0} (-12 to 12)
- EQ Low A: ${currentState.mixer?.eqLowA || 0} | EQ Low B: ${currentState.mixer?.eqLowB || 0} (-12 to 12)

User request: "${prompt || "Haz algo interesante para mezclar estas canciones o recomendar una nueva"}"
`;

  const result = await askGeminiJson(systemPrompt, keys.gemini, 28000);
  const { music } = result;
  if (typeof music?.query !== "string" || !music.query.trim()) return { ...result, music: null };

  const wanted = { play: music.play === true, deck: music.deck === "A" || music.deck === "B" ? music.deck : null };
  if (!keys.youtube) {
    return { ...result, music: { ...wanted, tracks: [], error: "Falta configurar YOUTUBE_API_KEY para buscar música en YouTube." } };
  }
  try {
    const request = {
      query: music.query.trim().slice(0, 150),
      count: Math.max(1, Math.min(15, Math.round(Number(music.count)) || 8)),
      longMixes: music.longMixes === true,
    };
    const tracks = await findMusic(request, prompt, { gemini: keys.gemini, youtube: keys.youtube }, country);
    return { ...result, music: { ...wanted, tracks, error: tracks.length ? null : "No encontré videos que se puedan reproducir aquí. Prueba con otro pedido." } };
  } catch (err: any) {
    console.error("Music search failed:", err);
    return { ...result, music: { ...wanted, tracks: [], error: err.name === "TimeoutError" ? "YouTube tardó demasiado. Intenta de nuevo." : err.message } };
  }
}
