"use client";

import { createAuthClient } from "@neon/auth/next";
import { useState } from "react";
import type { FormEvent } from "react";
import { Modal } from "./forms";

export const authClient = createAuthClient();

export function AccountDialog({ close }: { close: () => void }) {
  const [mode, setMode] = useState<"sign-in" | "sign-up" | "verify">("sign-in");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const address = String(form.get("email") ?? email).trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setError("");
    try {
      if (mode === "verify") {
        const result = await authClient.emailOtp.verifyEmail({ email, otp: String(form.get("code")).trim() });
        if (result.error) setError(result.error.message || "Could not verify that code.");
        else {
          setMode("sign-in");
          setError("Email verified. Sign in to open your workspace.");
        }
        return;
      }

      if (mode === "sign-up") {
        const result = await authClient.signUp.email({ email: address, password, name: String(form.get("name")).trim() });
        if (result.error) {
          setError(result.error.message || "Could not create the account.");
          return;
        }
        const session = await authClient.getSession();
        if (!session.data?.user) {
          setEmail(address);
          setMode("verify");
          return;
        }
      } else {
        const result = await authClient.signIn.email({ email: address, password });
        if (result.error) {
          setError(result.error.message || "Could not sign in.");
          return;
        }
      }
      window.location.reload();
    } catch {
      setError("Could not reach Neon Auth. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const label = mode === "sign-up" ? "Create account" : mode === "verify" ? "Verify email" : "Sign in";
  return (
    <Modal title={label} description="Use Neon to access your tracker across devices." close={close}>
      <form key={mode} onSubmit={submit}>
        <div className="form-body">
          {mode === "verify" ? (
            <>
              <p className="form-detail">Enter the verification code sent to {email}.</p>
              <label>Verification code<input autoFocus name="code" required maxLength={12} inputMode="numeric" autoComplete="one-time-code" /></label>
            </>
          ) : (
            <>
              {mode === "sign-up" && <label>Name<input name="name" required maxLength={80} autoComplete="name" /></label>}
              <label>Email<input name="email" type="email" required autoFocus autoComplete="email" defaultValue={email} /></label>
              <label>Password<input name="password" type="password" required minLength={mode === "sign-up" ? 8 : undefined} autoComplete={mode === "sign-up" ? "new-password" : "current-password"} /></label>
            </>
          )}
          {error && <p className="inline-error" role="alert">{error}</p>}
          {mode === "verify" && <button type="button" className="text-button" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              const result = await authClient.emailOtp.sendVerificationOtp({ email, type: "email-verification" });
              setError(result.error?.message || "Verification code requested.");
            } catch { setError("Could not request a code."); }
            finally { setBusy(false); }
          }}>Send another code</button>}
        </div>
        <footer className="modal-footer">
          <button type="button" className="text-button" onClick={() => {
            setError("");
            setMode(mode === "sign-in" ? "sign-up" : "sign-in");
          }}>{mode === "sign-in" ? "Create an account" : "Back to sign in"}</button>
          <div className="modal-buttons"><button className="button primary" disabled={busy} type="submit">{busy ? "Working…" : label}</button></div>
        </footer>
      </form>
    </Modal>
  );
}
