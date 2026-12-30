import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus } from "lucide-react";
import { IS_TV } from "../tv";

interface TvAdjustProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  unit?: string;
  onChange: (value: number) => void;
}

/**
 * Knobs and faders can't be dragged with a TV remote. On the TV app this covers the control:
 * selecting it opens a panel with large minus and plus buttons, which repeat while held.
 * The parent must be `relative`.
 */
export const TvAdjust: React.FC<TvAdjustProps> = ({ label, value, min, max, step, defaultValue, unit = "", onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const holdTimer = useRef<number | undefined>(undefined);

  const stopHold = () => window.clearTimeout(holdTimer.current);
  useEffect(() => stopHold, []);

  if (!IS_TV) return null;

  const size = step ?? Math.max(1, Math.round((max - min) / 20));
  const change = (direction: 1 | -1) => {
    const next = Math.max(min, Math.min(max, latest.current.value + direction * size));
    latest.current.onChange(Number(next.toFixed(2)));
  };
  const startHold = (direction: 1 | -1) => {
    stopHold();
    change(direction);
    const repeat = () => {
      change(direction);
      holdTimer.current = window.setTimeout(repeat, 150);
    };
    holdTimer.current = window.setTimeout(repeat, 500);
  };

  const holdButton = (direction: 1 | -1, name: string, icon: React.ReactNode) => (
    <button
      type="button"
      aria-label={name}
      onPointerDown={() => startHold(direction)}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onContextMenu={(e) => e.preventDefault()}
      className="w-28 h-24 rounded-2xl bg-cyan-500 active:bg-cyan-300 text-black flex items-center justify-center touch-none"
    >
      {icon}
    </button>
  );

  return (
    <>
      <button type="button" aria-label={`Ajustar ${label}`} onClick={() => setIsOpen(true)} className="absolute inset-0 z-30 cursor-pointer" />
      {isOpen &&
        createPortal(
          // React passes these events on to the knob, which would turn or reset with them
          <div
            className="fixed inset-0 z-50 flex items-center justify-center"
            onClick={() => setIsOpen(false)}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <div
              className="rounded-2xl border-2 border-cyan-500 bg-zinc-950 p-6 shadow-2xl text-center text-white"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label={label}
              id="tv-adjust"
            >
              <div className="text-xl font-bold mb-4">{label}</div>
              <div className="flex items-center gap-6">
                {holdButton(-1, "Bajar", <Minus className="w-12 h-12" />)}
                <div className="w-36 text-5xl font-mono font-bold" id="tv-adjust-value">
                  {Number(value.toFixed(1))}
                  {unit}
                </div>
                {holdButton(1, "Subir", <Plus className="w-12 h-12" />)}
              </div>
              <div className="flex gap-4 mt-5">
                <button type="button" onClick={() => onChange(defaultValue)} className="flex-1 h-14 rounded-xl border border-zinc-600 text-lg font-bold">
                  Restablecer
                </button>
                <button type="button" onClick={() => setIsOpen(false)} className="flex-1 h-14 rounded-xl border border-zinc-600 text-lg font-bold">
                  Listo
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
