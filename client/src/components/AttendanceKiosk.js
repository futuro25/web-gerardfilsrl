import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CameraOff,
  CheckCircle2,
  Clock,
  Delete,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Maximize,
  Minimize,
  MonitorX,
  ScanFace,
  UserPlus,
  WifiOff,
} from "lucide-react";
import { cn } from "../utils/utils";
import {
  checkKiosk,
  facePunch,
  punch,
  readKioskKey,
  unlockPin,
} from "../apis/api.attendance";
import useFaceKiosk from "../hooks/useFaceKiosk";
import {
  ENROLL_BLINKS,
  ENROLL_SAMPLES,
  MIN_LIVE,
  MIN_REAL,
  deg,
  formatDni,
  pct,
} from "../utils/faceLiveness";

// Con ?debug=1 se ven los valores del reconocimiento facial (para calibrar).
const DEBUG = new URLSearchParams(window.location.search).get("debug") === "1";

const DOSMIL12_LOGO = "https://pub-8df60d5ed0274fa8a9989b2040218ce5.r2.dev/logodosmil12.png";

// El teclado del PIN se cierra solo después de este tiempo sin tocarlo.
const PIN_IDLE_MS = 30000;

// Pantalla de fichaje para una tablet fija en planta.
// - Por defecto se ficha con la cara (cámara + prueba de vida). El PIN queda
//   como alternativa: se despliega con "Usar PIN".
// - "Registrar nuevo rostro" asocia una cara a un DNI de la tabla de empleados.
// - No hay ningún <input>: el PIN se carga con el pad propio, así el teclado
//   nativo de la tablet nunca se abre.
// - Al completar los 4 dígitos se registra solo; el servidor decide si es
//   ingreso o egreso según el último fichaje.

const PIN_LENGTH = 4;
const RESULT_MS = 4000;
const ERROR_MS = 1800;
const TZ = "America/Argentina/Buenos_Aires";

const formatTime = (date) =>
  new Intl.DateTimeFormat("es-AR", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);

const formatDate = (date) => {
  const text = new Intl.DateTimeFormat("es-AR", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// Aviso sonoro corto: en planta hay ruido y no siempre se mira la pantalla.
function beep(kind) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = beep.ctx || (beep.ctx = new Ctx());
    const notes = kind === "error" ? [220, 180] : kind === "in" ? [660, 880] : [880, 660];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.14;
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.14);
    });
  } catch (e) {
    // sin sonido no pasa nada
  }
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// Mantiene la pantalla encendida mientras la página está abierta.
function useWakeLock() {
  useEffect(() => {
    let lock = null;
    const request = async () => {
      try {
        if (document.visibilityState === "visible" && navigator.wakeLock) {
          lock = await navigator.wakeLock.request("screen");
        }
      } catch (e) {
        // el navegador puede negarlo; no es crítico
      }
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      document.removeEventListener("visibilitychange", request);
      lock?.release?.().catch(() => {});
    };
  }, []);
}

const CONFIRM_IDLE_MS = 45000;

const greeting = (date) => {
  const hour = Number(
    new Intl.DateTimeFormat("es-AR", { timeZone: TZ, hour: "numeric", hour12: false }).format(date)
  );
  return hour >= 5 && hour < 13 ? "Buen día" : hour >= 13 && hour < 20 ? "Buenas tardes" : "Buenas noches";
};

// "martes 15/12"
const formatShortDate = (date) => {
  const part = (options) =>
    new Intl.DateTimeFormat("es-AR", { timeZone: TZ, ...options }).format(date);
  return `${part({ weekday: "long" })} ${part({ day: "numeric" })}/${part({ month: "numeric" })}`;
};

// "17" -> "17:––"; valida HH:MM completo.
const timeDisplay = (digits) => {
  const c = digits.padEnd(4, "–");
  return `${c[0]}${c[1]}:${c[2]}${c[3]}`;
};
const isValidTime = (digits) =>
  digits.length === 4 && Number(digits.slice(0, 2)) <= 23 && Number(digits.slice(2)) <= 59;

// Pantalla completa (oculta las barras del navegador). Algunos navegadores,
// como Safari en iPhone, no la soportan: ahí el botón no se muestra.
const getFullscreenElement = () =>
  document.fullscreenElement || document.webkitFullscreenElement || null;

function useFullscreen() {
  const getElement = getFullscreenElement;
  const supported = Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const [active, setActive] = useState(() => Boolean(getElement()));

  useEffect(() => {
    const onChange = () => setActive(Boolean(getElement()));
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  const toggle = () => {
    const root = document.documentElement;
    try {
      if (getElement()) {
        (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
      } else {
        const result = (root.requestFullscreen || root.webkitRequestFullscreen)?.call(root);
        result?.catch?.(() => {});
      }
    } catch (e) {
      // el navegador lo rechazó; no es crítico
    }
  };

  return { supported, active, toggle };
}

function FullscreenButton() {
  const { supported, active, toggle } = useFullscreen();
  if (!supported) return null;
  const Icon = active ? Minimize : Maximize;
  return (
    <button
      type="button"
      aria-label={active ? "Salir de pantalla completa" : "Pantalla completa"}
      title={active ? "Salir de pantalla completa" : "Pantalla completa"}
      // click (no pointerdown): el navegador solo permite pantalla completa
      // desde un gesto del usuario completo.
      onClick={toggle}
      className="absolute top-4 right-4 z-10 size-12 rounded-xl flex items-center justify-center text-slate-400 outline-none active:bg-slate-200/60 hover:text-slate-600"
    >
      <Icon className="size-6" strokeWidth={1.75} />
    </button>
  );
}

export default function AttendanceKiosk() {
  const now = useNow();
  useWakeLock();

  const [deviceStatus, setDeviceStatus] = useState("checking"); // checking | ok | denied | offline
  // Lo que se escribe con el pad: el PIN, o la hora de salida cuando se declara un egreso.
  const [entry, setEntryState] = useState("");
  // Ref además del estado: dos toques seguidos antes de un render no pierden dígitos.
  const entryRef = useRef("");
  const setEntry = useCallback((value) => {
    entryRef.current = value;
    setEntryState(value);
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  // Pregunta pendiente: { kind: "early_out" | "missing_out", pin, last_in, employee }
  const [confirm, setConfirm] = useState(null);
  const errorTimer = useRef(null);
  const resultTimer = useRef(null);
  const confirmTimer = useRef(null);
  // Teclado del PIN desplegado (por defecto se ficha con la cara).
  const [pinOpen, setPinOpen] = useState(false);
  // Clave de acceso (PIN_KEY) que se pide antes de desplegar el PIN.
  const [pinKeyRequired, setPinKeyRequired] = useState(false);
  const [pinKeyLength, setPinKeyLength] = useState(6);
  const [keyPrompt, setKeyPrompt] = useState(false);
  const pinTokenRef = useRef(null);
  const showKeyRef = useRef(false);
  // Aviso de rostro registrado.
  const [enrolled, setEnrolled] = useState(null);

  useEffect(() => {
    if (!readKioskKey()) {
      setDeviceStatus("denied");
      return;
    }
    let retry;
    const check = () =>
      checkKiosk()
        .then((data) => {
          setPinKeyRequired(Boolean(data.pin_key));
          if (data.pin_key_length) setPinKeyLength(data.pin_key_length);
          setDeviceStatus("ok");
        })
        .catch((e) => {
          if (e.status === 403) return setDeviceStatus("denied");
          // Sin conexión: reintenta solo, así la tablet se recupera sola.
          setDeviceStatus("offline");
          retry = setTimeout(check, 10000);
        });
    check();
    return () => clearTimeout(retry);
  }, []);

  const closeResult = useCallback(() => {
    clearTimeout(resultTimer.current);
    setResult(null);
  }, []);

  const cancelConfirm = useCallback(() => {
    clearTimeout(confirmTimer.current);
    setConfirm(null);
    setEntry("");
  }, [setEntry]);

  // Si nadie responde la pregunta, la pantalla vuelve sola al PIN.
  const touchConfirm = useCallback(() => {
    clearTimeout(confirmTimer.current);
    confirmTimer.current = setTimeout(cancelConfirm, CONFIRM_IDLE_MS);
  }, [cancelConfirm]);

  const showError = useCallback(
    (message, ms = ERROR_MS) => {
      clearTimeout(errorTimer.current);
      setError(message);
      setEntry("");
      beep("error");
      navigator.vibrate?.(200);
      errorTimer.current = setTimeout(() => setError(null), ms);
    },
    [setEntry]
  );

  // "Usar PIN": con PIN_KEY primero se pide la clave de acceso.
  const openPin = useCallback(() => {
    if (pinKeyRequired) setKeyPrompt(true);
    else setPinOpen(true);
  }, [pinKeyRequired]);

  const closePin = useCallback(() => {
    setPinOpen(false);
    setKeyPrompt(false);
    pinTokenRef.current = null;
    setEntry("");
  }, [setEntry]);

  // cred: { pin } | { descriptor } (cara) | { face_token } (respuesta a una
  // pregunta después de reconocer la cara).
  const submit = useCallback(
    async (cred, extra) => {
      setBusy(true);
      try {
        const data = cred.pin
          ? await punch(cred.pin, { ...extra, pin_token: pinTokenRef.current })
          : await facePunch({ ...cred, ...extra });
        setEntry("");
        setError(null);
        if (data.confirm) {
          setConfirm({
            kind: data.confirm,
            cred: data.face_token ? { face_token: data.face_token } : cred,
            last_in: data.last_in,
            employee: data.employee,
          });
          touchConfirm();
          beep("error");
          return;
        }
        clearTimeout(confirmTimer.current);
        setConfirm(null);
        // Cada fichaje con PIN necesita la clave de nuevo.
        setPinOpen(false);
        pinTokenRef.current = null;
        setResult(data);
        beep(data.duplicate ? "error" : data.type);
        navigator.vibrate?.(data.duplicate ? 200 : 80);
        clearTimeout(resultTimer.current);
        resultTimer.current = setTimeout(() => setResult(null), RESULT_MS);
      } catch (e) {
        // Hora mal cargada: sigue en la pregunta para corregirla.
        if (extra?.action === "declare_out" && e.status === 400) {
          showError(e.message);
          touchConfirm();
          return;
        }
        clearTimeout(confirmTimer.current);
        setConfirm(null);
        // Permiso del PIN vencido: vuelve a la cámara.
        if (cred.pin && e.status === 403) {
          setPinOpen(false);
          pinTokenRef.current = null;
        }
        showError(e.message);
      } finally {
        setBusy(false);
      }
    },
    [showError, setEntry, touchConfirm]
  );

  const declareOut = useCallback(() => {
    if (!confirm || !isValidTime(entryRef.current)) return;
    const digits = entryRef.current;
    submit(confirm.cred, {
      action: "declare_out",
      exit_time: `${digits.slice(0, 2)}:${digits.slice(2)}`,
    });
  }, [confirm, submit]);

  const enrolledTimer = useRef(null);
  const closeEnrolled = useCallback(() => {
    clearTimeout(enrolledTimer.current);
    setEnrolled(null);
  }, []);

  const face = useFaceKiosk({
    enabled: deviceStatus === "ok",
    active:
      deviceStatus === "ok" &&
      !pinOpen &&
      !keyPrompt &&
      !result &&
      !confirm &&
      !busy &&
      !error &&
      !enrolled,
    onIdentify: (descriptor) => submit({ descriptor }),
    onEnrolled: (data) => {
      setEnrolled(data.employee);
      beep("in");
      navigator.vibrate?.(80);
      clearTimeout(enrolledTimer.current);
      enrolledTimer.current = setTimeout(() => setEnrolled(null), RESULT_MS + 1000);
    },
    onEnrollError: (e) => showError(e.message, 5000),
  });
  const faceUnavailable = face.status === "error";
  const enrollStage = face.enroll.stage;

  // El teclado del PIN se cierra solo si nadie lo usa.
  useEffect(() => {
    if (!pinOpen || confirm) return undefined;
    const id = setTimeout(closePin, PIN_IDLE_MS);
    return () => clearTimeout(id);
  }, [pinOpen, confirm, entry, closePin]);

  const onKeyUnlocked = useCallback((token) => {
    pinTokenRef.current = token;
    setKeyPrompt(false);
    setPinOpen(true);
  }, []);

  const press = useCallback(
    (key) => {
      if (busy || result || confirm?.kind === "early_out") return;
      if (confirm) touchConfirm();
      if (key === "back") {
        setEntry(entryRef.current.slice(0, -1));
        return;
      }
      if (key === "clear") {
        setEntry("");
        return;
      }
      if (entryRef.current.length >= PIN_LENGTH) return;
      const next = entryRef.current + key;
      setError(null);
      setEntry(next);
      if (!confirm && next.length === PIN_LENGTH) submit({ pin: next });
    },
    [busy, result, confirm, setEntry, submit, touchConfirm]
  );

  // Teclado físico (útil en una PC o para probar).
  useEffect(() => {
    const onKey = (e) => {
      // El registro de rostro y la clave de acceso manejan su propio teclado.
      if (enrollStage || showKeyRef.current) return;
      if (/^\d$/.test(e.key) && !pinOpen && !confirm && !result) {
        openPin();
        return;
      }
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Escape" && pinOpen && !entryRef.current && !confirm && !result)
        closePin();
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Enter" && confirm?.kind === "early_out")
        submit(confirm.cred, { action: "confirm_out" });
      else if (e.key === "Enter" && confirm?.kind === "missing_out") declareOut();
      else if (e.key === "Escape")
        result ? closeResult() : confirm ? cancelConfirm() : press("clear");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    press,
    result,
    confirm,
    closeResult,
    cancelConfirm,
    submit,
    declareOut,
    enrollStage,
    pinOpen,
    openPin,
    closePin,
  ]);

  useEffect(
    () => () => {
      clearTimeout(errorTimer.current);
      clearTimeout(resultTimer.current);
      clearTimeout(confirmTimer.current);
      clearTimeout(enrolledTimer.current);
    },
    []
  );

  const padDisabled = busy || deviceStatus !== "ok";
  const missingOut = confirm?.kind === "missing_out";
  // Sin cámara (o sin permiso) se ficha con PIN (pidiendo la clave si hace falta).
  const showKey =
    !enrollStage &&
    !missingOut &&
    !pinOpen &&
    (keyPrompt || (faceUnavailable && pinKeyRequired));
  showKeyRef.current = showKey;
  const showPad = !enrollStage && !showKey && (pinOpen || missingOut || faceUnavailable);
  const showVideo = !faceUnavailable && !showPad && !showKey && enrollStage !== "dni";
  const faceMessage = enrollStage ? face.hint : error || face.hint;

  return (
    <div
      className="fixed inset-0 flex flex-col bg-slate-50 text-slate-900 select-none overflow-hidden"
      style={{ touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <FullscreenButton />

      <header className="shrink-0 flex items-center gap-3 px-6 pt-5">
        <img
          src={`${window.location.origin}/logo.png`}
          alt=""
          className="size-12 rounded-xl object-cover ring-1 ring-slate-200"
        />
        <span className="text-2xl font-semibold tracking-tight text-slate-800">Gerardfil</span>
      </header>

      {deviceStatus === "denied" ? (
        <DeviceDenied />
      ) : deviceStatus === "offline" ? (
        <Offline />
      ) : (
        <div className="flex-1 flex flex-col landscape:flex-row items-center justify-center gap-10 landscape:gap-24 p-6">
          {missingOut ? (
            <MissingOutPanel
              confirm={confirm}
              digits={entry}
              error={error}
              busy={busy}
              onConfirm={declareOut}
              onSkip={() => submit(confirm.cred, { action: "skip_out" })}
              onCancel={cancelConfirm}
            />
          ) : enrollStage ? (
            <EnrollIntro stage={enrollStage} dni={face.enroll.dni} />
          ) : (
            <div className="flex flex-col items-center landscape:items-start">
              <div className="text-[96px] sm:text-[128px] leading-none font-light tabular-nums tracking-tight">
                {formatTime(now)}
              </div>
              <div className="mt-3 text-xl sm:text-2xl text-slate-500">{formatDate(now)}</div>
            </div>
          )}

          <div className="flex flex-col items-center w-full max-w-[420px]">
            {/* El video queda siempre montado para no cortar la cámara al cambiar de vista. */}
            <div
              className={cn(
                "relative w-full aspect-[4/3] rounded-3xl overflow-hidden bg-slate-900",
                !showVideo && "hidden"
              )}
            >
              <video
                ref={face.videoRef}
                playsInline
                muted
                className="absolute inset-0 size-full object-cover -scale-x-100"
              />
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div
                  className={cn(
                    "w-[46%] aspect-[3/4] rounded-[50%] border-4 transition-colors",
                    enrollStage ? "border-sky-400" : busy ? "border-emerald-400" : "border-white/60"
                  )}
                />
              </div>
              {face.status === "loading" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900/80 text-white">
                  <Loader2 className="size-10 animate-spin" />
                  <span className="text-lg">Preparando la cámara…</span>
                </div>
              )}
              {face.status === "ready" && (faceMessage || busy) && (
                <div className="absolute bottom-4 inset-x-4 text-center">
                  <span
                    className={cn(
                      "inline-block rounded-full px-5 py-2 text-xl font-medium",
                      error ? "bg-danger text-white" : "bg-black/60 text-white"
                    )}
                  >
                    {busy ? "Registrando…" : faceMessage}
                  </span>
                </div>
              )}
            </div>

            {showVideo && !enrollStage && (
              <div className="mt-5 grid grid-cols-2 gap-3 w-full">
                <BigButton variant="secondary" onPress={openPin} className="h-16 text-xl">
                  <KeyRound className="size-6" /> Usar PIN
                </BigButton>
                <BigButton
                  variant="secondary"
                  onPress={() => {
                    setError(null);
                    face.enroll.start();
                  }}
                  disabled={face.status !== "ready"}
                  className="h-16 text-xl"
                >
                  <UserPlus className="size-6" /> Nuevo rostro
                </BigButton>
              </div>
            )}

            {(enrollStage === "capture" || enrollStage === "sending") && (
              <EnrollProgress face={face} />
            )}

            {enrollStage === "dni" && <DniPanel enroll={face.enroll} />}

            {showKey && (
              <KeyPanel
                length={pinKeyLength}
                cameraOff={faceUnavailable}
                onUnlocked={onKeyUnlocked}
                onCancel={faceUnavailable ? null : closePin}
              />
            )}

            {showPad && (
              <>
                {faceUnavailable && !missingOut && (
                  <div className="mb-4 flex items-center gap-2 text-slate-500">
                    <CameraOff className="size-5" /> Cámara no disponible: fichá con tu PIN
                  </div>
                )}
                {!missingOut && (
                  <>
                    <div className="text-lg text-slate-500 h-7">
                      {error ? (
                        <span className="text-danger-dark font-semibold">{error}</span>
                      ) : busy ? (
                        "Registrando…"
                      ) : (
                        "Ingresá tu PIN"
                      )}
                    </div>

                    <div className={cn("flex gap-5 mt-5 mb-8", error && "kiosk-shake")}>
                      {Array.from({ length: PIN_LENGTH }).map((_, i) => (
                        <span
                          key={i}
                          className={cn(
                            "size-5 rounded-full border-2 transition-colors duration-100",
                            error
                              ? "border-danger bg-danger"
                              : i < entry.length
                                ? "border-slate-900 bg-slate-900"
                                : "border-slate-300 bg-transparent"
                          )}
                        />
                      ))}
                    </div>
                  </>
                )}

                <div className="grid grid-cols-3 gap-4 w-full max-w-[340px]">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                    <PadKey key={d} onPress={() => press(d)} disabled={padDisabled}>
                      {d}
                    </PadKey>
                  ))}
                  <PadKey
                    onPress={() => press("clear")}
                    disabled={busy || !entry}
                    variant="ghost"
                    label="Borrar todo"
                  >
                    <span className="text-base font-semibold">Borrar</span>
                  </PadKey>
                  <PadKey onPress={() => press("0")} disabled={padDisabled}>
                    0
                  </PadKey>
                  <PadKey
                    onPress={() => press("back")}
                    disabled={busy || !entry}
                    variant="ghost"
                    label="Borrar último dígito"
                  >
                    <Delete className="size-8" strokeWidth={1.75} />
                  </PadKey>
                </div>

                {pinOpen && !faceUnavailable && !missingOut && (
                  <BigButton
                    variant="ghost"
                    onPress={closePin}
                    className="mt-4 h-14 text-xl"
                  >
                    <ScanFace className="size-6" /> Fichar con la cara
                  </BigButton>
                )}
              </>
            )}

            {DEBUG && <FaceDebug face={face} />}
          </div>
        </div>
      )}

      <footer className="shrink-0 flex items-center justify-center gap-2 pb-4 pt-2 text-xs text-slate-400">
        Desarrollado por
        <img
          src={DOSMIL12_LOGO}
          alt="dosmil12.com"
          className="h-6 w-auto rounded"
        />
      </footer>

      {confirm?.kind === "early_out" && (
        <EarlyOutConfirm
          confirm={confirm}
          busy={busy}
          onConfirm={() => submit(confirm.cred, { action: "confirm_out" })}
          onCancel={cancelConfirm}
        />
      )}

      {result && <ResultOverlay result={result} onClose={closeResult} />}

      {enrolled && <EnrolledOverlay employee={enrolled} onClose={closeEnrolled} />}

      <style>{`
        @keyframes kiosk-shake {
          0%, 100% { transform: translateX(0); }
          20%, 60% { transform: translateX(-10px); }
          40%, 80% { transform: translateX(10px); }
        }
        .kiosk-shake { animation: kiosk-shake 0.35s ease-in-out; }
        @keyframes kiosk-pop {
          from { transform: scale(1.04); }
          to { transform: scale(1); }
        }
        .kiosk-pop { animation: kiosk-pop 0.18s ease-out; }
        /* El color del aviso se expande desde el centro en un círculo. */
        @keyframes kiosk-overlay-in {
          from { clip-path: circle(0% at 50% 50%); }
          to { clip-path: circle(75% at 50% 50%); }
        }
        .kiosk-overlay { animation: kiosk-overlay-in 0.8s cubic-bezier(0.4, 0, 0.2, 1) both; }
        @keyframes kiosk-icon-in {
          0% { opacity: 0; transform: scale(0.4) rotate(-12deg); }
          60% { opacity: 1; transform: scale(1.12) rotate(0); }
          100% { transform: scale(1); }
        }
        .kiosk-icon { animation: kiosk-icon-in 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) 0.38s both; }
        @keyframes kiosk-ring-out {
          0% { opacity: 0.55; transform: scale(0.8); }
          100% { opacity: 0; transform: scale(2.2); }
        }
        .kiosk-ring { animation: kiosk-ring-out 1s ease-out 0.6s both; }
        @keyframes kiosk-rise-in {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .kiosk-rise { animation: kiosk-rise-in 0.4s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
        @keyframes kiosk-fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .kiosk-shake, .kiosk-pop, .kiosk-icon, .kiosk-rise { animation: none; }
          .kiosk-overlay { animation: kiosk-fade-in 0.15s ease-out both; }
          .kiosk-ring { display: none; }
        }
      `}</style>
    </div>
  );
}

function BigButton({ children, onPress, disabled, variant = "primary", className }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault();
        if (!disabled) onPress();
      }}
      className={cn(
        "h-20 px-6 rounded-2xl text-2xl font-semibold outline-none whitespace-nowrap",
        "inline-flex items-center justify-center gap-3",
        "transition-transform duration-75 active:scale-[0.97] disabled:opacity-40",
        variant === "primary" && "bg-primary text-white active:brightness-110",
        variant === "secondary" && "bg-white text-slate-700 ring-1 ring-slate-300 active:bg-slate-100",
        variant === "ghost" && "text-slate-500 active:bg-slate-200/60",
        className
      )}
    >
      {children}
    </button>
  );
}

// Egreso a menos de 2 horas del ingreso.
function EarlyOutConfirm({ confirm, busy, onConfirm, onCancel }) {
  const lastIn = formatTime(new Date(confirm.last_in));
  return (
    <div className="kiosk-pop absolute inset-0 z-20 bg-slate-50 flex flex-col items-center justify-center text-center p-8">
      <Clock className="size-20 text-alert" strokeWidth={1.5} />
      <div className="mt-6 text-3xl sm:text-4xl font-bold">
        {confirm.employee?.first_name}, ya fichaste tu ingreso a las {lastIn}
      </div>
      <div className="mt-3 text-2xl text-slate-500">¿Querés registrar tu egreso ahora?</div>
      <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-2xl">
        <BigButton onPress={onConfirm} disabled={busy} className="sm:order-2">
          <LogOut className="size-7" /> Registrar egreso
        </BigButton>
        <BigButton variant="secondary" onPress={onCancel} disabled={busy}>
          Cancelar
        </BigButton>
      </div>
    </div>
  );
}

// Ingreso abierto hace más de 16 horas: se olvidó de fichar la salida.
function MissingOutPanel({ confirm, digits, error, busy, onConfirm, onSkip, onCancel }) {
  const lastIn = new Date(confirm.last_in);
  const valid = isValidTime(digits);
  return (
    <div className="flex flex-col items-center landscape:items-start text-center landscape:text-left max-w-md">
      <div className="text-3xl sm:text-4xl font-bold">
        {confirm.employee?.first_name}, no registraste tu egreso
      </div>
      <div className="mt-2 text-xl text-slate-500">
        Ingresaste el {formatShortDate(lastIn)} a las {formatTime(lastIn)}.
      </div>
      <div className="mt-6 text-2xl font-semibold">¿A qué hora saliste?</div>
      <div
        className={cn(
          "mt-3 text-7xl font-light tabular-nums tracking-tight",
          error ? "text-danger-dark kiosk-shake" : digits ? "text-slate-900" : "text-slate-300"
        )}
      >
        {timeDisplay(digits)}
      </div>
      <div className="h-7 mt-1 text-lg text-danger-dark font-semibold">{error}</div>
      <div className="mt-4 flex flex-col gap-3 w-full">
        <BigButton onPress={onConfirm} disabled={busy || !valid}>
          {busy ? "Registrando…" : "Confirmar y registrar ingreso"}
        </BigButton>
        <div className="flex gap-3">
          <BigButton variant="secondary" onPress={onSkip} disabled={busy} className="flex-1">
            No me acuerdo
          </BigButton>
          <BigButton variant="ghost" onPress={onCancel} disabled={busy}>
            Cancelar
          </BigButton>
        </div>
      </div>
    </div>
  );
}

function PadKey({ children, onPress, disabled, variant = "digit", label }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      // pointerdown en vez de click: responde apenas se toca y no deja foco.
      onPointerDown={(e) => {
        e.preventDefault();
        if (!disabled) onPress();
      }}
      className={cn(
        "h-20 sm:h-24 rounded-2xl flex items-center justify-center outline-none",
        "transition-transform duration-75 active:scale-95 disabled:active:scale-100",
        variant === "digit"
          ? "bg-white text-4xl font-medium shadow-sm ring-1 ring-slate-200 active:bg-slate-100 disabled:opacity-40"
          : "text-slate-500 active:bg-slate-200/60 disabled:opacity-30"
      )}
    >
      {children}
    </button>
  );
}

function ResultOverlay({ result, onClose }) {
  const isIn = result.type === "in";
  const name = result.employee?.first_name || "";
  const time = formatTime(new Date(result.punched_at));

  const theme = result.duplicate
    ? { bg: "bg-alert", text: "text-alert-dark", Icon: AlertTriangle }
    : isIn
      ? { bg: "bg-success", text: "text-white", Icon: LogIn }
      : { bg: "bg-primary", text: "text-white", Icon: LogOut };

  const title = result.duplicate
    ? `Ya registraste tu ${isIn ? "ingreso" : "egreso"}`
    : isIn
      ? "Ingreso registrado"
      : "Egreso registrado";

  const subtitle = result.duplicate
    ? `a las ${time}. No hace falta volver a fichar.`
    : isIn
      ? `¡${greeting(new Date(result.punched_at))}, ${name}!`
      : `¡Hasta luego, ${name}!`;

  return (
    <div
      role="status"
      aria-live="assertive"
      onPointerDown={onClose}
      className={cn(
        "kiosk-overlay absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-8",
        theme.bg,
        theme.text
      )}
    >
      <AnimatedIcon Icon={theme.Icon} />
      <div className="kiosk-rise mt-6 text-4xl sm:text-5xl font-bold" style={{ animationDelay: "520ms" }}>
        {title}
      </div>
      {!result.duplicate && (
        <div
          className="kiosk-rise mt-4 text-7xl sm:text-8xl font-light tabular-nums"
          style={{ animationDelay: "610ms" }}
        >
          {time}
        </div>
      )}
      <div
        className="kiosk-rise mt-4 text-2xl sm:text-3xl opacity-90"
        style={{ animationDelay: "700ms" }}
      >
        {subtitle}
      </div>
      {result.declared_out && (
        <div className="mt-6 text-xl opacity-90">
          Tu egreso del {formatShortDate(new Date(result.declared_out))} quedó cargado a las{" "}
          {formatTime(new Date(result.declared_out))}
        </div>
      )}
      {result.skipped_out && (
        <div className="mt-6 text-xl opacity-90">
          Tu egreso anterior queda pendiente: avisale a tu encargado
        </div>
      )}
      {result.duplicate && (
        <div className="mt-2 text-xl opacity-80">
          {result.employee?.first_name} {result.employee?.last_name}
        </div>
      )}

      <div className="absolute bottom-8 text-base opacity-70">Tocá para cerrar</div>
    </div>
  );
}

// Ícono de los avisos: entra con un pequeño rebote y un anillo que se expande.
function AnimatedIcon({ Icon }) {
  return (
    <div className="relative flex items-center justify-center">
      <span className="kiosk-ring absolute size-24 sm:size-28 rounded-full border-4 border-current" />
      <Icon className="kiosk-icon relative size-24 sm:size-28" strokeWidth={1.5} />
    </div>
  );
}

function EnrolledOverlay({ employee, onClose }) {
  return (
    <div
      role="status"
      aria-live="assertive"
      onPointerDown={onClose}
      className="kiosk-overlay absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-8 bg-success text-white"
    >
      <AnimatedIcon Icon={CheckCircle2} />
      <div className="kiosk-rise mt-6 text-4xl sm:text-5xl font-bold" style={{ animationDelay: "520ms" }}>
        Rostro registrado
      </div>
      <div className="kiosk-rise mt-4 text-3xl" style={{ animationDelay: "610ms" }}>
        {employee?.first_name} {employee?.last_name}
      </div>
      <div className="kiosk-rise mt-4 text-2xl opacity-90" style={{ animationDelay: "700ms" }}>
        Desde ahora podés fichar mirando a la cámara
      </div>
      <div className="absolute bottom-8 text-base opacity-70">Tocá para cerrar</div>
    </div>
  );
}

// Columna izquierda mientras se registra un rostro.
function EnrollIntro({ stage, dni }) {
  return (
    <div className="flex flex-col items-center landscape:items-start text-center landscape:text-left max-w-md">
      <UserPlus className="size-14 text-primary" strokeWidth={1.5} />
      <div className="mt-4 text-4xl font-bold">Registrar nuevo rostro</div>
      {stage === "dni" ? (
        <div className="mt-3 text-xl text-slate-500">
          Ingresá tu DNI. Tiene que estar cargado en tu legajo.
        </div>
      ) : (
        <>
          <div className="mt-3 text-xl text-slate-500">DNI {formatDni(dni)}</div>
          <div className="mt-6 text-xl text-slate-600">
            Seguí las indicaciones de la cámara: parpadear, girar la cabeza y mirar de frente.
          </div>
        </>
      )}
    </div>
  );
}

function DniPanel({ enroll }) {
  const { dni, setDni, startCapture, cancel } = enroll;
  const valid = dni.length >= 7;

  const press = useCallback(
    (key) => {
      if (key === "back") setDni((d) => d.slice(0, -1));
      else if (key === "clear") setDni("");
      else setDni((d) => (d.length < 8 ? d + key : d));
    },
    [setDni]
  );

  useEffect(() => {
    const onKey = (e) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Enter" && valid) startCapture();
      else if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, valid, startCapture, cancel]);

  return (
    <div className="flex flex-col items-center w-full max-w-[340px]">
      <div
        className={cn(
          "h-16 text-5xl font-light tabular-nums tracking-tight",
          dni ? "text-slate-900" : "text-slate-300"
        )}
      >
        {dni ? formatDni(dni) : "DNI"}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-4 w-full">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <PadKey key={d} onPress={() => press(d)}>
            {d}
          </PadKey>
        ))}
        <PadKey onPress={() => press("clear")} disabled={!dni} variant="ghost" label="Borrar todo">
          <span className="text-base font-semibold">Borrar</span>
        </PadKey>
        <PadKey onPress={() => press("0")}>0</PadKey>
        <PadKey onPress={() => press("back")} disabled={!dni} variant="ghost" label="Borrar último dígito">
          <Delete className="size-8" strokeWidth={1.75} />
        </PadKey>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 w-full">
        <BigButton variant="secondary" onPress={cancel} className="h-16 text-xl">
          Cancelar
        </BigButton>
        <BigButton onPress={startCapture} disabled={!valid} className="h-16 text-xl">
          Continuar
        </BigButton>
      </div>
    </div>
  );
}

// Clave de acceso para habilitar el PIN (PIN_KEY). Se valida en el servidor.
function KeyPanel({ length, cameraOff, onUnlocked, onCancel }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const keyRef = useRef("");
  const update = useCallback((value) => {
    keyRef.current = value;
    setKey(value);
  }, []);

  const send = useCallback(async () => {
    if (keyRef.current.length !== length || busy) return;
    setBusy(true);
    try {
      const data = await unlockPin(keyRef.current);
      onUnlocked(data.pin_token);
    } catch (e) {
      setError(e.message);
      update("");
      beep("error");
      navigator.vibrate?.(200);
    } finally {
      setBusy(false);
    }
  }, [busy, length, onUnlocked, update]);

  const press = useCallback(
    (k) => {
      if (busy) return;
      setError(null);
      if (k === "back") update(keyRef.current.slice(0, -1));
      else if (k === "clear") update("");
      else if (keyRef.current.length < length) {
        update(keyRef.current + k);
        // Como con el PIN: al completar los dígitos se envía sola.
        if (keyRef.current.length === length) send();
      }
    },
    [busy, length, update, send]
  );

  useEffect(() => {
    const onKey = (e) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Enter") send();
      else if (e.key === "Escape") onCancel?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, send, onCancel]);

  // Si nadie la completa, vuelve a la cámara.
  useEffect(() => {
    if (!onCancel) return undefined;
    const id = setTimeout(onCancel, PIN_IDLE_MS);
    return () => clearTimeout(id);
  }, [key, onCancel]);

  return (
    <div className="flex flex-col items-center w-full max-w-[340px]">
      {cameraOff && (
        <div className="mb-4 flex items-center gap-2 text-slate-500">
          <CameraOff className="size-5" /> Cámara no disponible
        </div>
      )}
      <div className="text-lg text-slate-500 h-7">
        {error ? (
          <span className="text-danger-dark font-semibold">{error}</span>
        ) : busy ? (
          "Verificando…"
        ) : (
          "Clave de acceso para usar el PIN"
        )}
      </div>
      <div className={cn("flex gap-5 mt-5 mb-8", error && "kiosk-shake")}>
        {Array.from({ length }).map((_, i) => (
          <span
            key={i}
            className={cn(
              "size-5 rounded-full border-2 transition-colors duration-100",
              error
                ? "border-danger bg-danger"
                : i < key.length
                  ? "border-slate-900 bg-slate-900"
                  : "border-slate-300 bg-transparent"
            )}
          />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-4 w-full">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <PadKey key={d} onPress={() => press(d)} disabled={busy}>
            {d}
          </PadKey>
        ))}
        <PadKey onPress={() => press("clear")} disabled={busy || !key} variant="ghost" label="Borrar todo">
          <span className="text-base font-semibold">Borrar</span>
        </PadKey>
        <PadKey onPress={() => press("0")} disabled={busy}>
          0
        </PadKey>
        <PadKey onPress={() => press("back")} disabled={busy || !key} variant="ghost" label="Borrar último dígito">
          <Delete className="size-8" strokeWidth={1.75} />
        </PadKey>
      </div>
      <div className={cn("mt-5 grid gap-3 w-full", onCancel ? "grid-cols-2" : "grid-cols-1")}>
        {onCancel && (
          <BigButton variant="secondary" onPress={onCancel} className="h-16 text-xl">
            Cancelar
          </BigButton>
        )}
        <BigButton onPress={send} disabled={busy || key.length !== length} className="h-16 text-xl">
          Continuar
        </BigButton>
      </div>
    </div>
  );
}

function ChecklistItem({ ok, children }) {
  return (
    <li className="flex items-center gap-2 text-lg">
      <CheckCircle2 className={cn("size-6", ok ? "text-success" : "text-slate-300")} />
      <span className={ok ? "text-slate-900" : "text-slate-500"}>{children}</span>
    </li>
  );
}

function EnrollProgress({ face }) {
  const { live, enroll } = face;
  const sending = enroll.stage === "sending";
  return (
    <div className="mt-5 w-full flex flex-col gap-4">
      <ul className="flex flex-col gap-2">
        {enroll.order.map((c) =>
          c === "blink" ? (
            <ChecklistItem key={c} ok={live?.blinks >= ENROLL_BLINKS}>
              Parpadear ({Math.min(live?.blinks || 0, ENROLL_BLINKS)}/{ENROLL_BLINKS})
            </ChecklistItem>
          ) : (
            <ChecklistItem key={c} ok={live?.turnedA && live?.turnedB}>
              Girar la cabeza a un lado y al otro
            </ChecklistItem>
          )
        )}
        <ChecklistItem ok={live?.spoofOk}>Cara real</ChecklistItem>
        <ChecklistItem ok={enroll.samples >= ENROLL_SAMPLES}>
          {sending ? "Registrando…" : `Capturas (${enroll.samples}/${ENROLL_SAMPLES})`}
        </ChecklistItem>
      </ul>
      {!sending && (
        <BigButton variant="secondary" onPress={enroll.cancel} className="h-14 text-xl">
          Cancelar
        </BigButton>
      )}
    </div>
  );
}

// Datos para calibrar el reconocimiento (/fichar?debug=1).
function FaceDebug({ face }) {
  const live = face.live;
  return (
    <div className="mt-5 w-full rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 space-y-3 select-text">
      <div>
        <div className="font-medium text-slate-800 mb-1">Cuadro actual</div>
        {live?.tracking ? (
          <div className="tabular-nums">
            real {pct(live.realAvg)} (mín. {pct(MIN_REAL)}) · vivo {pct(live.liveAvg)} (mín.{" "}
            {pct(MIN_LIVE)}) · parpadeos {live.blinks} · ojos {live.ear?.toFixed(2) ?? "–"} · giro{" "}
            {deg(live.yaw)}
          </div>
        ) : (
          <div>Sin cara</div>
        )}
        {face.loadError && <div className="text-danger-dark">{face.loadError}</div>}
      </div>
    </div>
  );
}

function DeviceDenied() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-4">
      <MonitorX className="size-16 text-slate-400" strokeWidth={1.5} />
      <div className="text-2xl font-semibold">Este dispositivo no está habilitado para fichar</div>
      <div className="text-lg text-slate-500 max-w-md">
        Pedile a un administrador que lo habilite.
      </div>
    </div>
  );
}

function Offline() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-4">
      <WifiOff className="size-16 text-slate-400" strokeWidth={1.5} />
      <div className="text-2xl font-semibold">Sin conexión con el sistema</div>
      <div className="text-lg text-slate-500 max-w-md">Reintentando automáticamente…</div>
    </div>
  );
}
