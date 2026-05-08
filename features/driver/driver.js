const API_URL = "http://localhost:3001";

let latestSettings = null;
const feedbackTimers = new Map();

function formatPeso(value) {
  return `\u20b1${Number(value || 0).toFixed(2)}`;
}

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.message || "Request failed.");
  }

  return payload.data;
}

function setFeedback(id, message, type = "success") {
  const element = document.getElementById(id);

  if (element) {
    element.textContent = message;
    element.className = `driver-feedback ${type}`;

    window.clearTimeout(feedbackTimers.get(id));

    if (type !== "error") {
      feedbackTimers.set(
        id,
        window.setTimeout(() => {
          element.textContent = "";
          element.className = "driver-feedback";
        }, 4000)
      );
    }
  }
}

function renderAvailability(availability) {
  const container = document.getElementById("availability-summary");

  if (!container) return;

  container.innerHTML = ["total", "available", "occupied", "reserved", "maintenance"]
    .map(
      (key) => `
        <div class="driver-summary-card">
          <span>${key.charAt(0).toUpperCase() + key.slice(1)}</span>
          <strong>${availability[key] ?? 0}</strong>
        </div>
      `
    )
    .join("");
}

function renderSettings(settings) {
  latestSettings = settings;
  document.getElementById("facility-name").textContent = settings.facilityName;
  document.getElementById("facility-location").textContent = settings.facilityLocation;

  const vehicleTypeSelect = document.getElementById("driver-vehicle-type");
  vehicleTypeSelect.innerHTML = settings.vehicleTypes.length
    ? settings.vehicleTypes.map((type) => `<option value="${type.name}">${type.name}</option>`).join("")
    : `<option value="">No vehicle types configured</option>`;

  document.getElementById("driver-rates").innerHTML = `
    <div class="driver-rate-row">
      <span>Minimum billable hours</span>
      <strong>${settings.minimumBillableHours}</strong>
    </div>
    <div class="driver-rate-row">
      <span>Grace period</span>
      <strong>${settings.gracePeriodMinutes}m</strong>
    </div>
    ${
      settings.vehicleTypes.length
        ? settings.vehicleTypes
            .map(
              (type) => `
          <div class="driver-rate-row">
            <span>${type.name}</span>
            <strong>${formatPeso(type.hourlyRate)} / hr</strong>
          </div>
        `
            )
            .join("")
        : `<div class="driver-empty-state">No configured vehicle types are available.</div>`
    }
  `;
}

function renderTicket(ticket) {
  const container = document.getElementById("assigned-ticket");
  container.hidden = false;
  container.innerHTML = `
    <strong>Assigned Slot ${ticket.slotId}</strong>
    <div class="driver-ticket-grid">
      <div><span>Plate</span><strong>${ticket.plateNumber}</strong></div>
      <div><span>Vehicle</span><strong>${ticket.vehicleType}</strong></div>
      <div><span>Entry Time</span><strong>${new Date(ticket.entryTime).toLocaleString()}</strong></div>
    </div>
  `;
}

function renderPaymentSummary(session, paid = false) {
  const container = document.getElementById("payment-summary");
  container.hidden = false;
  container.innerHTML = `
    <strong>${paid ? "Payment marked paid" : "Active Session"}</strong>
    <div class="driver-ticket-grid">
      <div><span>Plate</span><strong>${session.plateNumber}</strong></div>
      <div><span>Slot</span><strong>${session.slotId}</strong></div>
      <div><span>Duration</span><strong>${session.durationLabel}</strong></div>
      <div><span>Fee</span><strong>${session.formattedFee}</strong></div>
    </div>
    ${
      paid
        ? ""
        : `<button class="primary-button" id="mark-paid-button" type="button" data-plate="${session.plateNumber}">
            Mark as Paid
          </button>`
    }
  `;
}

async function refreshPublicData() {
  const [availability, settings] = await Promise.all([
    request("/api/public/availability"),
    request("/api/public/settings"),
  ]);

  renderAvailability(availability);
  renderSettings(settings);
}

function bindForms() {
  document.getElementById("parking-request-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(event.target);

    try {
      const data = await request("/api/public/parking-request", {
        method: "POST",
        body: JSON.stringify({
          plateNumber: formData.get("plateNumber"),
          vehicleType: formData.get("vehicleType"),
        }),
      });
      renderTicket(data.ticket);
      renderAvailability(data.availability);
      setFeedback("request-feedback", "Slot assigned.");
      event.target.reset();
    } catch (error) {
      setFeedback("request-feedback", error.message, "error");
    }
  });

  document.getElementById("payment-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(event.target);

    try {
      const session = await request(
        `/api/public/parking-session/${encodeURIComponent(formData.get("plateNumber"))}`
      );
      renderPaymentSummary(session);
      setFeedback("payment-feedback", "Session found.");
    } catch (error) {
      setFeedback("payment-feedback", error.message, "error");
    }
  });

  document.getElementById("payment-summary").addEventListener("click", async (event) => {
    const button = event.target;

    if (!(button instanceof HTMLButtonElement) || button.id !== "mark-paid-button") {
      return;
    }

    if (!window.confirm("Mark this session as paid and free the slot?")) {
      return;
    }

    try {
      const data = await request("/api/public/mock-payment", {
        method: "POST",
        body: JSON.stringify({
          plateNumber: button.dataset.plate,
        }),
      });
      renderPaymentSummary(data.paid, true);
      renderAvailability(data.availability);
      setFeedback("payment-feedback", "Payment completed. Slot released.");
    } catch (error) {
      setFeedback("payment-feedback", error.message, "error");
    }
  });
}

async function boot() {
  try {
    await refreshPublicData();
    bindForms();
  } catch (error) {
    setFeedback("request-feedback", "Driver portal backend is unavailable.", "error");
  }
}

document.addEventListener("DOMContentLoaded", boot);
