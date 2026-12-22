/**
 * Carga MediaPipe Pose Landmarker desde CDN la primera vez que se usa.
 *
 * Va por CDN (y no como dependencia de package.json) para que el prototipo
 * se despliegue con el flujo habitual, sin npm install. Necesita conexión la
 * primera vez; después el navegador guarda los archivos en su caché.
 * Todo el análisis ocurre en el teléfono: el vídeo no sale de él.
 */
import type { Landmark } from "./counters";

const VERSION = "1.2.3";
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export interface PoseDetector {
  detect(video: HTMLVideoElement, timestampMs: number): Landmark[] | undefined;
  close(): void;
}

interface VisionModule {
  FilesetResolver: { forVisionTasks(path: string): Promise<unknown> };
  PoseLandmarker: {
    createFromOptions(
      fileset: unknown,
      options: Record<string, unknown>,
    ): Promise<{
      detectForVideo(
        v: HTMLVideoElement,
        ts: number,
      ): { landmarks: Landmark[][] };
      close(): void;
    }>;
  };
}

let cached: Promise<PoseDetector> | null = null;

export function loadPoseDetector(): Promise<PoseDetector> {
  if (cached) return cached;
  cached = (async () => {
    const vision = (await import(
      /* webpackIgnore: true */ `${CDN}/vision_bundle.mjs`
    )) as VisionModule;
    const fileset = await vision.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    const make = (delegate: "GPU" | "CPU") =>
      vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: "VIDEO",
        numPoses: 1,
      });
    // GPU es más rápido; si el dispositivo no lo admite, CPU.
    const lm = await make("GPU").catch(() => make("CPU"));
    return {
      detect: (video, ts) => lm.detectForVideo(video, ts).landmarks?.[0],
      close: () => lm.close(),
    };
  })();
  cached.catch(() => {
    cached = null;
  });
  return cached;
}
