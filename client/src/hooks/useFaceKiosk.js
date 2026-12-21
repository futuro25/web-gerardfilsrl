import { useCallback, useEffect, useRef, useState } from "react";
import { faceEnroll } from "../apis/api.attendance";
import {
  ENROLL_BLINKS,
  ENROLL_SAMPLES,
  HUMAN_CONFIG,
  IDENTIFY_BLINKS,
  LOOP_MS,
  SAMPLE_GAP_MS,
  newTrack,
  round,
  trackStatus,
  updateTrack,
} from "../utils/faceLiveness";

// Cámara + reconocimiento facial de la pantalla de fichaje.
//
// - identify: con `active`, cuando la cara pasa la prueba de vida (parpadeo y
//   antispoof) llama a onIdentify(descriptor). Mientras la promesa no termina
//   no se vuelve a llamar.
// - enroll: registro de un rostro nuevo. stage: null | "dni" | "capture" |
//   "sending". Pide parpadear y girar la cabeza (en orden al azar) y después
//   toma ENROLL_SAMPLES capturas de frente.
// Copia de un cuadro (para guardar el candidato a foto del legajo).
function cloneCanvas(source) {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  canvas.getContext("2d").drawImage(source, 0, 0);
  return canvas;
}

// Foto JPEG (sin espejar: como la ve la cámara).
const toJpeg = (canvas) =>
  canvas
    ? new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9))
    : Promise.resolve(null);

export default function useFaceKiosk({ enabled, active, onIdentify, onEnrolled, onEnrollError }) {
  const videoRef = useRef(null);
  const humanRef = useRef(null);
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [loadError, setLoadError] = useState(null);
  const [hint, setHint] = useState(null);
  const [live, setLive] = useState(null);

  const [stage, setStageState] = useState(null);
  const stageRef = useRef(null);
  const setStage = useCallback((value) => {
    stageRef.current = value;
    setStageState(value);
  }, []);
  const [dni, setDni] = useState("");
  const dniRef = useRef("");
  const [samples, setSamples] = useState(0);
  const samplesRef = useRef([]);
  const lastSampleAt = useRef(0);
  const challengeOrder = useRef(["blink", "turn"]);
  // Candidato a foto del legajo: la captura más de frente. { score, canvas }
  const photoRef = useRef(null);
  const resetAt = useRef(0);

  const trackRef = useRef(newTrack());
  const busy = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const callbacks = useRef({});
  callbacks.current = { onIdentify, onEnrolled, onEnrollError };

  // Modelos y cámara.
  useEffect(() => {
    if (!enabled) return undefined;
    let stream;
    let cancelled = false;
    (async () => {
      let step = "la carga de modelos";
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          step = "la cámara";
          throw new Error("El navegador no permite usar la cámara");
        }
        const mod = await import("@vladmandic/human");
        const Human = mod.Human || mod.default;
        const human = new Human(HUMAN_CONFIG);
        await human.load();
        await human.warmup();
        if (cancelled) return;
        humanRef.current = human;

        step = "la cámara";
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (cancelled) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setStatus("ready");
      } catch (e) {
        console.error("face kiosk init", e);
        if (!cancelled) {
          setLoadError(`Falló ${step}: ${e.message || String(e)}`);
          setStatus("error");
        }
      }
    })();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [enabled]);

  // frame: el cuadro exacto que se analizó (canvas), para que la foto
  // corresponda a la cara evaluada y no a un instante después.
  const handleFrame = useCallback(
    (face, frame) => {
      const t = trackRef.current;
      const reset = updateTrack(t, face);
      const st = trackStatus(t);
      setLive(st);
      const stage = stageRef.current;

      if (stage === "capture") {
        // Si se perdió la cara, se descartan las capturas y los desafíos hechos.
        if (reset) {
          resetAt.current = Date.now();
          samplesRef.current = [];
          setSamples(0);
        }
        let h = null;
        if (!st.tracking) h = "Ubicate frente a la cámara";
        else if (Date.now() - resetAt.current < 1500) h = "Se perdió la cara: empezamos de nuevo";
        else {
          const pending = challengeOrder.current.find((c) =>
            c === "blink" ? st.blinks < ENROLL_BLINKS : !(st.turnedA && st.turnedB)
          );
          if (pending === "blink") {
            h = st.blinks ? "Parpadeá una vez más" : "Parpadeá dos veces";
          } else if (pending === "turn") {
            h =
              st.turnedA || st.turnedB
                ? "Ahora girá la cabeza hacia el otro costado"
                : "Girá la cabeza hacia un costado";
          } else if (!st.captureFrontal) h = "Mirá de frente a la cámara";
          else if (!st.enough) h = "Quedate quieto un momento";
          else if (!st.spoofOk) h = st.spoofHint;
          else if (!st.eyesOpen || !face?.embedding?.length) h = "Mirá de frente a la cámara";
        }
        setHint(h || "Capturando… mirá de frente");
        const now = Date.now();
        if (h || now - lastSampleAt.current < SAMPLE_GAP_MS) return;
        lastSampleAt.current = now;
        samplesRef.current.push(face.embedding.map(round));
        setSamples(samplesRef.current.length);
        // La primera captura buena (de frente, ojos abiertos) es la foto del legajo.
        // La foto del legajo es la captura más de frente de todas.
        if (frame && (!photoRef.current || st.frontalScore < photoRef.current.score)) {
          photoRef.current = { score: st.frontalScore, canvas: cloneCanvas(frame) };
        }
        if (samplesRef.current.length < ENROLL_SAMPLES) return;

        setStage("sending");
        Object.assign(t, newTrack());
        toJpeg(photoRef.current?.canvas)
          .then((photo) => {
            if (!photo) throw new Error("No se pudo tomar la foto. Probá de nuevo");
            return faceEnroll(dniRef.current, samplesRef.current, photo);
          })
          .then((data) => callbacks.current.onEnrolled?.(data))
          .catch((e) => callbacks.current.onEnrollError?.(e))
          .finally(() => setStage(null));
        return;
      }

      // Fuera de la cámara (PIN abierto, resultado en pantalla, pregunta
      // pendiente) no se cuenta nada: cada fichaje necesita su propio parpadeo.
      if (stage || !activeRef.current || busy.current) {
        Object.assign(t, newTrack());
        setHint(null);
        return;
      }
      let h = null;
      if (!st.tracking) h = "Mirá a la cámara para fichar";
      else if (!st.frontal) h = "Mirá hacia la cámara";
      else if (!st.enough) h = "Quedate quieto un momento";
      else if (!st.spoofOk) h = st.spoofHint;
      else if (st.blinks < IDENTIFY_BLINKS) h = "Parpadeá para fichar";
      else if (!st.eyesOpen || !face?.embedding?.length) h = "Mirá hacia la cámara";
      setHint(h);
      if (h) return;

      busy.current = true;
      Object.assign(t, newTrack());
      Promise.resolve(callbacks.current.onIdentify?.(face.embedding.map(round))).finally(() => {
        busy.current = false;
      });
    },
    [setStage]
  );

  // Bucle de detección.
  useEffect(() => {
    if (status !== "ready") return undefined;
    let stop = false;
    let timer;
    const frame = document.createElement("canvas");
    const loop = async () => {
      if (stop) return;
      const human = humanRef.current;
      const video = videoRef.current;
      const watching = activeRef.current || stageRef.current === "capture";
      if (human && video?.readyState >= 2 && watching && stageRef.current !== "sending") {
        try {
          // Se analiza una copia del cuadro: si hace falta la foto, es esta misma.
          if (frame.width !== video.videoWidth) frame.width = video.videoWidth;
          if (frame.height !== video.videoHeight) frame.height = video.videoHeight;
          frame.getContext("2d").drawImage(video, 0, 0);
          const res = await human.detect(frame);
          if (!stop) handleFrame(res.face?.[0], frame);
        } catch (e) {
          console.error("detect", e);
        }
      } else {
        Object.assign(trackRef.current, newTrack());
      }
      timer = setTimeout(loop, LOOP_MS);
    };
    loop();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [status, handleFrame]);

  const startEnroll = useCallback(() => {
    setDni("");
    setStage("dni");
  }, [setStage]);

  const startCapture = useCallback(() => {
    dniRef.current = dni;
    // Orden de los desafíos al azar: un video grabado no sabe qué viene.
    challengeOrder.current = Math.random() < 0.5 ? ["blink", "turn"] : ["turn", "blink"];
    Object.assign(trackRef.current, newTrack());
    resetAt.current = 0;
    samplesRef.current = [];
    photoRef.current = null;
    lastSampleAt.current = Date.now();
    setSamples(0);
    setHint(null);
    setStage("capture");
  }, [dni, setStage]);

  const cancelEnroll = useCallback(() => {
    samplesRef.current = [];
    setSamples(0);
    setHint(null);
    setStage(null);
  }, [setStage]);

  return {
    videoRef,
    status,
    loadError,
    hint,
    live,
    enroll: {
      stage,
      dni,
      setDni,
      samples,
      order: challengeOrder.current,
      start: startEnroll,
      startCapture,
      cancel: cancelEnroll,
    },
  };
}
