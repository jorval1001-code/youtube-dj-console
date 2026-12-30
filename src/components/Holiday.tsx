import React from "react";
import { Gift, Snowflake, TreePine } from "lucide-react";
import { IS_TV } from "../tv";

// Christmas decorations. They go away by themselves after this date; to remove them for good,
// delete this file, its uses in App.tsx and the "Holiday" block in index.css.
export const IS_HOLIDAY = Date.now() < new Date(2027, 0, 7).getTime();

const COLORS = ["#ef4444", "#facc15", "#22c55e", "#38bdf8", "#f472b6"];

/** Santa hat for the corner of the logo; its parent must be `relative`. */
export const SantaHat: React.FC = () =>
  IS_HOLIDAY ? (
    <svg viewBox="0 0 40 30" className="absolute -top-4 -left-2.5 w-9 -rotate-12 pointer-events-none" aria-hidden="true">
      <path d="M6 22C9 9 19 2 30 6c4 2 6 6 6 11l-4-3c1 3 1 6 1 8Z" fill="#dc2626" />
      <rect x="3" y="20" width="32" height="7" rx="3.5" fill="#fff" />
      <circle cx="36" cy="18" r="3.6" fill="#fff" />
    </svg>
  ) : null;

/** String of lights with ornaments, under the header. */
export const HolidayLights: React.FC = () => {
  if (!IS_HOLIDAY) return null;
  return (
    <div className="relative h-11 overflow-hidden pointer-events-none select-none" aria-hidden="true" id="holiday-lights">
      <svg className="absolute inset-x-0 top-0 w-full h-4" viewBox="0 0 120 10" preserveAspectRatio="none">
        <path d={`M0 0${" q5 14 10 0".repeat(12)}`} fill="none" stroke="#166534" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="absolute inset-x-0 top-1.5 flex">
        {Array.from({ length: 12 }, (_, i) => {
          const color = COLORS[i % COLORS.length];
          return (
            <div key={i} className="flex-1 flex justify-center">
              {i % 3 === 1 ? (
                <svg viewBox="0 0 20 30" className="h-8">
                  <path d="M10 0v8" stroke="#a1a1aa" />
                  <rect x="7.5" y="7" width="5" height="4" rx="1" fill="#facc15" />
                  <circle cx="10" cy="19" r="8.5" fill={color} />
                  <path d="M2 18q8 5 16 0" stroke="#fff" strokeOpacity=".7" strokeWidth="1.5" fill="none" />
                  <circle cx="7" cy="15" r="1.8" fill="#fff" fillOpacity=".6" />
                </svg>
              ) : (
                <span
                  className="holiday-bulb mt-0.5 block w-2.5 h-4 rounded-b-full rounded-t-sm"
                  style={{ background: color, boxShadow: `0 0 10px ${color}`, animationDelay: `${(i % 4) * 0.5}s` }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const HolidayGreeting: React.FC = () =>
  IS_HOLIDAY ? (
    <p className="flex items-center gap-1.5 text-xs font-bold text-red-300 mt-0.5" id="holiday-greeting">
      <TreePine className="w-3.5 h-3.5 text-green-500" /> ¡Felices fiestas! <Gift className="w-3.5 h-3.5 text-yellow-400" />
    </p>
  ) : null;

/** A little snow behind the header only: nothing may cover a YouTube player. Its parent must be `relative`.
    Not on the TV, where every animation takes power from the videos. */
export const Snow: React.FC = () =>
  IS_HOLIDAY && !IS_TV ? (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true" id="holiday-snow">
      {Array.from({ length: 14 }, (_, i) => (
        <Snowflake
          key={i}
          className="holiday-flake absolute -top-6 text-white/30"
          style={{ left: `${(i * 37 + 5) % 100}%`, width: 10 + (i % 4) * 4, animationDuration: `${9 + (i % 5) * 3}s`, animationDelay: `-${i * 3}s` }}
        />
      ))}
    </div>
  ) : null;
