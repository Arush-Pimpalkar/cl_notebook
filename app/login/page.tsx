"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) throw new Error("bad password");
      const next = new URLSearchParams(window.location.search).get("next") || "/";
      router.replace(next);
      router.refresh();
    } catch {
      setError("That password didn't work.");
      setBusy(false);
    }
  }

  return (
    <div className="flex h-screen flex-col items-center justify-center bg-stone-50 px-6">
      <form onSubmit={submit} className="w-full max-w-xs text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-100 text-2xl">
          📖
        </div>
        <h1 className="text-xl font-semibold text-stone-800">cl-notebook</h1>
        <p className="mt-1 mb-6 text-sm text-stone-500">Enter the password to continue.</p>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className="mb-3 w-full rounded-lg border border-stone-200 px-3 py-2.5 text-center text-sm text-stone-800 placeholder:text-stone-400 focus:border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-100"
        />
        <button
          type="submit"
          disabled={!password || busy}
          className="w-full rounded-lg bg-orange-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:bg-stone-300"
        >
          {busy ? "Checking…" : "Enter"}
        </button>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </form>
    </div>
  );
}
