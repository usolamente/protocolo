"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useProtocolStore } from "@/lib/store";
import { useT } from "@/lib/i18n/useT";
import { HORIZON_DAYS, autoProofsFor, fmt, getHorizon } from "@/lib/identity";
import { cn, formatTime, toISODate } from "@/lib/utils";
import { MismatchAuditFlow } from "./MismatchAuditFlow";
import { useMounted, useProofSources } from "./useIdentity";
import { ProofQuickAdd } from "./ProofQuickAdd";

/** Lectura mínima antes de poder marcarla (el paso a paso pide 2–3 minutos). */
const MIN_READ_SECONDS = 120;

/**
 * Bloque de identidad en Hoy. La lectura matutina es obligatoria: no lleva
 * HideToggle en ningún modo de adherencia y queda resaltada hasta marcarla.
 */
export function IdentityToday() {
  const t = useT();
  const mounted = useMounted();
  const src = useProofSources();
  const markReading = useProtocolStore((s) => s.markReading);
  const { archetype, narrative } = src.identity;

  const [reading, setReading] = useState(false);
  const [left, setLeft] = useState(MIN_READ_SECONDS);
  const [auditOpen, setAuditOpen] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);

  const today = toISODate();
  const horizon = useMemo(() => getHorizon(src.identity, today), [src.identity, today]);
  const votesToday = useMemo(
    () =>
      autoProofsFor(today, src).length +
      src.identity.proofs.filter((p) => p.date === today).length,
    [src, today],
  );
  const readToday = !!src.identity.readings[today];

  useEffect(() => {
    if (!reading || left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [reading, left]);

  if (!mounted) return null;

  const hasNarrative = narrative.trim().length > 0;

  return (
    <section id="identidad" className="px-5 pt-4 scroll-mt-4">
      <div
        className={cn(
          "rounded-2xl border p-5 transition-colors",
          hasNarrative && !readToday
            ? "border-sage-300/50 bg-sage-900/20"
            : "border-ink-800 bg-ink-900/70",
        )}
      >
        <p className="eyebrow text-sage-300">
          {t("identity.eyebrow")} ·{" "}
          {horizon.day === null
            ? t("identity.notStarted")
            : horizon.completed
              ? t("identity.horizonDone")
              : fmt(t("identity.dayOf"), { n: horizon.day })}
        </p>

        {!hasNarrative ? (
          <>
            <h2 className="font-display text-2xl font-light text-bone-50 mt-2 leading-tight">
              {t("identity.defineTitle")}
            </h2>
            <p className="text-sm text-bone-300 mt-2 leading-relaxed">
              {t("identity.defineText")}
            </p>
            <Link href="/bienestar#identidad" className="btn btn-primary w-full mt-4">
              {t("identity.writeCta")}
            </Link>
          </>
        ) : (
          <>
            <h2 className="font-display italic text-2xl font-light text-bone-50 mt-2 leading-tight">
              {archetype || t("identity.careTitle")}
            </h2>

            {/* Estado de la lectura de hoy */}
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className={cn("text-sm", readToday ? "text-sage-300" : "text-bone-200")}>
                {readToday ? `✓ ${t("identity.readDone")}` : t("identity.readPending")}
              </p>
              <p className="font-mono text-[11px] text-bone-400 tabular">
                {Math.min(horizon.readCount, HORIZON_DAYS)}/{HORIZON_DAYS}
                {horizon.readStreak > 0 &&
                  ` · ${fmt(t("identity.readStreak"), { n: horizon.readStreak })}`}
              </p>
            </div>
            {!readToday && (
              <p className="text-[11px] text-bone-400 mt-1">{t("identity.mandatory")}</p>
            )}

            {!readToday && !reading && (
              <button onClick={() => setReading(true)} className="btn btn-primary w-full mt-4">
                {t("identity.readOpen")}
              </button>
            )}

            {reading && !readToday && (
              <div className="mt-4 animate-fade-up">
                <p className="text-xs text-bone-400 italic mb-3">{t("identity.readHint")}</p>
                <div className="font-display text-bone-100 text-base leading-relaxed whitespace-pre-wrap border-l border-sage-700 pl-3 max-h-[60vh] overflow-y-auto">
                  {narrative}
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <p className="font-mono text-[10px] tracking-widest uppercase text-bone-400">
                    {t("identity.readMin")}
                  </p>
                  <p className="font-mono text-sm tabular text-sage-300">{formatTime(left)}</p>
                </div>
                <button
                  disabled={left > 0}
                  onClick={() => {
                    markReading(today);
                    setReading(false);
                  }}
                  className="btn btn-primary w-full mt-3"
                >
                  {left > 0
                    ? fmt(t("identity.availableIn"), { s: formatTime(left) })
                    : t("identity.markRead")}
                </button>
              </div>
            )}

            {readToday && (
              <button
                onClick={() => markReading(today)}
                className="mt-2 text-[11px] text-bone-400 underline underline-offset-2"
              >
                {t("identity.undoRead")}
              </button>
            )}

            {/* Fases 2 y 3: interrumpir un impulso y anotar una prueba */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={() => setAuditOpen(true)} className="btn btn-secondary !text-xs">
                {t("identity.interrupt")}
              </button>
              <button onClick={() => setProofOpen((o) => !o)} className="btn btn-secondary !text-xs">
                {t("identity.addProof")}
              </button>
            </div>
            {proofOpen && (
              <div className="mt-3">
                <ProofQuickAdd onAdded={() => setProofOpen(false)} />
              </div>
            )}
            <Link
              href="/bienestar#identidad"
              className="mt-3 flex items-center justify-between text-xs text-bone-400"
            >
              <span>
                {t("identity.votesToday")}{" "}
                <span className="text-sage-300 font-mono tabular">{votesToday}</span>
              </span>
              <span aria-hidden>→</span>
            </Link>
          </>
        )}
      </div>

      {auditOpen && <MismatchAuditFlow onClose={() => setAuditOpen(false)} />}
    </section>
  );
}
