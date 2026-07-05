import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient.js";
import { initStorage } from "./storage-polyfill.js";

const styles = {
  page: {
    minHeight: "100vh",
    background: "#0b0a08",
    color: "#e8ddc4",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "'Inter', -apple-system, sans-serif",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    background: "linear-gradient(180deg, #16140f 0%, #120f0b 100%)",
    border: "1px solid #2a2418",
    borderRadius: 8,
    padding: 28,
  },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 4,
    background: "linear-gradient(135deg, #d8b45f, #8a6a2c)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    color: "#12100b",
    fontSize: 17,
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: 700, marginBottom: 4, color: "#f4ecd8" },
  subtitle: { fontSize: 13, color: "#9a8f74", marginBottom: 22 },
  label: { fontSize: 12, color: "#9a8f74", marginBottom: 4 },
  input: {
    background: "#0f0d0a",
    border: "1px solid #33291a",
    color: "#f0e6d2",
    borderRadius: 4,
    padding: "9px 10px",
    fontSize: 14,
    width: "100%",
    marginBottom: 14,
  },
  button: {
    background: "#c9a24b",
    border: "none",
    color: "#12100b",
    fontWeight: 600,
    fontSize: 14,
    padding: "10px 16px",
    borderRadius: 4,
    width: "100%",
    cursor: "pointer",
  },
  buttonDisabled: {
    background: "#3a331f",
    color: "#7a6f56",
    cursor: "not-allowed",
  },
  switchRow: {
    marginTop: 16,
    fontSize: 13,
    color: "#9a8f74",
    textAlign: "center",
  },
  link: { color: "#c9a24b", cursor: "pointer", fontWeight: 600 },
  error: {
    background: "#241611",
    border: "1px solid #5a2f22",
    color: "#e8a98a",
    fontSize: 13,
    padding: "10px 12px",
    borderRadius: 4,
    marginBottom: 14,
  },
  notice: {
    background: "#16250f",
    border: "1px solid #2e4a1f",
    color: "#8fd47a",
    fontSize: 13,
    padding: "10px 12px",
    borderRadius: 4,
    marginBottom: 14,
  },
};

export default function AuthGate({ children }) {
  const [session, setSession] = useState(undefined); // undefined = loading, null = logged out
  const [mode, setMode] = useState("login"); // "login" | "signup"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      if (data.session?.user?.id) initStorage(data.session.user.id);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (newSession?.user?.id) initStorage(newSession.user.id);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!email.trim() || !password) {
      setError("Enter both an email and a password.");
      return;
    }
    if (mode === "signup" && password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
      } else {
        const { error: err } = await supabase.auth.signUp({ email, password });
        if (err) throw err;
        setNotice("Account created. Check your email to confirm, then log in.");
        setMode("login");
      }
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await supabase.auth.signOut();
  };

  if (session === undefined) {
    return (
      <div style={styles.page}>
        <div style={{ color: "#7a6f56", fontSize: 13 }}>Loading…</div>
      </div>
    );
  }

  if (session === null) {
    return (
      <div style={styles.page}>
        <div style={styles.card}>
          <div style={styles.logo}>KL</div>
          <div style={styles.title}>{mode === "login" ? "Log in" : "Create account"}</div>
          <div style={styles.subtitle}>
            {mode === "login"
              ? "Sign in to sync your KLTM journal across devices."
              : "Create an account to start syncing across devices."}
          </div>
          {error && <div style={styles.error}>{error}</div>}
          {notice && <div style={styles.notice}>{notice}</div>}
          <form onSubmit={submit}>
            <div style={styles.label}>Email</div>
            <input
              style={styles.input}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <div style={styles.label}>Password</div>
            <input
              style={styles.input}
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
            <button
              type="submit"
              disabled={busy}
              style={{ ...styles.button, ...(busy ? styles.buttonDisabled : {}) }}
            >
              {busy ? "Please wait…" : mode === "login" ? "Log in" : "Sign up"}
            </button>
          </form>
          <div style={styles.switchRow}>
            {mode === "login" ? (
              <>
                No account yet?{" "}
                <span style={styles.link} onClick={() => { setMode("signup"); setError(""); setNotice(""); }}>
                  Sign up
                </span>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <span style={styles.link} onClick={() => { setMode("login"); setError(""); setNotice(""); }}>
                  Log in
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Logged in — render the app, with a small logout affordance injected
  // via a global so KLTMApp doesn't need to know about auth at all.
  window.__kltmLogout = logout;
  window.__kltmUserEmail = session.user.email;
  return children;
}
