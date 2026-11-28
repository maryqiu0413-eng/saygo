"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { voiceConsent } from "../../../../packages/contracts/foundation";
import { api } from "../api";

type Child = { id: string; displayName: string; voiceAllowed: boolean };

export default function Parent() {
  const router = useRouter();
  const [children, setChildren] = useState<Child[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ id: string; url: string }>();
  const [copied, setCopied] = useState(false);
  async function refresh() { setChildren(await api<Child[]>("parent/children")); }
  useEffect(() => { void refresh().catch(error => setError(error.message)); }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const displayName = new FormData(form).get("displayName");
    void run(async () => {
      await api("parent/children", { displayName });
      form.reset();
      await refresh();
    });
  }
  return <>
    <h1>Parent dashboard</h1>
    {error && <p role="alert">{error}</p>}
    {children === null ? (
      error ? <Link href="/">Go to parent sign-in</Link> : <p role="status">Loading profiles…</p>
    ) : <>
      <form onSubmit={add}>
        <label htmlFor="displayName">Child’s nickname</label>
        <input id="displayName" name="displayName" required maxLength={32} placeholder="Use a nickname" />
        <button disabled={busy}>Add child profile</button>
      </form>
      {children.map(child => <section key={child.id}>
        <h2>{child.displayName}</h2>
        <p>Voice practice: <strong>{child.voiceAllowed ? "Allowed" : "Consent needed"}</strong></p>
        {!child.voiceAllowed && <p>{voiceConsent.description}</p>}
        <div className="actions">
          <button disabled={busy} onClick={() => run(async () => {
            await api(`parent/children/${child.id}/consent`, { granted: !child.voiceAllowed });
            await refresh();
          })}>{child.voiceAllowed ? "Withdraw voice consent" : "Allow voice practice"}</button>
          <button disabled={busy} onClick={() => run(async () => {
            const result = await api<{ link: string }>(`parent/children/${child.id}/link`, {});
            setCopied(false);
            setLink({ id: child.id, url: result.link });
          })}>Create practice link</button>
        </div>
        {link?.id === child.id && <div>
          <p>This link works once and expires after 10 minutes. Share it only with your child.</p>
          <div className="actions">
            <button disabled={busy} onClick={() => run(async () => {
              await navigator.clipboard.writeText(link.url);
              setCopied(true);
            })}>Copy practice link</button>
            <a href={link.url}>Open on this device</a>
          </div>
          {copied && <p role="status">Link copied.</p>}
        </div>}
      </section>)}
      <p><button disabled={busy} onClick={() => run(async () => {
        await api("parent/sign-out", {});
        router.replace("/");
      })}>Sign out as parent</button></p>
    </>}
  </>;
}
