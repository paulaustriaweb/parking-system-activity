import { ApiRequestError, getBackendSettings, updateBackendSettings } from "../../services/api.js";
import {
  getActiveVehicleTypeNames,
  getLocalSettings,
  normalizeSettings,
  saveLocalSettings,
} from "../../services/settings.js";

let activeTab = "facility";
let currentSettings = getLocalSettings();
const feedbackTimers = new Map();

function shouldUseLocalFallback(error) {
  return error instanceof ApiRequestError && (error.status === 0 || error.status >= 500);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatPeso(value) {
  return `\u20b1${Number(value || 0).toFixed(2)}`;
}

function validateRate(value) {
  if (!/^\d+(\.\d{1,2})?$/.test(String(value ?? "").trim()) || Number(value) <= 0) {
    throw new Error("Hourly rate must be positive with up to 2 decimals.");
  }
}

function validateVehicleTypes(vehicleTypes) {
  const names = new Set();

  if (!vehicleTypes.length) {
    throw new Error("Add at least one vehicle type.");
  }

  for (const type of vehicleTypes) {
    const key = type.name.trim().toLowerCase();

    if (!key || names.has(key)) {
      throw new Error("Vehicle type names must be unique.");
    }

    validateRate(type.hourlyRate);
    names.add(key);
  }
}

async function persistSettings(settings, feedbackKey) {
  const feedback = document.querySelector(`[data-settings-feedback="${feedbackKey}"]`);
  const nextSettings = normalizeSettings(settings);

  try {
    if (!Number.isInteger(nextSettings.minimumBillableHours) || nextSettings.minimumBillableHours < 1) {
      throw new Error("Minimum billable hours must be at least 1.");
    }

    if (!Number.isInteger(nextSettings.gracePeriodMinutes) || nextSettings.gracePeriodMinutes < 0) {
      throw new Error("Grace period minutes must be 0 or greater.");
    }

    validateVehicleTypes(nextSettings.vehicleTypes);

    const payload = await updateBackendSettings(nextSettings);
    currentSettings = normalizeSettings(payload.data.settings);
    saveLocalSettings(currentSettings);
    applySettings(currentSettings);

    if (feedback) {
      feedback.textContent = "Configuration saved.";
      feedback.className = "settings-feedback";
      scheduleFeedbackClear(feedback, feedbackKey);
    }

    return currentSettings;
  } catch (error) {
    if (!shouldUseLocalFallback(error)) {
      if (feedback) {
        feedback.textContent = error.message;
        feedback.className = "settings-feedback error";
      }
      return currentSettings;
    }

    currentSettings = saveLocalSettings(nextSettings);
    applySettings(currentSettings);

    if (feedback) {
      feedback.textContent = "Configuration saved locally.";
      feedback.className = "settings-feedback";
      scheduleFeedbackClear(feedback, feedbackKey);
    }

    return currentSettings;
  }
}

function scheduleFeedbackClear(element, key) {
  window.clearTimeout(feedbackTimers.get(key));
  feedbackTimers.set(
    key,
    window.setTimeout(() => {
      element.textContent = "";
      element.className = "settings-feedback";
    }, 4000)
  );
}

function renderVehicleTypeOptions(settings) {
  const types = getActiveVehicleTypeNames(settings);

  document.querySelectorAll("select[data-vehicle-type-select]").forEach((select) => {
    const currentValue = select.value;
    select.innerHTML = types
      .map((type) => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`)
      .join("");

    if (types.includes(currentValue)) {
      select.value = currentValue;
    }
  });
}

function renderVehicleTypes(settings) {
  const container = document.getElementById("vehicle-type-list");

  if (!(container instanceof HTMLElement)) {
    return;
  }

  container.innerHTML = settings.vehicleTypes
    .length === 0
    ? `<div class="configuration-note"><strong>No configured vehicle types</strong><span>Add a vehicle type to enable parking requests.</span></div>`
    : settings.vehicleTypes
    .map(
      (type, index) => `
        <div class="vehicle-type-row" data-vehicle-type-index="${index}">
          <input class="form-input" data-vehicle-type-name type="text" value="${escapeHtml(type.name)}" />
          <input class="form-input" data-vehicle-type-rate type="number" min="0.01" step="0.01" value="${Number(
            type.hourlyRate
          ).toFixed(2)}" />
          <span class="vehicle-type-rate">${formatPeso(type.hourlyRate)}</span>
          <label class="vehicle-type-active">
            <input data-vehicle-type-active type="checkbox" ${type.active ? "checked" : ""} />
            Active
          </label>
          <button class="secondary-button" data-vehicle-type-save type="button">Save</button>
          <button class="secondary-button" data-vehicle-type-deactivate type="button" ${
            type.active ? "" : "disabled"
          }>Deactivate</button>
        </div>
      `
    )
    .join("");
}

function applyTab() {
  document.querySelectorAll("[data-config-tab]").forEach((button) => {
    button.classList.toggle("active", button.dataset.configTab === activeTab);
  });

  document.querySelectorAll("[data-config-panel]").forEach((panel) => {
    panel.classList.toggle("active", panel.dataset.configPanel === activeTab);
  });
}

export async function loadSettings() {
  try {
    const settings = await getBackendSettings();
    currentSettings = saveLocalSettings(settings);
    return currentSettings;
  } catch (error) {
    console.warn(error.message);
    currentSettings = getLocalSettings();
    return currentSettings;
  }
}

export function applySettings(settings) {
  currentSettings = normalizeSettings(settings);
  renderVehicleTypeOptions(currentSettings);
  renderVehicleTypes(currentSettings);
  applyTab();

  const facilityForm = document.getElementById("facility-settings-form");
  const billingForm = document.getElementById("billing-settings-form");

  if (facilityForm instanceof HTMLFormElement) {
    facilityForm.elements.facilityName.value = currentSettings.facilityName;
    facilityForm.elements.facilityLocation.value = currentSettings.facilityLocation;
  }

  if (billingForm instanceof HTMLFormElement) {
    billingForm.elements.minimumBillableHours.value = currentSettings.minimumBillableHours;
    billingForm.elements.gracePeriodMinutes.value = currentSettings.gracePeriodMinutes;
  }
}

function getSlotCounts(slots) {
  const counts = {
    total: 0,
    available: 0,
    reserved: 0,
    maintenance: 0,
  };

  if (!Array.isArray(slots)) {
    return counts;
  }

  for (const slot of slots) {
    counts.total += 1;

    if (slot.status in counts) {
      counts[slot.status] += 1;
    }
  }

  return counts;
}

export function renderConfigurationSummary(container, settings, slots) {
  if (!(container instanceof HTMLElement) || !settings) {
    return;
  }

  const normalizedSettings = normalizeSettings(settings);
  const counts = getSlotCounts(slots);
  const activeTypes = normalizedSettings.vehicleTypes.filter((type) => type.active);
  const tabTitles = {
    facility: "Facility",
    billing: "Rates & Billing",
    "vehicle-types": "Vehicle Types",
    "parking-slots": "Parking Slots",
  };

  container.innerHTML = `
    <div class="panel-header">
      <div>
        <h3>${tabTitles[activeTab]}</h3>
        <p>Current configuration summary.</p>
      </div>
    </div>

    <div class="configuration-summary-list">
      <div><span>Facility</span><strong>${escapeHtml(normalizedSettings.facilityName)}</strong></div>
      <div><span>Location</span><strong>${escapeHtml(normalizedSettings.facilityLocation)}</strong></div>
      <div><span>Minimum hours</span><strong>${normalizedSettings.minimumBillableHours}</strong></div>
      <div><span>Grace period</span><strong>${normalizedSettings.gracePeriodMinutes}m</strong></div>
      <div><span>Active vehicle types</span><strong>${activeTypes.length}</strong></div>
      <div><span>Rate range</span><strong>${formatPeso(
        Math.min(...activeTypes.map((type) => type.hourlyRate), normalizedSettings.ratePerHour)
      )} - ${formatPeso(
        Math.max(...activeTypes.map((type) => type.hourlyRate), normalizedSettings.ratePerHour)
      )}</strong></div>
      <div><span>Total slots</span><strong>${counts.total}</strong></div>
      <div><span>Available</span><strong>${counts.available}</strong></div>
      <div><span>Reserved</span><strong>${counts.reserved}</strong></div>
      <div><span>Maintenance</span><strong>${counts.maintenance}</strong></div>
    </div>
  `;
}

export function bindSettingsForm({ onSaved } = {}) {
  document.querySelectorAll("[data-config-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      activeTab = button.dataset.configTab || "facility";
      applyTab();
      onSaved?.(currentSettings);
    });
  });

  const facilityForm = document.getElementById("facility-settings-form");
  const billingForm = document.getElementById("billing-settings-form");
  const vehicleTypeForm = document.getElementById("vehicle-type-form");
  const vehicleTypeList = document.getElementById("vehicle-type-list");

  facilityForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const settings = await persistSettings(
      {
        ...currentSettings,
        facilityName: facilityForm.elements.facilityName.value,
        facilityLocation: facilityForm.elements.facilityLocation.value,
      },
      "facility"
    );

    onSaved?.(settings);
  });

  billingForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!window.confirm("Save billing changes? This affects future fee calculations.")) {
      return;
    }

    const settings = await persistSettings(
      {
        ...currentSettings,
        minimumBillableHours: Number(billingForm.elements.minimumBillableHours.value),
        gracePeriodMinutes: Number(billingForm.elements.gracePeriodMinutes.value),
      },
      "billing"
    );

    onSaved?.(settings);
  });

  vehicleTypeForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!window.confirm("Save a new vehicle type and rate? This affects future fee calculations.")) {
      return;
    }

    try {
      const formData = new FormData(vehicleTypeForm);
      const vehicleTypes = [
        ...currentSettings.vehicleTypes,
        {
          name: String(formData.get("name") || "").trim(),
          hourlyRate: Number(formData.get("hourlyRate")),
          active: true,
        },
      ];

      const settings = await persistSettings({ ...currentSettings, vehicleTypes }, "vehicle-types");
      vehicleTypeForm.reset();
      onSaved?.(settings);
    } catch (error) {
      const feedback = document.querySelector('[data-settings-feedback="vehicle-types"]');

      if (feedback) {
        feedback.textContent = error.message;
        feedback.className = "settings-feedback error";
      }
    }
  });

  vehicleTypeList?.addEventListener("click", async (event) => {
    const button = event.target;

    if (!(button instanceof HTMLButtonElement)) {
      return;
    }

    const row = button.closest("[data-vehicle-type-index]");

    if (!(row instanceof HTMLElement)) {
      return;
    }

    const index = Number(row.dataset.vehicleTypeIndex);
    const vehicleTypes = [...currentSettings.vehicleTypes];
    const current = vehicleTypes[index];

    if (!current) {
      return;
    }

    if (button.matches("[data-vehicle-type-save]")) {
      if (!window.confirm("Save vehicle type changes? This may affect future fee calculations.")) {
        return;
      }

      vehicleTypes[index] = {
        name: row.querySelector("[data-vehicle-type-name]")?.value.trim(),
        hourlyRate: Number(row.querySelector("[data-vehicle-type-rate]")?.value),
        active: row.querySelector("[data-vehicle-type-active]")?.checked === true,
      };
    }

    if (button.matches("[data-vehicle-type-deactivate]")) {
      if (!window.confirm(`Deactivate ${current.name}? Drivers will no longer see this option.`)) {
        return;
      }

      vehicleTypes[index] = {
        ...current,
        active: false,
      };
    }

    try {
      validateVehicleTypes(vehicleTypes);
      const settings = await persistSettings({ ...currentSettings, vehicleTypes }, "vehicle-types");
      onSaved?.(settings);
    } catch (error) {
      const feedback = document.querySelector('[data-settings-feedback="vehicle-types"]');

      if (feedback) {
        feedback.textContent = error.message;
        feedback.className = "settings-feedback error";
      }
    }
  });
}
