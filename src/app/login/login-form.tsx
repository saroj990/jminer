"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { type FormEvent, useState } from "react";
import { AuthShell } from "@/components/auth-shell";
import { Button, TextField } from "@/components/ui";

export default function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const callbackUrl = params.get("callbackUrl") || "/dashboard";
  const registered = params.get("registered") === "1";
  const [email, setEmail] = useState(params.get("email") || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const checkRes = await fetch("/api/login-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const check = await checkRes.json();

      if (!check.ok) {
        setError("Invalid email or password.");
        setLoading(false);
        return;
      }

      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });
      setLoading(false);
      if (result?.error) {
        setError("Could not sign in. Please try again.");
        return;
      }
      router.push(callbackUrl);
      router.refresh();
    } catch {
      setLoading(false);
      setError("Could not sign in. Please try again.");
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to your career workspace — master profile, resumes, and AI tools in one place."
      footer={
        <p className="text-sm text-[var(--ink-muted)]">
          New to portFolio?{" "}
          <Link href="/register" className="font-semibold text-[var(--accent)]">
            Create an account
          </Link>
        </p>
      }
    >
      {registered ? (
        <p className="mb-4 rounded-lg bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--accent-hover)]">
          Account created. Sign in to continue.
        </p>
      ) : null}

      <form onSubmit={onSubmit} className="space-y-4">
        <TextField
          label="Email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        <Button type="submit" variant="primary" className="w-full" disabled={loading}>
          {loading ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </AuthShell>
  );
}