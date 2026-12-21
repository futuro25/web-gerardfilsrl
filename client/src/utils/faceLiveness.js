// Reconocimiento facial del fichaje (@vladmandic/human): configuración y
// prueba de vida (parpadeo, giro de cabeza y antispoof promediado mientras se
// sigue a la misma cara).

// Modelos copiados a public/human-models por scripts/copy-human-models.js.
// Ruta absoluta: el sitio usa "homepage": ".", y esta pantalla está en /fichar/cara.
export const HUMAN_CONFIG = {
  modelBasePath: `${window.location.origin}/human-models/`,
  backend: "webgl",
  debug: false,
  cacheSensitivity: 0,
  filter: { enabled: true, equalization: false },
  face: {
    enabled: true,
    detector: { rotation: false, maxDetected: 1, minConfidence: 0.5, return: false },
    mesh: { enabled: true },
    attention: { enabled: false },
    iris: { enabled: false },
    emotion: { enabled: false },
    gear: { enabled: false },
    description: { enabled: true },
    antispoof: { enabled: true },
    liveness: { enabled: true },
  },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  gesture: { enabled: false },
  segmentation: { enabled: false },
};

// Umbrales ajustables desde la URL para calibrar la prueba:
// /fichar/cara?real=0.7&vivo=0.7
const params = new URLSearchParams(window.location.search);
const param = (name, fallback) => {
  const v = Number(params.get(name));
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

// Calidad mínima de una captura.
const MIN_FACE_SCORE = 0.7;
const MIN_FACE_WIDTH = 0.2; // ancho de la cara respecto del cuadro
export const MIN_REAL = param("real", 0.6); // antispoof promedio: 1 = cara real, 0 = foto/pantalla
export const MIN_LIVE = param("vivo", 0.6); // liveness promedio
const MAX_YAW = 0.35; // radianes (~20°) para tomar una captura

// Prueba de vida activa. Una foto no parpadea ni cambia de perspectiva al girar.
const MIN_TRACK_FRAMES = 8; // cuadros seguidos antes de evaluar el promedio
const TRACK_LOST_FRAMES = 4; // cuadros sin cara que reinician todo
const MAX_JUMP = 0.2; // salto de posición entre cuadros que reinicia (cambio de cara/foto)
const BLINK_CLOSED = 0.6; // ojo cerrado: apertura < 60% de la apertura normal
const BLINK_REOPEN = 0.85; // ojo abierto otra vez: > 85%
const TURN_YAW = 0.3; // giro de cabeza exigido hacia cada lado (~17°)
export const ENROLL_BLINKS = 2;
export const IDENTIFY_BLINKS = 1;

export const ENROLL_SAMPLES = 5;
export const SAMPLE_GAP_MS = 450;
export const LOOP_MS = 40;

export const round = (v) => Math.round(v * 10000) / 10000;
export const pct = (v) => (v == null ? "–" : `${Math.round(v * 100)}%`);
export const deg = (rad) => `${Math.round((rad * 180) / Math.PI)}°`;
export const formatDni = (d) => d.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

// Apertura de los ojos (alto / ancho) con los puntos de la malla facial
// (misma numeración que MediaPipe FaceMesh).
function eyeOpenness(mesh) {
  if (!mesh || mesh.length < 400) return null;
  const d = (a, b) => Math.hypot(mesh[a][0] - mesh[b][0], mesh[a][1] - mesh[b][1]);
  const right = d(159, 145) / (d(33, 133) || 1);
  const left = d(386, 374) / (d(362, 263) || 1);
  return (right + left) / 2;
}

// Seguimiento de una misma cara a lo largo de los cuadros. Si la cara se pierde
// o salta de lugar, se empieza de cero: así no se puede hacer el parpadeo con
// la cara propia y después poner una foto delante.
export function newTrack() {
  return {
    frames: 0,
    frontalFrames: 0,
    missing: 0,
    center: null,
    openBase: 0,
    eyesClosed: false,
    ear: null,
    blinks: 0,
    yaw: 0,
    yawMin: 0,
    yawMax: 0,
    realSum: 0,
    liveSum: 0,
  };
}

// Devuelve "lost" | "jump" si hubo que reiniciar, o null.
export function updateTrack(t, face) {
  const width = face?.boxRaw?.[2] ?? 0;
  const score = face?.faceScore ?? face?.score ?? 0;
  if (!face || score < MIN_FACE_SCORE || width < MIN_FACE_WIDTH) {
    t.missing += 1;
    if (t.frames && t.missing > TRACK_LOST_FRAMES) {
      Object.assign(t, newTrack());
      return "lost";
    }
    return null;
  }

  const [x, y, w, h] = face.boxRaw;
  const center = [x + w / 2, y + h / 2];
  if (t.center && Math.hypot(center[0] - t.center[0], center[1] - t.center[1]) > MAX_JUMP) {
    Object.assign(t, newTrack());
    t.center = center;
    return "jump";
  }
  t.center = center;
  t.missing = 0;
  t.frames += 1;

  const yaw = face.rotation?.angle?.yaw ?? 0;
  // Los modelos antispoof/liveness se promedian solo con la cara de frente:
  // girada dan valores más bajos aunque sea una persona real.
  if (Math.abs(yaw) < MAX_YAW) {
    t.frontalFrames += 1;
    t.realSum += face.real ?? 0;
    t.liveSum += face.live ?? 0;
  }
  t.yaw = yaw;
  t.yawMin = Math.min(t.yawMin, yaw);
  t.yawMax = Math.max(t.yawMax, yaw);

  const ear = eyeOpenness(face.mesh);
  t.ear = ear;
  if (ear != null) {
    if (!t.eyesClosed) {
      // La apertura normal se aprende con los ojos abiertos y de frente.
      if (Math.abs(yaw) < MAX_YAW) t.openBase = Math.max(t.openBase * 0.995, ear);
      if (t.frames > 3 && t.openBase > 0 && ear < t.openBase * BLINK_CLOSED) t.eyesClosed = true;
    } else if (ear > t.openBase * BLINK_REOPEN) {
      t.eyesClosed = false;
      t.blinks += 1;
    }
  }
  return null;
}

export function trackStatus(t) {
  const enough = t.frontalFrames >= MIN_TRACK_FRAMES;
  const realAvg = t.frontalFrames ? t.realSum / t.frontalFrames : null;
  const liveAvg = t.frontalFrames ? t.liveSum / t.frontalFrames : null;
  return {
    tracking: t.frames > 0 && t.missing === 0,
    enough,
    realAvg,
    liveAvg,
    spoofOk: enough && realAvg >= MIN_REAL && liveAvg >= MIN_LIVE,
    blinks: t.blinks,
    turnedA: t.yawMin < -TURN_YAW,
    turnedB: t.yawMax > TURN_YAW,
    frontal: Math.abs(t.yaw) < MAX_YAW,
    eyesOpen: !t.eyesClosed && t.ear != null && t.ear > t.openBase * BLINK_REOPEN,
    ear: t.ear,
    yaw: t.yaw,
    frames: t.frames,
  };
}

