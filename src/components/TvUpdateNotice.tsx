import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { IS_TV } from "../tv";

// The TV app says its version code here. Up to 1.3 it always said 1, and it couldn't update itself from this notice.
const INSTALLED = Number(/DJConsoleTV\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0);
const CAN_UPDATE = INSTALLED >= 5;
const CHECK_EVERY_MS = 60 * 60 * 1000;

/** On the TV, tells that there is a newer APK. The app takes the link to /tv.apk and installs it. */
export const TvUpdateNotice = () => {
  const [latest, setLatest] = useState<{ versionCode: number; versionName: string } | null>(null);
  const dismissedRef = useRef(0); // not offered again until the app is reopened

  // The app often stays open behind the TV's home screen or with the TV off, so checking only at the start isn't enough
  useEffect(() => {
    if (!IS_TV) return;
    const check = () => {
      if (document.hidden) return;
      fetch("/tv.json", { cache: "no-store" })
        .then((res) => res.json())
        .then((latest) => {
          if (latest.versionCode > INSTALLED && latest.versionCode !== dismissedRef.current) setLatest(latest);
        })
        .catch(() => {}); // it is checked again later
    };
    check();
    const interval = window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  if (!latest) return null;
  return (
    <div role="status" id="tv-update" className="flex flex-wrap items-center justify-center gap-4 bg-cyan-950 border-b border-cyan-700 px-6 py-4 text-base text-white">
      <Download className="w-6 h-6 text-cyan-300" />
      <p>
        <strong>Hay una versión nueva de la app para la TV ({latest.versionName}).</strong>{" "}
        {CAN_UPDATE ? "No se pierden tus temas." : (
          <>Instálala desde Downloader, encima de la actual: <strong className="text-cyan-300">{window.location.host}/tv.apk</strong></>
        )}
      </p>
      {CAN_UPDATE && (
        <a href="/tv.apk" className="px-5 py-3 rounded-lg bg-cyan-400 text-black font-bold">Actualizar</a>
      )}
      <button type="button" onClick={() => {
          dismissedRef.current = latest.versionCode;
          setLatest(null);
        }} className="px-5 py-3 rounded-lg border border-cyan-700 font-bold">Ahora no</button>
    </div>
  );
};
