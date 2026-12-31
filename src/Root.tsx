import { useState } from "react";
import App from "./App";
import { ProfilePicker } from "./components/ProfilePicker";
import { TvUpdateNotice } from "./components/TvUpdateNotice";
import { ExternalPlayerView } from "./components/ExternalPlayerView";
import { watchForUpdates } from "./update";
import { watchFullscreen } from "./fullscreen";
import { Profile, enterProfile, loadActiveProfile } from "./profiles";

const screen = new URLSearchParams(window.location.search).get("player");
if (!screen) {
  watchForUpdates(); // pop-out screens are part of a console that may be playing
  watchFullscreen();
}

export default function Root() {
  const [profile, setProfile] = useState<Profile | null>(() => {
    const active = loadActiveProfile();
    if (active) enterProfile(active);
    return active;
  });

  // Pop-out screens only play what the console sends them
  if (screen === "A" || screen === "B" || screen === "dual") return <ExternalPlayerView playerType={screen} />;

  // The console reads the profile's data when it is mounted
  return (
    <>
      <TvUpdateNotice />
      {profile ? (
        <App profileName={profile.name} />
      ) : (
        <ProfilePicker
          onEnter={(chosen) => {
            enterProfile(chosen);
            setProfile(chosen);
          }}
        />
      )}
    </>
  );
}
