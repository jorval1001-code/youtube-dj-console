/** Up to five people can share the console, each with their own library, saved list and history.
    Everything stays in this browser: there are no accounts. */
export interface Profile {
  id: string;
  name: string;
  color: string;
}

export const MAX_PROFILES = 5;
export const MAX_NAME_LENGTH = 20;
export const PROFILE_COLORS = ["#06b6d4", "#f97316", "#a855f7", "#22c55e", "#ec4899"];

const PROFILES_KEY = "ytdj_profiles";
const ACTIVE_KEY = "ytdj_active_profile";
const INSIDE_KEY = "dj_is_logged_in";
const MAIN_ID = "main"; // keeps the data saved before there were profiles, under its original keys
const PROFILE_DATA_KEYS = [
  "ytdj_custom_tracks",
  "ytdj_played_tracks",
  "ytdj_playback_history",
  "ytdj_library_order",
  "ytdj_bpm_overrides",
  "ytdj_genre_overrides",
  "ytdj_ratings",
];

const keyFor = (key: string, id: string) => (id === MAIN_ID ? key : `${key}:${id}`);

export const saveProfiles = (profiles: Profile[]) => localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));

export const loadProfiles = (): Profile[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILES_KEY) || "null");
    if (Array.isArray(saved)) return saved;
  } catch {}

  // First time with profiles: whoever was using the console becomes the first one
  const name = localStorage.getItem("dj_stage_name")?.trim().slice(0, MAX_NAME_LENGTH);
  const wasUsed = name || localStorage.getItem(INSIDE_KEY) || PROFILE_DATA_KEYS.some((k) => localStorage.getItem(k));
  if (!wasUsed) return [];
  const profiles = [{ id: MAIN_ID, name: name || "DJ", color: PROFILE_COLORS[0] }];
  saveProfiles(profiles);
  return profiles;
};

/** The profile in use, or null when it has to be chosen. */
export const loadActiveProfile = (): Profile | null => {
  if (localStorage.getItem(INSIDE_KEY) !== "true") return null;
  const id = localStorage.getItem(ACTIVE_KEY) ?? MAIN_ID;
  return loadProfiles().find((p) => p.id === id) ?? null;
};

// Fixed while the page is open, so another tab changing profile doesn't mix their data
let activeId = MAIN_ID;

export const enterProfile = (profile: Profile) => {
  activeId = profile.id;
  localStorage.setItem(ACTIVE_KEY, profile.id);
  localStorage.setItem(INSIDE_KEY, "true");
};

/** Back to the profile screen. Reloading stops the music and drops everything of this profile from memory. */
export const leaveProfile = () => {
  localStorage.removeItem(INSIDE_KEY);
  window.location.reload();
};

/** Where the active profile keeps `key`. */
export const profileKey = (key: string) => keyFor(key, activeId);

export const deleteProfileData = (id: string) => PROFILE_DATA_KEYS.forEach((key) => localStorage.removeItem(keyFor(key, id)));
