/**
 * Protección de los datos guardados.
 *
 *  - STORE_VERSION: versión del formato guardado en localStorage. Súbela cada
 *    vez que cambie la forma de los datos y añade el paso en `migrateStore`.
 *  - sanitizeData: valida campo a campo cualquier dato que entre en la app
 *    (copia importada o datos antiguos). Lo que no tiene la forma esperada se
 *    descarta y se conserva el valor actual, así un archivo raro nunca rompe
 *    la app ni borra lo que ya había.
 */
import type {
  IdentityData,
  JournalEntry,
  LogEntry,
  SelectedActivity,
  UserConfig,
} from "./types";

export const STORE_VERSION = 2;
export const SHOPPING_KEY = "protocolo-shopping";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isISODate = (v: unknown): v is string =>
  isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Objeto cuyos valores cumplen `ok`; los que no, se descartan. */
function recordOf<T>(v: unknown, ok: (x: unknown) => x is T): Record<string, T> | null {
  if (!isObj(v)) return null;
  const out: Record<string, T> = {};
  for (const [k, x] of Object.entries(v)) if (ok(x)) out[k] = x;
  return out;
}
function arrayOf<T>(v: unknown, ok: (x: unknown) => x is T): T[] | null {
  return Array.isArray(v) ? v.filter(ok) : null;
}

const isTrue = (x: unknown): x is true => x === true;
const isBoolRecord = (x: unknown): x is Record<string, boolean> =>
  isObj(x) && Object.values(x).every((b) => typeof b === "boolean");
const isMealStatus = (x: unknown): x is "done" | "skipped" =>
  x === "done" || x === "skipped";

const isLogEntry = (x: unknown): x is LogEntry =>
  isObj(x) &&
  isISODate(x.date) &&
  isStr(x.day) &&
  Array.isArray(x.exercises) &&
  x.exercises.every(
    (e) =>
      isObj(e) &&
      isStr(e.id) &&
      isStr(e.name) &&
      Array.isArray(e.sets) &&
      e.sets.every((s) => isObj(s) && isNum(s.reps) && isNum(s.weight)),
  );

const isJournal = (x: unknown): x is JournalEntry =>
  isObj(x) && isISODate(x.date) && isStr(x.stoic) && isStr(x.serenity);

const isActivityList = (x: unknown): x is SelectedActivity[] =>
  Array.isArray(x) &&
  x.every(
    (a) =>
      isObj(a) &&
      isStr(a.value) &&
      (a.shift === null || a.shift === "morning" || a.shift === "afternoon"),
  );

function sanitizeConfig(v: unknown, current: UserConfig): UserConfig | null {
  if (!isObj(v)) return null;
  const pick = <K extends keyof UserConfig>(k: K, allowed: readonly unknown[]) =>
    (allowed.includes(v[k]) ? v[k] : current[k]) as UserConfig[K];
  return {
    configured: typeof v.configured === "boolean" ? v.configured : current.configured,
    language: pick("language", ["cat", "cast", "eng"]),
    somatotype: pick("somatotype", ["ectomorfo", "mesomorfo", "endomorfo"]),
    adherence: pick("adherence", ["disciplina", "equilibrio", "flujo"]),
    verbosity: pick("verbosity", ["verbose", "synthetic"]),
  };
}

function sanitizeIdentity(v: unknown, current: IdentityData): IdentityData | null {
  if (!isObj(v)) return null;
  const withId = (x: unknown): x is { id: string } => isObj(x) && isStr(x.id);
  return {
    archetype: isStr(v.archetype) ? v.archetype : current.archetype,
    narrative: isStr(v.narrative) ? v.narrative : current.narrative,
    startDate:
      v.startDate === null || isISODate(v.startDate) ? (v.startDate as string | null) : current.startDate,
    readings: recordOf(v.readings, isTrue) ?? current.readings,
    loops: (arrayOf(v.loops, withId) as IdentityData["loops"] | null) ?? current.loops,
    audits: (arrayOf(v.audits, withId) as IdentityData["audits"] | null) ?? current.audits,
    proofs: (arrayOf(v.proofs, withId) as IdentityData["proofs"] | null) ?? current.proofs,
  };
}

/** Los campos de datos del store que se guardan, exportan e importan. */
export interface PersistedData {
  challenge: Record<string, Record<string, boolean>>;
  challengeStartDate: string | null;
  spartanCompletedSessions: string[];
  log: LogEntry[];
  journal: JournalEntry[];
  activities: Record<string, SelectedActivity[]>;
  mealStatus: Record<string, "done" | "skipped">;
  config: UserConfig;
  hiddenItems: Record<string, true>;
  identity: IdentityData;
}

/**
 * Devuelve una copia limpia de `raw`, campo a campo. Cada campo que falte o
 * venga mal formado se queda con el valor de `current`.
 */
export function sanitizeData(raw: unknown, current: PersistedData): PersistedData {
  const d = isObj(raw) ? raw : {};
  return {
    challenge: recordOf(d.challenge, isBoolRecord) ?? current.challenge,
    challengeStartDate:
      d.challengeStartDate === null || isISODate(d.challengeStartDate)
        ? (d.challengeStartDate as string | null)
        : current.challengeStartDate,
    spartanCompletedSessions:
      arrayOf(d.spartanCompletedSessions, isISODate) ?? current.spartanCompletedSessions,
    log: arrayOf(d.log, isLogEntry) ?? current.log,
    journal: arrayOf(d.journal, isJournal) ?? current.journal,
    activities: recordOf(d.activities, isActivityList) ?? current.activities,
    mealStatus: recordOf(d.mealStatus, isMealStatus) ?? current.mealStatus,
    config: sanitizeConfig(d.config, current.config) ?? current.config,
    hiddenItems: recordOf(d.hiddenItems, isTrue) ?? current.hiddenItems,
    identity: sanitizeIdentity(d.identity, current.identity) ?? current.identity,
  };
}

/** ¿Parece una copia de Protocolo? Evita importar un JSON cualquiera. */
export function looksLikeBackup(raw: unknown): raw is Obj {
  if (!isObj(raw)) return false;
  const d = isObj(raw.data) ? raw.data : raw;
  const known = [
    "challenge", "log", "journal", "activities", "mealStatus", "config", "identity",
  ];
  return known.some((k) => k in d);
}

/** Lista de la compra (vive fuera del store, en su propia clave). */
export function readShopping(): Record<string, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(SHOPPING_KEY) || "{}");
    return isBoolRecord(raw) ? raw : {};
  } catch {
    return {};
  }
}
export function writeShopping(v: unknown) {
  if (!isBoolRecord(v)) return;
  try {
    localStorage.setItem(SHOPPING_KEY, JSON.stringify(v));
  } catch {
    /* noop */
  }
}
