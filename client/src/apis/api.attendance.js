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
        // Con FormData el navegador arma el Content-Type (multipart) solo.
        ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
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

// Clave de acceso al PIN (PIN_KEY) -> { pin_token } para mandar con punch.
export const unlockPin = (key) =>
  request("/pin-unlock", { method: "POST", body: JSON.stringify({ key }) });

// extra: { action: "confirm_out" | "declare_out" | "skip_out", exit_time: "HH:MM", pin_token }
export const punch = (pin, extra = {}) =>
  request("/punch", { method: "POST", body: JSON.stringify({ pin, ...extra }) });

// --- Reconocimiento facial -------------------------------------------------
// photo: Blob JPEG de una de las capturas (queda en el legajo).
export const faceEnroll = (dni, descriptors, photo) => {
  const body = new FormData();
  body.append("dni", dni);
  body.append("descriptors", JSON.stringify(descriptors));
  body.append("photo", photo, "registro-facial.jpg");
  return request("/face/enroll", { method: "POST", body });
};
// body: { descriptor } o { face_token, action, exit_time } (mismas respuestas que punch)
export const facePunch = (body) =>
  request("/face/punch", { method: "POST", body: JSON.stringify(body) });
