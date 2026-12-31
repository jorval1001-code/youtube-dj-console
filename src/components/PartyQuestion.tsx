import React, { useState } from "react";
import { PartyPopper } from "lucide-react";
import { AGE_GROUPS, PARTY_HOURS, PARTY_TYPES, Party, guessPartyType } from "../party";

interface PartyQuestionProps {
  request: string; // what the DJ wrote; empty when they used the button
  onBuild: (party: Party) => void;
  onSearchOnly: () => void;
  onCancel: () => void;
}

/** Asks what the AI needs before putting a party together. */
export const PartyQuestion: React.FC<PartyQuestionProps> = ({ request, onBuild, onSearchOnly, onCancel }) => {
  const [type, setType] = useState(() => guessPartyType(request));
  const [ages, setAges] = useState<string[]>([]);
  const [hours, setHours] = useState(0);
  const [notes, setNotes] = useState("");

  const chip = (isOn: boolean) =>
    `rounded-lg border px-3 py-2 font-bold ${isOn ? "bg-purple-600 border-purple-400 text-white" : "border-zinc-700 text-zinc-300 hover:border-zinc-400"}`;

  return (
    <form
      id="party-question"
      onSubmit={(e) => {
        e.preventDefault();
        onBuild({
          type: type || "Fiesta",
          ages: AGE_GROUPS.filter((g) => ages.includes(g.name)).map((g) => g.range),
          notes: [request, notes.trim()].filter(Boolean).join(". "),
          hours,
        });
      }}
      className="rounded-xl border border-purple-600 bg-zinc-950 text-zinc-100 px-4 py-3 text-xs shadow-2xl space-y-3 max-h-[80dvh] overflow-y-auto"
    >
      <div className="flex items-center gap-2 text-sm font-bold">
        <PartyPopper className="w-4 h-4 shrink-0 text-purple-400" />
        <span className="flex-1">¿Qué fiesta armamos?</span>
        <button type="button" onClick={onCancel} className="px-2 py-1" aria-label="Cancelar fiesta">✕</button>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de fiesta">
        {PARTY_TYPES.map(({ name }) => (
          <button key={name} type="button" aria-pressed={type === name} onClick={() => setType(type === name ? "" : name)} className={chip(type === name)}>
            {name}
          </button>
        ))}
      </div>
      <p className="font-bold">¿Qué edades hay? <span className="font-normal text-zinc-400">Puedes elegir varias. Sin elegir, es para todas.</span></p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Edades">
        {AGE_GROUPS.map(({ name }) => {
          const isOn = ages.includes(name);
          return (
            <button key={name} type="button" aria-pressed={isOn} onClick={() => setAges(isOn ? ages.filter((a) => a !== name) : [...ages, name])} className={chip(isOn)}>
              {name}
            </button>
          );
        })}
      </div>
      <p className="font-bold">¿Cuánto dura? <span className="font-normal text-zinc-400">Para dejar el cierre para el final.</span></p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Duración">
        {PARTY_HOURS.map((h) => (
          <button key={h} type="button" aria-pressed={hours === h} onClick={() => setHours(hours === h ? 0 : h)} className={chip(hours === h)}>
            {h} horas
          </button>
        ))}
      </div>
      <label className="block">
        ¿Algo más? <span className="text-zinc-400">(opcional)</span>
        <input
          type="text"
          value={notes}
          maxLength={120}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Mucho cuarteto, sin reggaetón..."
          className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:border-purple-400"
        />
      </label>
      <div className="flex gap-2 font-bold">
        <button type="submit" className="flex-1 rounded-lg bg-purple-600 hover:bg-purple-500 px-3 py-3">Armar la fiesta</button>
        {request && (
          <button type="button" onClick={onSearchOnly} className="flex-1 rounded-lg border border-zinc-600 hover:border-zinc-400 px-3 py-3">
            Buscar solo eso
          </button>
        )}
      </div>
    </form>
  );
};
