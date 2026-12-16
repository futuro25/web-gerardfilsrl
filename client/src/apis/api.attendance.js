const BASE_URL = "/api/attendance/kiosk";
const KEY_STORAGE = "attendance_kiosk_key";

// La clave del dispositivo se carga una sola vez abriendo /fichar?clave=XXXX.
// Queda guardada en el navegador de la tablet y se saca de la URL.
export function readKioskKey() {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get("clave");
  if (fromUrl) {
    localStorage.setItem(KEY_STORAGE, fromUrl);
    params.delete("clave");
    const qs = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
  }
  return localStorage.getItem(KEY_STORAGE);
}

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "x-kiosk-key": localStorage.getItem(KEY_STORAGE) || "",
      },
    });
  } catch (e) {
    throw Object.assign(new Error("Sin conexión. Probá de nuevo"), { status: 0 });
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    // Sin respuesta JSON del backend (caído o reiniciando) = sin conexión.
    const message = json.error || "Sin conexión. Probá de nuevo";
    throw Object.assign(new Error(message), { status: json.error ? res.status : 0 });
  }
  return json;
}

export const checkKiosk = () => request("/check");

// extra: { action: "confirm_out" | "declare_out" | "skip_out", exit_time: "HH:MM" }
export const punch = (pin, extra = {}) =>
  request("/punch", { method: "POST", body: JSON.stringify({ pin, ...extra }) });
