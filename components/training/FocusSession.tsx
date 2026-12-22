"use client";

/**
 * Vista «Pantalla completa» de la sesión de Pesas: un ejercicio cada vez,
 * números grandes y botones grandes. Usa los mismos datos que la vista Lista.
 */
import { useEffect, useState } from "react";
import { useProtocolStore } from "@/lib/store";
import { useT } from "@/lib/i18n/useT";
import { useTData } from "@/lib/i18n/useTData";
import { fmt } from "@/lib/i18n/dictionary";
import { getExerciseGif } from "@/lib/data/exerciseGifs";
import { ExerciseAnimation } from "@/components/hypertrophy/ExerciseAnimation";
import { useRest } from "@/components/training/RestTimer";
import { lastPerformance, parseSets, restSeconds, unlockAudio } from "@/lib/training/session";
import { cn, formatTime, toISODate } from "@/lib/utils";
import { Portal } from "@/components/ui/Portal";
import type { ExerciseSpec, WeekDay } from "@/lib/types";

interface Props {
  exercises: ExerciseSpec[];
  day: WeekDay;
  onClose: () => void;
}

export function FocusSession({ exercises, day, onClose }: Props) {
  const t = useT();
  const td = useTData();
  const rest = useRest();
  const todayLog = useProtocolStore((s) => s.getTodayLog());
  const fullLog = useProtocolStore((s) => s.log);
  const logSet = useProtocolStore((s) => s.logSet);
  const removeLast = useProtocolStore((s) => s.removeLastSet);

  const doneCount = (id: string) =>
    todayLog?.exercises.find((e) => e.id === id)?.sets.length ?? 0;

  // Empieza en el primer ejercicio que no esté terminado.
  const [idx, setIdx] = useState(() => {
    const i = exercises.findIndex((e) => doneCount(e.id) < parseSets(e.sets).length);
    return i === -1 ? 0 : i;
  });
  const [showDemo, setShowDemo] = useState(false);

  const ex = exercises[idx];
  const targets = parseSets(ex.sets);
  const sets = todayLog?.exercises.find((e) => e.id === ex.id)?.sets ?? [];
  const prev = lastPerformance(fullLog, ex.id, toISODate());
  const n = sets.length;
  const finished = n >= targets.length;

  const [weight, setWeight] = useState(0);
  const [reps, setReps] = useState(0);
  useEffect(() => {
    const last = sets[n - 1];
    setWeight(last?.weight ?? prev?.[n]?.weight ?? prev?.[prev.length - 1]?.weight ?? 0);
    setReps(parseInt(targets[n]?.reps || "", 10) || last?.reps || 8);
    setShowDemo(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, n]);

  // Pantalla encendida mientras dura la sesión, si el navegador lo permite.
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> };
    };
    nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => {});
    return () => {
      lock?.release().catch(() => {});
    };
  }, []);

  const markSet = () => {
    unlockAudio();
    logSet(day, ex.id, ex.name, { reps, weight });
    rest.start(restSeconds(targets[n]));
    // Última serie: pasa al siguiente ejercicio.
    if (n + 1 >= targets.length && idx < exercises.length - 1) setIdx(idx + 1);
  };

  const gif = getExerciseGif(ex.id);
  const step = (v: number, d: number, min = 0) => Math.max(min, Math.round((v + d) * 10) / 10);

  return (
    <Portal>
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink-950 text-bone-50">
      <div className="mx-auto flex min-h-full max-w-md flex-col px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <button
            onClick={onClose}
            aria-label={t("session.backToList")}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-ink-700"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <p className="eyebrow text-bone-300">
            {fmt(t("session.exerciseOf"), { n: idx + 1, total: exercises.length })}
          </p>
          <span className="w-11" />
        </div>

        {/* Progreso de la sesión */}
        <div className="mt-4 flex gap-1.5" aria-hidden>
          {exercises.map((e, i) => {
            const d = doneCount(e.id);
            const total = parseSets(e.sets).length;
            return (
              <div key={e.id} className="h-1 flex-1 overflow-hidden rounded-full bg-ink-800">
                <div
                  className={cn("h-full bg-sage-300", i === idx && "opacity-80")}
                  style={{ width: `${Math.min(100, (d / total) * 100)}%` }}
                />
              </div>
            );
          })}
        </div>

        <h2 className="font-display mt-6 text-4xl font-light leading-tight">{td(ex.name)}</h2>
        <p className="mt-1 text-sm text-bone-300">
          {ex.sets}
          {ex.load && ` · ${ex.load}`}
        </p>
        {prev && (
          <p className="mt-1 text-sm text-sage-300">
            {fmt(t("session.lastTime"), {
              weight: prev[prev.length - 1].weight,
              reps: prev[prev.length - 1].reps,
            })}
          </p>
        )}
        {gif && (
          <button onClick={() => setShowDemo((v) => !v)} className="btn btn-ghost hit mt-2 -ml-2 self-start">
            {t("session.technique")}
          </button>
        )}
        {gif && showDemo && (
          <div className="mt-2 rounded-xl bg-[#f4f1ea]">
            <ExerciseAnimation images={gif.images} alt={td(ex.name)} className="mx-auto w-full max-w-[240px]" />
          </div>
        )}

        {rest.endsAt ? (
          /* Descanso a pantalla completa */
          <div className="mt-8 flex flex-1 flex-col items-center justify-center text-center" role="timer">
            <p className="eyebrow text-bone-300">{t("session.rest")}</p>
            <p className="font-mono mt-2 text-7xl tabular">{formatTime(rest.left)}</p>
            <p className="mt-3 text-sm text-bone-300">
              {finished && idx === exercises.length - 1
                ? t("session.lastSetDone")
                : fmt(t("session.nextSet"), { n: Math.min(n + 1, targets.length) })}
            </p>
            <div className="mt-8 grid w-full grid-cols-2 gap-3">
              <button onClick={() => rest.add(15)} className="btn btn-secondary min-h-14">+15 s</button>
              <button onClick={rest.skip} className="btn btn-primary min-h-14">{t("session.skipRest")}</button>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-8 text-center">
              <p className="eyebrow text-bone-300">{t("session.set")}</p>
              <p className="font-display text-8xl font-light leading-none tabular">
                {Math.min(n + 1, targets.length)}
                <span className="text-4xl text-bone-400">/{targets.length}</span>
              </p>
              <div className="mt-3 flex justify-center gap-2" aria-hidden>
                {targets.map((_, i) => (
                  <span
                    key={i}
                    className={cn("h-2.5 w-2.5 rounded-full", i < n ? "bg-sage-300" : "bg-ink-700")}
                  />
                ))}
              </div>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-3">
              {(
                [
                  ["kg", weight, setWeight, 2.5, t("session.lessWeight"), t("session.moreWeight")],
                  [t("weights.reps"), reps, setReps, 1, t("session.lessReps"), t("session.moreReps")],
                ] as const
              ).map(([label, value, set, d, less, more]) => (
                <div key={label} className="rounded-2xl border border-ink-800 bg-ink-900 p-3 text-center">
                  <p className="eyebrow text-bone-300">{label}</p>
                  <p className="font-mono my-2 text-4xl tabular">{value}</p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => set(step(value, -d))}
                      aria-label={less}
                      className="h-12 flex-1 rounded-xl border border-ink-700 text-2xl"
                    >
                      −
                    </button>
                    <button
                      onClick={() => set(step(value, d))}
                      aria-label={more}
                      className="h-12 flex-1 rounded-xl border border-ink-700 text-2xl"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex-1" />
            {finished ? (
              <p className="mt-8 text-center text-sm text-sage-300">{t("session.exerciseDone")}</p>
            ) : null}
            <button
              onClick={markSet}
              disabled={reps <= 0}
              className="btn btn-primary mt-6 min-h-16 w-full text-lg"
            >
              {finished ? t("session.extraSet") : t("session.setDone")}
            </button>
          </>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            onClick={() => setIdx(Math.max(0, idx - 1))}
            disabled={idx === 0}
            aria-label={t("common.previous")}
            className="btn btn-ghost min-h-11 text-lg disabled:opacity-30"
          >
            ←
          </button>
          <button
            onClick={() => removeLast(day, ex.id)}
            disabled={n === 0}
            className="btn btn-ghost min-h-11 disabled:opacity-30"
          >
            {t("session.undo")}
          </button>
          <button
            onClick={() => setIdx(Math.min(exercises.length - 1, idx + 1))}
            disabled={idx === exercises.length - 1}
            aria-label={t("common.next")}
            className="btn btn-ghost min-h-11 text-lg disabled:opacity-30"
          >
            →
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}
