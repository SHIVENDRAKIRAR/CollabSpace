import React, { useState, useEffect } from "react";
import { create } from "zustand";
import {
  Layers,
  X,
  ArrowRight,
  Orbit,
  Sun,
  Moon,
  TriangleAlert,
  Signal,
  SignalLow,
  SignalMedium,
} from "lucide-react";
import { priorities } from "../shared";
export const useUI = create<any>((set) => ({
  toast: "",
  dark: localStorage.theme === "dark",
  set,
}));
let timer: any;
export function tell(toast: string) {
  useUI.setState({ toast });
  clearTimeout(timer);
  timer = setTimeout(() => useUI.setState({ toast: "" }), 4000);
}
export async function api(path: string, data?: any) {
  const form = data instanceof FormData;
  const res = await fetch(
    "/api/" + path,
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: form ? {} : { "Content-Type": "application/json" },
          body: form ? data : JSON.stringify(data),
        },
  );
  const json = await res.json();
  if (!res.ok) {
    if (res.status !== 401) tell(json.error);
    throw Object.assign(new Error(json.error), { status: res.status });
  }
  return json;
}
export function Logo() {
  return (
    <div className="logo">
      <span>
        <Layers size={21} />
      </span>
      CollabSpace
    </div>
  );
}
export function Theme() {
  const { dark, set } = useUI();
  return (
    <button
      title="Toggle theme"
      onClick={() => {
        localStorage.theme = dark ? "light" : "dark";
        set({ dark: !dark });
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
export function Avatar({ person, size = 28 }: any) {
  const name = person?.name || "?",
    i = name.charCodeAt(0) % 6;
  return (
    <span
      title={name}
      className="avatar"
      style={{
        width: size,
        height: size,
        background: [
          "#ffe2ba",
          "#d6e5ff",
          "#c8f1df",
          "#fbd5d8",
          "#e0d8ff",
          "#ffeab1",
        ][i],
        fontSize: size * 0.38,
      }}
    >
      {person?.avatar ? (
        <img src={person.avatar} />
      ) : (
        name
          .split(" ")
          .slice(0, 2)
          .map((x) => x[0])
          .join("")
          .toUpperCase()
      )}
    </span>
  );
}
export function Priority({ value }: any) {
  const i = priorities.indexOf(value),
    Icon = [SignalLow, SignalMedium, Signal, TriangleAlert][i] || Signal;
  return (
    <span
      title={value + " priority"}
      className="priority"
      style={{ color: ["#6a91bd", "#d99929", "#e67539", "#de475d"][i] }}
    >
      <Icon size={16} strokeWidth={2.5} />
    </span>
  );
}
export function Modal({ title, children, close, wide = false }: any) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close]);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-label={title}
        className={"modal " + (wide ? "wide" : "")}
      >
        <header>
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Field({
  label,
  value,
  onChange,
  options,
  type = "text",
  ...props
}: any) {
  const attrs = {
    value: value ?? "",
    onChange: (e: any) => onChange(e.target.value),
    ...props,
  };
  return (
    <label>
      {label}
      {options ? (
        <select {...attrs}>
          {options.map((o: any) =>
            typeof o === "string" ? (
              <option key={o}>{o}</option>
            ) : (
              <option key={o.id} value={o.id}>
                {o.name || o.title}
              </option>
            ),
          )}
        </select>
      ) : type === "area" ? (
        <textarea {...attrs} />
      ) : (
        <input type={type} {...attrs} />
      )}
    </label>
  );
}
export function Login({ refresh }: any) {
  const params = new URLSearchParams(location.search);
  const [mode, M] = useState(params.has("reset") ? "reset" : "login"),
    [busy, B] = useState(false),
    [config, C] = useState<any>({}),
    [msg, S] = useState("");
  const labels = {
    login: "Sign in",
    signup: "Create account",
    forgot: "Send reset link",
    reset: "Reset password",
  };
  async function run(op: string, data: any = {}) {
    B(true);
    S("");
    try {
      await api("auth/" + op, data);
      if (op === "forgot" || op === "reset") {
        M("login");
        S(
          op === "forgot"
            ? "If registered, check your email or local server terminal."
            : "Password updated. Sign in to continue.",
        );
        history.replaceState({}, "", "/");
      } else await refresh();
    } catch (e: any) {
      S(e.message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    api("config").then(C);
  }, []);
  useEffect(() => {
    if (!config.google || mode !== "login") return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => {
      const google = (window as any).google.accounts.id;
      google.initialize({
        client_id: config.google,
        callback: (data) => run("google", data),
      });
      google.renderButton(document.getElementById("google"), {
        theme: "outline",
        width: 300,
      });
    };
    document.head.append(script);
    return () => script.remove();
  }, [config, mode]);
  return (
    <main className="login">
      <div className="auth">
        <Logo />
        <h1>{mode === "login" ? "Welcome back" : labels[mode]}</h1>
        <p>
          {params.has("invite")
            ? "Sign in with the invited email to join your team."
            : "One place for projects, docs and decisions."}
        </p>
        {config.demo && mode === "login" && (
          <>
            <button
              className="primary demo"
              disabled={busy}
              onClick={() => run("demo")}
            >
              <Orbit />
              Explore demo workspace
              <ArrowRight />
            </button>
            <div className="divider">or sign in with email</div>
          </>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(mode, {
              ...Object.fromEntries(new FormData(e.currentTarget)),
              key: params.get("reset"),
            });
          }}
        >
          {mode === "signup" && (
            <label>
              Name
              <input name="name" required />
            </label>
          )}
          {mode !== "reset" && (
            <label>
              Email
              <input
                type="email"
                name="email"
                required
                placeholder="you@company.com"
              />
            </label>
          )}
          {mode !== "forgot" && (
            <label>
              Password
              <input
                type="password"
                minLength={8}
                name="password"
                required
                placeholder="8+ characters"
              />
            </label>
          )}
          <button className="outline" disabled={busy}>
            {busy ? "Please wait…" : labels[mode]}
          </button>
        </form>
        <div id="google" />
        <div className="row between">
          <button onClick={() => M(mode === "login" ? "signup" : "login")}>
            {mode === "login" ? "Create account" : "Back to sign in"}
          </button>
          {mode === "login" && (
            <button onClick={() => M("forgot")}>Forgot password?</button>
          )}
        </div>
        <p>{msg}</p>
      </div>
      <div className="hero">
        <div className="rings" />
        <div className="poster">
          <small>01 / TEAM WORKSPACE</small>
          <h1>
            From idea
            <br />
            to shipped<span>.</span>
          </h1>
          <p>Plan in boards. Think in docs. Move together.</p>
        </div>
      </div>
    </main>
  );
}
