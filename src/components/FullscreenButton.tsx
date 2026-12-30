import { useState } from "react";
import { Maximize, Minimize } from "lucide-react";
import { USES_FULLSCREEN, isFullscreenWanted, setFullscreenWanted } from "../fullscreen";

/** Lets the user keep the browser's address bar if they prefer it. */
export const FullscreenButton = () => {
  const [isWanted, setIsWanted] = useState(isFullscreenWanted);
  if (!USES_FULLSCREEN) return null;
  const Icon = isWanted ? Minimize : Maximize;
  return (
    <button
      type="button"
      id="btn-fullscreen"
      onClick={() => {
        setFullscreenWanted(!isWanted);
        setIsWanted(!isWanted);
      }}
      className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 text-xs font-mono font-bold rounded-lg border border-zinc-800 text-zinc-300 hover:text-white transition shadow-sm"
    >
      <Icon className="w-3.5 h-3.5 text-cyan-400" />
      {isWanted ? "MOSTRAR BARRA" : "PANTALLA COMPLETA"}
    </button>
  );
};
