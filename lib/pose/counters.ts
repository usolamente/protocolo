/**
 * Contadores de repeticiones a partir de los 33 puntos de MediaPipe Pose.
 *
 * Coordenadas normalizadas: x e y van de 0 a 1, y la y crece hacia abajo.
 * Cada contador es una pequeña máquina de dos estados ("arriba"/"abajo"):
 * cuenta una repetición al volver arriba después de haber bajado del todo.
 * Las distancias se miden en "torsos" (hombro–cadera) para que no dependan
 * de lo lejos que esté el móvil.
 */

export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export type CindyExercise = "pullups" | "pushups" | "squats";

// Índices de MediaPipe Pose
const NOSE = 0;
const L_SH = 11, R_SH = 12, L_EL = 13, R_EL = 14, L_WR = 15, R_WR = 16;
const L_HIP = 23, R_HIP = 24, L_KN = 25, R_KN = 26, L_AN = 27, R_AN = 28;

const vis = (p?: Landmark) => (p ? p.visibility ?? 1 : 0);
const ok = (...ps: (Landmark | undefined)[]) => ps.every((p) => vis(p) > 0.4);

const mid = (a: Landmark, b: Landmark): Landmark => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  visibility: Math.min(vis(a), vis(b)),
});
const dist = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y);

/** Lado (izquierdo o derecho) que mejor ve la cámara para una cadena de puntos. */
function bestSide(lm: Landmark[], left: number[], right: number[]): number[] | null {
  const sl = left.reduce((s, i) => s + vis(lm[i]), 0);
  const sr = right.reduce((s, i) => s + vis(lm[i]), 0);
  const side = sl >= sr ? left : right;
  return ok(...side.map((i) => lm[i])) ? side : null;
}

function torso(lm: Landmark[]): number | null {
  const sh = mid(lm[L_SH], lm[R_SH]);
  const hip = mid(lm[L_HIP], lm[R_HIP]);
  if (!ok(sh, hip)) return null;
  const d = dist(sh, hip);
  return d > 0.02 ? d : null;
}

/**
 * Señal de cada ejercicio: una altura (en coordenadas de imagen) que es máxima
 * en la posición de reposo y se hace pequeña en el punto exigente.
 *  - Sentadilla: altura de la cadera sobre los tobillos (o rodillas).
 *  - Flexión: altura de los hombros sobre las manos.
 *  - Dominada: distancia de la nariz por debajo de las manos.
 * Funciona igual con el móvil de frente o de lado, porque no depende de
 * ángulos que la cámara ve deformados según desde dónde mire.
 */
function squatSignal(lm: Landmark[]): number | null {
  const hip = mid(lm[L_HIP], lm[R_HIP]);
  const an = mid(lm[L_AN], lm[R_AN]);
  if (ok(hip, an)) return an.y - hip.y;
  const side = bestSide(lm, [L_HIP, L_AN], [R_HIP, R_AN]);
  if (side) return lm[side[1]].y - lm[side[0]].y;
  return null;
}

function pushupSignal(lm: Landmark[]): number | null {
  const side = bestSide(lm, [L_SH, L_WR], [R_SH, R_WR]);
  if (!side) return null;
  const sh = ok(lm[L_SH], lm[R_SH]) ? mid(lm[L_SH], lm[R_SH]) : lm[side[0]];
  const wr = ok(lm[L_WR], lm[R_WR]) ? mid(lm[L_WR], lm[R_WR]) : lm[side[1]];
  const d = wr.y - sh.y;
  // Manos por encima de los hombros: no está en posición de flexión.
  return d > 0 ? d : null;
}

function pullupSignal(lm: Landmark[]): number | null {
  const nose = lm[NOSE];
  const side = bestSide(lm, [L_WR], [R_WR]);
  if (!side || !ok(nose)) return null;
  const wr = ok(lm[L_WR], lm[R_WR]) ? mid(lm[L_WR], lm[R_WR]) : lm[side[0]];
  const d = nose.y - wr.y;
  // Barbilla por encima de las manos cuenta como "arriba del todo".
  return Math.max(d, 0);
}

const SIGNALS: Record<CindyExercise, (lm: Landmark[]) => number | null> = {
  squats: squatSignal,
  pushups: pushupSignal,
  pullups: pullupSignal,
};

/**
 * Umbrales como fracción de la altura de reposo (la máxima de los últimos
 * segundos): por debajo de `down` cuenta como "abajo"; por encima de `up`,
 * como vuelta al reposo. `minRange` es el recorrido mínimo en torsos, para
 * que el temblor de la detección no cuente repeticiones.
 */
const THRESHOLDS: Record<CindyExercise, { down: number; up: number; minRange: number }> = {
  squats: { down: 0.72, up: 0.9, minRange: 0.3 },
  pushups: { down: 0.6, up: 0.85, minRange: 0.25 },
  pullups: { down: 0.4, up: 0.75, minRange: 0.3 },
};

/** Segundos de memoria para la altura de reposo. */
const WINDOW_MS = 6000;

/** Contador de un ejercicio. Llama a `update` en cada fotograma. */
export class RepCounter {
  private phase: "rest" | "effort" = "rest";
  private smooth: number | null = null;
  private history: { t: number; v: number }[] = [];
  private torsoLen = 0;
  /** Recorrido actual de 0 (reposo) a 1 (abajo del todo), para pintar una barra. */
  progress = 0;
  /** Último valor suavizado, para depurar. */
  value: number | null = null;

  constructor(public exercise: CindyExercise) {}

  reset(exercise?: CindyExercise) {
    if (exercise) this.exercise = exercise;
    this.phase = "rest";
    this.smooth = null;
    this.history = [];
    this.progress = 0;
    this.value = null;
  }

  /** Devuelve true cuando se completa una repetición en este fotograma. */
  update(lm: Landmark[] | undefined, timeMs: number): boolean {
    if (!lm || lm.length < 29) return false;
    const raw = SIGNALS[this.exercise](lm);
    if (raw === null) return false;
    const tl = torso(lm);
    if (tl) this.torsoLen = this.torsoLen ? this.torsoLen * 0.9 + tl * 0.1 : tl;

    this.smooth = this.smooth === null ? raw : this.smooth * 0.5 + raw * 0.5;
    const v = this.smooth;
    this.value = v;
    this.history.push({ t: timeMs, v });
    while (this.history.length && timeMs - this.history[0].t > WINDOW_MS) this.history.shift();
    const top = Math.max(...this.history.map((h) => h.v));
    if (top <= 0) return false;

    const th = THRESHOLDS[this.exercise];
    const ratio = v / top;
    this.progress = Math.max(0, Math.min(1, (1 - ratio) / (1 - th.down)));
    // Recorrido real suficiente (en torsos) para considerar el movimiento.
    const range = this.torsoLen ? (top - v) / this.torsoLen : 0;

    if (this.phase === "rest" && ratio < th.down && range >= th.minRange) {
      this.phase = "effort";
      // En la dominada, la repetición cuenta al llegar arriba.
      if (this.exercise === "pullups") return true;
    } else if (this.phase === "effort" && ratio > th.up) {
      this.phase = "rest";
      if (this.exercise !== "pullups") return true;
    }
    return false;
  }
}

/** El reto Cindy: 5 dominadas, 10 flexiones y 15 sentadillas por ronda. */
export const CINDY: { exercise: CindyExercise; reps: number }[] = [
  { exercise: "pullups", reps: 5 },
  { exercise: "pushups", reps: 10 },
  { exercise: "squats", reps: 15 },
];

/** Pares de puntos que forman el esqueleto que se dibuja sobre la cámara. */
export const SKELETON: [number, number][] = [
  [L_SH, R_SH], [L_SH, L_EL], [L_EL, L_WR], [R_SH, R_EL], [R_EL, R_WR],
  [L_SH, L_HIP], [R_SH, R_HIP], [L_HIP, R_HIP],
  [L_HIP, L_KN], [L_KN, L_AN], [R_HIP, R_KN], [R_KN, R_AN],
];
