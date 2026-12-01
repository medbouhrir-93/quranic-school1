"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
export function PlatformLogin() {
  const router = useRouter();
  const [email,setEmail] = useState(""); const [password,setPassword] = useState("");
  const [error,setError] = useState(""); const [loading,setLoading] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setLoading(true); setError("");
    try {
      const res = await fetch("/api/platform/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});
      const result = await res.json();
      if (!res.ok) {setError(result.error || "Erreur de connexion"); return;}
      router.push("/portal");
      router.refresh();
    } catch {setError("Connexion impossible. Réessayez.");} finally {setLoading(false);}
  }
  return <main className="min-h-screen bg-[#f7f5ef] px-5 py-20 text-[#173c2e]">
    <form onSubmit={submit} className="mx-auto max-w-md rounded-2xl border border-[#d7dcd4] bg-white p-8 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-widest">Quranic School Management</p>
      <h1 className="mt-4 text-3xl font-bold">Portail de connexion</h1>
      <p className="mt-2 text-sm text-[#52655b]">Otrojah · Ahl Al-Quran</p>
      <label className="mt-8 block text-sm font-semibold" htmlFor="email">Adresse email</label>
      <input id="email" type="email" required autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-lg border p-3" />
      <label className="mt-5 block text-sm font-semibold" htmlFor="password">Mot de passe</label>
      <input id="password" type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-lg border p-3" />
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      <button disabled={loading} className="mt-7 w-full rounded-lg bg-[#173c2e] p-3 font-semibold text-white disabled:opacity-50">{loading ? "Connexion…" : "Se connecter"}</button>
      <p className="mt-5 text-xs text-[#52655b]">Version de transition : les comptes existants restent séparés jusqu&apos;à vérification et migration des identités.</p>
    </form></main>;
}
