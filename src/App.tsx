import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Smartphone, Disc, Monitor, Settings, Sparkles, Music, HelpCircle, AlertCircle, Search, Laptop, Layers, ArrowUpRight, EyeOff, Eye, Lock, User, Cpu, Send, CheckCircle, Radio, Tv } from "lucide-react";
import { DJTrack } from "./types";
import { Deck } from "./components/Deck";
import { Mixer } from "./components/Mixer";
import { Library } from "./components/Library";
import { History, HistoryEntry } from "./components/History";
import { SYNC_CHANNEL } from "./components/ExternalPlayerView";
import { calculatePlaybackRate } from "./playbackRate";
import { IS_TV } from "./tv";
import { hideCaptions } from "./captions";
import { leaveProfile, profileKey } from "./profiles";
import { LockedPhoneLink } from "./components/LockedPhoneLink";
import { DanceFloor, FloorNeed } from "./components/DanceFloor";
import { SEARCHES_PER_DAY, addSearches, searchesUsed } from "./searches";
import { PartyQuestion } from "./components/PartyQuestion";
import { Party, isPartyRequest } from "./party";
import { FullscreenButton } from "./components/FullscreenButton";
import { setBusy } from "./update";
import { HolidayGreeting, HolidayLights, SantaHat, Snow } from "./components/Holiday";
import { ALL_GENRES, MusicSearch, findSaved, isOfGenre, isSimilar, shuffle } from "./savedList";

const LS_PLAYBACK_HISTORY_KEY = "ytdj_playback_history";
const MAX_HISTORY_ENTRIES = 60;
const LS_CUSTOM_TRACKS_KEY = "ytdj_custom_tracks";
const LS_ORDER_KEY = "ytdj_library_order"; // set once the library has been put oldest first
const LS_PLAYED_KEY = "ytdj_played_tracks";
const LS_RATINGS_KEY = "ytdj_ratings";
const LS_GENRE_OVERRIDES_KEY = "ytdj_genre_overrides";
const PLAYED_AFTER_MS = 10000; // a song joins the saved list after sounding this long
const MAX_AI_TRACKS = 200;
const AI_TRACK_REFRESH_MS = 24 * 60 * 60 * 1000;
const AI_TRACK_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
type AiRequest = { prompt: string; music?: object; refill?: object; party?: Party };
const isFreshTrack = (t: DJTrack) => !t.addedAt || Date.now() - t.addedAt < AI_TRACK_MAX_AGE_MS;

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: (() => void) | undefined;
  }
}

// =========================================================================
//                   MAIN WORKSPACE APPLICATION
// =========================================================================
export default function App({ profileName }: { profileName: string }) {
  // --- Gemini DJ AI Co-Pilot States ---
  const [showAiCopilot, setShowAiCopilot] = useState(false);
  const [geminiPrompt, setGeminiPrompt] = useState("");
  const [aiPending, setAiPending] = useState<string[]>([]); // requests running or waiting, oldest first
  const isGeminiLoading = aiPending.length > 0;
  const [aiToast, setAiToast] = useState<{ text: string; isError: boolean } | null>(null);
  const aiToastTimerRef = useRef<number | undefined>(undefined);
  const aiQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [geminiResponse, setGeminiResponse] = useState<{ reasoning: string; actions: any[]; music?: { tracks: DJTrack[]; error: string | null } | null; usage?: { calls: number; input: number; output: number } } | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [geminiHistory, setGeminiHistory] = useState<Array<{ prompt: string; reasoning: string; timestamp: string }>>([]);

  const [isYTApiReady, setIsYTApiReady] = useState(false);
  const [isYTApiLoading, setIsYTApiLoading] = useState(true);

  // Deck A State
  const [trackA, setTrackA] = useState<DJTrack | null>(null);
  const [isPlayingA, setIsPlayingA] = useState(false);
  const [videoErrorA, setVideoErrorA] = useState(false);
  const [volA, setVolA] = useState(80);
  const [gainA, setGainA] = useState(50);
  const [eqHighA, setEqHighA] = useState(0);
  const [eqMidA, setEqMidA] = useState(0);
  const [eqLowA, setEqLowA] = useState(0);
  const [filterA, setFilterA] = useState(0);
  const [cueA, setCueA] = useState(false);
  const [pitchA, setPitchA] = useState(0);

  // Deck B State
  const [trackB, setTrackB] = useState<DJTrack | null>(null);
  const [isPlayingB, setIsPlayingB] = useState(false);
  const [videoErrorB, setVideoErrorB] = useState(false);
  const [volB, setVolB] = useState(80);
  const [gainB, setGainB] = useState(50);
  const [eqHighB, setEqHighB] = useState(0);
  const [eqMidB, setEqMidB] = useState(0);
  const [eqLowB, setEqLowB] = useState(0);
  const [filterB, setFilterB] = useState(0);
  const [cueB, setCueB] = useState(false);
  const [pitchB, setPitchB] = useState(0);

  // Master State
  const [crossfader, setCrossfader] = useState(0); // -100 to 100
  const [masterVolume, setMasterVolume] = useState(80);

  // --- Playback History (persisted locally so it survives page reloads) ---
  const [playbackHistory, setPlaybackHistory] = useState<HistoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem(profileKey(LS_PLAYBACK_HISTORY_KEY));
      return raw ? (JSON.parse(raw) as HistoryEntry[]).filter((e) => isFreshTrack(e.track)) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try { localStorage.setItem(profileKey(LS_PLAYBACK_HISTORY_KEY), JSON.stringify(playbackHistory)); } catch {}
  }, [playbackHistory]);

  const recordHistoryEntry = (track: DJTrack, deck: "A" | "B") => {
    const entry: HistoryEntry = {
      entryId: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      track,
      deck,
      playedAt: Date.now(),
    };
    setPlaybackHistory((prev) => [entry, ...prev].slice(0, MAX_HISTORY_ENTRIES));
  };

  const handleEditHistoryEntry = (entryId: string, changes: Partial<DJTrack>) => {
    setPlaybackHistory((prev) =>
      prev.map((e) => (e.entryId === entryId ? { ...e, track: { ...e.track, ...changes } } : e))
    );
  };

  const handleDeleteHistoryEntry = (entryId: string) => {
    setPlaybackHistory((prev) => prev.filter((e) => e.entryId !== entryId));
  };

  const handleClearHistory = () => setPlaybackHistory([]);

  // --- Library: the DJ's own links and the music brought by the AI ---
  const [customTracks, setCustomTracks] = useState<DJTrack[]>(() => {
    try {
      const tracks = (JSON.parse(localStorage.getItem(profileKey(LS_CUSTOM_TRACKS_KEY)) || "[]") as DJTrack[]).filter(isFreshTrack);
      if (localStorage.getItem(profileKey(LS_ORDER_KEY))) return tracks;
      // Libraries saved before had the latest songs on top
      const added = (t: DJTrack) => t.addedAt ?? (Number(t.id.replace("custom-", "")) || 0);
      return tracks.sort((a, b) => added(a) - added(b));
    } catch {
      return [];
    }
  });
  // Genres corrected by the DJ in the track table, by track id
  const [genreOverrides, setGenreOverrides] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem(profileKey(LS_GENRE_OVERRIDES_KEY)) || "{}"); } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem(profileKey(LS_GENRE_OVERRIDES_KEY), JSON.stringify(genreOverrides)); } catch {}
  }, [genreOverrides]);
  const libraryTracks = useMemo(
    () => customTracks.map((t) => (genreOverrides[t.id] === undefined ? t : { ...t, genre: genreOverrides[t.id] })),
    [customTracks, genreOverrides]
  );
  // Genre chosen in the library: what the list shows and what Auto DJ plays
  const [selectedGenre, setSelectedGenre] = useState(ALL_GENRES);
  const isWanted = (t: DJTrack) => isOfGenre(t, selectedGenre);

  useEffect(() => {
    try {
      localStorage.setItem(profileKey(LS_CUSTOM_TRACKS_KEY), JSON.stringify(customTracks));
      localStorage.setItem(profileKey(LS_ORDER_KEY), "oldest-first");
    } catch {}
  }, [customTracks]);

  const hasWork = !!trackA || !!trackB || isGeminiLoading || !!geminiPrompt;
  useEffect(() => setBusy(hasWork), [hasWork]);

  // --- Saved list: every song that has been played, by id, with when it last was ---
  const [playedAt, setPlayedAt] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(profileKey(LS_PLAYED_KEY));
      if (saved) return JSON.parse(saved);
    } catch {}
    return Object.fromEntries([...playbackHistory].reverse().map((e) => [e.track.id, e.playedAt]));
  });
  // What worked on the dance floor (1) and what didn't (-1), by track id. Auto DJ avoids the latter.
  const [ratings, setRatings] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem(profileKey(LS_RATINGS_KEY)) || "{}"); } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem(profileKey(LS_RATINGS_KEY), JSON.stringify(ratings)); } catch {}
  }, [ratings]);
  const isDisliked = (t: DJTrack) => ratings[t.id] === -1;
  const savedTracks = libraryTracks.filter((t) => playedAt[t.id]); // in the library's order

  useEffect(() => {
    try { localStorage.setItem(profileKey(LS_PLAYED_KEY), JSON.stringify(playedAt)); } catch {}
  }, [playedAt]);

  const forgetPlayed = (id: string) =>
    setPlayedAt((prev) => {
      const { [id]: _, ...rest } = prev;
      return rest;
    });

  // YouTube data may be kept for 30 days unless it is checked again, so check it daily.
  // This also drops the videos that were taken down.
  useEffect(() => {
    const due = customTracks.filter((t) => t.addedAt && Date.now() - t.addedAt > AI_TRACK_REFRESH_MS);
    if (due.length === 0) return;
    fetch("/api/gemini-control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: due.map((t) => t.youtubeId) }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!Array.isArray(data?.available)) return; // try again next time
        const checked = new Set(due.map((t) => t.id));
        const available = new Set(data.available);
        setCustomTracks((prev) =>
          prev
            .filter((t) => !checked.has(t.id) || available.has(t.youtubeId))
            .map((t) => (checked.has(t.id) ? { ...t, addedAt: Date.now() } : t))
        );
      })
      .catch(() => {});
  }, []);

  // --- Auto DJ (continuous automatic mixing) States ---
  const [isAutoDjOn, setIsAutoDjOn] = useState(false);
  const [autoDjStatus, setAutoDjStatus] = useState("");
  const autoDjActiveDeckRef = useRef<"A" | "B" | null>(null);
  const autoDjTransitioningRef = useRef(false);
  const autoDjPlaylistRef = useRef<DJTrack[]>([]); // music brought by the AI, played in order first
  const autoDjHasPlaylistRef = useRef(false); // playing what was asked for: when it runs out the AI brings more
  const partyStartRef = useRef(0);
  const autoDjPartyRef = useRef<Party | null>(null); // the party being played: the AI goes on with it
  const autoDjMixNowRef = useRef(false); // the DJ asked for new music: don't wait for the song to end
  const autoDjPlayedIdsRef = useRef<Set<string>>(new Set()); // oldest first
  const autoDjFailedIdsRef = useRef<Set<string>>(new Set()); // videos that gave an error
  const autoDjRefillRef = useRef({ pending: false, nextAt: 0 }); // asking the AI for more songs
  const autoDjCrossfadeTimerRef = useRef<number | null>(null);
  const autoDjTickRef = useRef<() => void>(() => {});
  const autoDjErrorRef = useRef<(deck: "A" | "B") => void>(() => {});
  // Track the DJ chose as next while Auto DJ is on. `cued` = already loaded on the free deck.
  // `isAutomatic` = picked by Auto DJ, not by the DJ.
  const autoDjQueuedRef = useRef<{ track: DJTrack; cued: boolean; isAutomatic?: boolean } | null>(null);

  const AUTO_DJ_LEAD_SECONDS = 20; // start transition when this many seconds remain
  const AUTO_DJ_CROSSFADE_MS = 8000; // duration of the automatic crossfade
  const AUTO_DJ_MIN_UPCOMING = 2; // with fewer similar songs left, the AI brings more
  const AUTO_DJ_REFILL_EVERY_MS = 3 * 60 * 1000; // at most one search in this time: there are 100 a day
  const AUTO_DJ_REFILL_RETRY_MS = 5 * 60 * 1000;
  const AUTO_DJ_START_TIMEOUT_MS = 12000; // give up on a track that hasn't started by then

  // Multi-Screen Control Modes
  const [screenModeA, setScreenModeA] = useState<'local' | 'external'>('local');
  const [screenModeB, setScreenModeB] = useState<'local' | 'external'>('local');
  const [popoutNotice, setPopoutNotice] = useState<string | null>(null);
  const popoutTimerRef = useRef<number | undefined>(undefined); // waiting for a new screen to answer
  const popoutClosedTimersRef = useRef<{ A?: number; B?: number }>({});
  const popoutMessageRef = useRef<(data: any) => void>(() => {});

  // Time / Duration states mirrored from external player (if screenMode is external)
  const [currentTimeA, setCurrentTimeA] = useState(0);
  const [durationA, setDurationA] = useState(0);
  const [currentTimeB, setCurrentTimeB] = useState(0);
  const [durationB, setDurationB] = useState(0);

  // Player references
  const playersRef = useRef<{ A: any; B: any }>({ A: null, B: null });
  const channelRef = useRef<BroadcastChannel | null>(null);
  const ytPlayersRef = useRef<{ A: any; B: any }>({ A: null, B: null }); // kept while a deck plays local music
  // Requests made before a YouTube player finished starting up, applied in its onReady
  const pendingPlayRef = useRef({ A: false, B: false });
  const pendingLoadRef = useRef<Record<"A" | "B", { videoId: string; startSeconds: number } | null>>({ A: null, B: null });
  // Latest values for timers, which would otherwise see the state from when they were created
  const liveRef = useRef({ playing: { A: false, B: false }, mode: { A: "local", B: "local" }, track: { A: null as DJTrack | null, B: null as DJTrack | null } });
  liveRef.current = {
    playing: { A: isPlayingA, B: isPlayingB },
    mode: { A: screenModeA, B: screenModeB },
    track: { A: trackA, B: trackB },
  };

  // Emergency local MP3 playback (offline fallback when YouTube streaming is unavailable)
  const emergencyAudioRefA = useRef<HTMLAudioElement | null>(null);
  const emergencyAudioRefB = useRef<HTMLAudioElement | null>(null);

  // Local music queue per deck. Refs (not state) because the <audio> "ended" handler and the
  // lock-screen buttons must read it synchronously while the phone is locked.
  const localQueueRef = useRef<Record<"A" | "B", { files: File[]; index: number }>>({
    A: { files: [], index: -1 },
    B: { files: [], index: -1 },
  });

  const getLocalAudio = (deck: "A" | "B") =>
    deck === "A" ? emergencyAudioRefA.current : emergencyAudioRefB.current;

  const hasLocalTrack = (deck: "A" | "B", offset: number) => {
    const { files, index } = localQueueRef.current[deck];
    return index + offset >= 0 && index + offset < files.length;
  };

  // Cleans up a deck's local <audio> element and queue, and frees its Blob URL
  const teardownEmergencyAudio = (deck: "A" | "B") => {
    localQueueRef.current[deck] = { files: [], index: -1 };
    const audioEl = getLocalAudio(deck);
    if (audioEl) {
      audioEl.pause();
      if (audioEl.src) {
        URL.revokeObjectURL(audioEl.src);
        audioEl.removeAttribute("src");
        audioEl.load();
      }
    }
  };

  // Plays queue item `index` on the deck's existing <audio> element. This must stay synchronous
  // (no timers, no awaits) and must reuse the same element: with the phone locked, mobile
  // browsers may refuse play() on a new element or outside the "ended"/Media Session handler.
  const playLocalTrack = (deck: "A" | "B", index: number) => {
    const audioEl = getLocalAudio(deck);
    const queue = localQueueRef.current[deck];
    const file = queue.files[index];
    if (!audioEl || !file) return;

    queue.index = index;
    const previousUrl = audioEl.src;
    audioEl.src = URL.createObjectURL(file);
    if (previousUrl) URL.revokeObjectURL(previousUrl);

    const localTrack: DJTrack = {
      id: `local-${Date.now()}-${index}`,
      title: file.name.replace(/\.[^/.]+$/, ""),
      artist: queue.files.length > 1 ? `Música local (${index + 1}/${queue.files.length})` : "Música local",
      bpm: 0,
      genre: "Local",
      duration: "--:--",
      youtubeId: "",
      isLocalFile: true,
    };
    const setTrack = deck === "A" ? setTrackA : setTrackB;
    const setTime = deck === "A" ? setCurrentTimeA : setCurrentTimeB;
    const setDuration = deck === "A" ? setDurationA : setDurationB;
    setTrack(localTrack);
    setTime(0);
    setDuration(0);

    audioEl.play().catch((err) => {
      // AbortError only means another track replaced this one before it started
      if (err?.name !== "AbortError") {
        console.warn(`Local playback did not start on Deck ${deck}:`, err);
        if (audioEl.paused) (deck === "A" ? setIsPlayingA : setIsPlayingB)(false);
      }
    });
  };

  // Next/previous within the local queue. Like other players, "previous" restarts the song
  // unless it has only just begun.
  const skipLocalTrack = (deck: "A" | "B", direction: 1 | -1) => {
    const audioEl = getLocalAudio(deck);
    if (!audioEl) return;
    if (direction === -1 && (audioEl.currentTime > 3 || !hasLocalTrack(deck, -1))) {
      audioEl.currentTime = 0;
      return;
    }
    if (hasLocalTrack(deck, direction)) {
      playLocalTrack(deck, localQueueRef.current[deck].index + direction);
    }
  };

  // Wraps a plain <audio> element behind the same method surface the app already
  // uses for YT.Player instances, so every existing control (play/pause, seek,
  // volume, pitch, hot cues, loops, crossfader) keeps working unchanged.
  const createLocalAudioAdapter = (audioEl: HTMLAudioElement, deckId: "A" | "B") => {
    const setPlaying = deckId === "A" ? setIsPlayingA : setIsPlayingB;
    const advanceOrStop = () => {
      if (hasLocalTrack(deckId, 1)) {
        playLocalTrack(deckId, localQueueRef.current[deckId].index + 1);
      } else {
        setPlaying(false);
      }
    };
    audioEl.onplay = () => setPlaying(true);
    // Reaching the end also fires "pause"; let onended decide so the lock-screen
    // player doesn't flicker to paused between songs.
    audioEl.onpause = () => { if (!audioEl.ended) setPlaying(false); };
    audioEl.onended = advanceOrStop;
    audioEl.onerror = () => { if (audioEl.getAttribute("src")) advanceOrStop(); }; // skip unreadable files

    return {
      __isLocalAudio: true,
      playVideo: () => { audioEl.play().catch(() => {}); },
      pauseVideo: () => audioEl.pause(),
      stopVideo: () => { audioEl.pause(); try { audioEl.currentTime = 0; } catch {} },
      seekTo: (seconds: number) => { try { audioEl.currentTime = seconds; } catch {} },
      setVolume: (vol: number) => { audioEl.volume = Math.max(0, Math.min(100, vol)) / 100; },
      setPlaybackRate: (rate: number) => {
        audioEl.defaultPlaybackRate = rate; // survives the src change to the next song
        audioEl.playbackRate = rate;
      },
      getCurrentTime: () => audioEl.currentTime || 0,
      getDuration: () => (isFinite(audioEl.duration) ? audioEl.duration : 0) || 0,
      loadVideoById: () => { /* no-op: local files are swapped via playLocalTrack */ },
    };
  };

  // Loads one or more local audio files into a deck as a queue, replacing whatever was there
  const handleEmergencyFilesSelected = (deck: "A" | "B", files: File[]) => {
    const audioEl = getLocalAudio(deck);
    if (!audioEl || files.length === 0) return;

    // Local Blob URLs don't survive in a popped-out window — force the deck back to local screen mode
    if (liveRef.current.mode[deck] === "external") broadcastMessage({ type: "EJECT", deckId: deck });
    setDeckMode(deck, "local");
    if (deck === "A") setVideoErrorA(false); else setVideoErrorB(false);

    // Tear down whatever was previously loaded on this deck (YT player or prior local files)
    const existingPlayer = playersRef.current[deck];
    if (existingPlayer && typeof existingPlayer.stopVideo === "function") {
      try { existingPlayer.stopVideo(); } catch {}
    }
    teardownEmergencyAudio(deck);

    const adapter = createLocalAudioAdapter(audioEl, deck);
    adapter.setVolume(calculateEffectiveVolume(deck, crossfader, deck === "A" ? volA : volB, masterVolume));
    adapter.setPlaybackRate(calculatePlaybackRate(deck === "A" ? pitchA : pitchB));
    playersRef.current[deck] = adapter;

    localQueueRef.current[deck] = { files, index: -1 };
    playLocalTrack(deck, 0);
  };

  // Load YouTube IFrame API script dynamically for integrated players
  useEffect(() => {
    if (window.YT && window.YT.Player) {
      setIsYTApiReady(true);
      setIsYTApiLoading(false);
      return;
    }

    window.onYouTubeIframeAPIReady = () => {
      setIsYTApiReady(true);
      setIsYTApiLoading(false);
    };

    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    // Offline: still show the console so local music can be used
    tag.onerror = () => setIsYTApiLoading(false);
    const firstScriptTag = document.getElementsByTagName("script")[0];
    if (firstScriptTag && firstScriptTag.parentNode) {
      firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
    } else {
      document.body.appendChild(tag);
    }

    return () => {
      window.onYouTubeIframeAPIReady = undefined;
    };
  }, []);

  // Broadcast Message helper
  const broadcastMessage = (msg: any) => {
    if (channelRef.current) {
      channelRef.current.postMessage(msg);
    }
  };

  const setDeckMode = (deck: "A" | "B", mode: "local" | "external") => {
    liveRef.current.mode[deck] = mode; // effective immediately for player events and timers
    (deck === "A" ? setScreenModeA : setScreenModeB)(mode);
  };

  const showPopoutNotice = (message: string) => {
    setPopoutNotice(message);
    window.setTimeout(() => setPopoutNotice(null), 8000);
  };

  const sendLoadToPopout = (deck: "A" | "B", track: DJTrack, time: number, play: boolean) => {
    broadcastMessage({
      type: "LOAD",
      deckId: deck,
      track,
      time,
      play,
      volume: calculateEffectiveVolume(deck, crossfader, deck === "A" ? volA : volB, masterVolume),
      pitch: deck === "A" ? pitchA : pitchB,
    });
  };

  // Opens a pop-out screen. The decks keep playing here until that screen says it is READY,
  // so a blocked or slow window never leaves a deck silent.
  const openPopout = (screen: "A" | "B" | "dual") => {
    const popup = window.open(
      `${window.location.origin}${window.location.pathname}?player=${screen}`,
      `dj_player_${screen}`,
      screen === "dual" ? "width=1200,height=600" : "width=800,height=520"
    );
    window.clearTimeout(popoutTimerRef.current);
    if (!popup) {
      showPopoutNotice("El navegador bloqueó la ventana. Permite las ventanas emergentes para esta página e inténtalo de nuevo.");
      return;
    }
    popoutTimerRef.current = window.setTimeout(() => {
      showPopoutNotice("La pantalla externa no respondió. Los decks siguen sonando en la consola.");
    }, 15000);
  };

  // A screen is ready: hand the deck over with its track, position, volume and play state
  const connectPopout = (deck: "A" | "B") => {
    window.clearTimeout(popoutTimerRef.current);
    window.clearTimeout(popoutClosedTimersRef.current[deck]);
    const track = deck === "A" ? trackA : trackB;
    if (track?.isLocalFile) return; // local files only exist in this window

    const playing = liveRef.current.playing[deck] || pendingPlayRef.current[deck];
    const time = getDeckProgress(deck).time || (deck === "A" ? currentTimeA : currentTimeB);
    if (liveRef.current.mode[deck] === "local") {
      setDeckMode(deck, "external");
      pendingPlayRef.current[deck] = false;
      const player = playersRef.current[deck];
      if (typeof player?.pauseVideo === "function") player.pauseVideo();
    }
    if (track) {
      (deck === "A" ? setCurrentTimeA : setCurrentTimeB)(time);
      sendLoadToPopout(deck, track, time, playing);
    }
  };

  // Brings a deck back to the console and carries on from the same point
  const returnToConsole = (deck: "A" | "B", playing = liveRef.current.playing[deck]) => {
    if (liveRef.current.mode[deck] === "local") return;
    const track = deck === "A" ? trackA : trackB;
    broadcastMessage({ type: "EJECT", deckId: deck });
    setDeckMode(deck, "local");
    if (track) {
      initYTPlayer(deck, track.youtubeId, !playing, deck === "A" ? currentTimeA : currentTimeB);
      if (playing) startDeck(deck);
    }
  };

  const handlePopoutMessage = (data: any) => {
    const deck = data.deckId as "A" | "B";
    if (data.type === "READY") {
      connectPopout(deck);
      return;
    }
    if (!["PLAYER_STATE", "ERROR", "CLOSED"].includes(data.type) || liveRef.current.mode[deck] !== "external") return;

    const track = deck === "A" ? trackA : trackB;
    if (data.type === "PLAYER_STATE") {
      if (data.payload.trackId !== track?.id) return; // still reporting the previous track
      (deck === "A" ? setIsPlayingA : setIsPlayingB)(data.payload.isPlaying);
      (deck === "A" ? setCurrentTimeA : setCurrentTimeB)(data.payload.currentTime);
      (deck === "A" ? setDurationA : setDurationB)(data.payload.duration);
    } else if (data.type === "ERROR") {
      if (data.trackId !== track?.id) return;
      (deck === "A" ? setVideoErrorA : setVideoErrorB)(true);
      (deck === "A" ? setIsPlayingA : setIsPlayingB)(false);
      autoDjErrorRef.current(deck);
    } else {
      // Closed, or just reloading: a reload announces itself again within a moment
      // The screen knows best whether it was playing; its last PLAYER_STATE may be older
      liveRef.current.playing[deck] = data.playing;
      (deck === "A" ? setIsPlayingA : setIsPlayingB)(data.playing);
      window.clearTimeout(popoutClosedTimersRef.current[deck]);
      popoutClosedTimersRef.current[deck] = window.setTimeout(() => returnToConsoleRef.current(deck, data.playing), 1200);
    }
  };

  // Always call the latest render's handlers; the channel itself stays open so no message is lost
  const returnToConsoleRef = useRef(returnToConsole);
  useEffect(() => {
    popoutMessageRef.current = handlePopoutMessage;
    returnToConsoleRef.current = returnToConsole;
  });

  useEffect(() => {
    const channel = new BroadcastChannel(SYNC_CHANNEL);
    channelRef.current = channel;
    channel.onmessage = (event) => popoutMessageRef.current(event.data);
    channel.postMessage({ type: "PING" }); // screens left open from before a reload answer READY
    return () => channel.close();
  }, []);

  useEffect(() => {
    if (screenModeA === "external") broadcastMessage({ type: "SET_PITCH", deckId: "A", pitch: pitchA });
  }, [pitchA, screenModeA]);

  useEffect(() => {
    if (screenModeB === "external") broadcastMessage({ type: "SET_PITCH", deckId: "B", pitch: pitchB });
  }, [pitchB, screenModeB]);

  // Volume curve math
  const calculateEffectiveVolume = (
    deckId: "A" | "B",
    cf: number,
    chVol: number,
    mstVol: number
  ) => {
    let cfFactor = 1;
    if (deckId === "A" && cf > 0) {
      cfFactor = 1 - cf / 100;
    } else if (deckId === "B" && cf < 0) {
      cfFactor = 1 + cf / 100;
    }

    // Apply scaling
    const result = (chVol / 100) * cfFactor * (mstVol / 100) * 100;
    return Math.max(0, Math.min(100, result));
  };

  // Sync Effective Volumes to YouTube players when anything changes
  const updateVolumes = () => {
    const volEffA = calculateEffectiveVolume("A", crossfader, volA, masterVolume);
    const volEffB = calculateEffectiveVolume("B", crossfader, volB, masterVolume);

    if (screenModeA === "local" && playersRef.current.A && typeof playersRef.current.A.setVolume === "function") {
      playersRef.current.A.setVolume(volEffA);
    } else if (screenModeA === "external") {
      broadcastMessage({ type: "SET_VOLUME", deckId: "A", volume: volEffA });
    }

    if (screenModeB === "local" && playersRef.current.B && typeof playersRef.current.B.setVolume === "function") {
      playersRef.current.B.setVolume(volEffB);
    } else if (screenModeB === "external") {
      broadcastMessage({ type: "SET_VOLUME", deckId: "B", volume: volEffB });
    }
  };

  useEffect(() => {
    updateVolumes();
  }, [crossfader, volA, volB, masterVolume, trackA, trackB, screenModeA, screenModeB]);

  // Media Session: lock-screen "now playing" card and buttons, following whichever deck is
  // loudest in the mix. Local files keep playing with the phone locked. YouTube decks do not:
  // YouTube stops embedded players that aren't on screen, and its API policies forbid
  // background playback, so for those we keep the screen awake instead (see below).
  const lastActiveDeckRef = useRef<"A" | "B" | null>(null);
  // Only which deck is louder matters: redoing the card at every crossfader step makes TVs stutter
  const isALouder = () =>
    calculateEffectiveVolume("A", crossfader, volA, masterVolume) >= calculateEffectiveVolume("B", crossfader, volB, masterVolume);
  const louderDeck = isPlayingA && isPlayingB ? (isALouder() ? "A" : "B") : null;
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;

    let activeDeck: "A" | "B" | null = null;
    if (louderDeck) activeDeck = louderDeck;
    else if (isPlayingA) activeDeck = "A";
    else if (isPlayingB) activeDeck = "B";
    if (activeDeck) lastActiveDeckRef.current = activeDeck;

    // While paused, stay on the deck that was playing so "play" resumes the right one
    const lastDeck = lastActiveDeckRef.current;
    const lastDeckLoaded = lastDeck === "A" ? trackA : lastDeck === "B" ? trackB : null;
    const displayDeck = activeDeck ?? (lastDeckLoaded ? lastDeck : trackA ? "A" : trackB ? "B" : null);
    const displayTrack = displayDeck === "A" ? trackA : displayDeck === "B" ? trackB : null;

    if (displayTrack) {
      const artwork = displayTrack.isLocalFile
        ? [{ src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }]
        : [
            { src: `https://img.youtube.com/vi/${displayTrack.youtubeId}/hqdefault.jpg`, sizes: "480x360", type: "image/jpeg" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          ];

      session.metadata = new MediaMetadata({
        title: displayTrack.title,
        artist: displayTrack.artist,
        album: "YouTube DJ Console",
        artwork,
      });
    } else {
      session.metadata = null;
    }

    session.playbackState = activeDeck ? "playing" : displayTrack ? "paused" : "none";

    // Some browsers throw on actions they don't support
    const setAction = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try { session.setActionHandler(action, handler); } catch {}
    };

    setAction("play", () => {
      if (displayDeck && !activeDeck) handlePlayPause(displayDeck);
    });
    setAction("pause", () => {
      if (isPlayingA) handlePlayPause("A");
      if (isPlayingB) handlePlayPause("B");
    });

    const audioEl = displayDeck && displayTrack?.isLocalFile ? getLocalAudio(displayDeck) : null;
    const updatePosition = () => {
      try {
        if (audioEl && isFinite(audioEl.duration) && audioEl.duration > 0) {
          session.setPositionState({
            duration: audioEl.duration,
            playbackRate: audioEl.playbackRate,
            position: Math.min(audioEl.currentTime, audioEl.duration),
          });
        } else {
          session.setPositionState();
        }
      } catch {}
    };
    const positionEvents = ["loadedmetadata", "play", "pause", "seeked", "ratechange"];

    if (audioEl && displayDeck) {
      setAction("previoustrack", () => skipLocalTrack(displayDeck, -1));
      setAction("nexttrack", hasLocalTrack(displayDeck, 1) ? () => skipLocalTrack(displayDeck, 1) : null);
      setAction("seekto", (details) => {
        if (details.seekTime !== undefined) audioEl.currentTime = details.seekTime;
      });
      positionEvents.forEach((name) => audioEl.addEventListener(name, updatePosition));
    }
    updatePosition();

    return () => {
      (["play", "pause", "previoustrack", "nexttrack", "seekto"] as const).forEach((a) => setAction(a, null));
      if (audioEl) positionEvents.forEach((name) => audioEl.removeEventListener(name, updatePosition));
    };
  }, [trackA, trackB, isPlayingA, isPlayingB, louderDeck, screenModeA, screenModeB]);

  // Keep the screen awake while a YouTube deck plays on this page, so the phone doesn't
  // auto-lock mid-song and cut the video. Local music doesn't need it.
  const isYouTubePlaying =
    (isPlayingA && !!trackA && !trackA.isLocalFile && screenModeA === "local") ||
    (isPlayingB && !!trackB && !trackB.isLocalFile && screenModeB === "local");

  useEffect(() => {
    if (!isYouTubePlaying || !("wakeLock" in navigator)) return;
    let cancelled = false;
    let sentinel: WakeLockSentinel | null = null;

    const acquire = async () => {
      if (document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) lock.release().catch(() => {});
        else sentinel = lock;
      } catch (err) {
        console.warn("Screen wake lock unavailable:", err); // e.g. battery saver
      }
    };

    acquire();
    // The browser drops the lock whenever the page is hidden; take it again on return
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      sentinel?.release().catch(() => {});
    };
  }, [isYouTubePlaying]);

  // If locking the phone cut a YouTube deck, explain why when the user comes back
  const [showLockNotice, setShowLockNotice] = useState(false);
  const isYouTubePlayingRef = useRef(false);
  isYouTubePlayingRef.current = isYouTubePlaying;
  useEffect(() => {
    let wasPlaying = false;
    let timer: number | undefined;
    const onVisibilityChange = () => {
      window.clearTimeout(timer);
      if (document.visibilityState === "hidden") {
        wasPlaying = isYouTubePlayingRef.current;
      } else if (wasPlaying) {
        // Give the player a moment to report its real state
        timer = window.setTimeout(() => {
          if (!isYouTubePlayingRef.current) setShowLockNotice(true);
        }, 700);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  // Tracks chosen by the DJ (library, preview, history, copilot). With Auto DJ on, a track for
  // the free deck becomes the next one in the mix instead of being overwritten by Auto DJ.
  const handleLoadTrack = (track: DJTrack, deck: "A" | "B") => {
    const leadDeck = autoDjActiveDeckRef.current;
    if (!leadDeck) {
      loadTrackToDeck(track, deck);
      return;
    }

    autoDjPlayedIdsRef.current.add(track.id);
    if (autoDjTransitioningRef.current) {
      // Both decks are in the mix right now; load it as soon as one is free
      autoDjQueuedRef.current = { track, cued: false };
      setAutoDjStatus(`Auto DJ: "${track.title}" sonará después de la mezcla actual.`);
    } else if (deck === leadDeck) {
      loadTrackToDeck(track, deck);
      window.setTimeout(() => startDeck(deck), 300);
      setAutoDjStatus(`Auto DJ: Deck ${deck} en vivo con "${track.title}".`);
    } else {
      autoDjQueuedRef.current = { track, cued: true };
      loadTrackToDeck(track, deck, true);
      setAutoDjStatus(`Auto DJ: siguiente tema "${track.title}" listo en Deck ${deck}.`);
    }
  };

  // Starts a deck (never toggles), waiting for its player if it is still loading
  const startDeck = (deck: "A" | "B") => {
    if (liveRef.current.mode[deck] === "external") {
      broadcastMessage({ type: "PLAY", deckId: deck }); // isPlaying follows from PLAYER_STATE
      return;
    }
    const player = playersRef.current[deck];
    if (typeof player?.playVideo === "function") player.playVideo();
    else pendingPlayRef.current[deck] = true;
  };

  // Construct or Load video into Player A or B. `cueOnly` leaves it ready without playing.
  const loadTrackToDeck = (track: DJTrack, deck: "A" | "B", cueOnly = false) => {
    recordHistoryEntry(track, deck);
    pendingPlayRef.current[deck] = false;
    if (deck === "A") {
      setTrackA(track);
      setIsPlayingA(false);
      setVideoErrorA(false);
      setCurrentTimeA(0);
      setDurationA(0);
      if (screenModeA === "local") {
        if (!isYTApiReady) {
          alert("YouTube API no está lista todavía. Por favor, espera un segundo.");
          return;
        }
        setTimeout(() => initYTPlayer("A", track.youtubeId, cueOnly), 150);
      } else {
        sendLoadToPopout("A", track, 0, !cueOnly);
      }
    } else {
      setTrackB(track);
      setIsPlayingB(false);
      setVideoErrorB(false);
      setCurrentTimeB(0);
      setDurationB(0);
      if (screenModeB === "local") {
        if (!isYTApiReady) {
          alert("YouTube API no está lista todavía. Por favor, espera un segundo.");
          return;
        }
        setTimeout(() => initYTPlayer("B", track.youtubeId, cueOnly), 150);
      } else {
        sendLoadToPopout("B", track, 0, !cueOnly);
      }
    }
  };

  const initYTPlayer = (deckId: "A" | "B", videoId: string, cueOnly = false, startSeconds = 0) => {
    const containerId = `youtube-player-container-${deckId}`;

    if (playersRef.current[deckId]?.__isLocalAudio) {
      // Coming back from local music: free it and reuse the deck's existing YouTube player
      teardownEmergencyAudio(deckId);
      playersRef.current[deckId] = ytPlayersRef.current[deckId];
    }

    const existing = playersRef.current[deckId];
    if (existing) {
      if (typeof existing.loadVideoById !== "function") {
        pendingLoadRef.current[deckId] = { videoId, startSeconds }; // still starting up; onReady picks it up
      } else if (cueOnly) {
        existing.cueVideoById({ videoId, startSeconds });
      } else {
        existing.loadVideoById({ videoId, startSeconds });
      }
      return;
    }

    if (window.YT && window.YT.Player) {
      const newPlayer = new window.YT.Player(containerId, {
        videoId: videoId,
        playerVars: {
          controls: 0,        // Hide standard YT progress and chrome
          disablekb: 1,       // Disable keyboard shortcuts
          fs: 0,              // Hide fullscreen button
          rel: 0,             // Prevent suggestions at end
          modestbranding: 1,  // Clean branding
          start: Math.floor(startSeconds),
          origin: window.location.origin
        },
        events: {
          onReady: (event: any) => {
            const initialVol = calculateEffectiveVolume(
              deckId,
              crossfader,
              deckId === "A" ? volA : volB,
              masterVolume
            );
            event.target.setVolume(initialVol);
            
            const currentPitch = deckId === "A" ? pitchA : pitchB;
            event.target.setPlaybackRate(calculatePlaybackRate(currentPitch));

            const pendingLoad = pendingLoadRef.current[deckId];
            pendingLoadRef.current[deckId] = null;
            if (pendingLoad) event.target.cueVideoById(pendingLoad);
            if (pendingPlayRef.current[deckId]) {
              pendingPlayRef.current[deckId] = false;
              event.target.playVideo();
            }
          },
          onApiChange: (event: any) => hideCaptions(event.target), // the captions module has just loaded
          onStateChange: (event: any) => {
            if (event.data === 1) hideCaptions(event.target);
            // Deck now belongs to local music or to a pop-out screen
            if (playersRef.current[deckId]?.__isLocalAudio || liveRef.current.mode[deckId] === "external") return;
            // State: 1 = PLAYING, 2 = PAUSED, 0 = ENDED
            if (event.data === 1) {
              if (deckId === "A") setIsPlayingA(true);
              if (deckId === "B") setIsPlayingB(true);
            } else if (event.data === 2) {
              if (deckId === "A") setIsPlayingA(false);
              if (deckId === "B") setIsPlayingB(false);
            } else if (event.data === 0) {
              if (deckId === "A") setIsPlayingA(false);
              if (deckId === "B") setIsPlayingB(false);
            }
          },
          // Fires for embedding-restricted, region-blocked, or removed videos (error codes
          // 2, 5, 100, 101, 150). Without this, a failed video just renders as a black frame
          // with no feedback and no recovery — this is what was showing up as "the screen goes
          // black" when Auto DJ happened to pick a track that can't be embedded.
          onError: (event: any) => {
            if (liveRef.current.mode[deckId] === "external") return; // the screen reports its own errors
            console.error(`YouTube player error on Deck ${deckId}:`, event.data);
            if (deckId === "A") { setVideoErrorA(true); setIsPlayingA(false); }
            else { setVideoErrorB(true); setIsPlayingB(false); }

            const failed = liveRef.current.track[deckId];
            if (failed) forgetPlayed(failed.id);
            autoDjErrorRef.current(deckId);
          }
        }
      });

      playersRef.current[deckId] = newPlayer;
      ytPlayersRef.current[deckId] = newPlayer;
    }
  };

  // Play / Pause toggler
  const handlePlayPause = (deck: "A" | "B") => {
    if (deck === "A") {
      if (screenModeA === "local") {
        const player = playersRef.current.A;
        if (!player) return;
        if (isPlayingA) {
          player.pauseVideo();
          setIsPlayingA(false);
        } else {
          player.playVideo();
          setIsPlayingA(true);
        }
      } else {
        if (isPlayingA) {
          broadcastMessage({ type: "PAUSE", deckId: "A" });
          setIsPlayingA(false);
        } else {
          broadcastMessage({ type: "PLAY", deckId: "A" });
          setIsPlayingA(true);
        }
      }
    } else {
      if (screenModeB === "local") {
        const player = playersRef.current.B;
        if (!player) return;
        if (isPlayingB) {
          player.pauseVideo();
          setIsPlayingB(false);
        } else {
          player.playVideo();
          setIsPlayingB(true);
        }
      } else {
        if (isPlayingB) {
          broadcastMessage({ type: "PAUSE", deckId: "B" });
          setIsPlayingB(false);
        } else {
          broadcastMessage({ type: "PLAY", deckId: "B" });
          setIsPlayingB(true);
        }
      }
    }
  };

  // Direct video seeks
  const handleSeek = (deck: "A" | "B", time: number) => {
    if (deck === "A") {
      setCurrentTimeA(time);
      if (screenModeA === "local") {
        if (playersRef.current.A && typeof playersRef.current.A.seekTo === "function") {
          playersRef.current.A.seekTo(time, true);
        }
      } else {
        broadcastMessage({ type: "SEEK", deckId: "A", time });
      }
    } else {
      setCurrentTimeB(time);
      if (screenModeB === "local") {
        if (playersRef.current.B && typeof playersRef.current.B.seekTo === "function") {
          playersRef.current.B.seekTo(time, true);
        }
      } else {
        broadcastMessage({ type: "SEEK", deckId: "B", time });
      }
    }
  };

  // Broadcast loop settings
  const handleLoopChange = (deck: "A" | "B", active: boolean, start: number, end: number, beats: number | null) => {
    if (deck === "A") {
      if (screenModeA === "external") {
        broadcastMessage({ type: "SET_LOOP", deckId: "A", payload: { active, start, end, beats } });
      }
    } else {
      if (screenModeB === "external") {
        broadcastMessage({ type: "SET_LOOP", deckId: "B", payload: { active, start, end, beats } });
      }
    }
  };

  // Eject/Reset track helper
  const handleResetTrack = (deck: "A" | "B") => {
    pendingPlayRef.current[deck] = false;
    pendingLoadRef.current[deck] = null;
    const activeTrack = deck === "A" ? trackA : trackB;
    if (activeTrack?.isLocalFile) {
      teardownEmergencyAudio(deck);
    }

    if (deck === "A") {
      setTrackA(null);
      setIsPlayingA(false);
      setVideoErrorA(false);
      setCurrentTimeA(0);
      setDurationA(0);
      if (screenModeA === "local") {
        const player = playersRef.current.A;
        if (player && typeof player.stopVideo === "function") {
          player.stopVideo();
        }
      } else {
        broadcastMessage({ type: "EJECT", deckId: "A" });
      }
    } else {
      setTrackB(null);
      setIsPlayingB(false);
      setVideoErrorB(false);
      setCurrentTimeB(0);
      setDurationB(0);
      if (screenModeB === "local") {
        const player = playersRef.current.B;
        if (player && typeof player.stopVideo === "function") {
          player.stopVideo();
        }
      } else {
        broadcastMessage({ type: "EJECT", deckId: "B" });
      }
    }
  };

  // --- Action runner for Gemini instructions ---
  const executeGeminiActions = (actions: any[]) => {
    if (!actions || !Array.isArray(actions)) return;

    actions.forEach((act) => {
      try {
        if (act.target === "deckA") {
          if (act.action === "play") {
            if (!isPlayingA) handlePlayPause("A");
          } else if (act.action === "pause") {
            if (isPlayingA) handlePlayPause("A");
          } else if (act.action === "setVolume") {
            setVolA(Math.max(0, Math.min(100, act.value)));
          } else if (act.action === "setPitch") {
            setPitchA(Math.max(-10, Math.min(10, act.value)));
          } else if (act.action === "loadTrack") {
            const found = libraryTracks.find(
              (t) =>
                t.id === act.value ||
                t.title.toLowerCase().includes(act.value.toLowerCase()) ||
                t.artist.toLowerCase().includes(act.value.toLowerCase())
            );
            if (found) {
              handleLoadTrack(found, "A");
            } else {
              showAiToast(`No encontré "${act.value}" en tu biblioteca.`, true);
            }
          }
        } else if (act.target === "deckB") {
          if (act.action === "play") {
            if (!isPlayingB) handlePlayPause("B");
          } else if (act.action === "pause") {
            if (isPlayingB) handlePlayPause("B");
          } else if (act.action === "setVolume") {
            setVolB(Math.max(0, Math.min(100, act.value)));
          } else if (act.action === "setPitch") {
            setPitchB(Math.max(-10, Math.min(10, act.value)));
          } else if (act.action === "loadTrack") {
            const found = libraryTracks.find(
              (t) =>
                t.id === act.value ||
                t.title.toLowerCase().includes(act.value.toLowerCase()) ||
                t.artist.toLowerCase().includes(act.value.toLowerCase())
            );
            if (found) {
              handleLoadTrack(found, "B");
            } else {
              showAiToast(`No encontré "${act.value}" en tu biblioteca.`, true);
            }
          }
        } else if (act.target === "mixer") {
          switch (act.action) {
            case "setCrossfader":
              setCrossfader(Math.max(-100, Math.min(100, act.value)));
              break;
            case "setGainA":
              setGainA(Math.max(0, Math.min(100, act.value)));
              break;
            case "setGainB":
              setGainB(Math.max(0, Math.min(100, act.value)));
              break;
            case "setFilterA":
              setFilterA(Math.max(-50, Math.min(50, act.value)));
              break;
            case "setFilterB":
              setFilterB(Math.max(-50, Math.min(50, act.value)));
              break;
            case "setEqHighA":
              setEqHighA(Math.max(-12, Math.min(12, act.value)));
              break;
            case "setEqHighB":
              setEqHighB(Math.max(-12, Math.min(12, act.value)));
              break;
            case "setEqMidA":
              setEqMidA(Math.max(-12, Math.min(12, act.value)));
              break;
            case "setEqMidB":
              setEqMidB(Math.max(-12, Math.min(12, act.value)));
              break;
            case "setEqLowA":
              setEqLowA(Math.max(-12, Math.min(12, act.value)));
              break;
            case "setEqLowB":
              setEqLowB(Math.max(-12, Math.min(12, act.value)));
              break;
            default:
              break;
          }
        }
      } catch (err) {
        console.error("Failed to execute action:", act, err);
      }
    });
  };

  // Adds the music the AI found to the library and, if asked, plays it
  const applyFoundMusic = (music: { tracks: DJTrack[]; play: boolean; deck: "A" | "B" | null }) => {
    if (music.tracks.length === 0) return;
    if (music.play && !music.deck) setSelectedGenre(ALL_GENRES); // the latest request wins over the genre chosen before
    playMusic(addToLibrary(music.tracks), music);
  };

  const addToLibrary = (found: DJTrack[]) => {
    const tracks = found.map((t) => ({ ...t, addedAt: Date.now() }));
    const newIds = new Set(tracks.map((t) => t.id));
    setCustomTracks((prev) => {
      const others = prev.filter((t) => !newIds.has(t.id));
      // When it is full the oldest go, except the DJ's own links; the saved list goes last
      const brought = others.filter((t) => t.addedAt).reverse();
      const kept = new Set(
        [...brought.filter((t) => playedAt[t.id]), ...brought.filter((t) => !playedAt[t.id])]
          .slice(0, MAX_AI_TRACKS - tracks.length)
      );
      return [...others.filter((t) => !t.addedAt || kept.has(t)), ...tracks]; // new songs go below
    });
    return tracks;
  };

  const playMusic = (tracks: DJTrack[], music: { play: boolean; deck: "A" | "B" | null }) => {
    if (music.deck) {
      handleLoadTrack(tracks[0], music.deck);
      if (music.play && !autoDjActiveDeckRef.current) window.setTimeout(() => startDeck(music.deck!), 500);
      return;
    }
    if (!music.play) return;

    const [first, ...rest] = tracks;
    tracks.forEach((t) => autoDjPlayedIdsRef.current.delete(t.id));
    const wasIdle = !autoDjActiveDeckRef.current && !isPlayingA && !isPlayingB;
    if (!autoDjActiveDeckRef.current) startAutoDj(first);
    if (!wasIdle) {
      // Something is already on: bring the new music in with a mix right away
      handleLoadTrack(first, autoDjActiveDeckRef.current === "A" ? "B" : "A");
      autoDjMixNowRef.current = true;
    }
    autoDjPlaylistRef.current = rest;
    autoDjHasPlaylistRef.current = rest.length > 0;
    autoDjPartyRef.current = null;
  };

  // The answer can take a while, so act on the console as it is then, not as it was when asked
  const applyGeminiRef = useRef<(data: any) => void>(() => {});
  useEffect(() => {
    applyGeminiRef.current = (data) => {
      if (Array.isArray(data.actions)) executeGeminiActions(data.actions);
      if (data.music) applyFoundMusic(data.music);
    };
  });

  const showAiToast = (text: string, isError = false) => {
    window.clearTimeout(aiToastTimerRef.current);
    setAiToast({ text, isError });
    aiToastTimerRef.current = window.setTimeout(() => setAiToast(null), isError ? 9000 : 6000);
  };

  // What the server needs to know. The library stays here: sending it cost more than anything else.
  const buildAiRequest = (request: AiRequest) => {
    const deckInfo = (track: DJTrack | null, isPlaying: boolean, volume: number, pitch: number) => ({
      track: track && { title: track.title, artist: track.artist, bpm: track.bpm, genre: track.genre },
      isPlaying,
      volume,
      pitch,
    });
    return {
      ...request,
      hasSaved: savedTracks.length > 0,
      // A party takes the best songs for it, also those already in the library
      exclude: request.party ? [] : customTracks.map((t) => t.youtubeId),
      currentState: {
        deckA: deckInfo(trackA, isPlayingA, volA, pitchA),
        deckB: deckInfo(trackB, isPlayingB, volB, pitchB),
        mixer: { crossfader, filterA, filterB, eqHighA, eqHighB, eqMidA, eqMidB, eqLowA, eqLowB },
      },
    };
  };
  const buildAiRequestRef = useRef(buildAiRequest);
  useEffect(() => {
    buildAiRequestRef.current = buildAiRequest;
  });

  // --- Saved list or new search? The DJ chooses when both are possible ---
  const [aiQuestions, setAiQuestions] = useState<{ prompt: string; search: MusicSearch; tracks: DJTrack[] }[]>([]);

  const savedFor = (search: MusicSearch, includeOnDecks = search.count === 1) => {
    const onDecks = [trackA?.id, trackB?.id];
    return findSaved(
      savedTracks.filter((t) => includeOnDecks || !onDecks.includes(t.id)),
      search.match
    );
  };

  const playSaved = (tracks: DJTrack[], search?: MusicSearch) => {
    if (search && !search.deck) setSelectedGenre(ALL_GENRES);
    showAiToast(tracks.length === 1 ? `De tu lista guardada: ${tracks[0].title}` : `Sonando ${tracks.length} temas de tu lista guardada.`);
    playMusic(tracks, { play: search?.count === 1 ? search.play : true, deck: search?.deck ?? null });
  };

  /** Uses the saved list or asks about it. False when there is nothing saved that fits. */
  const offerSaved = (prompt: string, search: MusicSearch): boolean => {
    if (search.source === "new") return false;
    const tracks = savedFor(search);
    if (tracks.length === 0) {
      if (search.source === "saved" && savedFor(search, true).length > 0) {
        showAiToast("De tu lista guardada, lo que encaja ya está en los decks.");
        return true;
      }
      if (search.source === "saved") showAiToast("No hay nada así en tu lista guardada. Busco en YouTube.");
      return false;
    }
    // Nothing to choose when it was asked for, or when it is one song that is already saved
    if (search.source === "saved" || (search.count === 1 && search.match?.song)) playSaved(tracks, search);
    else setAiQuestions((prev) => [...prev, { prompt, search, tracks }]);
    return true;
  };
  const offerSavedRef = useRef(offerSaved);
  useEffect(() => {
    offerSavedRef.current = offerSaved;
  });

  const answerQuestion = (useSaved: boolean | null) => {
    const [question] = aiQuestions;
    setAiQuestions((prev) => prev.slice(1));
    if (useSaved === true) playSaved(question.tracks, question.search);
    if (useSaved === false) handleAskGemini(question.prompt, { ...question.search, source: "new" });
  };

  const callAi = async (request: AiRequest) => {
    const send = () =>
      fetch("/api/gemini-control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildAiRequestRef.current(request), searchesLeft: Math.max(0, SEARCHES_PER_DAY - searchesUsed()) }),
      });

    let res: Response;
    try {
      res = await send();
    } catch {
      // Phones cut the connection when the app goes to the background: try again on return
      if (document.hidden) {
        await new Promise<void>((resolve) => {
          const onVisible = () => {
            if (document.hidden) return;
            document.removeEventListener("visibilitychange", onVisible);
            resolve();
          };
          document.addEventListener("visibilitychange", onVisible);
        });
      }
      res = await send().catch(() => {
        throw new Error("No hay conexión con la IA. Revisa tu internet.");
      });
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const rawMessage = errBody?.error ? String(errBody.error) : "";
      const isOverloaded = res.status === 504 || /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|abort|timeout/i.test(rawMessage);
      throw new Error(
        isOverloaded
          ? "Gemini está saturado de solicitudes en este momento. Intenta de nuevo en unos segundos."
          : "El servidor de Gemini no respondió correctamente."
      );
    }
    const data = await res.json().catch(() => {
      throw new Error("La IA no respondió bien. Intenta de nuevo.");
    });
    addSearches(data.usage?.searches);
    return data;
  };

  // Runs in the background: the console stays usable, the panel can be closed, and more requests
  // can be added meanwhile. They run one at a time so their changes don't cross.
  const handleAskGemini = (prompt: string, music?: MusicSearch) => {
    const text = prompt.trim();
    if (!text) return;
    if (music && offerSaved(text, music)) return;
    if (!music && isPartyRequest(text)) setPartyRequest(text);
    else runAiRequest(text, music);
  };

  // What the DJ wrote about a party ("" with the button), while its type and ages are being asked
  const [partyRequest, setPartyRequest] = useState<string | null>(null);

  const buildParty = (party: Party) => {
    setPartyRequest(null);
    runAiRequest(`${party.type}: armando la fiesta`, undefined, party);
  };

  const runAiRequest = (text: string, music?: MusicSearch, party?: Party) => {
    setAiPending((prev) => [...prev, text]);

    aiQueueRef.current = aiQueueRef.current.then(async () => {
      setGeminiError(null);
      try {
        let data = await callAi({ prompt: text, music, party });
        if (data.search) {
          // The AI understood what music is wanted; see first if the saved list has it
          if (offerSavedRef.current(text, data.search)) {
            applyGeminiRef.current(data);
            setGeminiResponse({ ...data, reasoning: "Tienes temas guardados que encajan con el pedido." });
            return;
          }
          const first = data;
          data = await callAi({ prompt: text, music: data.search });
          data = {
            ...data,
            reasoning: first.reasoning,
            actions: first.actions,
            usage: {
              calls: first.usage.calls + data.usage.calls,
              input: first.usage.input + data.usage.input,
              output: first.usage.output + data.usage.output,
            },
          };
        }
        setGeminiResponse(data);
        if (data.reasoning) {
          setGeminiHistory((prev) => [
            { prompt: text, reasoning: data.reasoning, timestamp: new Date().toLocaleTimeString() },
            ...prev,
          ]);
        }
        const found = data.music?.tracks.length ?? 0;
        if (data.music?.error) showAiToast(data.music.error, true);
        else if (party) showAiToast(`Fiesta armada con ${found} temas: ${data.blocks.join(", ")}.`);
        else showAiToast(found ? `${found === 1 ? "1 tema nuevo" : `${found} temas nuevos`} en tu biblioteca: ${data.music.tracks[0].title}${found > 1 ? "..." : ""}` : data.reasoning || "Listo.");
        applyGeminiRef.current(data); // last, so its own notices win
        if (party && found) {
          autoDjPartyRef.current = party;
          partyStartRef.current = Date.now();
        }
      } catch (err: any) {
        console.error(err);
        const message = err.message || "Error al comunicarse con la IA de Gemini.";
        setGeminiError(message);
        showAiToast(message, true);
      } finally {
        setAiPending((prev) => prev.slice(1));
      }
    });
  };

  // --- Quick moves the console does by itself, without spending AI ---
  const loudestDeck = (): "A" | "B" =>
    isPlayingA !== isPlayingB ? (isPlayingA ? "A" : "B") : crossfader > 0 ? "B" : "A";

  const quickSync = () => {
    handleBpmSync(loudestDeck() === "A" ? "B" : "A");
    setCrossfader(0);
  };

  const quickCut = () => {
    const target = loudestDeck() === "A" ? "B" : "A";
    if (!(target === "A" ? trackA : trackB)) {
      showAiToast(`Carga un tema en el Deck ${target} antes de cortar.`, true);
      return;
    }
    startDeck(target);
    setCrossfader(target === "A" ? -100 : 100);
  };

  const quickHighs = () => (loudestDeck() === "A" ? setEqHighA : setEqHighB)(8);

  const manualFadeTimerRef = useRef<number | undefined>(undefined);
  const quickFade = () => {
    const from = loudestDeck();
    const target = from === "A" ? "B" : "A";
    if (autoDjActiveDeckRef.current) {
      autoDjMixNowRef.current = true; // Auto DJ does its own mix, now
      return;
    }
    if (!(target === "A" ? trackA : trackB)) {
      showAiToast(`Carga un tema en el Deck ${target} antes de mezclar.`, true);
      return;
    }
    startDeck(target);
    const start = crossfader;
    const end = target === "A" ? -100 : 100;
    const startedAt = Date.now();
    window.clearInterval(manualFadeTimerRef.current);
    manualFadeTimerRef.current = window.setInterval(() => {
      const t = Math.min(1, (Date.now() - startedAt) / AUTO_DJ_CROSSFADE_MS);
      setCrossfader(Math.round(start + (end - start) * t));
      if (t >= 1 || autoDjActiveDeckRef.current) window.clearInterval(manualFadeTimerRef.current);
    }, 100);
  };

  // --- Enlarged video: shows the playing deck, or both side by side during a mix ---
  const [isVideoExpanded, setIsVideoExpanded] = useState(false);
  const isVideoExpandedRef = useRef(false);
  isVideoExpandedRef.current = isVideoExpanded;
  const expandedDecksRef = useRef<("A" | "B")[]>([]);
  const canExpand = { A: !!trackA && screenModeA === "local", B: !!trackB && screenModeB === "local" };
  const playingHere = (["A", "B"] as const).filter((d) => canExpand[d] && (d === "A" ? isPlayingA : isPlayingB));
  if (playingHere.length > 0) expandedDecksRef.current = playingHere;
  // While everything is paused, keep showing what was on
  const expandedDecks = isVideoExpanded ? expandedDecksRef.current.filter((d) => canExpand[d]) : [];

  const expandVideo = (deck: "A" | "B") => {
    if (playingHere.length === 0) expandedDecksRef.current = [deck];
    setIsVideoExpanded(true);
  };

  useEffect(() => {
    if (!isVideoExpanded) return;
    // The phone's back button and Escape shrink the video instead of leaving the app
    if (!window.history.state?.videoExpanded) window.history.pushState({ videoExpanded: true }, "");
    const shrink = () => setIsVideoExpanded(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && shrink();
    window.addEventListener("popstate", shrink);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", shrink);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      // Drop our history entry, unless the video was enlarged again right away
      window.setTimeout(() => {
        if (!isVideoExpandedRef.current && window.history.state?.videoExpanded) window.history.back();
      });
    };
  }, [isVideoExpanded]);

  const hasExpandableVideo = canExpand.A || canExpand.B;
  useEffect(() => {
    if (!hasExpandableVideo) setIsVideoExpanded(false);
  }, [hasExpandableVideo]);

  // Quick buttons with a fixed search: skips the AI call that would only write that same search
  const askForMusic = (what: string, query: string, genre: string) =>
    handleAskGemini(`Trae y reproduce ${what}.`, { query, count: 20, longMixes: false, deck: null, play: true, match: { genre } });

  // Songs join the saved list once they have really been playing for a while
  useEffect(() => {
    const timers = ([[trackA, isPlayingA], [trackB, isPlayingB]] as const).map(([track, isPlaying]) =>
      track && isPlaying && !track.isLocalFile
        ? window.setTimeout(() => setPlayedAt((prev) => ({ ...prev, [track.id]: Date.now() })), PLAYED_AFTER_MS)
        : undefined
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [trackA?.id, isPlayingA, trackB?.id, isPlayingB]);

  // Notices go to the browser's top layer, and again on top when a video is enlarged
  const noticesRef = useRef<HTMLDivElement>(null);
  const hasNotices = !!aiToast || aiQuestions.length > 0 || partyRequest !== null;
  const expandedKey = expandedDecks.join();
  useLayoutEffect(() => {
    const notices = noticesRef.current;
    if (!hasNotices || !notices?.showPopover) return;
    notices.setAttribute("popover", "manual");
    notices.showPopover();
    return () => {
      if (notices.isConnected) notices.hidePopover();
    };
  }, [hasNotices, expandedKey]);


  // BPM Auto Sync — adjusts the given deck's pitch to match the OTHER deck's actual BPM
  // (matches the button label "SYNC (TO {otherDeckBpm})" shown on each deck)
  const handleBpmSync = (deck: "A" | "B") => {
    if (!trackA?.bpm || !trackB?.bpm) return; // BPM unknown (local files, some AI finds)
    if (deck === "A") {
      const targetBpm = trackB.bpm * (1 + pitchB / 100);
      const neededPitch = (targetBpm / trackA.bpm - 1) * 100;
      setPitchA(Math.max(-10, Math.min(10, neededPitch)));
    } else {
      const targetBpm = trackA.bpm * (1 + pitchA / 100);
      const neededPitch = (targetBpm / trackB.bpm - 1) * 100;
      setPitchB(Math.max(-10, Math.min(10, neededPitch)));
    }
  };

  const bpmA = trackA ? trackA.bpm * (1 + pitchA / 100) : 0;
  const bpmB = trackB ? trackB.bpm * (1 + pitchB / 100) : 0;

  // --- Auto DJ: read live playback progress regardless of local/external screen mode ---
  const getDeckProgress = (deck: "A" | "B"): { time: number; duration: number } => {
    const mode = deck === "A" ? screenModeA : screenModeB;
    const player = playersRef.current[deck];
    if (mode === "local" && player && typeof player.getCurrentTime === "function") {
      return { time: player.getCurrentTime(), duration: player.getDuration() || 0 };
    }
    return deck === "A"
      ? { time: currentTimeA, duration: durationA }
      : { time: currentTimeB, duration: durationB };
  };

  const isAvailable = (t: DJTrack, leadTrack: DJTrack) =>
    t.id !== leadTrack.id && !isDisliked(t) && !autoDjPlayedIdsRef.current.has(t.id) && !autoDjFailedIdsRef.current.has(t.id);

  // The AI's list in order, then the next similar song down the library. `acceptAny` takes whatever there is,
  // even a repeat, so the music never stops.
  const pickNextAutoDjTrack = (leadTrack: DJTrack, acceptAny: boolean): DJTrack | null => {
    while (autoDjPlaylistRef.current.length > 0) {
      const next = autoDjPlaylistRef.current.shift()!;
      if (isWanted(next) && isAvailable(next, leadTrack)) return next;
    }

    // With a genre chosen, only its songs count, unless there is nothing of it that can be played
    const isPlayable = (t: DJTrack) => isWanted(t) && !autoDjFailedIdsRef.current.has(t.id);
    const hasGenre = selectedGenre !== ALL_GENRES && [leadTrack, ...libraryTracks].some(isPlayable);
    const pool = hasGenre ? libraryTracks.filter(isWanted) : libraryTracks;

    const distance = (t: DJTrack) =>
      (t.bpm && leadTrack.bpm ? Math.abs(t.bpm - leadTrack.bpm) : 10) + (isSimilar(t, leadTrack) ? 0 : 12);
    const position = libraryTracks.findIndex((t) => t.id === leadTrack.id);
    const fresh = [...libraryTracks.slice(position + 1), ...libraryTracks.slice(0, position + 1)] // from the one on air down
      .filter((t) => pool.includes(t) && isAvailable(t, leadTrack));
    const similar = fresh.find((t) => hasGenre || isSimilar(t, leadTrack));
    if (similar || !acceptAny) return similar ?? null;
    if (fresh.length > 0) return fresh.reduce((best, t) => (distance(t) < distance(best) ? t : best));

    // Everything was played: repeat the one that sounded longest ago
    const order = [...autoDjPlayedIdsRef.current];
    return pool
      .filter((t) => t.id !== leadTrack.id && !autoDjFailedIdsRef.current.has(t.id))
      .sort((a, b) => Number(isDisliked(a)) - Number(isDisliked(b)) || order.indexOf(a.id) - order.indexOf(b.id))[0] ?? null;
  };

  const markAutoDjPlayed = (id: string) => {
    autoDjPlayedIdsRef.current.delete(id); // to the end, as the latest
    autoDjPlayedIdsRef.current.add(id);
  };

  // As soon as a deck is free, leaves the next song ready on it
  const cueNextAutoDjTrack = (leadDeck: "A" | "B", leadTrack: DJTrack) => {
    if (autoDjQueuedRef.current) return;
    const freeDeck = leadDeck === "A" ? "B" : "A";
    const announce = (track: DJTrack) =>
      setAutoDjStatus(`Auto DJ: Deck ${leadDeck} en vivo. Siguiente tema: "${track.title}", listo en Deck ${freeDeck}.`);

    // Something the DJ had already left there comes first
    const waiting = freeDeck === "A" ? trackA : trackB;
    const hasFailed = freeDeck === "A" ? videoErrorA : videoErrorB;
    if (waiting && !hasFailed && isWanted(waiting) && waiting.id !== leadTrack.id && !liveRef.current.playing[freeDeck]) {
      autoDjQueuedRef.current = { track: waiting, cued: true };
      markAutoDjPlayed(waiting.id);
      announce(waiting);
      return;
    }

    if (liveRef.current.mode[freeDeck] === "local" && !isYTApiReady) return;
    // While the AI may still bring something similar, wait for it instead of taking anything
    const { pending, nextAt } = autoDjRefillRef.current;
    const next = pickNextAutoDjTrack(leadTrack, !pending && Date.now() < nextAt);
    if (!next) return;
    autoDjQueuedRef.current = { track: next, cued: true, isAutomatic: true };
    markAutoDjPlayed(next.id);
    loadTrackToDeck(next, freeDeck, true);
    announce(next);
  };

  // A new genre changes what comes next. The song on air ends normally, and the DJ's own choice stays.
  const selectGenre = (genre: string) => {
    setSelectedGenre(genre);
    autoDjHasPlaylistRef.current = false; // from now on, the library's songs of that genre
    autoDjPartyRef.current = null;
    const queued = autoDjQueuedRef.current;
    if (!queued?.isAutomatic || autoDjTransitioningRef.current || isOfGenre(queued.track, genre)) return;
    autoDjQueuedRef.current = null;
    autoDjPlayedIdsRef.current.delete(queued.track.id); // it didn't sound
    handleResetTrack(autoDjActiveDeckRef.current === "A" ? "B" : "A");
  };

  const ratedTitles = (rating: number) =>
    libraryTracks.filter((t) => ratings[t.id] === rating).slice(-8).map((t) => `${t.title} - ${t.artist}`);

  // The party being played and the minutes since it began
  const partyNow = () => ({
    party: autoDjPartyRef.current,
    elapsed: Math.round((Date.now() - partyStartRef.current) / 60000),
  });

  const recentTitles = (leadTrack: DJTrack) =>
    [...autoDjPlayedIdsRef.current].reverse()
      .map((id) => libraryTracks.find((t) => t.id === id))
      .filter((t): t is DJTrack => !!t && t.id !== leadTrack.id)
      .slice(0, 12)
      .map((t) => `${t.title} - ${t.artist}`);

  // Mixes a song in right away. The one that was waiting goes back to its place.
  const mixNow = (track: DJTrack, leadDeck: "A" | "B") => {
    const queued = autoDjQueuedRef.current;
    if (queued && queued.track.id !== track.id) {
      autoDjPlayedIdsRef.current.delete(queued.track.id);
      autoDjPlaylistRef.current.unshift(queued.track);
    }
    autoDjPlaylistRef.current = autoDjPlaylistRef.current.filter((t) => t.id !== track.id);
    if (queued?.track.id !== track.id) handleLoadTrack(track, leadDeck === "A" ? "B" : "A");
    autoDjMixNowRef.current = true;
  };

  // The dance floor is emptying: change course now, with what there is or else with the AI
  const reactToFloor = (need: FloorNeed) => {
    const leadDeck = autoDjActiveDeckRef.current;
    const leadTrack = leadDeck === "A" ? trackA : trackB;
    if (!leadDeck || !leadTrack) return;
    if (autoDjTransitioningRef.current || autoDjMixNowRef.current) {
      showAiToast("Ya hay una mezcla en marcha. Prueba de nuevo cuando termine.");
      return;
    }

    const queued = autoDjQueuedRef.current;
    if (need === "skip") {
      const next = queued?.track ?? pickNextAutoDjTrack(leadTrack, true);
      if (next) mixNow(next, leadDeck);
      else showAiToast("No hay otro tema para poner. Pídele música a la IA.", true);
      return;
    }

    if (need === "genre") setSelectedGenre(ALL_GENRES);
    const suits = (t: DJTrack) =>
      need === "genre" ? !isSimilar({ ...t, bpm: 0 }, leadTrack) : (need === "energy" ? t.energy : t.fame) === 5;
    const appeal = (t: DJTrack) => (t.energy ?? 0) + (t.fame ?? 0) + (ratings[t.id] === 1 ? 5 : 0);
    const waiting = queued?.isAutomatic ? [queued.track] : [];
    // At a party its own songs come first; the library may have anything
    const fromList = [...waiting, ...autoDjPlaylistRef.current];
    const available = (tracks: DJTrack[]) =>
      tracks.filter((t) => suits(t) && (need === "genre" || isWanted(t)) && (waiting.includes(t) ? !isDisliked(t) : isAvailable(t, leadTrack)));
    const options = available(fromList).length || autoDjPartyRef.current ? available(fromList) : available(libraryTracks);
    if (options.length > 0) {
      const best = options.reduce((a, b) => (appeal(b) > appeal(a) ? b : a));
      mixNow(best, leadDeck);
      // What follows goes the same way
      const goesFirst = (t: DJTrack) => Number(suits(t));
      autoDjPlaylistRef.current = [...autoDjPlaylistRef.current].sort((a, b) => goesFirst(b) - goesFirst(a));
      showAiToast(`Entra "${best.title}".`);
      return;
    }
    askForFloor(need, leadTrack);
  };

  const askForFloor = (need: FloorNeed, leadTrack: DJTrack) => {
    showAiToast("La IA está buscando algo para levantar la pista...");
    setAiPending((prev) => [...prev, "Levantar la pista"]);
    aiQueueRef.current = aiQueueRef.current.then(async () => {
      try {
        const { title, artist, genre } = leadTrack;
        const data = await callAi({
          prompt: "",
          refill: { need, title, artist, genre, recent: recentTitles(leadTrack), liked: ratedTitles(1), disliked: ratedTitles(-1), ...partyNow() },
        });
        setGeminiResponse(data);
        if (data.music?.error) throw new Error(data.music.error);
        applyFloorRef.current(data.music.tracks);
      } catch (err: any) {
        console.error("Dance floor request failed:", err);
        showAiToast(err.message || "La IA no pudo ayudar esta vez.", true);
      } finally {
        setAiPending((prev) => prev.slice(1));
      }
    });
  };

  // Acts on the console as it is when the answer arrives
  const applyFloorSongs = (tracks: DJTrack[]) => {
    const leadDeck = autoDjActiveDeckRef.current;
    const leadTrack = leadDeck === "A" ? trackA : trackB;
    if (!leadDeck || !leadTrack) return; // Auto DJ was turned off meanwhile
    const fresh = tracks.filter((t) => isAvailable(t, leadTrack) || autoDjQueuedRef.current?.track.id === t.id);
    if (fresh.length === 0) throw new Error("La IA no encontró nada distinto por ahora.");
    setSelectedGenre(ALL_GENRES);
    const [first, ...rest] = addToLibrary(fresh);
    const canMix = !autoDjTransitioningRef.current;
    if (canMix) mixNow(first, leadDeck);
    // Before what was coming, also before the song that has just given up its place
    const ids = new Set(fresh.map((t) => t.id));
    const others = autoDjPlaylistRef.current.filter((t) => !ids.has(t.id));
    autoDjPlaylistRef.current = [...(canMix ? [] : [first]), ...rest, ...others];
    autoDjHasPlaylistRef.current = true;
    showAiToast(`Entra "${first.title}" y ${rest.length} temas más para levantar la pista.`);
  };
  const applyFloorRef = useRef(applyFloorSongs);
  useEffect(() => {
    applyFloorRef.current = applyFloorSongs;
  });

  // When few similar songs are left, asks the AI for more of the same genre and tempo
  const refillAutoDj = (leadTrack: DJTrack) => {
    const refill = autoDjRefillRef.current;
    if (refill.pending || Date.now() < refill.nextAt) return;
    // After a request, what was brought for it; old songs of the library that look alike don't count
    const rest = autoDjHasPlaylistRef.current
      ? []
      : libraryTracks.filter((t) => selectedGenre !== ALL_GENRES || isSimilar(t, leadTrack));
    const upcoming = new Set(
      [...autoDjPlaylistRef.current, ...rest]
        .filter((t) => isWanted(t) && isAvailable(t, leadTrack))
        .map((t) => t.id)
    );
    if (upcoming.size >= AUTO_DJ_MIN_UPCOMING) return;

    // With another genre on air, the example has to be a song of the chosen one
    const wantedGenre = selectedGenre;
    const example = isWanted(leadTrack) ? leadTrack : libraryTracks.find(isWanted) ?? leadTrack;
    refill.pending = true;
    setAiPending((prev) => [...prev, `Más temas parecidos a ${example.title}`]);
    aiQueueRef.current = aiQueueRef.current.then(async () => {
      try {
        if (!autoDjActiveDeckRef.current) return; // turned off meanwhile
        if (autoDjPlaylistRef.current.length >= AUTO_DJ_MIN_UPCOMING) return; // a request brought music meanwhile
        const { title, artist, bpm } = example;
        const genre = wantedGenre === ALL_GENRES ? example.genre : wantedGenre;
        const data = await callAi({ prompt: "", refill: { title, artist, genre, bpm, recent: recentTitles(leadTrack), liked: ratedTitles(1), disliked: ratedTitles(-1), ...partyNow() } });
        setGeminiResponse(data);
        if (data.music?.error) throw new Error(data.music.error);
        const found: DJTrack[] = data.music.tracks.filter((t: DJTrack) => isAvailable(t, leadTrack));
        if (found.length === 0) throw new Error("La IA no encontró más temas parecidos por ahora.");
        // They were searched for that genre, whatever name the answer gives it
        const tracks = addToLibrary(found.map((t) => (isOfGenre(t, wantedGenre) ? t : { ...t, genre: wantedGenre })));
        if (autoDjActiveDeckRef.current) autoDjPlaylistRef.current.push(...tracks);
        refill.nextAt = Date.now() + AUTO_DJ_REFILL_EVERY_MS;
        showAiToast(`La IA agregó ${tracks.length === 1 ? "1 tema parecido" : `${tracks.length} temas ${autoDjPartyRef.current ? "para la fiesta" : "parecidos"}`} para que siga la música.`);
      } catch (err: any) {
        console.error("Auto DJ refill failed:", err);
        const message = err.message || "No se pudieron agregar más temas.";
        refill.nextAt = Date.now() + (/límite diario/.test(message) ? 60 * 60 * 1000 : AUTO_DJ_REFILL_RETRY_MS);
        showAiToast(`${message} Sigo con los temas de tu biblioteca.`, true);
      } finally {
        refill.pending = false;
        setAiPending((prev) => prev.slice(1));
      }
    });
  };

  // Animates the crossfader from its current position to the incoming deck's side
  const runAutoDjCrossfade = (fromDeck: "A" | "B", toDeck: "A" | "B") => {
    if (autoDjCrossfadeTimerRef.current !== null) {
      window.clearInterval(autoDjCrossfadeTimerRef.current);
    }

    const stepMs = IS_TV ? 250 : 100;
    const totalSteps = AUTO_DJ_CROSSFADE_MS / stepMs;
    const startCf = crossfader;
    const endCf = toDeck === "B" ? 100 : -100;
    let step = 0;

    autoDjCrossfadeTimerRef.current = window.setInterval(() => {
      step += 1;
      const t = Math.min(1, step / totalSteps);
      setCrossfader(Math.round(startCf + (endCf - startCf) * t));

      if (t >= 1) {
        if (autoDjCrossfadeTimerRef.current !== null) {
          window.clearInterval(autoDjCrossfadeTimerRef.current);
          autoDjCrossfadeTimerRef.current = null;
        }
        // The outgoing deck's job is done — eject it and hand control to the incoming deck
        handleResetTrack(fromDeck);
        autoDjActiveDeckRef.current = toDeck;
        autoDjTransitioningRef.current = false;
        const queued = autoDjQueuedRef.current;
        if (queued) {
          // Chosen by the DJ during the mix: the outgoing deck is free now
          queued.cued = true;
          loadTrackToDeck(queued.track, fromDeck, true);
          setAutoDjStatus(`Auto DJ: Deck ${toDeck} en vivo. Siguiente tema: "${queued.track.title}".`);
        } else {
          setAutoDjStatus(`Auto DJ: Deck ${toDeck} en vivo. Esperando el próximo cambio automático...`);
        }
      }
    }, stepMs);
  };

  // Loads & syncs the next track into the idle deck, then kicks off the crossfade
  const beginAutoDjTransition = (leadDeck: "A" | "B", leadTrack: DJTrack) => {
    autoDjTransitioningRef.current = true;
    const nextDeck: "A" | "B" = leadDeck === "A" ? "B" : "A";

    // The DJ's own choice wins over the automatic one
    const queued = autoDjQueuedRef.current;
    autoDjQueuedRef.current = null;
    const nextTrack = queued?.track ?? pickNextAutoDjTrack(leadTrack, true);
    if (!nextTrack) {
      autoDjTransitioningRef.current = false;
      if (!leadTrack.isLocalFile && !document.hidden) refillAutoDj(leadTrack);
      const { time, duration } = getDeckProgress(leadDeck);
      const hasFailed = autoDjFailedIdsRef.current.has(leadTrack.id);
      if (!autoDjRefillRef.current.pending && !hasFailed && duration > 0 && duration - time < 1) {
        // The only song there is, and no way to get more for now: better again than silence
        playersRef.current[leadDeck]?.seekTo?.(0, true);
        if (liveRef.current.mode[leadDeck] === "external") broadcastMessage({ type: "SEEK", deckId: leadDeck, time: 0 });
        startDeck(leadDeck);
      }
      setAutoDjStatus(
        autoDjRefillRef.current.pending
          ? "Auto DJ: la IA está buscando más temas..."
          : "Auto DJ: no quedan temas. Pídele música a la IA o agrega un enlace de YouTube."
      );
      return;
    }

    markAutoDjPlayed(nextTrack.id);
    setAutoDjStatus(`Auto DJ: cargando "${nextTrack.title}" en Deck ${nextDeck}...`);
    if (!queued?.cued) loadTrackToDeck(nextTrack, nextDeck);

    const leadPitch = leadDeck === "A" ? pitchA : pitchB;
    const leadActualBpm = leadTrack.bpm * (1 + leadPitch / 100);

    // Only crossfade once the incoming deck is really playing. A track that never starts
    // is dropped, and the next tick tries another one.
    const stepMs = 200;
    let waited = 0;
    let started = false;
    autoDjCrossfadeTimerRef.current = window.setInterval(() => {
      waited += stepMs;
      if (!started && waited >= 1200) {
        started = true;
        // Skip tempo-matching if either BPM is unknown (e.g. local files)
        if (leadTrack.bpm > 0 && nextTrack.bpm > 0) {
          const neededPitch = Math.max(-10, Math.min(10, (leadActualBpm / nextTrack.bpm - 1) * 100));
          if (nextDeck === "A") setPitchA(neededPitch);
          else setPitchB(neededPitch);
        }
        startDeck(nextDeck);
      } else if (started && liveRef.current.playing[nextDeck]) {
        setAutoDjStatus(`Auto DJ: mezclando Deck ${leadDeck} → Deck ${nextDeck} ("${nextTrack.title}")`);
        runAutoDjCrossfade(leadDeck, nextDeck);
      } else if (waited >= AUTO_DJ_START_TIMEOUT_MS) {
        cancelAutoDjTransition(leadDeck);
      }
    }, stepMs);
  };

  const stopAutoDjTimer = () => {
    if (autoDjCrossfadeTimerRef.current !== null) {
      window.clearInterval(autoDjCrossfadeTimerRef.current);
      autoDjCrossfadeTimerRef.current = null;
    }
  };

  // Drops the incoming track and gives the mix back to the leading deck
  const cancelAutoDjTransition = (leadDeck: "A" | "B") => {
    stopAutoDjTimer();
    handleResetTrack(leadDeck === "A" ? "B" : "A");
    setCrossfader(leadDeck === "A" ? -100 : 100);
    autoDjTransitioningRef.current = false;
    setAutoDjStatus("Auto DJ: el video no se pudo reproducir, probando con otra pista...");
  };

  // A failed leading deck is handled by the tick below; this covers the other deck
  const handleAutoDjError = (deck: "A" | "B") => {
    const leadDeck = autoDjActiveDeckRef.current;
    const failed = liveRef.current.track[deck];
    if (failed) autoDjFailedIdsRef.current.add(failed.id);
    if (!leadDeck || deck === leadDeck) return;
    if (autoDjTransitioningRef.current) {
      cancelAutoDjTransition(leadDeck);
    } else {
      autoDjQueuedRef.current = null;
      setAutoDjStatus("Auto DJ: ese tema no se puede reproducir aquí. Cargando otro...");
    }
  };

  // Checked every second while Auto DJ is on; always reflects the latest render's state
  const runAutoDjTick = () => {
    if (!isAutoDjOn || autoDjTransitioningRef.current) return;
    const leadDeck = autoDjActiveDeckRef.current;
    if (!leadDeck) return;

    const leadTrack = leadDeck === "A" ? trackA : trackB;
    if (!leadTrack) {
      // The live deck was ejected: go straight to the song waiting on the other one
      const next = autoDjQueuedRef.current;
      if (!next?.cued) return;
      const nextDeck = leadDeck === "A" ? "B" : "A";
      autoDjQueuedRef.current = null;
      autoDjActiveDeckRef.current = nextDeck;
      setCrossfader(nextDeck === "A" ? -100 : 100);
      startDeck(nextDeck);
      setAutoDjStatus(`Auto DJ: Deck ${nextDeck} en vivo con "${next.track.title}".`);
      return;
    }

    if (autoDjMixNowRef.current && !document.hidden) {
      autoDjMixNowRef.current = false;
      beginAutoDjTransition(leadDeck, leadTrack);
      return;
    }

    const isLeadPlaying = liveRef.current.playing[leadDeck];
    if (isLeadPlaying && !leadTrack.isLocalFile && !document.hidden) refillAutoDj(leadTrack);

    // The live video failed: move on instead of waiting for an end that never comes
    if (leadDeck === "A" ? videoErrorA : videoErrorB) {
      beginAutoDjTransition(leadDeck, leadTrack);
      return;
    }

    const { time, duration } = getDeckProgress(leadDeck);
    if (duration <= 0) return;

    const remaining = duration - time;
    // Let a local queue play out, and never hand over to YouTube while the phone is locked:
    // the video wouldn't start and the music would simply stop.
    if (leadTrack.isLocalFile && (hasLocalTrack(leadDeck, 1) || document.hidden)) return;

    // No lower bound: if the song already ended (e.g. the phone slept), still move on
    if (remaining <= AUTO_DJ_LEAD_SECONDS) {
      beginAutoDjTransition(leadDeck, leadTrack);
    } else if (isLeadPlaying && !document.hidden) {
      cueNextAutoDjTrack(leadDeck, leadTrack);
    }
  };

  // Keep the ref pointing at the freshest tick closure (avoids stale state in the interval below)
  useEffect(() => {
    autoDjTickRef.current = runAutoDjTick;
    autoDjErrorRef.current = handleAutoDjError;
  });

  useEffect(() => {
    if (!isAutoDjOn) return;
    const interval = window.setInterval(() => autoDjTickRef.current(), 1000);
    return () => window.clearInterval(interval);
  }, [isAutoDjOn]);

  const askWhatToPlay = () => {
    setShowAiCopilot(true);
    showAiToast("Tu biblioteca está vacía. Dile a la IA qué música quieres y empieza a sonar sola.");
  };

  // The load button of an empty deck
  const loadAnyTrack = (deck: "A" | "B") => {
    const onDecks = [trackA?.id, trackB?.id];
    const unused = (tracks: DJTrack[]) => tracks.filter((t) => !onDecks.includes(t.id));
    const options = [savedTracks.filter(isWanted), libraryTracks.filter(isWanted), libraryTracks].map(unused).find((t) => t.length > 0) ?? [];
    if (options.length > 0) handleLoadTrack(shuffle(options)[0], deck);
    else askWhatToPlay();
  };

  // Turns Auto DJ on/off, picking a leading deck (and bootstrapping one if both are empty)
  const handleToggleAutoDj = () => {
    if (isAutoDjOn) {
      stopAutoDjTimer();
      autoDjQueuedRef.current = null;
      autoDjPlaylistRef.current = [];
      autoDjHasPlaylistRef.current = false;
      autoDjPartyRef.current = null;
      autoDjMixNowRef.current = false;
      autoDjTransitioningRef.current = false;
      autoDjActiveDeckRef.current = null;
      setIsAutoDjOn(false);
      setAutoDjStatus("");
      return;
    }
    startAutoDj();
  };

  // With a `firstTrack`, an idle console starts with it instead of whatever was left loaded
  const startAutoDj = (firstTrack?: DJTrack) => {
    let leadDeck: "A" | "B" | null = null;
    autoDjFailedIdsRef.current.clear();
    if (isPlayingA) leadDeck = "A";
    else if (isPlayingB) leadDeck = "B";
    else if (!firstTrack && trackA && isWanted(trackA)) leadDeck = "A";
    else if (!firstTrack && trackB && isWanted(trackB)) leadDeck = "B";

    if (!leadDeck) {
      // Songs that already sounded are known to work
      const starter = firstTrack ?? shuffle(savedTracks.filter(isWanted))[0] ?? shuffle(libraryTracks.filter(isWanted))[0]
        ?? shuffle(libraryTracks)[0];
      if (!starter) {
        askWhatToPlay();
        return;
      }
      autoDjPlayedIdsRef.current = new Set([starter.id]);
      loadTrackToDeck(starter, "A");
      setCrossfader(-100);
      window.setTimeout(() => startDeck("A"), 500);
      leadDeck = "A";
    } else {
      autoDjPlayedIdsRef.current = new Set([trackA?.id, trackB?.id].filter((id): id is string => !!id));
      setCrossfader(leadDeck === "A" ? -100 : 100);
      startDeck(leadDeck);
    }

    autoDjActiveDeckRef.current = leadDeck;
    autoDjTransitioningRef.current = false;
    setAutoDjStatus(`Auto DJ activado. Deck ${leadDeck} liderando la sesión.`);
    setIsAutoDjOn(true);
  };

  const liveTrack = autoDjActiveDeckRef.current === "B" ? trackB : trackA;

  return (
    <main className="min-h-dvh bg-[#09090b] text-zinc-100 flex flex-col justify-between" id="app-root">
      {/* ================= HEADER CONTROLS ================= */}
      <header className="relative bg-zinc-950 border-b border-zinc-900 px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-4 select-none z-30" id="header-control">
        <Snow />
        <div className="flex items-center gap-3">
          <div className="relative h-9 w-9 shrink-0 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <SantaHat />
            <Disc className="w-5 h-5 animate-spin" style={{ animationDuration: "3s" }} />
          </div>
          <div>
            <h1 className="text-sm font-black tracking-widest text-white uppercase flex items-center gap-2">
              MIX CONSOLE • {profileName}
              <span className="text-[10px] bg-red-600 px-2 py-0.5 rounded text-white animate-pulse">PRO v5.0</span>
            </h1>
            <p className="text-[10px] text-zinc-500 font-mono tracking-wider">
              CONSOLA PROFESIONAL DE MEZCLA DE MÚSICA Y VIDEO DE DOBLE PANTALLA
            </p>
            <HolidayGreeting />
          </div>
        </div>

        {/* Multi-Screen Popout Launch Bar & Copilot Toggle */}
        <div className="flex flex-wrap items-center gap-2" id="popout-launch-bar">
          <button
            type="button"
            onClick={handleToggleAutoDj}
            disabled={isYTApiLoading}
            className={`flex items-center gap-1.5 px-3 py-1.5 font-mono text-xs font-bold rounded-lg border transition shadow-sm ${
              isYTApiLoading ? "opacity-50 cursor-not-allowed" : ""
            } ${
              isAutoDjOn
                ? "bg-emerald-950/80 border-emerald-500 text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.3)]"
                : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-emerald-400 hover:border-emerald-800"
            }`}
            title="Activar/Desactivar Mezcla Automática (Auto DJ)"
            id="btn-toggle-autodj"
          >
            <Radio className="w-3.5 h-3.5" />
            AUTO DJ {isAutoDjOn ? "ON" : "OFF"}
          </button>

          <button
            type="button"
            onClick={() => setShowAiCopilot(!showAiCopilot)}
            className={`flex items-center gap-1.5 px-3 py-1.5 font-mono text-xs font-bold rounded-lg border transition shadow-sm ${
              showAiCopilot
                ? "bg-purple-950/80 border-purple-500 text-purple-300 shadow-[0_0_8px_rgba(147,51,234,0.3)]"
                : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-purple-400 hover:border-purple-800"
            }`}
            title="Activar/Desactivar Panel Copiloto de IA Gemini"
          >
            <Cpu className="w-3.5 h-3.5" />
            {isGeminiLoading ? `IA TRABAJANDO${aiPending.length > 1 ? ` (${aiPending.length})` : "..."}` : `COPILOTO IA ${showAiCopilot ? "ACTIVO" : "INACTIVO"}`}
          </button>

          <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider hidden xl:inline">|</span>
          
          <button
            type="button"
            onClick={() => openPopout("dual")}
            className="hide-on-tv flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 hover:bg-zinc-850 text-xs font-mono font-bold rounded-lg border border-zinc-800 text-zinc-300 hover:text-white transition shadow-sm"
            title="Abrir pantalla doble (A+B) para proyectores/televisores"
          >
            <Monitor className="w-3.5 h-3.5 text-cyan-400" />
            PANTALLA DUAL (A+B) ↗
          </button>

          <a
            href="/tv/"
            className="hide-on-tv flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 text-xs font-mono font-bold rounded-lg border border-zinc-800 text-zinc-300 hover:text-white transition shadow-sm"
            title="Descargar la app para Android TV"
            target="_blank"
            rel="noopener"
          >
            <Tv className="w-3.5 h-3.5 text-cyan-400" />
            APP PARA TV
          </a>

          <a
            href="/celular/"
            className="hide-on-tv flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 text-xs font-mono font-bold rounded-lg border border-zinc-800 text-zinc-300 hover:text-white transition shadow-sm"
            title="Usar DJ Console como app en Android o iPhone"
            target="_blank"
            rel="noopener"
          >
            <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
            APP PARA CELULAR
          </a>

          <LockedPhoneLink />
          <FullscreenButton />

          <button
            type="button"
            onClick={leaveProfile}
            id="btn-switch-profile"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 hover:bg-red-950/40 hover:border-red-800/60 border border-zinc-800 text-xs font-mono font-bold rounded-lg text-zinc-400 hover:text-red-400 transition shadow-sm"
            title="Volver a la pantalla de perfiles (la música se detiene)"
          >
            <User className="w-3.5 h-3.5 text-cyan-400" />
            CAMBIAR PERFIL
          </button>
        </div>

        {/* Dynamic Status Badges */}
        <div className="flex items-center gap-4 text-xs font-mono">
          <div className="flex items-center gap-1.5 bg-zinc-900 px-3 py-1.5 rounded-lg border border-zinc-800">
            <Laptop className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-zinc-400">API YOUTUBE:</span>
            {isYTApiLoading ? (
              <span className="text-amber-500 animate-pulse font-bold">CARGANDO...</span>
            ) : isYTApiReady ? (
              <span className="text-green-400 font-bold">ONLINE</span>
            ) : (
              <span className="text-red-500 font-bold">FALLIDO</span>
            )}
          </div>

          <div className="hidden lg:flex items-center gap-1.5 bg-zinc-900 px-3 py-1.5 rounded-lg border border-zinc-800">
            <Layers className="w-3.5 h-3.5 text-orange-400" />
            <span className="text-zinc-400">LATENCY:</span>
            <span className="text-green-400 font-bold">12ms</span>
          </div>

          <div className="bg-zinc-900 px-3 py-1.5 rounded-lg border border-zinc-800 flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
            <span className="text-zinc-500">MASTER TIME:</span>
            <span className="text-cyan-400 font-bold">{new Date().toLocaleTimeString()}</span>
          </div>
        </div>
      </header>
      <HolidayLights />

      {/* ================= MAIN DJ WORKSPACE ================= */}
      <section className="flex-1 p-4 lg:p-6 flex flex-col gap-6 z-20 max-w-[1700px] w-full mx-auto" id="dj-workspace">
        {isYTApiLoading && (
          <div className="flex-1 flex flex-col items-center justify-center py-20 gap-4 bg-zinc-950/60 rounded-3xl border border-zinc-900" id="loader-view">
            <Disc className="w-16 h-16 text-cyan-400 animate-spin" style={{ animationDuration: "2s" }} />
            <h2 className="text-lg font-mono font-bold tracking-widest text-zinc-200">INICIALIZANDO CONSOLA...</h2>
            <p className="text-xs text-zinc-500">Cargando módulos de renderizado y el reproductor de YouTube.</p>
          </div>
        )}

        {!isYTApiLoading && (
          <>
            {/* AUTO DJ STATUS BAR */}
            {isAutoDjOn && (
              <div
                className="flex items-center gap-3 bg-emerald-950/30 border border-emerald-700/40 rounded-xl px-4 py-2.5 text-xs font-mono"
                id="auto-dj-status-bar"
              >
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-emerald-400 font-bold tracking-wider">AUTO DJ ON AIR</span>
                </div>
                <span className="text-zinc-400 truncate">{autoDjStatus}</span>
              </div>
            )}
            {isAutoDjOn && liveTrack && (
              <DanceFloor
                song={liveTrack.title}
                rating={ratings[liveTrack.id] ?? 0}
                onRate={(rating) => {
                  setRatings((prev) => ({ ...prev, [liveTrack.id]: rating }));
                  if (rating === -1) showAiToast("Anotado: Auto DJ no lo va a elegir más en este perfil.");
                }}
                onReact={reactToFloor}
              />
            )}

            {/* Shown after returning from a locked screen that cut YouTube playback */}
            {showLockNotice && (
              <div
                className="flex items-start gap-3 bg-amber-950/30 border border-amber-700/40 rounded-xl px-4 py-2.5 text-xs text-amber-300"
                role="status"
                id="lock-notice-bar"
              >
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1">
                  YouTube detiene sus videos al bloquear el celular o salir de la app. Para escuchar con la pantalla
                  bloqueada, carga tus canciones con el botón MÚSICA LOCAL de cualquier deck.
                </span>
                <button type="button" onClick={() => setShowLockNotice(false)} className="font-bold hover:text-white">
                  Entendido
                </button>
              </div>
            )}

            {/* Pop-out connection notices */}
            {popoutNotice && (
              <div
                className="flex flex-col gap-1 bg-amber-950/30 border border-amber-700/40 rounded-xl px-4 py-2.5 text-xs font-mono text-amber-400"
                id="popout-notice-bar"
              >
                <span>{popoutNotice}</span>
              </div>
            )}

            {/* Row: Deck A | Central Mixer | Deck B */}
            {/* On phones in landscape (width < 1024px, so it never fights the lg: desktop layout),
                Deck A and Deck B sit side by side so both channels stay visible, with the
                Mixer moved full-width below them instead of squeezed into a third column. */}
            <div
              className="grid grid-cols-1 max-[1023px]:landscape:grid-cols-2 lg:grid-cols-12 gap-4 lg:gap-6 items-stretch"
              id="main-hardware-layout"
            >
              {/* DECK A (LEFT CDJ) */}
              <div className="max-[1023px]:landscape:col-span-1 lg:col-span-4" id="hardware-deck-a">
                <Deck
                  id="A"
                  track={trackA}
                  isPlaying={isPlayingA}
                  videoError={videoErrorA}
                  onPlayPause={() => handlePlayPause("A")}
                  onLoadTrack={() => {
                    loadAnyTrack("A");
                  }}
                  onResetTrack={() => {
                    if (autoDjActiveDeckRef.current !== "A" && !autoDjTransitioningRef.current) autoDjQueuedRef.current = null;
                    handleResetTrack("A");
                  }}
                  pitch={pitchA}
                  setPitch={setPitchA}
                  effectiveVolume={calculateEffectiveVolume("A", crossfader, volA, masterVolume)}
                  syncBpm={() => handleBpmSync("A")}
                  otherDeckBpm={bpmB}
                  playerRef={{ current: playersRef.current.A }}
                  screenMode={screenModeA}
                  setScreenMode={(mode) => (mode === "external" ? openPopout("A") : returnToConsole("A"))}
                  expanded={!expandedDecks.includes("A") ? null : expandedDecks.length === 1 ? "full" : "first"}
                  onExpand={canExpand.A ? () => expandVideo("A") : undefined}
                  onShrink={() => setIsVideoExpanded(false)}
                  externalCurrentTime={currentTimeA}
                  externalDuration={durationA}
                  onSeek={(time) => handleSeek("A", time)}
                  onLoopChange={(active, start, end, beats) => handleLoopChange("A", active, start, end, beats)}
                  emergencyAudioRef={emergencyAudioRefA}
                  onLoadEmergencyFiles={(files) => handleEmergencyFilesSelected("A", files)}
                  onSkipLocal={(direction) => skipLocalTrack("A", direction)}
                  hasNextLocal={hasLocalTrack("A", 1)}
                />
              </div>

              {/* MIXER (CENTER CONSOLE) */}
              <div
                className="max-[1023px]:landscape:col-span-2 max-[1023px]:landscape:order-3 lg:order-none lg:col-span-4"
                id="hardware-mixer"
              >
                <Mixer
                  // Deck A parameters
                  volA={volA}
                  setVolA={setVolA}
                  gainA={gainA}
                  setGainA={setGainA}
                  eqHighA={eqHighA}
                  setEqHighA={setEqHighA}
                  eqMidA={eqMidA}
                  setEqMidA={setEqMidA}
                  eqLowA={eqLowA}
                  setEqLowA={setEqLowA}
                  filterA={filterA}
                  setFilterA={setFilterA}
                  cueA={cueA}
                  setCueA={setCueA}
                  isPlayingA={isPlayingA}

                  // Deck B parameters
                  volB={volB}
                  setVolB={setVolB}
                  gainB={gainB}
                  setGainB={setGainB}
                  eqHighB={eqHighB}
                  setEqHighB={setEqHighB}
                  eqMidB={eqMidB}
                  setEqMidB={setEqMidB}
                  eqLowB={eqLowB}
                  setEqLowB={setEqLowB}
                  filterB={filterB}
                  setFilterB={setFilterB}
                  cueB={cueB}
                  setCueB={setCueB}
                  isPlayingB={isPlayingB}

                  // Master control parameters
                  crossfader={crossfader}
                  setCrossfader={setCrossfader}
                  masterVolume={masterVolume}
                  setMasterVolume={setMasterVolume}
                />
              </div>

              {/* DECK B (RIGHT CDJ) */}
              <div className="max-[1023px]:landscape:col-span-1 lg:col-span-4" id="hardware-deck-b">
                <Deck
                  id="B"
                  track={trackB}
                  isPlaying={isPlayingB}
                  videoError={videoErrorB}
                  onPlayPause={() => handlePlayPause("B")}
                  onLoadTrack={() => {
                    loadAnyTrack("B");
                  }}
                  onResetTrack={() => {
                    if (autoDjActiveDeckRef.current !== "B" && !autoDjTransitioningRef.current) autoDjQueuedRef.current = null;
                    handleResetTrack("B");
                  }}
                  pitch={pitchB}
                  setPitch={setPitchB}
                  effectiveVolume={calculateEffectiveVolume("B", crossfader, volB, masterVolume)}
                  syncBpm={() => handleBpmSync("B")}
                  otherDeckBpm={bpmA}
                  playerRef={{ current: playersRef.current.B }}
                  screenMode={screenModeB}
                  setScreenMode={(mode) => (mode === "external" ? openPopout("B") : returnToConsole("B"))}
                  expanded={!expandedDecks.includes("B") ? null : expandedDecks.length === 1 ? "full" : "second"}
                  onExpand={canExpand.B ? () => expandVideo("B") : undefined}
                  onShrink={() => setIsVideoExpanded(false)}
                  externalCurrentTime={currentTimeB}
                  externalDuration={durationB}
                  onSeek={(time) => handleSeek("B", time)}
                  onLoopChange={(active, start, end, beats) => handleLoopChange("B", active, start, end, beats)}
                  emergencyAudioRef={emergencyAudioRefB}
                  onLoadEmergencyFiles={(files) => handleEmergencyFilesSelected("B", files)}
                  onSkipLocal={(direction) => skipLocalTrack("B", direction)}
                  hasNextLocal={hasLocalTrack("B", 1)}
                />
              </div>
            </div>

            {/* GEMINI AI DJ CO-PILOT MODULE */}
            {showAiCopilot && (
              <div 
                className="bg-zinc-950/95 border border-purple-500/40 rounded-2xl p-4 sm:p-6 shadow-[0_0_25px_rgba(147,51,234,0.15)] flex flex-col md:flex-row gap-6 relative overflow-hidden" 
                id="gemini-copilot-module"
              >
                {/* Visual hardware accent bar */}
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-purple-500 via-indigo-500 to-purple-500 animate-pulse" />
                
                {/* Left Side: Controller Console with Input */}
                <div className="flex-1 space-y-4">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-purple-500 animate-ping shrink-0" />
                    <span className="text-xs font-mono font-black text-purple-400 tracking-widest uppercase">
                      GEMINI CO-PILOT AI DJ ENGINE v2.5
                    </span>
                  </div>
                  
                  <p className="text-xs text-zinc-400 font-sans leading-relaxed">
                    Pide música por género, artista, canción, ritmo o época y la IA la busca en YouTube. También puedes pedirle que mezcle o ajuste la consola.
                  </p>
                  
                  <div className="flex gap-2 relative">
                    <input
                      type="text"
                      placeholder="ej. Pon salsa de los 90, trae temas de Shakira, mezcla al Deck B..."
                      value={geminiPrompt}
                      onChange={(e) => setGeminiPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        handleAskGemini(geminiPrompt);
                        setGeminiPrompt("");
                      }}
                      className="flex-1 bg-zinc-900 border border-zinc-800 focus:border-purple-500 rounded-xl px-4 py-3 text-sm text-white placeholder-zinc-600 focus:outline-none transition font-medium"
                    />
                    <button
                      onClick={() => {
                        handleAskGemini(geminiPrompt);
                        setGeminiPrompt("");
                      }}
                      disabled={!geminiPrompt.trim()}
                      className={`px-5 py-3 rounded-xl font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition duration-300 shrink-0 ${
                        !geminiPrompt.trim()
                          ? "bg-zinc-900 border border-zinc-800 text-zinc-600 cursor-default"
                          : "bg-purple-600 hover:bg-purple-500 text-white shadow-[0_0_15px_rgba(147,51,234,0.3)] hover:shadow-[0_0_20px_rgba(147,51,234,0.5)] cursor-pointer"
                      }`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      PEDIR
                    </button>
                  </div>
                  
                  {/* Quick Preset Commands Tags */}
                  <div>
                    <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest block mb-2 font-bold">
                      PEDIDOS RÁPIDOS:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: "🎉 Armar fiesta", run: () => setPartyRequest("") },
                        { label: "🎵 Trae reggaetón", run: () => askForMusic("reggaetón para bailar", "reggaeton para bailar exitos", "reggaeton") },
                        { label: "🪗 Trae cumbia", run: () => askForMusic("cumbias conocidas", "cumbias clasicas exitos", "cumbia") },
                        { label: "🎸 Rock en español", run: () => askForMusic("clásicos del rock en español", "rock en español clasicos", "rock español") },
                        { label: "➕ Más como esto", run: () => handleAskGemini("Trae y reproduce más música parecida a la que está sonando ahora.") },
                        { label: "⚡ Sincronizar y Mezclar", run: quickSync },
                        { label: "🔊 Transición Suave", run: quickFade },
                        { label: "🎛️ Subir Agudos", run: quickHighs },
                        { label: "🔇 Corte Rápido (Cut)", run: quickCut }
                      ].map((item) => (
                        <button
                          key={item.label}
                          onClick={item.run}
                          className="px-2.5 py-1.5 bg-zinc-900/60 hover:bg-purple-950/30 border border-zinc-850 hover:border-purple-800 text-[10px] text-zinc-400 hover:text-purple-300 font-mono rounded-lg transition"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                
                {/* Right Side: Log of reasoning and telemetry console */}
                <div className="w-full md:w-80 bg-zinc-900/40 border border-zinc-850 p-4 rounded-xl flex flex-col justify-between h-56 font-mono select-none">
                  <div className="space-y-3 overflow-y-auto flex-1 pr-1" style={{ maxHeight: "150px" }}>
                    <div className="text-[10px] text-zinc-500 font-bold uppercase border-b border-zinc-850 pb-1.5 flex justify-between items-center">
                      <span>TELEMETRÍA DE MEZCLA IA</span>
                      <span className="text-[8px] px-1.5 py-0.5 rounded bg-purple-950 border border-purple-800 text-purple-400">ONLINE</span>
                    </div>
                    
                    {isGeminiLoading ? (
                      <div className="flex flex-col items-center justify-center py-6 gap-2 text-zinc-500">
                        <Cpu className="w-5 h-5 text-purple-500 animate-bounce" />
                        <span className="text-[10px] text-center font-sans">Trabajando en: "{aiPending[0]}"</span>
                        <span className="text-[9px] text-center font-sans">Puedes seguir usando la consola o cerrar este panel.</span>
                        {aiPending.length > 1 && <span className="text-[9px]">{aiPending.length - 1} EN ESPERA</span>}
                      </div>
                    ) : geminiError ? (
                      <div className="text-[10px] text-red-400 whitespace-pre-wrap leading-tight">
                        ERROR: {geminiError}
                      </div>
                    ) : geminiResponse ? (
                      <div className="space-y-2">
                        <div className="text-[10px] text-purple-300 leading-relaxed font-sans">
                          {geminiResponse.reasoning}
                        </div>
                        {geminiResponse.music?.error && (
                          <div className="text-[10px] text-red-400" role="alert">{geminiResponse.music.error}</div>
                        )}
                        {!!geminiResponse.music?.tracks.length && (
                          <div className="space-y-1" id="ai-found-music">
                            <span className="text-[10px] text-green-400 block font-bold">
                              {geminiResponse.music.tracks.length} EN TU BIBLIOTECA:
                            </span>
                            {geminiResponse.music.tracks.map((t) => (
                              <div key={t.id} className="text-[10px] text-zinc-300 font-sans truncate">
                                {t.title} · <span className="text-zinc-500">{t.artist}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {geminiResponse.actions && geminiResponse.actions.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[8px] text-zinc-500 block uppercase font-bold">ACCIONES EJECUTADAS:</span>
                            {geminiResponse.actions.map((act: any, i: number) => (
                              <div key={i} className="text-[9px] text-green-400 flex items-center gap-1">
                                <span className="text-zinc-600">›</span>
                                <span>
                                  {act.target === "mixer" 
                                    ? `Mixer: ${act.action} -> ${act.value}` 
                                    : `${act.target === "deckA" ? "Deck A" : "Deck B"}: ${act.action} ${act.value !== undefined ? `(${act.value})` : ""}`}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-[9px] text-zinc-600 leading-normal">
                        Esperando orden... Haz clic en un comando rápido o escribe tu propia mezcla para iniciar la IA de control.
                      </div>
                    )}
                  </div>
                  
                  {/* Footer telemetry status line */}
                  <div className="border-t border-zinc-850 pt-2 flex justify-between text-[8px] text-zinc-600">
                    <span>HISTORY: {geminiHistory.length} LOGS</span>
                    {geminiResponse?.usage && (
                      <span id="ai-usage">ÚLTIMO PEDIDO: {geminiResponse.usage.input + geminiResponse.usage.output} TOKENS · BÚSQUEDAS DE HOY: {searchesUsed()} DE {SEARCHES_PER_DAY}</span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Row: Music Library crate manager */}
            <div id="media-library-crate">
              <Library
                onLoadToDeck={handleLoadTrack}
                customTracks={customTracks}
                setCustomTracks={setCustomTracks}
                savedTracks={savedTracks}
                onPlaySaved={() => {
                  const ofGenre = savedTracks.filter(isWanted);
                  playSaved(ofGenre.length > 0 ? ofGenre : savedTracks);
                }}
                selectedGenre={selectedGenre}
                onSelectGenre={selectGenre}
                genreOverrides={genreOverrides}
                onEditGenre={(id, genre) => setGenreOverrides((prev) => ({ ...prev, [id]: genre }))}
                onRemoveSaved={forgetPlayed}
                liveDeck={isAutoDjOn ? autoDjActiveDeckRef.current : null}
                currentTrackA={trackA}
                currentTrackB={trackB}
              />
            </div>

            {/* Row: Playback History */}
            <div id="playback-history-section">
              <History
                history={playbackHistory}
                onRepeat={handleLoadTrack}
                onEditEntry={handleEditHistoryEntry}
                onDeleteEntry={handleDeleteHistoryEntry}
                onClearAll={handleClearHistory}
                currentTrackA={trackA}
                currentTrackB={trackB}
              />
            </div>
          </>
        )}
      </section>

      {/* AI result, visible wherever the DJ is and even with the panel closed */}
      {hasNotices && (
        <div
          ref={noticesRef}
          className="fixed z-50 m-0 p-0 border-0 bg-transparent text-white top-auto bottom-16 inset-x-4 w-auto sm:left-auto sm:w-96 space-y-2"
          id="ai-notices"
        >
      {partyRequest !== null && (
        <PartyQuestion
          key={partyRequest}
          request={partyRequest}
          onBuild={buildParty}
          onSearchOnly={() => {
            setPartyRequest(null);
            runAiRequest(partyRequest);
          }}
          onCancel={() => setPartyRequest(null)}
        />
      )}
      {aiQuestions.length > 0 && (
        <div className="rounded-xl border border-purple-600 bg-zinc-950 p-4 shadow-2xl space-y-3" role="alertdialog" aria-label="Elegir de dónde traer la música" id="ai-question">
          <div className="flex items-start gap-2 text-sm">
            <span className="flex-1">
              {aiQuestions[0].tracks.length === 1 ? "Tienes 1 tema guardado" : `Tienes ${aiQuestions[0].tracks.length} temas guardados`} para "{aiQuestions[0].prompt}". ¿Uso tu lista o busco nuevos?
            </span>
            <button type="button" onClick={() => answerQuestion(null)} className="font-bold px-1" aria-label="Cancelar pedido">✕</button>
          </div>
          <div className="flex gap-2 text-xs font-bold">
            <button type="button" onClick={() => answerQuestion(true)} className="flex-1 rounded-lg bg-purple-600 hover:bg-purple-500 px-3 py-3">
              Usar mi lista ({aiQuestions[0].tracks.length})
            </button>
            <button type="button" onClick={() => answerQuestion(false)} className="flex-1 rounded-lg border border-zinc-600 hover:border-zinc-400 px-3 py-3">
              Buscar nuevos
            </button>
          </div>
        </div>
      )}
      {aiToast && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs shadow-2xl bg-zinc-950 ${
            aiToast.isError ? "border-red-700 text-red-300" : "border-purple-600 text-zinc-100"
          }`}
          role={aiToast.isError ? "alert" : "status"}
          id="ai-toast"
        >
          <Cpu className="w-4 h-4 shrink-0" />
          <span className="flex-1">{aiToast.text}</span>
          <button type="button" onClick={() => setAiToast(null)} className="font-bold" aria-label="Cerrar aviso">✕</button>
        </div>
      )}
        </div>
      )}

      {/* ================= FOOTER / STATUS BAR ================= */}
      <footer className="bg-zinc-950 border-t border-zinc-900/80 py-3.5 px-6 flex justify-between items-center text-[10px] font-mono text-zinc-600 select-none z-10" id="footer-status">
        <div className="flex items-center gap-1.5">
          <HelpCircle className="w-3.5 h-3.5 text-zinc-500" />
          <span>GUÍA RÁPIDA: Doble clic en cualquier perilla giratoria (EQ/Filtros) para restaurar a 0dB.</span>
        </div>
        <div>
          <span>YOUTUBE DJ MIX STATION • MULTI-VIEW PRO CONSOLE</span>
        </div>
      </footer>
    </main>
  );
}
