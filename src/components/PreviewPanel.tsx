import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Eye, Volume2, X } from "lucide-react";
import { DJTrack } from "../types";

interface PreviewPanelProps {
  track: DJTrack;
  liveDeck: "A" | "B" | null; // deck Auto DJ is currently playing, if it is on
  onSendToDeck: (track: DJTrack, deck: "A" | "B") => void;
  onSaveBpm: (trackId: string, bpm: number) => void;
  onClose: () => void;
}

// Third player: listen to a track and choose which deck gets it. It lives inside the console
// (not in a pop-up) because covering the console makes phones pause the YouTube decks.
export const PreviewPanel: React.FC<PreviewPanelProps> = ({ track, liveDeck, onSendToDeck, onSaveBpm, onClose }) => {
  const [volume, setVolume] = useState(80);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<"A" | "B" | null>(null);
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const [savedFlash, setSavedFlash] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null); // set only once the player is ready
  const wantedVideoRef = useRef(track.youtubeId);
  const volumeRef = useRef(volume);

  useEffect(() => {
    if (!window.YT?.Player) {
      setError("YouTube no está disponible. Revisa tu conexión y recarga la app.");
      return;
    }
    // YouTube replaces this element with its iframe, so keep it out of React's tree
    const mount = document.createElement("div");
    hostRef.current!.appendChild(mount);
    const initialVideo = wantedVideoRef.current;

    const player = new window.YT.Player(mount, {
      width: "100%",
      height: "100%",
      videoId: initialVideo,
      playerVars: { rel: 0, playsinline: 1, origin: window.location.origin },
      events: {
        onReady: () => {
          playerRef.current = player;
          player.setVolume(volumeRef.current);
          // The DJ may have picked another track while the player was loading
          if (wantedVideoRef.current !== initialVideo) player.cueVideoById(wantedVideoRef.current);
        },
        onError: () => setError("Este video no se puede reproducir fuera de YouTube. Elige otro."),
      },
    });

    return () => {
      playerRef.current = null;
      try { player.destroy(); } catch {}
      hostRef.current?.replaceChildren();
    };
  }, []);

  useEffect(() => {
    if (wantedVideoRef.current !== track.youtubeId) {
      wantedVideoRef.current = track.youtubeId;
      setError(null);
      playerRef.current?.cueVideoById(track.youtubeId);
    }
    setSentTo(null);
    setTapTimes([]);
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [track.id, track.youtubeId]);

  useEffect(() => {
    volumeRef.current = volume;
    playerRef.current?.setVolume(volume);
  }, [volume]);

  // Tap Tempo: average interval of the last 8 taps, reset after 2s of silence
  const handleTap = () => {
    const now = performance.now();
    setTapTimes((prev) => (prev.length && now - prev[prev.length - 1] > 2000 ? [now] : [...prev, now].slice(-8)));
  };
  const tappedBpm =
    tapTimes.length >= 2
      ? Math.round((60000 * (tapTimes.length - 1)) / (tapTimes[tapTimes.length - 1] - tapTimes[0]))
      : null;

  const handleSaveBpm = () => {
    if (!tappedBpm) return;
    onSaveBpm(track.id, tappedBpm);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1500);
  };

  const handleSend = (deck: "A" | "B") => {
    playerRef.current?.pauseVideo(); // don't leave the preview sounding over the mix
    onSendToDeck(track, deck);
    setSentTo(deck);
  };

  const deckClass = {
    A: "border-cyan-500/60 text-cyan-400 hover:bg-cyan-950/40",
    B: "border-orange-500/60 text-orange-400 hover:bg-orange-950/40",
  };

  return (
    <div ref={panelRef} className="bg-zinc-950 border border-purple-500/40 rounded-xl overflow-hidden" id="preview-panel">
      <div className="flex items-center gap-2 pl-4 pr-1 border-b border-zinc-900">
        <Eye className="w-4 h-4 text-purple-400 shrink-0" />
        <span className="flex-1 min-w-0 truncate text-xs text-zinc-300">
          <span className="font-bold text-purple-400">VISTA PREVIA</span> {track.title} · {track.artist}
        </span>
        <button type="button" onClick={onClose} aria-label="Cerrar vista previa" className="p-3 text-zinc-500 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4">
        <div>
          <div ref={hostRef} className="w-full aspect-video min-h-[200px] bg-black rounded-lg overflow-hidden" />
          {error && (
            <p className="mt-2 flex items-center gap-2 text-xs text-red-400" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            {(["A", "B"] as const).map((deck) => (
              <button
                key={deck}
                type="button"
                onClick={() => handleSend(deck)}
                id={`preview-send-${deck}`}
                className={`min-h-12 px-2 py-2 rounded-lg border bg-zinc-900 text-xs font-bold transition ${deckClass[deck]}`}
              >
                ENVIAR A DECK {deck}
                {liveDeck && (
                  <span className="block text-[10px] font-normal text-zinc-400">
                    {deck === liveDeck ? "En vivo: reemplaza el tema" : "Sonará como siguiente"}
                  </span>
                )}
              </button>
            ))}
          </div>
          {sentTo && <p className="text-xs text-green-400" role="status">✓ Enviado a Deck {sentTo}</p>}

          <label className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-zinc-500 shrink-0" />
            <input
              type="range"
              min="0"
              max="100"
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Volumen de la vista previa"
              className="flex-1"
            />
            <span className="text-[10px] text-zinc-500 font-mono w-8 text-right">{volume}%</span>
          </label>

          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={handleTap}
              className="flex-1 py-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white"
            >
              TAP · {tappedBpm ?? track.bpm} BPM
            </button>
            <button
              type="button"
              onClick={handleSaveBpm}
              disabled={!tappedBpm}
              className="px-3 rounded-lg border border-green-600 text-xs font-bold text-green-400 disabled:border-zinc-800 disabled:text-zinc-600"
            >
              {savedFlash ? "✓ Guardado" : "Guardar BPM"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
