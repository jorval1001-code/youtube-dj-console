import { DJTrack } from "./types";

/** What a request is about, as far as it can be compared with the songs already saved. */
export interface MusicMatch {
  song?: string | null;
  artist?: string | null;
  genre?: string | null;
}

export interface MusicSearch {
  query: string;
  count: number;
  longMixes: boolean;
  deck: "A" | "B" | null;
  play: boolean;
  source?: "saved" | "new" | null; // set when the DJ already said where to take the music from
  match?: MusicMatch | null;
}

const FILLER = new Set(["de", "del", "en", "el", "la", "los", "las", "y", "the", "ft", "feat"]);

// Lowercase words without accents, filler or plural s: "Cumbias Clásicas" -> ["cumbia", "clasica"]
const words = (text: unknown) =>
  String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !FILLER.has(w))
    .map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));

const hasAll = (wanted: unknown, text: string) => {
  const available = new Set(words(text));
  return words(wanted).every((w) => available.has(w));
};

const GENERIC = new Set(["youtube", "music", "musica"]);

/** Songs that follow each other well: a genre in common and about the same tempo (when both are known). */
export const isSimilar = (a: DJTrack, b: DJTrack) => {
  const genre = new Set(words(a.genre).filter((w) => !GENERIC.has(w)));
  const sameTempo = !a.bpm || !b.bpm || Math.abs(a.bpm / b.bpm - 1) <= 0.12;
  return sameTempo && words(b.genre).some((w) => genre.has(w));
};

export const ALL_GENRES = "All";

/** Whether a song belongs to the genre chosen in the library. The DJ's own files have no genre: they always fit. */
export const isOfGenre = (track: DJTrack, genre: string) =>
  genre === ALL_GENRES || !!track.isLocalFile || track.genre.toLowerCase().includes(genre.toLowerCase());

/** Saved songs that fit the request. With nothing to compare ("pon música") all of them do. */
export const findSaved = (saved: DJTrack[], match: MusicMatch | null | undefined) =>
  saved.filter(
    (t) =>
      hasAll(match?.song, t.title) &&
      hasAll(match?.artist, `${t.artist} ${t.title}`) &&
      hasAll(match?.genre, `${t.genre} ${t.title} ${t.artist}`)
  );

export const shuffle = <T,>(items: T[]): T[] => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};
