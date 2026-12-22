"use client";

/**
 * Prototipo: reto "Cindy" (5 dominadas, 10 flexiones, 15 sentadillas por
 * ronda) contado con la cámara frontal. Modos AMRAP y EMOM, 10/15/20 min.
 *
 * Todo ocurre en el teléfono: MediaPipe analiza cada fotograma en local y no
 * se graba ni se envía vídeo. Si la detección falla, se puede contar a mano.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/useT";
import { fmt } from "@/lib/i18n/dictionary";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/Card";
import { cn } from "@/lib/utils";
import { CINDY, RepCounter, SKELETON, type Landmark } from "@/lib/pose/counters";
import { loadPoseDetector, type PoseDetector } from "@/lib/pose/loader";
import {
  readSessions,
  saveSession,
  score,
  type CameraMode,
  type CameraSession,
} from "@/lib/pose/history";

type Phase = "setup" | "loading" | "framing" | "countdown" | "running" | "done" | "error";

const COUNTDOWN_S = 5;
/** Tiempo seguido que la persona debe verse entera antes de empezar. */
const FRAMED_MS = 1500;

/** Partes del cuerpo que deben verse para empezar, con sus puntos de MediaPipe. */
const PARTS = [
  { key: "head", idx: [0] },
  { key: "hands", idx: [15, 16] },
  { key: "hips", idx: [23, 24] },
  { key: "feet", idx: [27, 28] },
] as const;
type PartKey = (typeof PARTS)[number]["key"];

function visibleParts(lm: Landmark[] | undefined): Record<PartKey, boolean> {
  const seen = (i: number) => {
    const p = lm?.[i];
    return !!p && (p.visibility ?? 0) > 0.5 && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99;
  };
  return {
    head: seen(0),
    hands: seen(15) && seen(16),
    hips: seen(23) && seen(24),
    feet: seen(27) && seen(28),
  };
}
const DURATIONS = [10, 15, 20];

interface Workout {
  startAt: number;
  pausedAt: number | null;
  pausedTotal: number;
  exIdx: number;
  count: number;
  rounds: number;
  /** EMOM: minuto en curso, ronda ya hecha en este minuto y rondas fallidas. */
  minute: number;
  waiting: boolean;
  missed: number;
}

const newWorkout = (now: number): Workout => ({
  startAt: now,
  pausedAt: null,
  pausedTotal: 0,
  exIdx: 0,
  count: 0,
  rounds: 0,
  minute: 0,
  waiting: false,
  missed: 0,
});

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function CindyCamera() {
  const t = useT();
  const [phase, setPhase] = useState<Phase>("setup");
  const [mode, setMode] = useState<CameraMode>("amrap");
  const [minutes, setMinutes] = useState(15);
  const [sound, setSound] = useState(true);
  const [manual, setManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<CameraSession[]>([]);
  const [last, setLast] = useState<CameraSession | null>(null);
  const [, setFrame] = useState(0);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<PoseDetector | null>(null);
  const counterRef = useRef(new RepCounter(CINDY[0].exercise));
  const workoutRef = useRef<Workout | null>(null);
  const countdownEndRef = useRef(0);
  const rafRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const seenRef = useRef(true);
  const audioRef = useRef<AudioContext | null>(null);
  const soundRef = useRef(sound);
  const wakeRef = useRef<{ release(): Promise<void> } | null>(null);
  const phaseRef = useRef<Phase>("setup");
  const settingsRef = useRef({ mode, minutes });
  const lastPaintRef = useRef(0);
  const partsRef = useRef<Record<PartKey, boolean>>({ head: false, hands: false, hips: false, feet: false });
  const framedSinceRef = useRef<number | null>(null);

  const tRef = useRef(t);
  tRef.current = t;
  soundRef.current = sound;
  phaseRef.current = phase;
  settingsRef.current = { mode, minutes };

  useEffect(() => setSessions(readSessions()), []);

  // ---------- sonido ----------
  const beep = useCallback((freq = 880, ms = 90, times = 1) => {
    const ctx = audioRef.current;
    if (!ctx || !soundRef.current) return;
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const at = ctx.currentTime + i * (ms / 1000 + 0.08);
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.3, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + ms / 1000 + 0.02);
    }
  }, []);

  // ---------- limpieza ----------
  const stopAll = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
  }, []);

  useEffect(() => stopAll, [stopAll]);

  // ---------- lógica del entreno ----------
  const showFlash = useCallback((msg: string) => {
    setFlash(msg);
    window.setTimeout(() => setFlash(null), 1800);
  }, []);

  const nextExercise = useCallback(() => {
    const w = workoutRef.current;
    if (!w) return;
    w.count = 0;
    w.exIdx = (w.exIdx + 1) % CINDY.length;
    if (w.exIdx === 0) {
      w.rounds += 1;
      if (settingsRef.current.mode === "emom") {
        w.waiting = true;
        beep(660, 140, 2);
      } else {
        beep(1046, 160, 2);
      }
    } else {
      beep(660, 140);
    }
    counterRef.current.reset(CINDY[w.exIdx].exercise);
    setFrame((f) => f + 1);
  }, [beep]);

  const addRep = useCallback(
    (delta: 1 | -1) => {
      const w = workoutRef.current;
      if (!w || w.waiting) return;
      if (delta === -1) {
        w.count = Math.max(0, w.count - 1);
      } else {
        w.count += 1;
        beep();
        if (w.count >= CINDY[w.exIdx].reps) nextExercise();
      }
      setFrame((f) => f + 1);
    },
    [beep, nextExercise],
  );

  const finish = useCallback(() => {
    const w = workoutRef.current;
    if (!w) return;
    const { mode: m, minutes: min } = settingsRef.current;
    const partial =
      CINDY.slice(0, w.exIdx).reduce((s, e) => s + e.reps, 0) + w.count;
    const session: CameraSession = {
      date: new Date().toISOString(),
      mode: m,
      minutes: min,
      rounds: w.rounds,
      // EMOM: el último minuto también cuenta como fallido si no se acabó.
      extra: m === "amrap" ? partial : w.missed + (w.waiting ? 0 : 1),
    };
    // Una sesión sin ninguna repetición no se guarda.
    if (session.rounds > 0 || partial > 0) setSessions(saveSession(session));
    setLast(session);
    beep(523, 400, 3);
    stopAll();
    workoutRef.current = null;
    setConfirmEnd(false);
    setPhase("done");
  }, [beep, stopAll]);

  const elapsed = (w: Workout, now: number) =>
    (w.pausedAt ?? now) - w.startAt - w.pausedTotal;

  const togglePause = () => {
    const w = workoutRef.current;
    if (!w) return;
    const now = performance.now();
    if (w.pausedAt === null) {
      w.pausedAt = now;
    } else {
      w.pausedTotal += now - w.pausedAt;
      w.pausedAt = null;
    }
    setFrame((f) => f + 1);
  };

  // ---------- dibujo del esqueleto ----------
  const draw = (lm: Landmark[] | undefined) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(cw * dpr)) canvas.width = Math.round(cw * dpr);
    if (canvas.height !== Math.round(ch * dpr)) canvas.height = Math.round(ch * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (!lm || !video.videoWidth) return;
    // Mismo encuadre que object-cover del <video>.
    const scale = Math.max(cw / video.videoWidth, ch / video.videoHeight);
    const dw = video.videoWidth * scale;
    const dh = video.videoHeight * scale;
    const ox = (cw - dw) / 2;
    const oy = (ch - dh) / 2;
    const px = (p: Landmark) => [ox + p.x * dw, oy + p.y * dh] as const;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(190, 214, 190, 0.9)";
    for (const [a, b] of SKELETON) {
      if ((lm[a].visibility ?? 1) < 0.4 || (lm[b].visibility ?? 1) < 0.4) continue;
      const [x1, y1] = px(lm[a]);
      const [x2, y2] = px(lm[b]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.fillStyle = "#fff";
    for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
      if ((lm[i].visibility ?? 1) < 0.4) continue;
      const [x, y] = px(lm[i]);
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // ---------- bucle principal ----------
  const loop = useCallback(() => {
    rafRef.current = requestAnimationFrame(loop);
    const now = performance.now();
    const video = videoRef.current;
    const det = detectorRef.current;
    let lm: Landmark[] | undefined;
    let fresh = false;
    if (video && det && video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current) {
      lastVideoTimeRef.current = video.currentTime;
      try {
        lm = det.detect(video, now);
        fresh = true;
      } catch {
        /* un fotograma fallido no para el entreno */
      }
    }
    if (fresh) {
      draw(lm);
      // ¿Se ve el cuerpo? Cabeza, hombros y caderas como mínimo.
      seenRef.current =
        !!lm && [0, 11, 12, 23, 24].every((i) => (lm![i].visibility ?? 0) > 0.5);
    }

    const ph = phaseRef.current;
    if (ph === "framing" && fresh) {
      const parts = visibleParts(lm);
      partsRef.current = parts;
      const all = Object.values(parts).every(Boolean);
      if (!all) framedSinceRef.current = null;
      else if (framedSinceRef.current === null) framedSinceRef.current = now;
      else if (now - framedSinceRef.current >= FRAMED_MS) {
        beep(880, 120);
        countdownEndRef.current = now + COUNTDOWN_S * 1000;
        setPhase("countdown");
      }
    } else if (ph === "countdown") {
      if (now >= countdownEndRef.current) {
        workoutRef.current = newWorkout(now);
        counterRef.current.reset(CINDY[0].exercise);
        beep(1046, 300);
        setPhase("running");
      }
    } else if (ph === "running") {
      const w = workoutRef.current;
      if (!w) return;
      const { mode: m, minutes: min } = settingsRef.current;
      const el = elapsed(w, now);
      if (el >= min * 60000) {
        finish();
        return;
      }
      if (m === "emom") {
        const minute = Math.floor(el / 60000);
        if (minute !== w.minute) {
          if (!w.waiting) {
            w.missed += 1;
            showFlash(tRef.current("camera.missed"));
          }
          w.minute = minute;
          w.waiting = false;
          w.exIdx = 0;
          w.count = 0;
          counterRef.current.reset(CINDY[0].exercise);
          beep(1046, 200);
        }
      }
      if (fresh && w.pausedAt === null && !w.waiting && !manual) {
        if (counterRef.current.update(lm, now)) addRep(1);
      }
    }
    // Repintar la interfaz unas 8 veces por segundo basta para el reloj.
    if (now - lastPaintRef.current > 120) {
      lastPaintRef.current = now;
      setFrame((f) => f + 1);
    }
  }, [addRep, beep, finish, manual, showFlash]);

  // El bucle se rehace si cambia alguna dependencia (p. ej. modo manual).
  useEffect(() => {
    if (phase !== "framing" && phase !== "countdown" && phase !== "running") return;
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [phase, loop]);

  // ---------- arranque ----------
  const start = async () => {
    setError(null);
    // El audio en iOS solo se puede activar con un toque del usuario.
    try {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      audioRef.current ??= new AC();
      await audioRef.current.resume();
    } catch {
      /* sin sonido */
    }
    setPhase("loading");
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
    } catch {
      setError(t("camera.errCamera"));
      setPhase("error");
      return;
    }
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> };
      };
      wakeRef.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {
      /* la pantalla podría apagarse; no es grave */
    }
    let manualMode = manual;
    try {
      detectorRef.current = await loadPoseDetector();
    } catch {
      manualMode = true;
      showFlash(t("camera.errModel"));
    }
    setManual(manualMode);
    framedSinceRef.current = null;
    if (manualMode) {
      countdownEndRef.current = performance.now() + COUNTDOWN_S * 1000;
      setPhase("countdown");
    } else {
      setPhase("framing");
    }
  };

  // Conectar el stream al <video> cuando aparece en pantalla.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !streamRef.current || v.srcObject === streamRef.current) return;
    v.srcObject = streamRef.current;
    v.play().catch(() => {});
  });

  // ---------- render ----------
  const w = workoutRef.current;
  const now = typeof performance !== "undefined" ? performance.now() : 0;

  const startAnyway = () => {
    countdownEndRef.current = performance.now() + COUNTDOWN_S * 1000;
    setPhase("countdown");
  };

  if (phase === "framing" || phase === "countdown" || phase === "running") {
    const el = w ? elapsed(w, now) : 0;
    const total = minutes * 60000;
    const ex = CINDY[w?.exIdx ?? 0];
    const paused = w?.pausedAt != null;
    const secsLeftCountdown = Math.ceil((countdownEndRef.current - now) / 1000);
    const emomMinuteLeft = 60000 - (el % 60000);

    return (
      <div className="fixed inset-0 z-50 bg-black text-white select-none">
        <div className="absolute inset-0 -scale-x-100">
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-cover"
            playsInline
            muted
            autoPlay
          />
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
        </div>

        {/* Barra superior: tiempo y rondas */}
        <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-transparent px-5 pb-8 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs uppercase tracking-widest text-white/70">
                {mode === "amrap"
                  ? t("camera.amrap")
                  : fmt(t("camera.minuteOf"), {
                      n: Math.min(minutes, Math.floor(el / 60000) + 1),
                      total: minutes,
                    })}
              </p>
              <p className="font-mono text-4xl tabular leading-none mt-1">
                {phase === "countdown"
                  ? mmss(total)
                  : mode === "amrap"
                    ? mmss(total - el)
                    : mmss(emomMinuteLeft)}
              </p>
              {mode === "amrap" && phase === "running" && (
                <p className="text-xs text-white/70 mt-1">{t("camera.left")}</p>
              )}
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-widest text-white/70">
                {t("camera.rounds")}
              </p>
              <p className="font-mono text-4xl tabular leading-none mt-1">
                {w?.rounds ?? 0}
              </p>
            </div>
          </div>
        </div>

        {/* Encuadre: silueta y lista de partes del cuerpo */}
        {phase === "framing" && (
          <>
            <svg
              viewBox="0 0 100 200"
              className="pointer-events-none absolute left-1/2 top-[14%] h-[62%] -translate-x-1/2"
              fill="none"
              stroke={Object.values(partsRef.current).every(Boolean) ? "rgb(170 200 170)" : "rgba(255,255,255,0.75)"}
              strokeWidth="1.6"
              strokeDasharray="4 3"
              aria-hidden
            >
              <circle cx="50" cy="18" r="12" />
              <path d="M50 30 V96 M50 40 L24 64 L16 92 M50 40 L76 64 L84 92 M50 96 L36 140 L32 190 M50 96 L64 140 L68 190 M22 192 H42 M58 192 H78" />
            </svg>
            <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 bg-gradient-to-t from-black/90 via-black/70 to-transparent px-6 pt-10 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center">
              <p className="rounded-full bg-black/70 px-4 py-2 text-sm">{t("camera.frameHint")}</p>
              <ul className="flex flex-wrap justify-center gap-2 text-xs">
                {PARTS.map((part) => (
                  <li
                    key={part.key}
                    className={cn(
                      "rounded-full px-3 py-1",
                      partsRef.current[part.key] ? "bg-sage-300 text-black" : "bg-black/60 text-white/80",
                    )}
                  >
                    {partsRef.current[part.key] ? "✓ " : ""}
                    {t(`camera.part.${part.key}`)}
                  </li>
                ))}
              </ul>
              <div className="flex w-full gap-2">
                <button
                  onClick={() => {
                    stopAll();
                    setPhase("setup");
                  }}
                  className="h-11 flex-1 rounded-xl bg-white/10 text-sm"
                >
                  {t("common.cancel")}
                </button>
                <button onClick={startAnyway} className="h-11 flex-1 rounded-xl bg-white/20 text-sm">
                  {t("camera.startAnyway")}
                </button>
              </div>
            </div>
          </>
        )}

        {/* Centro: cuenta atrás, aviso de encuadre o mensajes */}
        <div className="pointer-events-none absolute inset-x-0 top-1/3 flex flex-col items-center gap-3 px-6 text-center">
          {phase === "countdown" && (
            <>
              <p className="text-lg">{t("camera.getReady")}</p>
              <p className="font-display text-8xl tabular">{Math.max(1, secsLeftCountdown)}</p>
            </>
          )}
          {!manual && phase !== "framing" && !seenRef.current && (
            <p className="rounded-full bg-black/70 px-4 py-2 text-sm">{t("camera.noBody")}</p>
          )}
          {w?.waiting && (
            <p className="rounded-full bg-black/70 px-4 py-2 text-sm">{t("camera.restUntil")}</p>
          )}
          {flash && <p className="rounded-full bg-black/70 px-4 py-2 text-sm">{flash}</p>}
        </div>

        {/* Abajo: ejercicio, contador y controles */}
        {phase !== "framing" && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/70 to-transparent px-5 pt-10 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-sm text-white/70">
                {t("camera.round")} {(w?.rounds ?? 0) + 1}
              </p>
              <p className="font-display text-3xl">{t(`camera.ex.${ex.exercise}`)}</p>
            </div>
            <p className="font-mono text-6xl tabular leading-none">
              {w?.count ?? 0}
              <span className="text-2xl text-white/60">/{ex.reps}</span>
            </p>
          </div>
          {/* Recorrido de la repetición en curso */}
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden>
            <div
              className="h-full bg-sage-300"
              style={{ width: `${Math.round((manual ? 0 : counterRef.current.progress) * 100)}%` }}
            />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2">
            <button
              onClick={() => addRep(-1)}
              aria-label={t("camera.minusOne")}
              className="h-14 rounded-xl bg-white/10 text-2xl active:bg-white/25"
              disabled={phase !== "running"}
            >
              −1
            </button>
            <button
              onClick={() => addRep(1)}
              aria-label={t("camera.plusOne")}
              className="h-14 rounded-xl bg-white/20 text-2xl active:bg-white/35"
              disabled={phase !== "running"}
            >
              +1
            </button>
            <button
              onClick={nextExercise}
              className="h-14 rounded-xl bg-white/10 text-sm active:bg-white/25"
              disabled={phase !== "running" || !!w?.waiting}
            >
              {t("camera.next")}
            </button>
            <button
              onClick={togglePause}
              className="h-14 rounded-xl bg-white/10 text-sm active:bg-white/25"
              disabled={phase !== "running"}
            >
              {paused ? t("camera.resume") : t("camera.pause")}
            </button>
          </div>
          <div className="mt-2 flex gap-2">
            <button
              onClick={() => setManual((m) => !m)}
              className={cn(
                "h-11 flex-1 rounded-xl text-sm",
                manual ? "bg-white text-black" : "bg-white/10",
              )}
              aria-pressed={manual}
            >
              {t("camera.manual")}
            </button>
            <button
              onClick={() => setSound((s) => !s)}
              className={cn("h-11 flex-1 rounded-xl text-sm", sound ? "bg-white/10" : "bg-white/5 text-white/50")}
              aria-pressed={sound}
            >
              {t("camera.sound")}
            </button>
            <button
              onClick={() => {
                if (phase !== "running" || confirmEnd) {
                  if (phase !== "running") {
                    stopAll();
                    setPhase("setup");
                  } else finish();
                } else {
                  setConfirmEnd(true);
                  window.setTimeout(() => setConfirmEnd(false), 3000);
                }
              }}
              className={cn(
                "h-11 flex-1 rounded-xl text-sm",
                confirmEnd ? "bg-red-500 text-white" : "bg-white/10",
              )}
            >
              {confirmEnd ? t("camera.finishConfirm") : t("camera.finish")}
            </button>
          </div>
        </div>
        )}
      </div>
    );
  }

  const best = sessions
    .filter((s) => s.mode === mode && s.minutes === minutes && score(s) > 0)
    .reduce<CameraSession | null>((b, s) => (!b || score(s) > score(b) ? s : b), null);

  const resultText = (s: CameraSession) =>
    s.mode === "amrap"
      ? fmt(t("camera.result"), { rounds: s.rounds, reps: s.extra })
      : fmt(t("camera.resultEmom"), { rounds: s.rounds, total: s.minutes });

  return (
    <>
      <PageHeader
        eyebrowKey="camera.eyebrow"
        titleKey="camera.title"
        subtitleKey="camera.subtitle"
        numeral="20"
      />
      <div className="px-5 py-6 space-y-5">
        <Link href="/reto" className="btn btn-ghost hit -ml-2">
          ← {t("camera.back")}
        </Link>

        {phase === "done" && last && (
          <Card>
            <p className="eyebrow text-sage-300">{t("camera.doneTitle")}</p>
            <p className="font-display text-3xl text-bone-50 mt-2">{resultText(last)}</p>
            {best && score(last) > 0 && score(best) <= score(last) && (
              <p className="text-sm text-sage-300 mt-2">★ {t("camera.best")}</p>
            )}
          </Card>
        )}

        {phase === "error" && error && (
          <Card className="border-red-500/50">
            <p className="text-sm text-bone-100">{error}</p>
          </Card>
        )}

        <Card>
          <p className="eyebrow text-bone-300">{t("camera.mode")}</p>
          <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup">
            {(["amrap", "emom"] as const).map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  "rounded-xl border p-3 text-left min-h-11",
                  mode === m ? "border-sage-300 bg-sage-900/20" : "border-ink-800",
                )}
              >
                <p className="font-medium text-bone-50">{t(`camera.${m}`)}</p>
                <p className="text-xs text-bone-300 mt-1">{t(`camera.${m}Text`)}</p>
              </button>
            ))}
          </div>

          <p className="eyebrow text-bone-300 mt-5">{t("camera.duration")}</p>
          <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup">
            {DURATIONS.map((d) => (
              <button
                key={d}
                role="radio"
                aria-checked={minutes === d}
                onClick={() => setMinutes(d)}
                className={cn(
                  "h-11 rounded-xl border font-mono tabular",
                  minutes === d ? "border-sage-300 bg-sage-900/20 text-bone-50" : "border-ink-800 text-bone-300",
                )}
              >
                {fmt(t("camera.minutes"), { n: d })}
              </button>
            ))}
          </div>
          <p className="text-xs text-bone-400 mt-2">{t("camera.durationHint")}</p>

          {best && (
            <p className="text-sm text-bone-200 mt-4">
              {t("camera.best")}: <span className="text-sage-300">{resultText(best)}</span>
            </p>
          )}

          <button
            onClick={start}
            disabled={phase === "loading"}
            className="btn btn-primary w-full mt-5"
          >
            {phase === "loading" ? t("camera.loading") : phase === "done" ? t("camera.again") : t("camera.start")}
          </button>
        </Card>

        <Card>
          <p className="eyebrow text-bone-300">{t("camera.setupTitle")}</p>
          <ul className="mt-3 space-y-2 text-sm text-bone-200 list-disc pl-5">
            <li>{t("camera.tip1")}</li>
            <li>{t("camera.tip2")}</li>
            <li>{t("camera.tip3")}</li>
          </ul>
          <p className="eyebrow text-bone-300 mt-5">{t("camera.scaleTitle")}</p>
          <p className="text-sm text-bone-200 mt-2">{t("camera.scaleText")}</p>
          <p className="text-xs text-bone-400 mt-5">{t("camera.privacy")}</p>
          <p className="text-xs text-bone-400 mt-2">{t("camera.firstTime")}</p>
        </Card>

        {sessions.length > 0 && (
          <Card>
            <p className="eyebrow text-bone-300">{t("camera.history")}</p>
            <ul className="mt-3 divide-y divide-ink-800">
              {sessions.slice(0, 8).map((s) => (
                <li key={s.date} className="flex justify-between py-2 text-sm">
                  <span className="text-bone-300">
                    {new Date(s.date).toLocaleDateString()} · {t(`camera.${s.mode}`)}{" "}
                    {s.minutes}′
                  </span>
                  <span className="text-bone-50">{resultText(s)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
