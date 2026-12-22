"use client";

/**
 * Descanso entre series. Un único temporizador para toda la sesión de Pesas:
 * cualquier serie marcada lo arranca y se ve en una barra fija sobre la
 * navegación (vista Lista) o a pantalla completa (vista Pantalla completa).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n/useT";
import { beep } from "@/lib/training/session";
import { formatTime } from "@/lib/utils";
import { Portal } from "@/components/ui/Portal";

interface RestState {
  endsAt: number | null;
  total: number;
}

interface RestApi extends RestState {
  start: (seconds: number) => void;
  add: (seconds: number) => void;
  skip: () => void;
  /** Segundos que quedan (0 si no hay descanso en marcha). */
  left: number;
}

const Ctx = createContext<RestApi | null>(null);

export function RestProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<RestState>({ endsAt: null, total: 0 });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!state.endsAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [state.endsAt]);

  const left = state.endsAt ? Math.max(0, Math.ceil((state.endsAt - now) / 1000)) : 0;

  // Fin del descanso: aviso y se cierra solo.
  useEffect(() => {
    if (state.endsAt && left === 0) {
      beep(1046, 160, 2);
      try {
        navigator.vibrate?.([200, 100, 200]);
      } catch {
        /* iOS no vibra desde la web */
      }
      setState({ endsAt: null, total: 0 });
    }
  }, [left, state.endsAt]);

  const start = useCallback((seconds: number) => {
    setNow(Date.now());
    setState({ endsAt: Date.now() + seconds * 1000, total: seconds });
  }, []);
  const add = useCallback(
    (seconds: number) =>
      setState((s) => (s.endsAt ? { endsAt: s.endsAt + seconds * 1000, total: s.total + seconds } : s)),
    [],
  );
  const skip = useCallback(() => setState({ endsAt: null, total: 0 }), []);

  const api = useMemo(() => ({ ...state, left, start, add, skip }), [state, left, start, add, skip]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useRest(): RestApi {
  const c = useContext(Ctx);
  if (!c) throw new Error("useRest fuera de RestProvider");
  return c;
}

/** Barra fija de descanso para la vista Lista. */
export function RestBar() {
  const t = useT();
  const rest = useRest();
  if (!rest.endsAt) return null;
  const pct = rest.total ? (rest.left / rest.total) * 100 : 0;
  return (
    <Portal>
    <div
      className="fixed inset-x-0 z-30 px-3"
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 78px)" }}
      role="timer"
      aria-live="off"
    >
      <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-ink-700 bg-ink-850 shadow-lg">
        <div className="h-1 bg-ink-800" aria-hidden>
          <div className="h-full bg-sage-300 transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex items-center gap-3 px-4 py-2.5">
          <div className="flex-1">
            <p className="eyebrow text-bone-300">{t("session.rest")}</p>
            <p className="font-mono text-2xl tabular text-bone-50 leading-none mt-1">
              {formatTime(rest.left)}
            </p>
          </div>
          <button onClick={() => rest.add(15)} className="btn btn-secondary !px-3 min-h-11">
            +15 s
          </button>
          <button onClick={rest.skip} className="btn btn-primary !px-4 min-h-11">
            {t("session.skipRest")}
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}
