/**
 * Historial del reto con cámara. Va en su propia clave de localStorage para no
 * tocar el esquema del store mientras es un prototipo.
 */
export type CameraMode = "amrap" | "emom";

export interface CameraSession {
  date: string; // ISO
  mode: CameraMode;
  minutes: number;
  rounds: number;
  /** AMRAP: repeticiones de la ronda a medias. EMOM: rondas sin acabar a tiempo. */
  extra: number;
}

const KEY = "protocolo-camara";
const MAX = 30;

function isSession(x: unknown): x is CameraSession {
  if (!x || typeof x !== "object") return false;
  const s = x as Record<string, unknown>;
  return (
    typeof s.date === "string" &&
    (s.mode === "amrap" || s.mode === "emom") &&
    typeof s.minutes === "number" &&
    typeof s.rounds === "number" &&
    typeof s.extra === "number"
  );
}

export function readSessions(): CameraSession[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter(isSession) : [];
  } catch {
    return [];
  }
}

export function saveSession(s: CameraSession): CameraSession[] {
  const list = [s, ...readSessions()].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* almacenamiento lleno o bloqueado: no pasa nada */
  }
  return list;
}

/** Puntuación comparable: rondas completas y, de desempate, lo extra (AMRAP). */
export function score(s: CameraSession): number {
  return s.mode === "amrap" ? s.rounds * 100 + s.extra : s.rounds;
}
