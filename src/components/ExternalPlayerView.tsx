import React, { useEffect, useRef, useState } from "react";
import { Disc, Eye, EyeOff, Play } from "lucide-react";
import { DJTrack } from "../types";
import { hideCaptions } from "../captions";
import { calculatePlaybackRate } from "../playbackRate";

// Pop-out screens (one deck or both), driven by the console over a BroadcastChannel:
//   screen  -> console: READY (can take the deck), PLAYER_STATE, ERROR, CLOSED
//   console -> screen:  PING (who is there?), LOAD, PLAY, PAUSE, SEEK, SET_*, EJECT
// The console only hands a deck over after READY, so nothing is lost while this page loads.
export const SYNC_CHANNEL = "youtube_dj_sync_channel";

const formatTime = (secs: number) => {
  if (!isFinite(secs)) return "00:00";
  const min = Math.floor(secs / 60);
  const sec = Math.floor(secs % 60);
  return `${min.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
};

interface ExternalDeckProps {
  deck: "A" | "B";
  isApiReady: boolean;
  isHudVisible: boolean;
}

const ExternalDeck: React.FC<ExternalDeckProps> = ({ deck, isApiReady, isHudVisible }) => {
  const [track, setTrack] = useState<DJTrack | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);

  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null); // set only once the player is ready

  useEffect(() => {
    if (!isApiReady) return;
    const channel = new BroadcastChannel(SYNC_CHANNEL);
    const screenId = Math.random().toString(36).slice(2);

    // What the console last asked for; the player catches up with it when it becomes ready
    let current: DJTrack | null = null;
    let startAt = 0;
    let shouldPlay = false;
    let volume = 100;
    let rate = 1;
    let loop: { start: number; end: number } | null = null;
    let owned = true; // false once another screen takes over this deck
    let wasPlaying = false;
    let playRequestedAt = 0;

    const requestPlay = () => {
      shouldPlay = true;
      playRequestedAt = Date.now();
      playerRef.current?.playVideo();
    };

    const applyLoad = () => {
      const player = playerRef.current;
      if (!player || !current) return;
      const args = { videoId: current.youtubeId, startSeconds: startAt };
      player.setVolume(volume);
      if (shouldPlay) player.loadVideoById(args);
      else player.cueVideoById(args);
      player.setPlaybackRate(rate);
    };

    const createPlayer = () => {
      // YouTube replaces this element with its iframe, so keep it out of React's tree
      const mount = document.createElement("div");
      hostRef.current!.appendChild(mount);
      const player = new window.YT.Player(mount, {
        width: "100%",
        height: "100%",
        playerVars: {
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            playerRef.current = player;
            announce(); // only now, so the console keeps playing until this screen really can
          },
          onApiChange: (event: any) => hideCaptions(event.target),
          onStateChange: (event: any) => {
            if (event.data === 1) hideCaptions(event.target);
            // Follow pauses made by clicking the video itself, but not a blocked start
            if (event.data === 1) shouldPlay = true;
            else if (event.data === 2 && wasPlaying) shouldPlay = false;
            if (event.data !== 3) wasPlaying = event.data === 1;
          },
          onError: () => {
            if (!owned || !current) return;
            shouldPlay = false;
            setFailed(true);
            channel.postMessage({ type: "ERROR", deckId: deck, trackId: current.id });
          },
        },
      });
    };

    const eject = () => {
      current = null;
      shouldPlay = false;
      loop = null;
      playerRef.current?.stopVideo();
      setTrack(null);
      setNeedsTap(false);
    };

    const announce = () => channel.postMessage({ type: "READY", deckId: deck, screenId });

    channel.onmessage = ({ data }) => {
      if (data.type === "PING") {
        if (owned && playerRef.current) announce();
        return;
      }
      if (data.deckId !== deck) return;
      if (data.type === "READY") {
        // Another screen opened for this deck: let it go, or both would sound at once
        if (data.screenId !== screenId) {
          owned = false;
          eject();
        }
        return;
      }
      if (!owned) return;

      switch (data.type) {
        case "LOAD":
          current = data.track;
          startAt = data.time || 0;
          shouldPlay = !!data.play;
          playRequestedAt = Date.now();
          volume = data.volume;
          rate = calculatePlaybackRate(data.pitch);
          setTrack(data.track);
          setTime(startAt);
          setDuration(0);
          setFailed(false);
          setNeedsTap(false);
          applyLoad();
          break;
        case "PLAY":
          requestPlay();
          break;
        case "PAUSE":
          shouldPlay = false;
          playerRef.current?.pauseVideo();
          break;
        case "SEEK":
          startAt = data.time;
          playerRef.current?.seekTo(data.time, true);
          break;
        case "SET_VOLUME":
          volume = data.volume;
          playerRef.current?.setVolume(volume);
          break;
        case "SET_PITCH":
          rate = calculatePlaybackRate(data.pitch);
          playerRef.current?.setPlaybackRate(rate);
          break;
        case "SET_LOOP":
          loop = data.payload.active ? data.payload : null;
          break;
        case "EJECT":
          eject();
          break;
      }
    };

    const interval = window.setInterval(() => {
      const player = playerRef.current;
      if (!owned || !current || !player) return;
      const state = player.getPlayerState();
      let t = player.getCurrentTime() || 0;
      const d = player.getDuration() || 0;
      if (loop && t >= loop.end) {
        player.seekTo(loop.start, true);
        t = loop.start;
      }
      setTime(t);
      setDuration(d);
      if (state === 0) shouldPlay = false; // ended
      // Browsers can block sound in a window nobody has clicked yet
      setNeedsTap(shouldPlay && state !== 1 && state !== 3 && Date.now() - playRequestedAt > 2500);
      channel.postMessage({
        type: "PLAYER_STATE",
        deckId: deck,
        payload: { trackId: current.id, isPlaying: state === 1, currentTime: t, duration: d },
      });
    }, 100);

    const onPageHide = () => {
      if (owned) channel.postMessage({ type: "CLOSED", deckId: deck, playing: shouldPlay });
    };
    window.addEventListener("pagehide", onPageHide);
    createPlayer();

    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.clearInterval(interval);
      channel.close();
      try { playerRef.current?.destroy(); } catch {}
      playerRef.current = null;
      hostRef.current?.replaceChildren();
    };
  }, [deck, isApiReady]);

  const isA = deck === "A";

  return (
    <div className="flex flex-col min-h-0 min-w-0 bg-black" id={`popout-viewport-${deck.toLowerCase()}`}>
      {needsTap && (
        <button
          type="button"
          onClick={() => playerRef.current?.playVideo()}
          className="flex items-center justify-center gap-2 py-3 bg-amber-500 text-black text-sm font-bold"
        >
          <Play className="w-4 h-4 fill-current" /> Haz clic aquí para activar el video del Deck {deck}
        </button>
      )}

      <div className="relative flex-1 min-h-0 overflow-hidden">
        <div ref={hostRef} className="absolute inset-0" />
        {(!track || failed) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-zinc-950 p-6 text-center">
            <Disc className={`w-12 h-12 ${isA ? "text-cyan-500/40" : "text-orange-500/40"}`} />
            <span className="text-sm font-bold text-zinc-400">DECK {deck}</span>
            <p className="text-xs text-zinc-500">
              {failed ? `"${track?.title}" no se puede reproducir. Elige otro video en la consola.` : "Carga un video en este deck desde la consola."}
            </p>
          </div>
        )}
      </div>

      {isHudVisible && track && (
        <div className="flex items-center justify-between gap-4 px-4 py-2 bg-zinc-950 border-t border-zinc-800">
          <div className="min-w-0">
            <span className={`text-[10px] font-mono font-bold block ${isA ? "text-cyan-400" : "text-orange-400"}`}>DECK {deck}</span>
            <span className="text-sm font-bold text-zinc-100 block truncate">{track.title} · {track.artist}</span>
          </div>
          <span className="font-mono text-xs text-zinc-300 shrink-0">
            {formatTime(time)} / {formatTime(duration)} · {track.bpm} BPM
          </span>
        </div>
      )}
    </div>
  );
};

export const ExternalPlayerView: React.FC<{ playerType: "A" | "B" | "dual" }> = ({ playerType }) => {
  const [isHudVisible, setIsHudVisible] = useState(true);
  const [isApiReady, setIsApiReady] = useState(false);
  const [apiFailed, setApiFailed] = useState(false);

  useEffect(() => {
    if (window.YT?.Player) {
      setIsApiReady(true);
      return;
    }
    window.onYouTubeIframeAPIReady = () => setIsApiReady(true);
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    tag.onerror = () => setApiFailed(true);
    document.body.appendChild(tag);
    return () => {
      window.onYouTubeIframeAPIReady = undefined;
    };
  }, []);

  const handleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch((err) => console.error("Fullscreen failed:", err));
  };

  const decks: ("A" | "B")[] = playerType === "dual" ? ["A", "B"] : [playerType];

  return (
    <div className="h-dvh bg-black text-white flex flex-col select-none font-sans" id="popout-root">
      <div className={`flex-1 min-h-0 grid gap-px ${decks.length === 2 ? "grid-rows-2 md:grid-rows-1 md:grid-cols-2" : "grid-cols-1"}`}>
        {decks.map((deck) => (
          <ExternalDeck key={deck} deck={deck} isApiReady={isApiReady} isHudVisible={isHudVisible} />
        ))}
      </div>

      {isHudVisible ? (
        <div className="flex items-center justify-end gap-2 px-3 py-1.5 bg-zinc-950 border-t border-zinc-900">
          {!isApiReady && (
            <span className="flex-1 text-xs text-zinc-400" role="status">
              {apiFailed ? "No se pudo conectar con YouTube. Revisa tu conexión y recarga." : "Conectando con YouTube..."}
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsHudVisible(false)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 text-xs text-zinc-300 hover:text-white"
          >
            <EyeOff className="w-4 h-4" /> Ocultar datos
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            className="px-3 py-1.5 rounded-lg border border-zinc-800 text-xs font-bold text-zinc-300 hover:text-white"
          >
            Pantalla completa
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsHudVisible(true)}
          aria-label="Mostrar datos"
          className="self-end p-1.5 text-zinc-700 hover:text-white"
        >
          <Eye className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
