import { Lock } from "lucide-react";
import { IS_PHONE } from "../tv";

// iPads present themselves as a Mac
const IS_APPLE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

/** On phones, explains how to listen with the phone locked. Installing Brave is up to the user; those who
    already use it also need the page, to turn its option on. */
export const LockedPhoneLink = () =>
  IS_PHONE ? (
    <a
      href={IS_APPLE ? "/celular/#iphone" : "/celular/#bloqueado"}
      id="link-locked-phone"
      target="_blank"
      rel="noopener"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 text-xs font-mono font-bold rounded-lg border border-orange-700 text-orange-300 hover:text-white transition shadow-sm"
    >
      <Lock className="w-3.5 h-3.5" />
      ESCUCHAR BLOQUEADO
    </a>
  ) : null;
