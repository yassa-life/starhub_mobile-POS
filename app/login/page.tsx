"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { Logo } from "@/components/Icon";
import Notice from "@/components/Notice";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const sb = createClient();
    const { data: { user }, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) { setErr(error.message); setBusy(false); return; }
    const { data, error: e2 } = await sb.schema("app").from("profiles").select("role,active").eq("id", user!.id).maybeSingle();
    if (e2) { setErr("Could not sign in. Check your connection, then try again."); setBusy(false); return; }
    if (!data?.active) {
      await sb.auth.signOut();
      setErr("This account is not active. Ask your administrator."); setBusy(false); return;
    }
    router.replace(data.role === "cashier" ? "/pos" : "/admin");
    router.refresh();
  }

  return (
    <main className="min-h-dvh grid place-content-center justify-items-center gap-6 p-4">
      <Logo />
      <form onSubmit={submit} className="card w-[calc(100vw-2rem)] max-w-sm !p-6 space-y-4">
        <div><h1>Staff sign in</h1><p className="text-sm text-muted">Cashiers open the POS. Owners open the admin</p></div>
        <label className="field">Email<input className="input" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label className="field">Password<input className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        <Notice msg={err ? { kind: "error", text: err } : null} />
        <button className="btn w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <Link href="/" className="text-sm text-muted hover:underline py-2">Go to the online shop</Link>
    </main>
  );
}
