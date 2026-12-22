"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  STORE_VERSION,
  looksLikeBackup,
  readShopping,
  sanitizeData,
  writeShopping,
  type PersistedData,
} from "./persistence";
import type {
  ChallengeExercise,
  ChallengeProgress,
  JournalEntry,
  LogEntry,
  LoggedExercise,
  LoggedSet,
  WeekDay,
  Activity,
  SelectedActivity,
  UserConfig,
  IdentityData,
  IdentityLoop,
  MismatchAudit,
} from "./types";
import { toISODate } from "./utils";

// ─────────────────────────────────────────────────────────
// Estado y acciones
// ─────────────────────────────────────────────────────────

interface ProtocolState {
  // RETO 30 DÍAS
  challenge: ChallengeProgress;
  challengeStartDate: string | null;
  toggleChallenge: (day: number, exercise: ChallengeExercise) => void;
  resetChallenge: () => void;
  startChallenge: () => void;

  // SPARTAN
  spartanCompletedSessions: string[]; // ISO dates
  registerSpartanSession: () => void;

  // LOGBOOK
  log: LogEntry[];
  logSet: (
    day: WeekDay,
    exerciseId: string,
    exerciseName: string,
    set: LoggedSet,
  ) => void;
  removeLastSet: (day: WeekDay, exerciseId: string) => void;
  getTodayLog: () => LogEntry | undefined;

  // BIENESTAR
  journal: JournalEntry[];
  saveJournal: (entry: Omit<JournalEntry, "date">) => void;
  getTodayJournal: () => JournalEntry | undefined;

  // ACTIVIDADES COMPLEMENTARIAS (por fecha ISO)
  // ACTIVIDADES COMPLEMENTARIAS por fecha ISO (varias por día, con turno)
  activities: Record<string, SelectedActivity[]>;
  setDayActivities: (date: string, list: SelectedActivity[]) => void;
  getDayActivities: (date: string) => SelectedActivity[];
  /** Devuelve la actividad de mayor demanda metabólica del día, o null. */
  getDayPrimaryActivity: (date: string) => SelectedActivity | null;

  // ESTADO DE COMIDAS (por fecha + slot: "hecha" / "saltada")
  mealStatus: Record<string, "done" | "skipped">; // clave "YYYY-MM-DD:slot"
  setMealStatus: (date: string, slot: string, status: "done" | "skipped") => void;
  getMealStatus: (date: string, slot: string) => "done" | "skipped" | null;

  // RACHA DE ADHERENCIA (derivada)
  getStreak: () => number;
  hasActivityOn: (date: string) => boolean;

  // DATOS · exportar / importar
  exportData: () => string;
  importData: (json: string) => boolean;

  // CONFIGURACIÓN (pantalla de bienvenida)
  config: UserConfig;
  setConfig: (patch: Partial<UserConfig>) => void;
  completeOnboarding: (config: Omit<UserConfig, "configured">) => void;
  resetOnboarding: () => void;
  toggleVerbosity: () => void;

  // RUTINAS OCULTAS (según modo de adherencia)
  hiddenItems: Record<string, true>; // claves "tipo:id"
  toggleHidden: (key: string) => void;
  isHidden: (key: string) => boolean;
  clearHidden: () => void;

  // IDENTIDAD (narrativa, auditorías de desajuste, microprueba)
  identity: IdentityData;
  saveNarrative: (archetype: string, narrative: string) => void;
  markReading: (date: string) => void;
  restartHorizon: () => void;
  upsertLoop: (loop: IdentityLoop) => void;
  removeLoop: (id: string) => void;
  logAudit: (audit: Omit<MismatchAudit, "id" | "date" | "time">) => void;
  addProof: (text: string) => void;
  removeProof: (id: string) => void;
}

const EMPTY_IDENTITY: IdentityData = {
  archetype: "",
  narrative: "",
  startDate: null,
  readings: {},
  loops: [],
  audits: [],
  proofs: [],
};

function pickData(s: ProtocolState): PersistedData {
  return {
    challenge: s.challenge as PersistedData["challenge"],
    challengeStartDate: s.challengeStartDate,
    spartanCompletedSessions: s.spartanCompletedSessions,
    log: s.log,
    journal: s.journal,
    activities: s.activities,
    mealStatus: s.mealStatus,
    config: s.config,
    hiddenItems: s.hiddenItems,
    identity: s.identity,
  };
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const useProtocolStore = create<ProtocolState>()(
  persist(
    (set, get) => ({
      // ── Reto 30 días ───────────────────────────────────
      challenge: {},
      challengeStartDate: null,

      toggleChallenge: (day, exercise) =>
        set((state) => {
          const dayProgress = state.challenge[day] ?? {};
          return {
            challenge: {
              ...state.challenge,
              [day]: {
                ...dayProgress,
                [exercise]: !dayProgress[exercise],
              },
            },
          };
        }),

      resetChallenge: () =>
        set({ challenge: {}, challengeStartDate: null }),

      startChallenge: () =>
        set((state) =>
          state.challengeStartDate
            ? state
            : { challengeStartDate: toISODate() },
        ),

      // ── Spartan ────────────────────────────────────────
      spartanCompletedSessions: [],

      registerSpartanSession: () =>
        set((state) => ({
          spartanCompletedSessions: [
            ...state.spartanCompletedSessions,
            toISODate(),
          ],
        })),

      // ── Logbook ────────────────────────────────────────
      log: [],

      logSet: (day, exerciseId, exerciseName, newSet) =>
        set((state) => {
          const date = toISODate();
          const existing = state.log.find((e) => e.date === date);

          if (!existing) {
            const entry: LogEntry = {
              date,
              day,
              exercises: [
                { id: exerciseId, name: exerciseName, sets: [newSet] },
              ],
            };
            return { log: [...state.log, entry] };
          }

          const exIndex = existing.exercises.findIndex((e) => e.id === exerciseId);
          const updatedExercises: LoggedExercise[] =
            exIndex === -1
              ? [
                  ...existing.exercises,
                  { id: exerciseId, name: exerciseName, sets: [newSet] },
                ]
              : existing.exercises.map((e, i) =>
                  i === exIndex ? { ...e, sets: [...e.sets, newSet] } : e,
                );

          const updatedEntry: LogEntry = {
            ...existing,
            day,
            exercises: updatedExercises,
          };

          return {
            log: state.log.map((e) => (e.date === date ? updatedEntry : e)),
          };
        }),

      removeLastSet: (day, exerciseId) =>
        set((state) => {
          const date = toISODate();
          const entry = state.log.find((e) => e.date === date);
          if (!entry) return state;

          const exercises = entry.exercises
            .map((e) =>
              e.id === exerciseId ? { ...e, sets: e.sets.slice(0, -1) } : e,
            )
            .filter((e) => e.sets.length > 0);

          if (exercises.length === 0) {
            return { log: state.log.filter((e) => e.date !== date) };
          }

          return {
            log: state.log.map((e) =>
              e.date === date ? { ...entry, day, exercises } : e,
            ),
          };
        }),

      getTodayLog: () => {
        const date = toISODate();
        return get().log.find((e) => e.date === date);
      },

      // ── Bienestar ──────────────────────────────────────
      journal: [],

      saveJournal: (entry) =>
        set((state) => {
          const date = toISODate();
          const existing = state.journal.find((e) => e.date === date);
          if (existing) {
            return {
              journal: state.journal.map((e) =>
                e.date === date ? { ...e, ...entry, date } : e,
              ),
            };
          }
          return {
            journal: [...state.journal, { date, ...entry }],
          };
        }),

      getTodayJournal: () => {
        const date = toISODate();
        return get().journal.find((e) => e.date === date);
      },

      // ── Actividades complementarias ────────────────────
      activities: {},

      setDayActivities: (date, list) =>
        set((state) => {
          const next = { ...state.activities };
          if (list.length === 0) {
            delete next[date];
          } else {
            next[date] = list;
          }
          return { activities: next };
        }),

      getDayActivities: (date) => {
        const v = get().activities[date];
        return Array.isArray(v) ? v : [];
      },

      getDayPrimaryActivity: (date) => {
        const raw = get().activities[date];
        const list = Array.isArray(raw) ? raw : [];
        if (list.length === 0) return null;
        // Ranking de demanda metabólica/glucolítica (mayor → menor).
        // Cuando hay varios deportes en un día, el "combustible" de la
        // dieta se calcula con el de mayor exigencia.
        const DEMAND: Record<Exclude<Activity, "none">, number> = {
          futbol: 9,
          basket: 8,
          padel: 7,
          tenis: 7,
          ciclismo: 7,
          escalar: 6,
          natacion: 6,
          correr: 5,
          otros: 4,
        };
        let best = list[0];
        for (const a of list) {
          if ((DEMAND[a.value] ?? 0) > (DEMAND[best.value] ?? 0)) best = a;
        }
        return best;
      },

      // ── Estado de comidas ──────────────────────────────
      mealStatus: {},

      setMealStatus: (date, slot, status) =>
        set((state) => {
          const key = `${date}:${slot}`;
          const next = { ...state.mealStatus };
          // Tocar el mismo estado lo desmarca (toggle).
          if (next[key] === status) {
            delete next[key];
          } else {
            next[key] = status;
          }
          return { mealStatus: next };
        }),

      getMealStatus: (date, slot) =>
        get().mealStatus[`${date}:${slot}`] ?? null,

      // ── Racha de adherencia ────────────────────────────
      // Un día "cuenta" si hay registro de pesas, progreso del reto o al
      // menos una comida marcada como hecha ese día.
      hasActivityOn: (date) => {
        const s = get();
        const hasLog = s.log.some(
          (e) => e.date === date && e.exercises.length > 0,
        );
        const hasChallenge = Object.values(s.challenge).some((day) =>
          Object.values(day ?? {}).some(Boolean),
        );
        const hasMeal = Object.entries(s.mealStatus).some(
          ([k, v]) => k.startsWith(`${date}:`) && v === "done",
        );
        // challenge no guarda fecha por día, así que solo cuenta si hay
        // progreso global y, además, registro o comida del propio día.
        return hasLog || hasMeal || (hasChallenge && (hasLog || hasMeal));
      },

      getStreak: () => {
        const s = get();
        // Recorre hacia atrás desde hoy contando días consecutivos con actividad.
        let streak = 0;
        const today = new Date();
        for (let i = 0; i < 400; i++) {
          const d = new Date(today);
          d.setDate(today.getDate() - i);
          const iso = toISODate(d);
          const hasLog = s.log.some(
            (e) => e.date === iso && e.exercises.length > 0,
          );
          const hasMeal = Object.entries(s.mealStatus).some(
            ([k, v]) => k.startsWith(`${iso}:`) && v === "done",
          );
          if (hasLog || hasMeal) {
            streak++;
          } else if (i === 0) {
            // Hoy aún sin actividad: no rompe la racha previa, sigue contando ayer.
            continue;
          } else {
            break;
          }
        }
        return streak;
      },

      // ── Exportar / importar ────────────────────────────
      exportData: () => {
        const s = get();
        const payload = {
          app: "protocolo",
          version: STORE_VERSION,
          exportedAt: new Date().toISOString(),
          data: {
            challenge: s.challenge,
            challengeStartDate: s.challengeStartDate,
            spartanCompletedSessions: s.spartanCompletedSessions,
            log: s.log,
            journal: s.journal,
            activities: s.activities,
            mealStatus: s.mealStatus,
            config: s.config,
            hiddenItems: s.hiddenItems,
            identity: s.identity,
            shopping: readShopping(),
          },
        };
        return JSON.stringify(payload, null, 2);
      },

      importData: (json) => {
        try {
          const parsed: unknown = JSON.parse(json);
          if (!looksLikeBackup(parsed)) return false;
          const d = (parsed as { data?: unknown }).data ?? parsed;
          set((state) => {
            const clean = sanitizeData(d, pickData(state));
            return {
              ...clean,
              challenge: clean.challenge as ChallengeProgress,
            };
          });
          writeShopping((d as { shopping?: unknown }).shopping);
          return true;
        } catch {
          return false;
        }
      },

      // ── Configuración / bienvenida ─────────────────────
      config: {
        configured: false,
        language: "eng",
        somatotype: "mesomorfo",
        adherence: "disciplina",
        verbosity: "verbose",
      },

      setConfig: (patch) =>
        set((state) => ({ config: { ...state.config, ...patch } })),

      completeOnboarding: (cfg) =>
        set(() => ({ config: { ...cfg, configured: true } })),

      resetOnboarding: () =>
        set((state) => ({ config: { ...state.config, configured: false } })),

      toggleVerbosity: () =>
        set((state) => ({
          config: {
            ...state.config,
            verbosity:
              state.config.verbosity === "verbose" ? "synthetic" : "verbose",
          },
        })),

      // ── Rutinas ocultas (adherencia) ───────────────────
      hiddenItems: {},

      toggleHidden: (key) =>
        set((state) => {
          const next = { ...state.hiddenItems };
          if (next[key]) {
            delete next[key];
          } else {
            next[key] = true;
          }
          return { hiddenItems: next };
        }),

      isHidden: (key) => !!get().hiddenItems[key],

      clearHidden: () => set(() => ({ hiddenItems: {} })),

      // ── Identidad ──────────────────────────────────────
      identity: EMPTY_IDENTITY,

      saveNarrative: (archetype, narrative) =>
        set((state) => ({
          identity: {
            ...state.identity,
            archetype,
            narrative,
            // El horizonte de 49 días arranca con la primera narrativa guardada.
            startDate:
              state.identity.startDate ??
              (narrative.trim() ? toISODate() : null),
          },
        })),

      markReading: (date) =>
        set((state) => {
          const readings = { ...state.identity.readings };
          if (readings[date]) {
            delete readings[date];
          } else {
            readings[date] = true;
          }
          return { identity: { ...state.identity, readings } };
        }),

      restartHorizon: () =>
        set((state) => ({
          identity: { ...state.identity, startDate: toISODate(), readings: {} },
        })),

      upsertLoop: (loop) =>
        set((state) => {
          const exists = state.identity.loops.some((l) => l.id === loop.id);
          const loops = exists
            ? state.identity.loops.map((l) => (l.id === loop.id ? loop : l))
            : [...state.identity.loops, { ...loop, id: loop.id || newId() }];
          return { identity: { ...state.identity, loops } };
        }),

      removeLoop: (id) =>
        set((state) => ({
          identity: {
            ...state.identity,
            loops: state.identity.loops.filter((l) => l.id !== id),
          },
        })),

      logAudit: (audit) =>
        set((state) => ({
          identity: {
            ...state.identity,
            audits: [
              ...state.identity.audits,
              { ...audit, id: newId(), date: toISODate(), time: nowHHMM() },
            ],
          },
        })),

      addProof: (text) =>
        set((state) =>
          text.trim()
            ? {
                identity: {
                  ...state.identity,
                  proofs: [
                    ...state.identity.proofs,
                    {
                      id: newId(),
                      date: toISODate(),
                      time: nowHHMM(),
                      text: text.trim(),
                    },
                  ],
                },
              }
            : state,
        ),

      removeProof: (id) =>
        set((state) => ({
          identity: {
            ...state.identity,
            proofs: state.identity.proofs.filter((p) => p.id !== id),
          },
        })),
    }),
    {
      name: "protocolo-store-v2",
      // Súbela en lib/persistence.ts cuando cambie la forma de los datos.
      version: STORE_VERSION,
      // Datos de una versión anterior: se limpian campo a campo y lo que
      // falte toma el valor por defecto, en vez de romper la app.
      migrate: (persisted) => persisted as ProtocolState,
      merge: (persisted, current) => {
        const clean = sanitizeData(persisted, pickData(current));
        return {
          ...current,
          ...clean,
          challenge: clean.challenge as ChallengeProgress,
        };
      },
      // Solo se guardan los datos, nunca las funciones.
      partialize: (s) => pickData(s),
      storage: createJSONStorage(() => {
        if (typeof window === "undefined") {
          // SSR fallback no-op
          return {
            getItem: () => null,
            setItem: () => {},
            removeItem: () => {},
          };
        }
        return window.localStorage;
      }),
    },
  ),
);
