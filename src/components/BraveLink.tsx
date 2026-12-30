import { ExternalLink } from "lucide-react";
import { IS_TV } from "../tv";

const STORE = "https://play.google.com/store/apps/details?id=com.brave.browser";
// Brave looks like Chrome in the user agent, but adds this object
const CAN_OPEN_BRAVE = /Android/.test(navigator.userAgent) && !IS_TV && !("brave" in navigator);

/** On Android phones, opens the console in Brave (or its Play Store page when it isn't installed). */
export const BraveLink = () =>
  CAN_OPEN_BRAVE ? (
    <a
      href={`intent://${window.location.host}/#Intent;scheme=https;package=com.brave.browser;S.browser_fallback_url=${encodeURIComponent(STORE)};end`}
      id="link-open-brave"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 text-xs font-mono font-bold rounded-lg border border-orange-700 text-orange-300 hover:text-white transition shadow-sm"
    >
      <ExternalLink className="w-3.5 h-3.5" />
      ABRIR EN BRAVE
    </a>
  ) : null;
