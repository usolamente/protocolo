"use client";

import { useEffect, useState } from "react";
import { useProtocolStore } from "@/lib/store";
import { useT } from "@/lib/i18n/useT";
import { fmt } from "@/lib/identity";
import { cn } from "@/lib/utils";

type Step = "pause" | "label" | "breath" | "mca" | "voted" | "logged";

/**
 * Auditoría de desajuste · secuencia de interrupción en 4 pasos:
 *   1. Pausa (3 s)  2. Etiquetar el bucle  3. Una respiración completa
 *   4. Acción mínima congruente
 * La lanza el usuario cuando nota el impulso (en iOS una PWA no puede
 * avisarle de forma fiable, así que no depende de notificaciones).
 */
export function MismatchAuditFlow({ onClose }: { onClose: () => void }) {
  const t = useT();
  const archetype = useProtocolStore((s) => s.identity.archetype);
  const loops = useProtocolStore((s) => s.identity.loops);
  const logAudit = useProtocolStore((s) => s.logAudit);

  const [step, setStep] = useState<Step>("pause");
  const [count, setCount] = useState(3);
  const [loopId, setLoopId] = useState<string | null>(null);
  const [customLoop, setCustomLoop] = useState("");
  const [breath, setBreath] = useState<"in" | "out" | "done">("in");
  const [mca, setMca] = useState("");

  // Bloquea el scroll de fondo mientras está abierta.
  useEffect(() => {
    document.body.classList.add("no-scroll");
    return () => document.body.classList.remove("no-scroll");
  }, []);

  // Paso 1 · cuenta atrás de 3 segundos.
  useEffect(() => {
    if (step !== "pause") return;
    if (count === 0) {
      setStep("label");
      return;
    }
    const id = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [step, count]);

  // Paso 3 · una sola respiración: 3 s inhalar, 6 s exhalar.
  useEffect(() => {
    if (step !== "breath") return;
    if (breath === "done") {
      setStep("mca");
      return;
    }
    const id = setTimeout(
      () => setBreath((b) => (b === "in" ? "out" : "done")),
      breath === "in" ? 3000 : 6000,
    );
    return () => clearTimeout(id);
  }, [step, breath]);

  const chosen = loops.find((l) => l.id === loopId) ?? null;
  const loopName = chosen?.name ?? customLoop.trim();

  const pickLoop = (id: string | null) => {
    setLoopId(id);
    const l = loops.find((x) => x.id === id);
    setMca(l?.mca ?? "");
  };

  const finish = (acted: boolean) => {
    logAudit({ loopId, loopName, mca: mca.trim(), acted });
    setStep(acted ? "voted" : "logged");
  };

  const stepNumber = { pause: 1, label: 2, breath: 3, mca: 4, voted: 4, logged: 4 }[step];
  const who = archetype.trim() || t("identity.yourTarget");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={t("identity.auditTitle")}
    >
      <button
        aria-label={t("common.close")}
        onClick={onClose}
        className="absolute inset-0 bg-ink-950/90 backdrop-blur-sm"
      />

      <div className="relative w-full max-w-md mx-auto bg-ink-900 border border-ink-700 rounded-t-2xl sm:rounded-2xl shadow-pop animate-pop-in overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 pt-5 flex items-center justify-between">
          <p className="eyebrow text-terra-300">
            {t("identity.auditTitle")} · {fmt(t("identity.step"), { n: stepNumber })}
          </p>
          <button
            onClick={onClose}
            aria-label={t("common.close")}
            className="h-8 w-8 inline-flex items-center justify-center rounded-full border border-ink-700 text-bone-300"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-6 min-h-[320px] flex flex-col">
          {step === "pause" && (
            <div className="flex-1 flex flex-col items-center justify-center text-center">
              <h3 className="font-display text-2xl font-light text-bone-50">
                {t("identity.pauseTitle")}
              </h3>
              <p className="text-sm text-bone-300 mt-2">{t("identity.pauseText")}</p>
              <p className="numeral text-7xl text-terra-300 mt-8 tabular">{count}</p>
            </div>
          )}

          {step === "label" && (
            <div className="flex-1 flex flex-col">
              <h3 className="font-display text-2xl font-light text-bone-50">
                {t("identity.labelTitle")}
              </h3>
              <p className="text-sm text-bone-300 mt-2">{t("identity.labelText")}</p>
              <div className="mt-5 space-y-2">
                {loops.map((l) => (
                  <button
                    key={l.id}
                    onClick={() => pickLoop(l.id)}
                    className={cn(
                      "w-full text-left rounded-xl border px-4 py-3 transition-colors",
                      loopId === l.id
                        ? "border-terra-300/60 bg-terra-300/10"
                        : "border-ink-700 hover:border-ink-600",
                    )}
                  >
                    <p className="text-sm text-bone-100">{l.name}</p>
                    {l.trigger && (
                      <p className="text-xs text-bone-400 mt-0.5">{l.trigger}</p>
                    )}
                  </button>
                ))}
                <input
                  value={customLoop}
                  onChange={(e) => {
                    setCustomLoop(e.target.value);
                    if (loopId) pickLoop(null);
                  }}
                  placeholder={t("identity.otherLoop")}
                  className="!text-sm"
                />
              </div>
              {loopName && (
                <p className="font-display italic text-lg text-terra-200 mt-5">
                  “{fmt(t("identity.labelSay"), { loop: loopName })}”
                </p>
              )}
              <button
                disabled={!loopName}
                onClick={() => {
                  setBreath("in");
                  setStep("breath");
                }}
                className="btn btn-primary w-full mt-6"
              >
                {t("common.next")}
              </button>
            </div>
          )}

          {step === "breath" && (
            <div className="flex-1 flex flex-col items-center justify-center text-center">
              <h3 className="font-display text-2xl font-light text-bone-50">
                {t("identity.breathTitle")}
              </h3>
              <p className="text-sm text-bone-300 mt-2">{t("identity.breathText")}</p>
              <div className="relative w-40 h-40 mt-6 flex items-center justify-center">
                <span className="absolute inset-0 rounded-full border border-ink-700" aria-hidden />
                <span
                  className={cn(
                    "absolute rounded-full bg-sage-400/15 border border-sage-300",
                    breath === "in" && "animate-breath-in",
                    breath === "out" && "animate-breath-out",
                  )}
                  style={{ width: "85%", height: "85%" }}
                  aria-hidden
                />
                <p className="relative font-display italic text-2xl text-bone-50">
                  {breath === "in" ? t("identity.inhale") : t("identity.exhale")}
                </p>
              </div>
            </div>
          )}

          {step === "mca" && (
            <div className="flex-1 flex flex-col">
              <h3 className="font-display text-2xl font-light text-bone-50">
                {t("identity.mcaTitle")}
              </h3>
              <p className="text-sm text-bone-300 mt-2">
                {fmt(t("identity.mcaText"), { who })}
              </p>
              <textarea
                value={mca}
                onChange={(e) => setMca(e.target.value)}
                rows={3}
                autoFocus={!mca}
                className="resize-none !text-sm leading-relaxed mt-4"
              />
              <div className="mt-auto pt-4 flex gap-2">
                <button onClick={() => finish(false)} className="btn btn-secondary flex-1">
                  {t("identity.notNow")}
                </button>
                <button
                  disabled={!mca.trim()}
                  onClick={() => finish(true)}
                  className="btn btn-primary flex-1"
                >
                  {t("identity.doIt")}
                </button>
              </div>
            </div>
          )}

          {(step === "voted" || step === "logged") && (
            <div className="flex-1 flex flex-col items-center justify-center text-center">
              <p className="numeral text-5xl text-sage-300">{step === "voted" ? "✓" : "·"}</p>
              <h3 className="font-display text-2xl font-light text-bone-50 mt-3">
                {step === "voted" ? t("identity.votedTitle") : t("identity.loggedTitle")}
              </h3>
              <p className="text-sm text-bone-300 mt-2 max-w-xs">
                {step === "voted" ? t("identity.votedText") : t("identity.loggedText")}
              </p>
              <button onClick={onClose} className="btn btn-primary w-full mt-8">
                {t("identity.continue")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
