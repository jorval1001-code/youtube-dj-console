import React, { useState } from "react";
import { Flame, Shuffle, SkipForward, Star, ThumbsDown, ThumbsUp } from "lucide-react";

/** What the DJ wants when people leave the dance floor. */
export type FloorNeed = "energy" | "genre" | "hit" | "skip";

const OPTIONS: { need: FloorNeed; label: string; Icon: typeof Flame }[] = [
  { need: "energy", label: "Subir la energía", Icon: Flame },
  { need: "genre", label: "Cambiar de género", Icon: Shuffle },
  { need: "hit", label: "Hit seguro", Icon: Star },
  { need: "skip", label: "Saltar este tema", Icon: SkipForward },
];

interface DanceFloorProps {
  song: string;
  rating: number; // 1 it worked, -1 it didn't, 0 not rated
  onRate: (rating: number) => void;
  onReact: (need: FloorNeed) => void;
}

/** With Auto DJ on: how the song on air is doing, and ways out when it isn't working. */
export const DanceFloor: React.FC<DanceFloorProps> = ({ song, rating, onRate, onReact }) => {
  const [isOpen, setIsOpen] = useState(false);
  const button = "flex items-center justify-center gap-2 rounded-lg border px-4 py-3 text-xs font-bold transition";
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 space-y-3" id="dance-floor">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 min-w-40 truncate text-xs text-zinc-400">¿Cómo está la pista con <strong className="text-zinc-100">{song}</strong>?</span>
        <button type="button" aria-label="Este tema funciona" aria-pressed={rating === 1} onClick={() => onRate(rating === 1 ? 0 : 1)}
          className={`${button} ${rating === 1 ? "bg-emerald-600 border-emerald-400 text-white" : "border-zinc-700 text-zinc-300 hover:border-emerald-500"}`}>
          <ThumbsUp className="w-4 h-4" />
        </button>
        <button type="button" aria-label="Este tema no funciona" aria-pressed={rating === -1} onClick={() => onRate(rating === -1 ? 0 : -1)}
          className={`${button} ${rating === -1 ? "bg-red-700 border-red-400 text-white" : "border-zinc-700 text-zinc-300 hover:border-red-500"}`}>
          <ThumbsDown className="w-4 h-4" />
        </button>
        <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className={`${button} border-orange-600 bg-orange-950 text-orange-200 hover:bg-orange-900`}>
          La pista está floja
        </button>
      </div>
      {isOpen && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {OPTIONS.map(({ need, label, Icon }) => (
            <button key={need} type="button" className={`${button} border-zinc-700 text-zinc-100 hover:border-orange-500`}
              onClick={() => {
                setIsOpen(false);
                onReact(need);
              }}>
              <Icon className="w-4 h-4 text-orange-400" /> {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
