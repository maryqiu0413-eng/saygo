"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api } from "./api";

export default function Home() {
  const [state, setState] = useState({ pending: false, sent: false, error: "" });
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    setState({ pending: true, sent: false, error: "" });
    try {
      await api("parent/link", { email });
      setState({ pending: false, sent: true, error: "" });
    } catch (error) {
      setState({ pending: false, sent: false, error: (error as Error).message });
    }
  }
  return <>
    <h1>PSLE English Oral Practice</h1>
    <section>
      <h2>Parent sign-in</h2>
      <form onSubmit={signIn}>
        <label htmlFor="email">Your email</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
        <button disabled={state.pending}>Email me a sign-in link</button>
      </form>
      {state.sent && <p role="status">Check your inbox for your sign-in link.</p>}
      {state.error && <p role="alert">{state.error}</p>}
      <p><Link href="/parent">Open parent dashboard</Link></p>
    </section>
    <p><Link href="/child">Open practice home</Link></p>
  </>;
}
