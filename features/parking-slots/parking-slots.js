import {
  ApiRequestError,
  createParkingSlot,
  deleteParkingSlot,
  updateParkingSlot,
} from "../../services/api.js";
import { getActivityLogs, getSlots, saveSlots } from "../../services/storage.js";

const VALID_SLOT_STATUSES = new Set([
  "available",
  "occupied",
  "reserved",
  "maintenance",
]);

const EDITABLE_SLOT_STATUSES = ["available", "reserved", "maintenance"];
const ROWS_PER_PAGE = 10;

let managementFilters = {
  search: "",
  status: "all",
  zone: "all",
  page: 1,
};

let latestManagementSlots = [];
let managementMessage = null;
let overviewFilters = {
  search: "",
  status: "all",
  zone: "all",
};

let latestOverviewSlots = [];
let messageTimer = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizeStatus(status) {
  return VALID_SLOT_STATUSES.has(status) ? status : "maintenance";
}

function normalizeSlotId(value) {
  return String(value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

function normalizeZone(value) {
  return String(value ?? "").trim().toUpperCase();
}

function formatStatusLabel(status) {
  return normalizeStatus(status)
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function getSlotSubtext(slot) {
  if (!slot) return "No data";

  if (slot.status === "occupied") {
    return slot.plateNumber || "Occupied";
  }

  if (slot.status === "reserved") {
    return "Reserved slot";
  }

  if (slot.status === "maintenance") {
    return "Not available";
  }

  return "Ready for parking";
}

export function renderParkingSlots(container, slots) {
  if (!(container instanceof HTMLElement)) {
    return;
  }

  if (!Array.isArray(slots) || slots.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>No parking slots found</strong>
        <p>Reset the demo data or add slot records to continue.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = slots
    .map((slot) => {
      const status = normalizeStatus(slot.status);
      const statusLabel = formatStatusLabel(status);
      const slotId = escapeHtml(slot.id);
      const zone = escapeHtml(slot.zone || "General");
      const subtext = escapeHtml(getSlotSubtext(slot));

      return `
        <article class="parking-slot ${status}" data-slot-id="${slotId}">
          <div class="parking-slot-header">
            <div>
              <div class="parking-slot-id">${slotId}</div>
              <div class="parking-slot-zone">Zone ${zone}</div>
            </div>

            <span class="slot-badge ${status}">${statusLabel}</span>
          </div>

          <div class="parking-slot-body">
            <div class="parking-slot-status">${statusLabel}</div>
            <div class="parking-slot-plate">${subtext}</div>
          </div>

          <div class="parking-slot-line" aria-hidden="true"></div>
        </article>
      `;
    })
    .join("");
}

export function getSlotCounts(slots) {
  const counts = {
    total: 0,
    available: 0,
    occupied: 0,
    reserved: 0,
    maintenance: 0,
  };

  if (!Array.isArray(slots)) {
    return counts;
  }

  for (const slot of slots) {
    const status = normalizeStatus(slot.status);

    counts.total += 1;
    counts[status] += 1;
  }

  return counts;
}

export function findNextAvailableSlot(slots) {
  if (!Array.isArray(slots)) {
    return null;
  }

  return slots.find((slot) => slot.status === "available") ?? null;
}

export function findOccupiedSlotByPlate(slots, plateNumber) {
  const normalizedPlate = String(plateNumber ?? "").trim().toUpperCase();

  if (!Array.isArray(slots) || !normalizedPlate) {
    return null;
  }

  return (
    slots.find(
      (slot) =>
        slot.status === "occupied" &&
        String(slot.plateNumber ?? "").trim().toUpperCase() === normalizedPlate
    ) ?? null
  );
}

function getState(slots) {
  return {
    slots,
    logs: getActivityLogs(),
  };
}

function shouldUseLocalFallback(error) {
  return !(error instanceof ApiRequestError) || error.status === 0 || error.status >= 500;
}

function createLocalSlot({ id, zone, status }) {
  const slotId = normalizeSlotId(id);
  const slotZone = normalizeZone(zone);
  const slotStatus = normalizeStatus(String(status ?? "available").toLowerCase());
  const slots = getSlots();

  if (!slotId || !slotZone) {
    throw new Error("Slot ID and zone are required.");
  }

  if (slotStatus === "occupied") {
    throw new Error("Use vehicle entry to occupy a slot.");
  }

  if (slots.some((slot) => normalizeSlotId(slot.id) === slotId)) {
    throw new Error("A slot with this ID already exists.");
  }

  const nextSlots = [
    ...slots,
    {
      id: slotId,
      zone: slotZone,
      status: slotStatus,
      plateNumber: null,
      vehicleType: null,
      entryTime: null,
    },
  ];

  saveSlots(nextSlots);
  return getState(nextSlots);
}

function updateLocalSlot(id, { zone, status }) {
  const slotId = normalizeSlotId(id);
  const slotZone = normalizeZone(zone);
  const hasStatus = status !== undefined;
  const slotStatus = hasStatus ? normalizeStatus(String(status).toLowerCase()) : null;
  const slots = getSlots();
  const slot = slots.find((item) => normalizeSlotId(item.id) === slotId);

  if (!slot) {
    throw new Error("Slot was not found.");
  }

  if (slotStatus === "occupied") {
    throw new Error("Use vehicle entry to occupy a slot.");
  }

  if (slot.status === "occupied" && hasStatus) {
    throw new Error("Record vehicle exit before changing an occupied slot.");
  }

  const nextSlots = slots.map((item) =>
    normalizeSlotId(item.id) === slotId
      ? {
          ...item,
          zone: slotZone || item.zone,
          status: slotStatus || item.status,
        }
      : item
  );

  saveSlots(nextSlots);
  return getState(nextSlots);
}

function deleteLocalSlot(id) {
  const slotId = normalizeSlotId(id);
  const slots = getSlots();
  const slot = slots.find((item) => normalizeSlotId(item.id) === slotId);

  if (!slot) {
    throw new Error("Slot was not found.");
  }

  if (slot.status === "occupied") {
    throw new Error("Occupied slots cannot be deleted.");
  }

  const nextSlots = slots.filter((item) => normalizeSlotId(item.id) !== slotId);

  saveSlots(nextSlots);
  return getState(nextSlots);
}

async function runWithFallback(backendAction, localAction) {
  try {
    const payload = await backendAction();
    return payload.data.state;
  } catch (error) {
    if (!shouldUseLocalFallback(error)) {
      throw error;
    }

    return localAction();
  }
}

function getFilteredSlots(slots) {
  return slots.filter((slot) => {
    const slotId = normalizeSlotId(slot.id);
    const zone = normalizeZone(slot.zone);
    const status = normalizeStatus(slot.status);
    const matchesSearch = !managementFilters.search || slotId.includes(managementFilters.search);
    const matchesStatus = managementFilters.status === "all" || status === managementFilters.status;
    const matchesZone = managementFilters.zone === "all" || zone === managementFilters.zone;

    return matchesSearch && matchesStatus && matchesZone;
  });
}

function getZoneOptions(slots) {
  return [...new Set(slots.map((slot) => normalizeZone(slot.zone)).filter(Boolean))].sort();
}

function getOverviewSlots(slots) {
  return slots.filter((slot) => {
    const slotId = normalizeSlotId(slot.id);
    const zone = normalizeZone(slot.zone);
    const status = normalizeStatus(slot.status);
    const matchesSearch = !overviewFilters.search || slotId.includes(overviewFilters.search);
    const matchesStatus = overviewFilters.status === "all" || status === overviewFilters.status;
    const matchesZone = overviewFilters.zone === "all" || zone === overviewFilters.zone;

    return matchesSearch && matchesStatus && matchesZone;
  });
}

function getPageCount(totalRows) {
  return Math.max(1, Math.ceil(totalRows / ROWS_PER_PAGE));
}

function renderStatusOptions(selectedStatus) {
  return EDITABLE_SLOT_STATUSES.map(
    (status) =>
      `<option value="${status}" ${status === selectedStatus ? "selected" : ""}>
        ${formatStatusLabel(status)}
      </option>`
  ).join("");
}

export function renderParkingSlotOverview(container, slots) {
  latestOverviewSlots = Array.isArray(slots) ? slots : [];
  renderParkingSlots(container, getOverviewSlots(latestOverviewSlots));
}

export function renderParkingSlotFilters(container, slots) {
  if (!(container instanceof HTMLElement)) {
    return;
  }

  const zones = getZoneOptions(Array.isArray(slots) ? slots : []);

  container.innerHTML = `
    <input
      class="form-input"
      id="parking-slot-search"
      type="search"
      placeholder="Search slot ID"
      value="${escapeHtml(overviewFilters.search)}"
    />
    <select class="form-input" id="parking-slot-status-filter">
      <option value="all">All statuses</option>
      ${[...VALID_SLOT_STATUSES].map(
        (status) =>
          `<option value="${status}" ${
            status === overviewFilters.status ? "selected" : ""
          }>${formatStatusLabel(status)}</option>`
      ).join("")}
    </select>
    <select class="form-input" id="parking-slot-zone-filter">
      <option value="all">All zones</option>
      ${zones.map(
        (zone) =>
          `<option value="${escapeHtml(zone)}" ${
            zone === overviewFilters.zone ? "selected" : ""
          }>Zone ${escapeHtml(zone)}</option>`
      ).join("")}
    </select>
  `;
}

export function bindParkingSlotFilters() {
  const controls = document.getElementById("parking-slot-filters");
  const grid = document.getElementById("parking-slots-grid");

  if (!(controls instanceof HTMLElement) || !(grid instanceof HTMLElement)) {
    return;
  }

  controls.addEventListener("input", (event) => {
    if (!(event.target instanceof HTMLInputElement) || event.target.id !== "parking-slot-search") {
      return;
    }

    overviewFilters.search = normalizeSlotId(event.target.value);
    renderParkingSlotOverview(grid, latestOverviewSlots);
  });

  controls.addEventListener("change", (event) => {
    const target = event.target;

    if (!(target instanceof HTMLSelectElement)) {
      return;
    }

    if (target.id === "parking-slot-status-filter") {
      overviewFilters.status = target.value;
    }

    if (target.id === "parking-slot-zone-filter") {
      overviewFilters.zone = target.value;
    }

    renderParkingSlotOverview(grid, latestOverviewSlots);
  });
}

export function renderSlotManagement(container, slots) {
  if (!(container instanceof HTMLElement)) {
    return;
  }

  latestManagementSlots = Array.isArray(slots) ? slots : [];

  const zones = getZoneOptions(latestManagementSlots);
  const filteredSlots = getFilteredSlots(latestManagementSlots);
  const pageCount = getPageCount(filteredSlots.length);
  managementFilters.page = Math.min(managementFilters.page, pageCount);

  const startIndex = (managementFilters.page - 1) * ROWS_PER_PAGE;
  const visibleSlots = filteredSlots.slice(startIndex, startIndex + ROWS_PER_PAGE);

  container.innerHTML = `
    <div class="slot-management-header">
      <div>
        <h4>Parking Slot Setup</h4>
        <p>Add slots, update availability, and remove unused spaces.</p>
      </div>
    </div>

    <form class="slot-management-form" id="add-slot-form">
      <input class="form-input" name="id" type="text" placeholder="Slot ID" required />
      <input class="form-input" name="zone" type="text" placeholder="Zone" required />
      <select class="form-input" name="status">
        ${EDITABLE_SLOT_STATUSES.map(
          (status) => `<option value="${status}">${formatStatusLabel(status)}</option>`
        ).join("")}
      </select>
      <button class="primary-button" type="submit">Add Slot</button>
    </form>

    <div class="slot-management-toolbar">
      <input
        class="form-input"
        id="slot-search"
        type="search"
        placeholder="Search slot ID"
        value="${escapeHtml(managementFilters.search)}"
      />
      <select class="form-input" id="slot-status-filter">
        <option value="all">All statuses</option>
        ${[...VALID_SLOT_STATUSES].map(
          (status) =>
            `<option value="${status}" ${
              status === managementFilters.status ? "selected" : ""
            }>${formatStatusLabel(status)}</option>`
        ).join("")}
      </select>
      <select class="form-input" id="slot-zone-filter">
        <option value="all">All zones</option>
        ${zones.map(
          (zone) =>
            `<option value="${escapeHtml(zone)}" ${
              zone === managementFilters.zone ? "selected" : ""
            }>Zone ${escapeHtml(zone)}</option>`
        ).join("")}
      </select>
    </div>

    <div class="slot-management-table-wrap">
      <table class="slot-management-table">
        <thead>
          <tr>
            <th>Slot</th>
            <th>Zone</th>
            <th>Status</th>
            <th>PLATE NUMBER</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${
            visibleSlots.length === 0
              ? `<tr class="slot-management-empty">
                  <td colspan="5">No slots match the current filters.</td>
                </tr>`
              : visibleSlots
                  .map((slot) => {
          const status = normalizeStatus(slot.status);
          const slotId = escapeHtml(slot.id);
          const zone = escapeHtml(slot.zone || "");
          const isOccupied = status === "occupied";

          return `
            <tr data-slot-id="${slotId}">
              <td><strong>${slotId}</strong></td>
              <td><input class="form-input" data-slot-zone type="text" value="${zone}" /></td>
              <td>
                ${
                  isOccupied
                    ? `<span class="slot-badge occupied">Occupied</span>`
                    : `<select class="form-input" data-slot-status>${renderStatusOptions(status)}</select>`
                }
              </td>
              <td>${escapeHtml(slot.plateNumber || "-")}</td>
              <td class="slot-management-actions">
                <button class="secondary-button" data-slot-save type="button">Save</button>
              <button class="secondary-button destructive-button" data-slot-delete type="button" ${
                isOccupied ? "disabled" : ""
              }>Delete</button>
              </td>
            </tr>
          `;
                  })
                  .join("")
          }
        </tbody>
      </table>
    </div>

    <div class="slot-management-footer">
      <span>Page ${managementFilters.page} of ${pageCount} &middot; ${filteredSlots.length} slots</span>
      <div class="slot-management-pagination">
        <button class="secondary-button" data-slot-page="prev" type="button" ${
          managementFilters.page <= 1 ? "disabled" : ""
        }>Previous</button>
        <button class="secondary-button" data-slot-page="next" type="button" ${
          managementFilters.page >= pageCount ? "disabled" : ""
        }>Next</button>
      </div>
    </div>

    <div class="slot-management-feedback ${managementMessage?.type || ""}" id="slot-management-feedback" role="status">
      ${escapeHtml(managementMessage?.text || "")}
    </div>
  `;
}

export function bindSlotManagement({ onChange } = {}) {
  const container = document.getElementById("slot-management");

  if (!(container instanceof HTMLElement)) {
    return;
  }

  function showMessage(message, type = "success") {
    managementMessage = { text: message, type };
    renderSlotManagement(container, latestManagementSlots);

    window.clearTimeout(messageTimer);

    if (type !== "error") {
      messageTimer = window.setTimeout(() => {
        managementMessage = null;
        renderSlotManagement(container, latestManagementSlots);
      }, 4000);
    }
  }

  function resetPageAndRender() {
    managementFilters.page = 1;
    managementMessage = null;
    renderSlotManagement(container, latestManagementSlots);
  }

  container.addEventListener("input", (event) => {
    if (!(event.target instanceof HTMLInputElement) || event.target.id !== "slot-search") {
      return;
    }

    managementFilters.search = normalizeSlotId(event.target.value);
    resetPageAndRender();
  });

  container.addEventListener("change", (event) => {
    const target = event.target;

    if (!(target instanceof HTMLSelectElement)) {
      return;
    }

    if (target.id === "slot-status-filter") {
      managementFilters.status = target.value;
      resetPageAndRender();
    }

    if (target.id === "slot-zone-filter") {
      managementFilters.zone = target.value;
      resetPageAndRender();
    }
  });

  container.addEventListener("submit", async (event) => {
    if (!(event.target instanceof HTMLFormElement) || event.target.id !== "add-slot-form") {
      return;
    }

    event.preventDefault();

    const formData = new FormData(event.target);

    try {
      const state = await runWithFallback(
        () =>
          createParkingSlot({
            id: formData.get("id"),
            zone: formData.get("zone"),
            status: formData.get("status"),
          }),
        () =>
          createLocalSlot({
            id: formData.get("id"),
            zone: formData.get("zone"),
            status: formData.get("status"),
          })
      );

      event.target.reset();
      managementMessage = { text: "Slot added.", type: "success" };
      onChange?.(state);
    } catch (error) {
      showMessage(error.message, "error");
    }
  });

  container.addEventListener("click", async (event) => {
    const button = event.target;

    if (!(button instanceof HTMLButtonElement)) {
      return;
    }

    if (button.matches("[data-slot-page]")) {
      const direction = button.dataset.slotPage;
      const filteredSlots = getFilteredSlots(latestManagementSlots);
      const pageCount = getPageCount(filteredSlots.length);

      managementFilters.page += direction === "next" ? 1 : -1;
      managementFilters.page = Math.min(Math.max(1, managementFilters.page), pageCount);
      managementMessage = null;
      renderSlotManagement(container, latestManagementSlots);
      return;
    }

    const row = button.closest("[data-slot-id]");

    if (!(row instanceof HTMLElement)) {
      return;
    }

    const slotId = row.dataset.slotId;
    const zone = row.querySelector("[data-slot-zone]")?.value;
    const status = row.querySelector("[data-slot-status]")?.value;

    try {
      let state;

      if (button.matches("[data-slot-save]")) {
        state = await runWithFallback(
          () => updateParkingSlot(slotId, { zone, status }),
          () => updateLocalSlot(slotId, { zone, status })
        );
        managementMessage = { text: "Slot updated.", type: "success" };
      }

      if (button.matches("[data-slot-delete]")) {
        if (!window.confirm(`Delete slot ${slotId}? This cannot be undone.`)) {
          return;
        }

        state = await runWithFallback(
          () => deleteParkingSlot(slotId),
          () => deleteLocalSlot(slotId)
        );
        managementMessage = { text: "Slot deleted.", type: "success" };
      }

      if (state) {
        onChange?.(state);
      }
    } catch (error) {
      showMessage(error.message, "error");
    }
  });
}
