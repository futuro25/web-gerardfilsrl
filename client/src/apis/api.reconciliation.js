const BASE_URL = "/api/reconciliation";

async function parse(res) {
  if (!res.ok) throw new Error("Error en la petición");
  const data = await res.json();
  if (data?.error) throw new Error(data.error);
  return data;
}

export const fetchReconciliation = async () => {
  const res = await fetch(BASE_URL, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });
  return parse(res);
};

export const runReconciliationAction = async (body) => {
  const res = await fetch(`${BASE_URL}/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parse(res);
};

export const undoReconciliationDecision = async (id) => {
  const res = await fetch(`${BASE_URL}/decisions/${id}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
  });
  return parse(res);
};
