"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { ExerciseLogger } from "@/components/hypertrophy/ExerciseLogger";
import { StrengthHistory } from "@/components/hypertrophy/StrengthHistory";
import { WEEK_PLAN, getDayPlan } from "@/lib/data/weekPlan";
import {
  cn,
  currentWeekDay,
  WEEK_LABELS,
  WEEK_SHORT,
} from "@/lib/utils";
import type { WeekDay } from "@/lib/types";
import { useTData } from "@/lib/i18n/useTData";
import { useT } from "@/lib/i18n/useT";
import { RestBar, RestProvider } from "@/components/training/RestTimer";
import { FocusSession } from "@/components/training/FocusSession";
import {
  readSessionView,
  writeSessionView,
  unlockAudio,
  type SessionView,
} from "@/lib/training/session";

export function WeightsSection() {
  return (
    <RestProvider>
      <WeightsInner />
    </RestProvider>
  );
}

function WeightsInner() {
  const td = useTData();
  const t = useT();
  const [view, setView] = useState<SessionView>("list");
  const [focusOpen, setFocusOpen] = useState(false);
  const [selected, setSelected] = useState<WeekDay>("lunes");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setSelected(currentWeekDay());
    setView(readSessionView());
  }, []);

  const chooseView = (v: SessionView) => {
    setView(v);
    writeSessionView(v);
  };

  const plan = getDayPlan(selected);
  if (!plan) return null;

  return (
    <div className="space-y-5">
      {/* Selector de día */}
      <div className="grid grid-cols-7 gap-1.5">
        {WEEK_PLAN.map((d) => {
          const isToday = mounted && currentWeekDay() === d.day;
          const isSelected = selected === d.day;
          return (
            <button
              key={d.day}
              onClick={() => setSelected(d.day)}
              className={cn(
                "py-3 rounded-sm border transition-colors",
                isSelected
                  ? "border-sage-300 bg-sage-900/40 text-bone-50"
                  : "border-ink-800 bg-ink-900/40 text-bone-300 hover:border-ink-600",
              )}
            >
              <span
                className={cn(
                  "font-mono text-[10px] tracking-widest block",
                  isToday && !isSelected && "text-sage-300",
                )}
              >
                {WEEK_SHORT[d.day]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Cabecera del día */}
      <Card>
        <p className="eyebrow text-sage-300">{td(WEEK_LABELS[plan.day])}</p>
        <h2 className="font-display text-2xl font-light text-bone-50 mt-1 leading-tight">
          {td(plan.focusLabel)}
        </h2>
        {plan.description && (
          <p className="text-sm text-bone-300 mt-2 leading-relaxed">
            {plan.description}
          </p>
        )}
      </Card>

      {/* Cómo ver la sesión: lo elige cada persona y se recuerda */}
      <div>
        <p className="eyebrow text-bone-300 mb-2">{t("session.viewLabel")}</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("session.viewLabel")}>
          {(["list", "focus"] as const).map((v) => (
            <button
              key={v}
              role="radio"
              aria-checked={view === v}
              onClick={() => chooseView(v)}
              className={cn(
                "rounded-xl border p-3 text-left min-h-11",
                view === v ? "border-sage-300 bg-sage-900/40" : "border-ink-800",
              )}
            >
              <p className="text-sm text-bone-50">{t(`session.view.${v}`)}</p>
              <p className="text-[11px] text-bone-400 mt-0.5 leading-snug">{t(`session.view.${v}Text`)}</p>
            </button>
          ))}
        </div>
        {view === "focus" && plan.exercises.length > 0 && (
          <button
            onClick={() => {
              unlockAudio();
              setFocusOpen(true);
            }}
            className="btn btn-primary w-full mt-3"
          >
            {t("session.startFocus")}
          </button>
        )}
      </div>

      {/* Ejercicios */}
      <div className="space-y-3">
        {plan.exercises.map((ex, i) => (
          <ExerciseLogger
            key={ex.id}
            exercise={ex}
            day={plan.day}
            ordinal={i + 1}
            groupKeys={plan.exercises.map((e) => `pesas:${e.id}`)}
          />
        ))}
      </div>

      <StrengthHistory />
      {/* Espacio para que la barra de descanso no tape el último ejercicio */}
      <div className="h-24" aria-hidden />
      {focusOpen ? (
        <FocusSession exercises={plan.exercises} day={plan.day} onClose={() => setFocusOpen(false)} />
      ) : (
        <RestBar />
      )}
    </div>
  );
}
