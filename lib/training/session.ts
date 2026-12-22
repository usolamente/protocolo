/**
 * Utilidades del modo sesión de Entreno (Pesas).
 */
import type { LogEntry, LoggedSet } from "@/lib/types";

export interface SetTarget {
  /** Repeticiones previstas para rellenar la serie (vacío si no hay número claro). */
  reps: string;
  /** Texto del objetivo tal y como está en el plan ("6–8", "60+ seg"). */
  label: string;
}

/**
 * Convierte el texto de series del plan en una lista de series previstas.
 *   "5 × 5"         → 5 series de 5
 *   "3 × 6–8"       → 3 series, rellena 6 (objetivo "6–8")
 *   "4 × 5 · 1 × 8" → 4 de 5 y 1 de 8
 *   "3 series"      → 3 series sin número de repeticiones
 */
export function parseSets(spec: string): SetTarget[] {
  const out: SetTarget[] = [];
  const re = /(\d+)\s*[×x]\s*([^·]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(spec))) {
    const n = Math.min(10, parseInt(m[1], 10));
    const label = m[2].trim();
    const first = label.match(/^\d+/);
    const isTime = /seg|s\b|min/i.test(label);
    for (let i = 0; i < n; i++) out.push({ reps: first && !isTime ? first[0] : "", label });
  }
  if (out.length === 0) {
    const n = spec.match(/(\d+)\s*(series|sets|sèries)/i);
    const count = n ? Math.min(10, parseInt(n[1], 10)) : 3;
    for (let i = 0; i < count; i++) out.push({ reps: "", label: "" });
  }
  return out;
}

/** Series de la última sesión anterior a hoy en la que se hizo ese ejercicio. */
export function lastPerformance(
  log: LogEntry[],
  exerciseId: string,
  today: string,
): LoggedSet[] | null {
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.date >= today) continue;
    const ex = e.exercises.find((x) => x.id === exerciseId);
    if (ex && ex.sets.length) return ex.sets;
  }
  return null;
}

/** Descanso sugerido: fuerza (≤6 reps) 2 min; hipertrofia 90 s. */
export function restSeconds(target: SetTarget | undefined): number {
  const r = parseInt(target?.reps ?? "", 10);
  return !isNaN(r) && r <= 6 ? 120 : 90;
}

export type SessionView = "list" | "focus";
const VIEW_KEY = "protocolo-entreno-vista";

export function readSessionView(): SessionView {
  try {
    return localStorage.getItem(VIEW_KEY) === "focus" ? "focus" : "list";
  } catch {
    return "list";
  }
}

export function writeSessionView(v: SessionView) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* sin almacenamiento: se usa la vista por defecto */
  }
}

/** Pitido corto con WebAudio (se crea al primer toque del usuario). */
let audio: AudioContext | null = null;
export function unlockAudio() {
  try {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audio ??= new AC();
    void audio.resume();
  } catch {
    /* sin sonido */
  }
}
export function beep(freq = 880, ms = 120, times = 1) {
  if (!audio) return;
  for (let i = 0; i < times; i++) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    const at = audio.currentTime + i * (ms / 1000 + 0.08);
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.3, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
    o.connect(g).connect(audio.destination);
    o.start(at);
    o.stop(at + ms / 1000 + 0.02);
  }
}
