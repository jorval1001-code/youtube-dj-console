import React, { useState } from "react";
import { Disc, Pencil, Plus } from "lucide-react";
import { MAX_NAME_LENGTH, MAX_PROFILES, PROFILE_COLORS, Profile, deleteProfileData, loadProfiles, saveProfiles } from "../profiles";
import { HolidayLights, Snow } from "./Holiday";
import { LockedPhoneLink } from "./LockedPhoneLink";

export const ProfilePicker: React.FC<{ onEnter: (profile: Profile) => void }> = ({ onEnter }) => {
  const [profiles, setProfiles] = useState(loadProfiles);
  // null: only the list. Without id: a new profile
  const [editing, setEditing] = useState<{ id?: string } | null>(profiles.length === 0 ? {} : null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  const open = (profile?: Profile) => {
    setEditing({ id: profile?.id });
    setName(profile?.name ?? "");
    setError("");
    setIsConfirmingDelete(false);
  };

  const update = (next: Profile[]) => {
    saveProfiles(next);
    setProfiles(next);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError("Escribe un nombre para el perfil.");
      return;
    }
    if (profiles.some((p) => p.id !== editing?.id && p.name.toLowerCase() === clean.toLowerCase())) {
      setError("Ya hay un perfil con ese nombre.");
      return;
    }
    if (editing?.id) {
      update(profiles.map((p) => (p.id === editing.id ? { ...p, name: clean } : p)));
      setEditing(null);
      return;
    }
    const profile = {
      id: `p${Date.now().toString(36)}`,
      name: clean,
      color: PROFILE_COLORS.find((c) => !profiles.some((p) => p.color === c)) ?? PROFILE_COLORS[0],
    };
    update([...profiles, profile]);
    onEnter(profile);
  };

  const handleDelete = () => {
    const id = editing!.id!;
    const next = profiles.filter((p) => p.id !== id);
    deleteProfileData(id);
    update(next);
    if (next.length > 0) setEditing(null);
    else open();
  };

  return (
    <main className="min-h-dvh bg-[#09090b] text-zinc-100 relative flex flex-col" id="profile-picker">
      <div className="absolute inset-x-0 top-0 h-80 pointer-events-none"><Snow /></div>
      <HolidayLights />
      <div className="relative flex-1 flex flex-col items-center justify-center gap-8 p-6 text-center">
        <div>
          <Disc className="w-12 h-12 mx-auto mb-3 text-cyan-400" />
          <h1 className="text-2xl font-black">¿Quién pone la música?</h1>
          <p className="text-sm text-zinc-400 mt-1">Cada perfil tiene su propia lista de temas e historial en este aparato.</p>
        </div>

        <LockedPhoneLink />

        {profiles.length > 0 && (
          <div className="flex flex-wrap justify-center gap-5">
            {profiles.map((p) => (
              <div key={p.id} className="w-28 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => onEnter(p)}
                  aria-label={`Entrar como ${p.name}`}
                  className="w-24 h-24 rounded-2xl text-4xl font-black text-black hover:ring-4 focus-visible:ring-4 ring-white transition"
                  style={{ background: p.color }}
                >
                  {[...p.name][0].toUpperCase()}
                </button>
                <span className="w-full truncate text-sm font-bold">{p.name}</span>
                <button
                  type="button"
                  onClick={() => open(p)}
                  aria-label={`Editar ${p.name}`}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-zinc-400 hover:text-white border border-zinc-800"
                >
                  <Pencil className="w-3 h-3" /> Editar
                </button>
              </div>
            ))}
            {profiles.length < MAX_PROFILES && (
              <div className="w-28 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => open()}
                  id="btn-new-profile"
                  aria-label="Crear perfil"
                  className="w-24 h-24 rounded-2xl border-2 border-dashed border-zinc-700 text-zinc-400 hover:border-white hover:text-white flex items-center justify-center transition"
                >
                  <Plus className="w-9 h-9" />
                </button>
                <span className="text-sm text-zinc-400">Crear perfil</span>
              </div>
            )}
          </div>
        )}

        {editing && (
          <form onSubmit={handleSave} className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-950 p-5 space-y-4 text-left" id="profile-form">
            <label className="block text-sm font-bold">
              {editing.id ? "Nombre del perfil" : "Nombre del nuevo perfil"}
              <input
                key={editing.id ?? "new"}
                id="profile-name"
                type="text"
                autoFocus
                autoComplete="off"
                maxLength={MAX_NAME_LENGTH}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-2 w-full px-4 py-3 bg-zinc-900 border border-zinc-700 rounded-xl text-base font-normal focus:outline-none focus:border-cyan-500"
              />
            </label>
            {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
            {isConfirmingDelete ? (
              <div className="space-y-3">
                <p className="text-sm">Se borrarán su lista de temas y su historial. No se puede deshacer.</p>
                <div className="flex gap-3">
                  <button type="button" onClick={handleDelete} className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-sm font-bold">Sí, borrar</button>
                  <button type="button" onClick={() => setIsConfirmingDelete(false)} className="flex-1 py-3 rounded-xl border border-zinc-700 text-sm font-bold">Cancelar</button>
                </div>
              </div>
            ) : (
              <div className="flex gap-3">
                <button type="submit" className="flex-1 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black text-sm font-bold">Guardar</button>
                {editing.id && (
                  <button type="button" onClick={() => setIsConfirmingDelete(true)} className="flex-1 py-3 rounded-xl border border-red-900 text-red-400 text-sm font-bold">Borrar perfil</button>
                )}
                {profiles.length > 0 && (
                  <button type="button" onClick={() => setEditing(null)} className="flex-1 py-3 rounded-xl border border-zinc-700 text-sm font-bold">Cancelar</button>
                )}
              </div>
            )}
          </form>
        )}
      </div>
    </main>
  );
};
