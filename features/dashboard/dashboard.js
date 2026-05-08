import { getSlotCounts, renderParkingSlots } from "../parking-slots/parking-slots.js";

const RECENT_ACTIVITY_LIMIT = 4;
const DISTRIBUTION_SEGMENTS = [
  { key: "available", label: "Available" },
  { key: "occupied", label: "Occupied" },
  { key: "reserved", label: "Reserved" },
  { key: "maintenance", label: "Maintenance" },
];

let distributionIntroStarted = false;
let distributionIntroComplete = false;
let distributionAnimated = false;
let latestDistributionCounts = null;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setTextById(id, value) {
  const element = document.getElementById(id);

  if (element) {
    element.textContent = String(value);
  }
}

function formatTime(timestamp) {
  if (!timestamp) return "No timestamp";

  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return "Invalid time";
  }

  return new Intl.DateTimeFormat("en-PH", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function formatActionLabel(action) {
  const normalizedAction = String(action ?? "").trim().toLowerCase();

  if (normalizedAction === "entry") return "Entry";
  if (normalizedAction === "exit") return "Exit";
  if (normalizedAction === "reserve" || normalizedAction === "reserved") return "Reserve";

  return "Log";
}

function getActivityTitle(log) {
  const plateNumber = escapeHtml(log.plateNumber || "Unknown vehicle");
  const action = String(log.action ?? "").trim().toLowerCase();

  if (action === "entry") {
    return `${plateNumber} entered`;
  }

  if (action === "exit") {
    return `${plateNumber} exited`;
  }

  if (action === "reserve" || action === "reserved") {
    return `${plateNumber} reserved`;
  }

  return `${plateNumber} updated`;
}

function getActivityMeta(log) {
  const slotId = escapeHtml(log.slotId || "No slot");
  const vehicleType = escapeHtml(log.vehicleType || "Vehicle");
  const time = escapeHtml(formatTime(log.timestamp));

  return `${vehicleType} · Slot ${slotId} · ${time}`;
}

function getDistributionGradient(counts) {
  const total = counts.total || 0;
  let cursor = 0;

  if (total === 0) {
    return "rgba(113, 113, 122, 0.2) 0 100%";
  }

  return DISTRIBUTION_SEGMENTS.map((segment) => {
    const count = counts[segment.key] || 0;
    const start = cursor;
    const end = cursor + (count / total) * 100;

    cursor = end;

    return `var(--status-${segment.key}) ${start.toFixed(2)}% ${end.toFixed(2)}%`;
  }).join(", ");
}

function renderDistributionLoading(container) {
  container.innerHTML = `
    <div class="slot-distribution-loading" role="status">
      <span class="slot-distribution-spinner" aria-hidden="true"></span>
      <span>Loading distribution</span>
    </div>
  `;
}

function renderDistributionChart(container, counts) {
  const total = counts.total || 0;

  if (total === 0) {
    container.innerHTML = `
      <div class="slot-distribution-empty empty-state">
        <strong>No slot data</strong>
        <p>Add parking slots to see distribution.</p>
      </div>
    `;
    return;
  }

  const animateClass = distributionAnimated ? "" : " animate";
  distributionAnimated = true;

  const legend = DISTRIBUTION_SEGMENTS.map((segment) => {
    const count = counts[segment.key] || 0;
    const percentage = Math.round((count / total) * 100);

    return `
      <li class="slot-distribution-item">
        <span>
          <i class="slot-distribution-dot ${segment.key}" aria-hidden="true"></i>
          ${segment.label}
        </span>
        <strong>${count} <small>${percentage}%</small></strong>
      </li>
    `;
  }).join("");

  container.innerHTML = `
    <div class="slot-distribution-chart${animateClass}">
      <div
        class="slot-distribution-donut"
        style="--slot-distribution-gradient: ${getDistributionGradient(counts)};"
        aria-label="${total} total parking slots"
      >
        <div class="slot-distribution-center">
          <strong>${total}</strong>
          <span>Total slots</span>
        </div>
      </div>

      <ul class="slot-distribution-legend">
        ${legend}
      </ul>
    </div>
  `;
}

function renderSlotDistribution(counts) {
  const container = document.getElementById("slot-distribution");

  if (!(container instanceof HTMLElement)) {
    return;
  }

  latestDistributionCounts = counts;

  if (!distributionIntroStarted) {
    distributionIntroStarted = true;
    renderDistributionLoading(container);

    window.setTimeout(() => {
      distributionIntroComplete = true;
      renderSlotDistribution(latestDistributionCounts);
    }, 420);
    return;
  }

  if (!distributionIntroComplete) {
    return;
  }

  renderDistributionChart(container, counts);
}

export function renderDashboard(slots, logs) {
  const counts = getSlotCounts(slots);

  setTextById("kpi-total-slots", counts.total);
  setTextById("kpi-available-slots", counts.available);
  setTextById("kpi-occupied-slots", counts.occupied);
  setTextById("kpi-reserved-slots", counts.reserved);

  const dashboardGrid = document.getElementById("dashboard-parking-grid");
  const previewSlots = Array.isArray(slots) ? slots.slice(0, 6) : [];
  renderParkingSlots(dashboardGrid, previewSlots);
  renderRecentActivity(logs);
  renderSlotDistribution(counts);
}

export function renderRecentActivity(logs) {
  const container = document.getElementById("recent-activity-list");

  if (!(container instanceof HTMLElement)) {
    return;
  }

  if (!Array.isArray(logs) || logs.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>No recent activity</strong>
        <p>Vehicle entry and exit logs will appear here.</p>
      </div>
    `;
    return;
  }

  const recentLogs = logs.slice(0, RECENT_ACTIVITY_LIMIT);

  container.innerHTML = recentLogs
    .map((log) => {
      const action = String(log.action ?? "").trim().toLowerCase();
      const badgeLabel = escapeHtml(formatActionLabel(action));
      const title = getActivityTitle(log);
      const meta = getActivityMeta(log);

      return `
        <article class="activity-item">
          <div class="activity-content">
            <p class="activity-title">${title}</p>
            <p class="activity-meta">${meta}</p>
          </div>

          <span class="activity-badge ${escapeHtml(action)}">${badgeLabel}</span>
        </article>
      `;
    })
    .join("");
}
