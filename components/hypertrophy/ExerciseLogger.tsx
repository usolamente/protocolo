"use client";

import { useEffect, useState } from "react";
import { useProtocolStore } from "@/lib/store";
import { getExerciseGif } from "@/lib/data/exerciseGifs";
import { ExerciseAnimation } from "@/components/hypertrophy/ExerciseAnimation";
import { HideToggle } from "@/components/system/HideToggle";
import type { ExerciseSpec, WeekDay } from "@/lib/types";
import { cn, num } from "@/lib/utils";
import { useTData } from "@/lib/i18n/useTData";
import { useT } from "@/lib/i18n/useT";
import { fmt } from "@/lib/i18n/dictionary";
import { lastPerformance, parseSets, restSeconds, unlockAudio } from "@/lib/training/session";
import { useRest } from "@/components/training/RestTimer";
import { toISODate } from "@/lib/utils";

interface Props {
  exercise: ExerciseSpec;
  day: WeekDay;
  ordinal: number;
  groupKeys?: string[];
}

export function ExerciseLogger({ exercise, day, ordinal, groupKeys = [] }: Props) {
  const td = useTData();
  const t = useT();
  const log = useProtocolStore((s) => s.getTodayLog());
  const logSet = useProtocolStore((s) => s.logSet);
  const removeLast = useProtocolStore((s) => s.removeLastSet);
  const gif = getExerciseGif(exercise.id);
  const [showGif, setShowGif] = useState(false);
  const hideKey = `pesas:${exercise.id}`;
  const hidden = useProtocolStore((s) => !!s.hiddenItems[hideKey]);

  const fullLog = useProtocolStore((s) => s.log);
  const rest = useRest();

  const loggedExercise = log?.exercises.find((e) => e.id === exercise.id);
  const sets = loggedExercise?.sets ?? [];
  const targets = parseSets(exercise.sets);
  const prev = lastPerformance(fullLog, exercise.id, toISODate());
  const [extra, setExtra] = useState(false);

  // Valores propuestos para la siguiente serie: lo de la serie anterior de hoy,
  // si no lo de la última vez, y las repeticiones del plan.
  const nextIndex = sets.length;
  const lastToday = sets[sets.length - 1];
  const suggestWeight = () =>
    lastToday?.weight ?? prev?.[nextIndex]?.weight ?? prev?.[prev.length - 1]?.weight;
  const suggestReps = () =>
    targets[nextIndex]?.reps || (lastToday ? String(lastToday.reps) : "");
  const [reps, setReps] = useState<string>("");
  const [weight, setWeight] = useState<string>("");

  useEffect(() => {
    const w = suggestWeight();
    setWeight(w !== undefined ? String(w) : "");
    setReps(suggestReps());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextIndex, prev?.length]);

  const add = () => {
    const r = parseInt(reps, 10);
    const w = parseFloat(weight.replace(",", "."));
    if (isNaN(r) || r <= 0) return;
    if (isNaN(w) || w < 0) return;
    unlockAudio();
    logSet(day, exercise.id, exercise.name, { reps: r, weight: w });
    setExtra(false);
    rest.start(restSeconds(targets[nextIndex]));
  };

  const allDone = sets.length >= targets.length;
  const showInput = !allDone || extra;
  const future = targets.slice(nextIndex + (showInput ? 1 : 0));
  const prevText = prev
    ? fmt(t("session.lastTime"), {
        weight: prev[prev.length - 1].weight,
        reps: prev[prev.length - 1].reps,
      })
    : null;

  // Estado oculto (modos equilibrio/flujo): fila mínima con opción de mostrar.
  if (hidden) {
    return (
      <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-dashed border-ink-700 bg-ink-900/20">
        <span className="numeral text-sm text-bone-400 tabular w-5">
          {num(ordinal)}
        </span>
        <span className="flex-1 text-sm text-bone-400 line-through truncate">
          {td(exercise.name)}
        </span>
        <HideToggle itemKey={hideKey} groupKeys={groupKeys} />
      </div>
    );
  }

  return (
    <article className="border border-ink-800 rounded-sm overflow-hidden">
      <header className="px-4 py-3 bg-ink-900/40">
        <div className="flex items-baseline gap-3">
          <span className="numeral text-base text-bone-400 tabular w-5">
            {num(ordinal)}
          </span>
          <div className="flex-1 min-w-0">
            {gif ? (
              <button
                onClick={() => setShowGif((v) => !v)}
                className="text-left group/title flex items-center gap-1.5"
              >
                <h3 className="text-sm text-bone-50 leading-snug group-hover/title:text-sage-300 transition-colors">
                  {td(exercise.name)}
                </h3>
                <svg
                  viewBox="0 0 24 24"
                  className={cn(
                    "w-3.5 h-3.5 text-sage-300 shrink-0 transition-transform",
                    showGif && "rotate-180",
                  )}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            ) : (
              <h3 className="text-sm text-bone-50 leading-snug">
                {td(exercise.name)}
              </h3>
            )}
            <p className="text-[11px] font-mono text-bone-400 tabular mt-0.5">
              {exercise.sets}
              {exercise.load && ` · ${exercise.load}`}
            </p>
          </div>
          {sets.length > 0 && (
            <span className="font-mono text-xs tabular text-sage-300 shrink-0">
              {sets.length} ●
            </span>
          )}
          <HideToggle itemKey={hideKey} groupKeys={groupKeys} />
        </div>
        {exercise.note && (
          <p className="text-[11px] text-bone-400 italic mt-1.5 leading-snug pl-8">
            {td(exercise.note)}
          </p>
        )}
      </header>

      {/* Animación del ejercicio (free-exercise-db, dominio público) */}
      {gif && showGif && (
        <div className="border-t border-ink-800 bg-[#f4f1ea] animate-fade-up">
          <ExerciseAnimation
            images={gif.images}
            alt={td(exercise.name)}
            className="w-full max-w-[280px] mx-auto"
          />
          <p className="text-center text-[10px] font-mono text-ink-600 pb-2">
            {gif.ref} · demostración
          </p>
        </div>
      )}

      {prevText && (
        <p className="px-4 pt-2 text-[11px] text-sage-300 border-t border-ink-800">{prevText}</p>
      )}

      {/* Series: hechas, la siguiente editable y las que faltan */}
      <ol className="px-4 py-2 space-y-1.5 font-mono text-sm tabular">
        <li className="grid grid-cols-[2rem_1fr_1fr_2.75rem] gap-2 text-[10px] tracking-widest uppercase text-bone-400">
          <span>{t("session.set")}</span>
          <span>{t("weights.weightKg")}</span>
          <span>{t("weights.reps")}</span>
          <span />
        </li>
        {sets.map((st, i) => (
          <li key={`d${i}`} className="grid grid-cols-[2rem_1fr_1fr_2.75rem] gap-2 items-center text-bone-300">
            <span>{i + 1}</span>
            <span>{st.weight}</span>
            <span>{st.reps}</span>
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-sage-300 text-ink-950" aria-label={t("session.done")}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M5 12l5 5L20 7" /></svg>
            </span>
          </li>
        ))}
        {showInput && (
          <li className="grid grid-cols-[2rem_1fr_1fr_2.75rem] gap-2 items-center rounded-lg bg-ink-900/60 -mx-2 px-2 py-1">
            <span className="text-bone-50">{nextIndex + 1}</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label={t("weights.weightKg")}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              placeholder="kg"
              className="!py-1.5 tabular"
            />
            <input
              type="number"
              inputMode="numeric"
              aria-label={t("weights.reps")}
              value={reps}
              onChange={(e) => setReps(e.target.value)}
              placeholder={targets[nextIndex]?.label || "0"}
              className="!py-1.5 tabular"
            />
            <button
              onClick={add}
              disabled={!reps || !weight}
              aria-label={fmt(t("session.markSet"), { n: nextIndex + 1 })}
              className={cn(
                "h-11 w-11 rounded-full border-2 transition-colors",
                !reps || !weight ? "border-ink-700" : "border-sage-300 hover:bg-sage-300/20",
              )}
            />
          </li>
        )}
        {future.map((tg, i) => (
          <li key={`f${i}`} className="grid grid-cols-[2rem_1fr_1fr_2.75rem] gap-2 items-center text-bone-400">
            <span>{nextIndex + (showInput ? 2 : 1) + i}</span>
            <span>{weight || "—"}</span>
            <span>{tg.label || "—"}</span>
            <span className="h-10 w-10 rounded-full border-2 border-ink-800" aria-hidden />
          </li>
        ))}
      </ol>

      <div className="flex border-t border-ink-800 text-[10px] font-mono tracking-widest uppercase">
        {allDone && !extra && (
          <button onClick={() => setExtra(true)} className="flex-1 min-h-11 text-bone-300 hover:text-sage-300">
            + {t("session.extraSet")}
          </button>
        )}
        {sets.length > 0 && (
          <button
            onClick={() => removeLast(day, exercise.id)}
            className="flex-1 min-h-11 text-bone-400 hover:text-terra-300"
          >
            {t("weights.undoLast")}
          </button>
        )}
      </div>
    </article>
  );
}
