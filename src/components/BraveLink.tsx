import { Lock } from "lucide-react";
import { IS_TV } from "../tv";

// Brave looks like Chrome in the user agent, but adds this object
const IS_USEFUL = /Android/.test(navigator.userAgent) && !IS_TV && !("brave" in navigator);

/** On Android phones, explains how to listen with the phone locked. Installing Brave is up to the user. */
export const BraveLink = () =>
  IS_USEFUL ? (
    <a
      href="/celular/#bloqueado"
      id="link-locked-phone"
      target="_blank"
      rel="noopener"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 text-xs font-mono font-bold rounded-lg border border-orange-700 text-orange-300 hover:text-white transition shadow-sm"
    >
      <Lock className="w-3.5 h-3.5" />
      ESCUCHAR BLOQUEADO
    </a>
  ) : null;
