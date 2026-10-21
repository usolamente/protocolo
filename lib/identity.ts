import type {
  ChallengeProgress,
  IdentityData,
  JournalEntry,
  LogEntry,
} from "./types";
import { toISODate } from "./utils";

// ─────────────────────────────────────────────────────────
// Arquitectura de identidad · utilidades puras
// Todo lo derivado se calcula aquí, FUERA de los selectores de Zustand,
// para que los selectores devuelvan siempre referencias estables.
// ─────────────────────────────────────────────────────────

export const HORIZON_DAYS = 49;

/** Diferencia en días naturales entre dos fechas ISO (b - a). */
export function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  const ta = Date.UTC(ya, ma - 1, da);
  const tb = Date.UTC(yb, mb - 1, db);
  return Math.round((tb - ta) / 86_400_000);
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + n);
  return toISODate(date);
}

export interface HorizonState {
  /** Día actual del horizonte (1…49), o >49 si ya terminó. null si no ha empezado. */
  day: number | null;
  week: number | null; // 1…7
  completed: boolean;
  /** Lecturas marcadas dentro del horizonte. */
  readCount: number;
  /** Días seguidos con lectura, contando hacia atrás desde hoy (hoy sin leer no rompe). */
  readStreak: number;
  /** Estado de cada uno de los 49 días: leído, perdido, hoy o futuro. */
  cells: ("read" | "missed" | "today" | "future")[];
}

export function getHorizon(identity: IdentityData, today = toISODate()): HorizonState {
  const { startDate, readings } = identity;
  if (!startDate) {
    return {
      day: null,
      week: null,
      completed: false,
      readCount: 0,
      readStreak: 0,
      cells: Array(HORIZON_DAYS).fill("future"),
    };
  }

  const day = daysBetween(startDate, today) + 1;
  const cells: HorizonState["cells"] = [];
  let readCount = 0;
  for (let i = 0; i < HORIZON_DAYS; i++) {
    const iso = addDays(startDate, i);
    const isRead = !!readings[iso];
    if (isRead) readCount++;
    if (i + 1 === day) cells.push(isRead ? "read" : "today");
    else if (i + 1 < day) cells.push(isRead ? "read" : "missed");
    else cells.push("future");
  }

  let readStreak = 0;
  for (let i = 0; i < 400; i++) {
    const iso = addDays(today, -i);
    if (readings[iso]) readStreak++;
    else if (i === 0) continue;
    else break;
  }

  return {
    day,
    week: Math.min(7, Math.ceil(day / 7)),
    completed: day > HORIZON_DAYS,
    readCount,
    readStreak,
    cells,
  };
}

/**
 * Fase psicológica del horizonte según el paso a paso:
 * semanas 1-6 → fricción activa; semana 7 → el nuevo valor por defecto.
 */
export function horizonPhase(day: number | null): "notStarted" | "friction" | "baseline" | "done" {
  if (day === null) return "notStarted";
  if (day > HORIZON_DAYS) return "done";
  if (day <= 42) return "friction";
  return "baseline";
}

// ─────────────────────────────────────────────────────────
// Microprueba automáticas
// La app ya registra comportamiento: aquí se convierte en "votos".
// ─────────────────────────────────────────────────────────

export type AutoProofKind =
  | "reading"
  | "sets"
  | "meal"
  | "spartan"
  | "challenge"
  | "journal"
  | "audit";

export interface AutoProof {
  date: string;
  kind: AutoProofKind;
  /** Parámetros para componer el texto traducido. */
  detail?: string;
  count?: number;
}

export interface ProofSources {
  identity: IdentityData;
  log: LogEntry[];
  mealStatus: Record<string, "done" | "skipped">;
  spartanCompletedSessions: string[];
  challenge: ChallengeProgress;
  challengeStartDate: string | null;
  journal: JournalEntry[];
}

/** Devuelve las micropruebass automáticas de una fecha concreta. */
export function autoProofsFor(date: string, src: ProofSources): AutoProof[] {
  const out: AutoProof[] = [];

  if (src.identity.readings[date]) out.push({ date, kind: "reading" });

  for (const a of src.identity.audits) {
    if (a.date === date && a.acted) {
      out.push({ date, kind: "audit", detail: a.mca });
    }
  }

  const entry = src.log.find((e) => e.date === date);
  if (entry) {
    for (const ex of entry.exercises) {
      if (ex.sets.length > 0) {
        out.push({ date, kind: "sets", detail: ex.name, count: ex.sets.length });
      }
    }
  }

  for (const [k, v] of Object.entries(src.mealStatus)) {
    if (v === "done" && k.startsWith(`${date}:`)) {
      out.push({ date, kind: "meal", detail: k.slice(date.length + 1) });
    }
  }

  const spartan = src.spartanCompletedSessions.filter((d) => d === date).length;
  if (spartan > 0) out.push({ date, kind: "spartan", count: spartan });

  if (src.challengeStartDate) {
    const dayN = daysBetween(src.challengeStartDate, date) + 1;
    const progress = src.challenge[dayN];
    const done = progress ? Object.values(progress).filter(Boolean).length : 0;
    if (done > 0) out.push({ date, kind: "challenge", count: dayN });
  }

  const j = src.journal.find((e) => e.date === date);
  if (j && (j.stoic.trim() || j.serenity.trim())) {
    out.push({ date, kind: "journal" });
  }

  return out;
}

/** Recuento total de votos (automáticos + manuales) dentro del horizonte. */
export function countVotes(src: ProofSources, today = toISODate()): number {
  const start = src.identity.startDate;
  if (!start) return src.identity.proofs.length;
  const span = Math.min(HORIZON_DAYS, daysBetween(start, today) + 1);
  let total = 0;
  for (let i = 0; i < span; i++) {
    const iso = addDays(start, i);
    total += autoProofsFor(iso, src).length;
    total += src.identity.proofs.filter((p) => p.date === iso).length;
  }
  return total;
}

/** Sustituye {clave} en una cadena traducida. */
export function fmt(str: string, vars: Record<string, string | number>): string {
  return str.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}
