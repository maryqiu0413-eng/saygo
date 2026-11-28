"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "../../api";

export default function Enter() {
  const { role } = useParams<{ role: string }>();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  if (role !== "parent" && role !== "child") return <p>Invalid link.</p>;
  async function enter() {
    setPending(true);
    setError("");
    try {
      await api(`enter/${role}`, { token: location.hash.slice(1) });
      history.replaceState(null, "", location.pathname);
      router.replace(`/${role}`);
    } catch (error) {
      setError((error as Error).message);
      setPending(false);
    }
  }
  return <section>
    <h1>{role === "parent" ? "Sign in as a parent" : "Ready to practise?"}</h1>
    <button onClick={enter} disabled={pending}>Continue</button>
    {error && <p role="alert">{error}</p>}
    <p><Link href="/">Back to SayGo!</Link></p>
  </section>;
}
