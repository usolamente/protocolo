"use client";

import { useEffect, useMemo, useState } from "react";
import { useProtocolStore } from "@/lib/store";
import { useT } from "@/lib/i18n/useT";
import { Card } from "@/components/ui/Card";
import { Collapsible } from "@/components/ui/Collapsible";
import {
  HORIZON_DAYS,
  addDays,
  autoProofsFor,
  countVotes,
  fmt,
  getHorizon,
  horizonPhase,
} from "@/lib/identity";
import { cn, formatTime, toISODate } from "@/lib/utils";
import type { IdentityLoop } from "@/lib/types";
import { MismatchAuditFlow } from "./MismatchAuditFlow";
import { ProofQuickAdd } from "./ProofQuickAdd";
import { useAutoProofText, useMounted, useProofSources } from "./useIdentity";

/** Sección completa de Identidad dentro de Cuidado. */
export function IdentityCare() {
  const t = useT();
  const mounted = useMounted();

  // Llegada desde Hoy con #identidad: el bloque se pinta tras montar,
  // así que el salto al ancla se hace a mano.
  useEffect(() => {
    if (mounted && window.location.hash === "#identidad") {
      document.getElementById("identidad")?.scrollIntoView({ block: "start" });
    }
  }, [mounted]);

  if (!mounted) return null;

  return (
    <section id="identidad" className="space-y-5 scroll-mt-4">
      <HorizonCard />
      <Collapsible title={t("identity.phase1")} subtitle={t("identity.careTitle")} accent="sage">
        <NarrativeEditor />
      </Collapsible>
      <Collapsible title={t("identity.phase2")} subtitle={t("identity.auditTitle")} accent="terra">
        <AuditPanel />
      </Collapsible>
      <Collapsible title={t("identity.phase3")} subtitle={t("identity.ledgerFallback")} accent="sage">
        <ProofLedger />
      </Collapsible>
      <Collapsible title={t("identity.eyebrow")} subtitle={t("identity.scienceTitle")}>
        <Science />
      </Collapsible>
    </section>
  );
}

// ── Horizonte de 49 días ─────────────────────────────────
function HorizonCard() {
  const t = useT();
  const src = useProofSources();
  const restartHorizon = useProtocolStore((s) => s.restartHorizon);
  const today = toISODate();
  const horizon = useMemo(() => getHorizon(src.identity, today), [src.identity, today]);
  const votes = useMemo(() => countVotes(src, today), [src, today]);
  const phase = horizonPhase(horizon.day);

  return (
    <Card>
      <p className="eyebrow text-sage-300">
        {t("identity.eyebrow")} ·{" "}
        {horizon.day === null
          ? t("identity.notStarted")
          : horizon.completed
            ? t("identity.horizonDone")
            : fmt(t("identity.dayOf"), { n: horizon.day })}
      </p>
      <h2 className="font-display text-xl font-light text-bone-50 mt-1">
        {t("identity.horizonTitle")}
      </h2>
      <p className="text-xs text-bone-300 mt-2 leading-relaxed">{t("identity.careIntro")}</p>

      {/* 7 semanas × 7 días */}
      <div className="mt-5 space-y-1.5">
        {Array.from({ length: 7 }, (_, w) => (
          <div key={w} className="flex items-center gap-1.5">
            <span
              className={cn(
                "w-6 font-mono text-[10px] tabular",
                w === 6 ? "text-sage-300" : "text-bone-400",
              )}
            >
              {t("identity.week").charAt(0)}
              {w + 1}
            </span>
            {horizon.cells.slice(w * 7, w * 7 + 7).map((c, d) => (
              <span
                key={d}
                className={cn(
                  "flex-1 h-5 rounded",
                  c === "read" && "bg-sage-300/70",
                  c === "missed" && "border border-dashed border-clay-400/60",
                  c === "today" && "border border-sage-300 animate-pulse-soft",
                  c === "future" && "bg-ink-850 border border-ink-800",
                )}
                aria-hidden
              />
            ))}
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <p className="numeral text-3xl text-bone-50 tabular">
            {Math.min(horizon.readCount, HORIZON_DAYS)}
            <span className="text-sm text-bone-400 font-sans not-italic">/{HORIZON_DAYS}</span>
          </p>
          <p className="text-[11px] text-bone-400">{t("identity.readings")}</p>
        </div>
        <div>
          <p className="numeral text-3xl text-sage-300 tabular">{votes}</p>
          <p className="text-[11px] text-bone-400">{t("identity.votesTotal")}</p>
        </div>
      </div>

      {phase !== "notStarted" && (
        <p className="text-xs text-bone-300 mt-4 leading-relaxed">
          {phase === "friction"
            ? t("identity.frictionText")
            : phase === "baseline"
              ? t("identity.baselineText")
              : t("identity.doneText")}
        </p>
      )}
      {phase === "done" && (
        <button
          onClick={() => {
            if (window.confirm(t("identity.restartConfirm"))) restartHorizon();
          }}
          className="btn btn-secondary w-full mt-4"
        >
          {t("identity.restart")}
        </button>
      )}
    </Card>
  );
}

// ── Fase 1 · Narrativa del yo futuro ─────────────────────
const WRITE_SECONDS = 20 * 60;

function NarrativeEditor() {
  const t = useT();
  const stored = useProtocolStore((s) => s.identity);
  const saveNarrative = useProtocolStore((s) => s.saveNarrative);

  const [archetype, setArchetype] = useState(stored.archetype);
  const [narrative, setNarrative] = useState(stored.narrative);
  const [flash, setFlash] = useState(false);
  const [timerOn, setTimerOn] = useState(false);
  const [left, setLeft] = useState(WRITE_SECONDS);

  useEffect(() => {
    if (!timerOn || left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [timerOn, left]);

  const words = narrative.trim() ? narrative.trim().split(/\s+/).length : 0;
  const prompts = ["Fatigue", "Stress", "Meals", "Boundaries", "Pressure"];

  const save = () => {
    saveNarrative(archetype.trim(), narrative);
    setFlash(true);
    setTimeout(() => setFlash(false), 1800);
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow text-sage-300 mb-1">{t("identity.archetype")}</p>
        <p className="text-xs text-bone-400 mb-2">{t("identity.archetypeHint")}</p>
        <input
          value={archetype}
          onChange={(e) => setArchetype(e.target.value)}
          placeholder={t("identity.archetypePlaceholder")}
          className="!text-sm"
        />
      </div>

      <div>
        <p className="eyebrow text-sage-300 mb-1">{t("identity.narrative")}</p>
        <p className="text-xs text-bone-400 mb-2 leading-relaxed">{t("identity.narrativeHint")}</p>
        <p className="text-xs text-bone-300 mb-1">{t("identity.promptsTitle")}</p>
        <ul className="flex flex-wrap gap-1.5 mb-3">
          {prompts.map((p) => (
            <li
              key={p}
              className="rounded-full border border-ink-700 px-2.5 py-1 font-mono text-[10px] text-bone-300"
            >
              {t(`identity.prompt${p}`)}
            </li>
          ))}
        </ul>

        {/* Sesión de escritura de 20 minutos */}
        <div className="flex items-center justify-between rounded-xl border border-ink-800 px-3 py-2 mb-3">
          <p className="text-xs text-bone-300">
            {left === 0 ? t("identity.timeUp") : t("identity.writeSession")}
          </p>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm tabular text-sage-300">{formatTime(left)}</span>
            <button
              onClick={() => {
                if (left === 0) setLeft(WRITE_SECONDS);
                setTimerOn((o) => !o);
              }}
              className="btn btn-ghost !px-2 !py-1 !text-xs"
            >
              {timerOn && left > 0 ? t("identity.stopTimer") : t("identity.startTimer")}
            </button>
          </div>
        </div>

        <textarea
          value={narrative}
          onChange={(e) => setNarrative(e.target.value)}
          rows={14}
          placeholder={t("identity.narrativePlaceholder")}
          className="resize-y !text-sm leading-relaxed"
        />
        <p className="font-mono text-[10px] text-bone-400 mt-1 tabular">
          {fmt(t("identity.words"), { n: words })}
        </p>
      </div>

      <div>
        <button onClick={save} disabled={!narrative.trim()} className="btn btn-primary w-full">
          {flash ? t("identity.saved") : t("identity.saveNarrative")}
        </button>
        {!stored.startDate && (
          <p className="text-[11px] text-bone-400 mt-2 text-center">{t("identity.horizonStarts")}</p>
        )}
      </div>
    </div>
  );
}

// ── Fase 2 · Bucles y auditoría de desajuste ─────────────
function AuditPanel() {
  const t = useT();
  const loops = useProtocolStore((s) => s.identity.loops);
  const audits = useProtocolStore((s) => s.identity.audits);
  const upsertLoop = useProtocolStore((s) => s.upsertLoop);
  const removeLoop = useProtocolStore((s) => s.removeLoop);
  const [open, setOpen] = useState(false);

  const acted = audits.filter((a) => a.acted).length;

  const addExamples = () => {
    [1, 2].forEach((n) =>
      upsertLoop({
        id: "",
        name: t(`identity.ex${n}Name`),
        trigger: t(`identity.ex${n}Trigger`),
        mca: t(`identity.ex${n}Mca`),
      }),
    );
  };

  return (
    <div className="space-y-5">
      <p className="text-xs text-bone-300 leading-relaxed">{t("identity.auditIntro")}</p>
      <button onClick={() => setOpen(true)} className="btn btn-energy w-full">
        {t("identity.interrupt")}
      </button>
      <p className="font-mono text-[10px] tracking-widest uppercase text-bone-400 text-center tabular">
        {fmt(t("identity.auditStats"), { n: audits.length, m: acted })}
      </p>

      <div className="rule" aria-hidden />

      <div>
        <p className="eyebrow text-terra-300">{t("identity.loopsTitle")}</p>
        <p className="text-xs text-bone-400 mt-1 mb-3 leading-relaxed">{t("identity.loopsIntro")}</p>
        <div className="space-y-3">
          {loops.map((l) => (
            <LoopRow key={l.id} loop={l} onSave={upsertLoop} onDelete={() => removeLoop(l.id)} />
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => upsertLoop({ id: "", name: "", trigger: "", mca: "" })}
            className="btn btn-secondary flex-1 !text-xs"
          >
            {t("identity.addLoop")}
          </button>
          {loops.length === 0 && (
            <button onClick={addExamples} className="btn btn-ghost flex-1 !text-xs">
              {t("identity.addExamples")}
            </button>
          )}
        </div>
      </div>

      {open && <MismatchAuditFlow onClose={() => setOpen(false)} />}
    </div>
  );
}

function LoopRow({
  loop,
  onSave,
  onDelete,
}: {
  loop: IdentityLoop;
  onSave: (l: IdentityLoop) => void;
  onDelete: () => void;
}) {
  const t = useT();
  const field = (k: keyof Omit<IdentityLoop, "id">, label: string) => (
    <label className="block">
      <span className="font-mono text-[10px] uppercase tracking-wider text-bone-400">{label}</span>
      <input
        value={loop[k]}
        onChange={(e) => onSave({ ...loop, [k]: e.target.value })}
        className="!text-sm mt-1"
      />
    </label>
  );

  return (
    <div className="rounded-xl border border-ink-800 p-3 space-y-2">
      {field("name", t("identity.loopName"))}
      {field("trigger", t("identity.loopTrigger"))}
      {field("mca", t("identity.loopMca"))}
      <button onClick={onDelete} className="text-[11px] text-clay-400 underline underline-offset-2">
        {t("identity.delete")}
      </button>
    </div>
  );
}

// ── Fase 3 · Registro de micropruebas ────────────────────
function ProofLedger() {
  const t = useT();
  const src = useProofSources();
  const removeProof = useProtocolStore((s) => s.removeProof);
  const autoText = useAutoProofText();
  const today = toISODate();
  const who = src.identity.archetype.trim();

  // Últimos 7 días, de hoy hacia atrás.
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const date = addDays(today, -i);
        return {
          date,
          auto: autoProofsFor(date, src),
          manual: src.identity.proofs.filter((p) => p.date === date),
        };
      }),
    [src, today],
  );

  const label = (date: string, i: number) =>
    i === 0
      ? t("identity.today")
      : i === 1
        ? t("identity.yesterday")
        : new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
            weekday: "short",
            day: "numeric",
          });

  return (
    <div className="space-y-4">
      <p className="font-display italic text-lg text-bone-100">
        {who ? fmt(t("identity.ledgerTitle"), { who }) : t("identity.ledgerFallback")}
      </p>
      <p className="text-xs text-bone-300 leading-relaxed">{t("identity.ledgerIntro")}</p>
      <ProofQuickAdd />
      <p className="text-[11px] text-bone-400 italic leading-relaxed">{t("identity.ledgerReview")}</p>

      <div className="space-y-4">
        {days.map(({ date, auto, manual }, i) => {
          if (i > 0 && auto.length === 0 && manual.length === 0) return null;
          return (
            <div key={date}>
              <p className="eyebrow text-bone-300 mb-2">
                {label(date, i)} · <span className="tabular">{auto.length + manual.length}</span>
              </p>
              {auto.length === 0 && manual.length === 0 ? (
                <p className="text-xs text-bone-400">{t("identity.noProofs")}</p>
              ) : (
                <ul className="space-y-1.5">
                  {manual.map((p) => (
                    <li key={p.id} className="flex items-start gap-2 text-sm text-bone-100">
                      <span className="text-sage-300" aria-hidden>✓</span>
                      <span className="flex-1">{p.text}</span>
                      <span className="font-mono text-[10px] text-bone-400 tabular">{p.time}</span>
                      <button
                        onClick={() => removeProof(p.id)}
                        aria-label={t("identity.delete")}
                        className="text-bone-400 hover:text-clay-400 text-xs"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                  {auto.map((p, k) => (
                    <li key={`${p.kind}-${k}`} className="flex items-start gap-2 text-sm text-bone-200">
                      <span className="text-sage-300/60" aria-hidden>✓</span>
                      <span className="flex-1">{autoText(p)}</span>
                      <span className="font-mono text-[9px] uppercase tracking-wider text-bone-400">
                        {t("identity.auto")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Por qué funciona ─────────────────────────────────────
function Science() {
  const t = useT();
  return (
    <ul className="space-y-3">
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <li key={n} className="text-xs text-bone-300 leading-relaxed">
          {t(`identity.sci${n}`)}
        </li>
      ))}
    </ul>
  );
}
