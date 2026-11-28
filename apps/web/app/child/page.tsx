"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "../api";

type Profile = { displayName: string; voiceAllowed: boolean };

export default function Child() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const result = await api<Profile>("child/profile");
        if (active) { setProfile(result); setError(""); }
      } catch (error) {
        if (active) { setProfile(undefined); setError((error as Error).message); }
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, []);
  return <section>
    <h1>{profile ? `Hi, ${profile.displayName}!` : "Practice home"}</h1>
    {error && <p role="alert">{error}</p>}
    {!profile && !error && <p role="status">Loading your practice home…</p>}
    {profile && <>
      <p>{profile.voiceAllowed ? "Your parent has allowed voice practice." : "Ask your parent to allow voice practice."}</p>
      <p>Practice activities are coming soon.</p>
      <button onClick={async () => {
        try { await api("child/sign-out", {}); router.replace("/"); }
        catch (error) { setError((error as Error).message); }
      }}>Sign out</button>
    </>}
  </section>;
}
