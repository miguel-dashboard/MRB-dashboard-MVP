const API_BASE = "http://localhost:3001/api/recruit/applicants";

async function requestJson(url, options) {
  const response = await fetch(url, options);

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || `Error ${response.status} en ${url}`);
  }

  return response.json();
}

export function getRecruitApplicants() {
  return requestJson(API_BASE);
}

export async function getRecruitNetworkApplicants({ signal } = {}) {
  const params = new URLSearchParams({ modoRegistro: "red" });
  const result = await requestJson(`${API_BASE}?${params}`, { signal, cache: "no-store" });
  if (!Array.isArray(result) || result.some((item) => item?.modoRegistro !== "red")) {
    throw new Error("Recruit no devolvió una lista exclusiva de la red. Verifica que el backend de VIALO esté actualizado.");
  }
  return result;
}

export function updateRecruitApplicantStatus(applicantId, estado) {
  return requestJson(`${API_BASE}/${applicantId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ estado }),
  });
}

export function createRecruitApplicant(applicant) {
  return requestJson(API_BASE, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(applicant),
  });
}

export function updateRecruitApplicant(applicantId, payload) {
  return requestJson(`${API_BASE}/${applicantId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}
