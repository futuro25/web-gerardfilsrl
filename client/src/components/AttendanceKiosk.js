import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Delete,
  LogIn,
  LogOut,
  Maximize,
  Minimize,
  MonitorX,
  WifiOff,
} from "lucide-react";
import { cn } from "../utils/utils";
import { checkKiosk, punch, readKioskKey } from "../apis/api.attendance";

// Pantalla de fichaje para una tablet fija en planta.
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

  useEffect(() => {
    if (!readKioskKey()) {
      setDeviceStatus("denied");
      return;
    }
    let retry;
    const check = () =>
      checkKiosk()
        .then(() => setDeviceStatus("ok"))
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
    (message) => {
      clearTimeout(errorTimer.current);
      setError(message);
      setEntry("");
      beep("error");
      navigator.vibrate?.(200);
      errorTimer.current = setTimeout(() => setError(null), ERROR_MS);
    },
    [setEntry]
  );

  const submit = useCallback(
    async (pin, extra) => {
      setBusy(true);
      try {
        const data = await punch(pin, extra);
        setEntry("");
        setError(null);
        if (data.confirm) {
          setConfirm({ kind: data.confirm, pin, last_in: data.last_in, employee: data.employee });
          touchConfirm();
          beep("error");
          return;
        }
        clearTimeout(confirmTimer.current);
        setConfirm(null);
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
    submit(confirm.pin, {
      action: "declare_out",
      exit_time: `${digits.slice(0, 2)}:${digits.slice(2)}`,
    });
  }, [confirm, submit]);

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
      if (!confirm && next.length === PIN_LENGTH) submit(next);
    },
    [busy, result, confirm, setEntry, submit, touchConfirm]
  );

  // Teclado físico (útil en una PC o para probar).
  useEffect(() => {
    const onKey = (e) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Enter" && confirm?.kind === "early_out")
        submit(confirm.pin, { action: "confirm_out" });
      else if (e.key === "Enter" && confirm?.kind === "missing_out") declareOut();
      else if (e.key === "Escape")
        result ? closeResult() : confirm ? cancelConfirm() : press("clear");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, result, confirm, closeResult, cancelConfirm, submit, declareOut]);

  useEffect(
    () => () => {
      clearTimeout(errorTimer.current);
      clearTimeout(resultTimer.current);
      clearTimeout(confirmTimer.current);
    },
    []
  );

  const padDisabled = busy || deviceStatus !== "ok";
  const missingOut = confirm?.kind === "missing_out";

  return (
    <div
      className="fixed inset-0 flex flex-col bg-slate-50 text-slate-900 select-none overflow-hidden"
      style={{ touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <FullscreenButton />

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
              onSkip={() => submit(confirm.pin, { action: "skip_out" })}
              onCancel={cancelConfirm}
            />
          ) : (
            <div className="flex flex-col items-center landscape:items-start">
              <div className="text-[96px] sm:text-[128px] leading-none font-light tabular-nums tracking-tight">
                {formatTime(now)}
              </div>
              <div className="mt-3 text-xl sm:text-2xl text-slate-500">{formatDate(now)}</div>
            </div>
          )}

          <div className="flex flex-col items-center w-full max-w-[340px]">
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

            <div className="grid grid-cols-3 gap-4 w-full">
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
          </div>
        </div>
      )}

      {confirm?.kind === "early_out" && (
        <EarlyOutConfirm
          confirm={confirm}
          busy={busy}
          onConfirm={() => submit(confirm.pin, { action: "confirm_out" })}
          onCancel={cancelConfirm}
        />
      )}

      {result && <ResultOverlay result={result} onClose={closeResult} />}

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
        @media (prefers-reduced-motion: reduce) {
          .kiosk-shake, .kiosk-pop { animation: none; }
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
        "kiosk-pop absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-8",
        theme.bg,
        theme.text
      )}
    >
      <theme.Icon className="size-24 sm:size-28" strokeWidth={1.5} />
      <div className="mt-6 text-4xl sm:text-5xl font-bold">{title}</div>
      {!result.duplicate && (
        <div className="mt-4 text-7xl sm:text-8xl font-light tabular-nums">{time}</div>
      )}
      <div className="mt-4 text-2xl sm:text-3xl opacity-90">{subtitle}</div>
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
