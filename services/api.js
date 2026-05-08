const BACKEND_URL = "http://localhost:3001";
const AUTH_TOKEN_KEY = "parkflow.authToken";

export class ApiRequestError extends Error {
  constructor(message, { status = 0, code = "API_ERROR" } = {}) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

async function parseJsonResponse(response) {
  try {
    return await response.json();
  } catch {
    throw new ApiRequestError("Backend returned an unreadable response.", {
      status: response.status,
    });
  }
}

async function safeFetchJson(path, options = {}) {
  let response;
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  try {
    response = await fetch(`${BACKEND_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiRequestError("Backend is offline or unreachable.");
  }

  const payload = await parseJsonResponse(response);

  if (!response.ok) {
    throw new ApiRequestError(payload?.message || `Backend request failed with ${response.status}.`, {
      status: response.status,
      code: payload?.error,
    });
  }

  return payload;
}

export function getAuthToken() {
  return localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
    return;
  }

  localStorage.removeItem(AUTH_TOKEN_KEY);
}

async function postJson(path, body) {
  return safeFetchJson(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body ?? {}),
  });
}

async function patchJson(path, body) {
  return safeFetchJson(path, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body ?? {}),
  });
}

async function deleteJson(path) {
  return safeFetchJson(path, {
    method: "DELETE",
  });
}

export async function getBackendState() {
  const payload = await safeFetchJson("/api/state");
  const state = payload?.data;

  if (!Array.isArray(state?.slots) || !Array.isArray(state?.logs)) {
    throw new Error("Backend state response is invalid.");
  }

  return state;
}

export async function loginAdmin({ username, password }) {
  const payload = await postJson("/api/auth/login", { username, password });
  setAuthToken(payload.data.token);
  return payload.data.admin;
}

export async function logoutAdmin() {
  try {
    await postJson("/api/auth/logout");
  } finally {
    setAuthToken(null);
  }
}

export async function getCurrentAdmin() {
  const payload = await safeFetchJson("/api/auth/me");
  return payload.data.admin;
}

export async function createVehicleEntry({ plateNumber, vehicleType }) {
  return postJson("/api/entries", { plateNumber, vehicleType });
}

export async function createVehicleExit({ plateNumber }) {
  return postJson("/api/exits", { plateNumber });
}

export async function resetBackendDemoData() {
  return postJson("/api/reset-demo-data");
}

export async function createParkingSlot({ id, zone, status }) {
  return postJson("/api/slots", { id, zone, status });
}

export async function updateParkingSlot(id, { zone, status }) {
  return patchJson(`/api/slots/${encodeURIComponent(id)}`, { zone, status });
}

export async function deleteParkingSlot(id) {
  return deleteJson(`/api/slots/${encodeURIComponent(id)}`);
}

export async function getBackendSettings() {
  const payload = await safeFetchJson("/api/settings");
  return payload.data;
}

export async function updateBackendSettings(settings) {
  return patchJson("/api/settings", settings);
}
