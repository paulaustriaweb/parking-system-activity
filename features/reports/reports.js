const ROWS_PER_PAGE = 10;

let reportFilters = {
  search: "",
  action: "all",
  date: "",
  page: 1,
};

let latestLogs = [];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizeAction(action) {
  const normalizedAction = String(action ?? "").trim().toLowerCase();

  if (normalizedAction === "entry") return "entry";
  if (normalizedAction === "exit") return "exit";
  if (normalizedAction === "reserve" || normalizedAction === "reserved") return "reserve";

  return "log";
}

function formatActionLabel(action) {
  const normalizedAction = normalizeAction(action);

  if (normalizedAction === "entry") return "Entry";
  if (normalizedAction === "exit") return "Exit";
  if (normalizedAction === "reserve") return "Reserve";

  return "Log";
}

function formatDateTime(timestamp) {
  if (!timestamp) return "No timestamp";

  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return "Invalid time";
  }

  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatFee(value) {
  const fee = Number(value || 0);

  return fee > 0 ? `\u20b1${fee.toFixed(2)}` : "-";
}

function getLogDateValue(timestamp) {
  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toISOString().slice(0, 10);
}

function getFilteredLogs(logs) {
  return logs.filter((log) => {
    const action = normalizeAction(log.action);
    const plateNumber = String(log.plateNumber || "").toUpperCase();
    const matchesSearch = !reportFilters.search || plateNumber.includes(reportFilters.search);
    const matchesAction = reportFilters.action === "all" || action === reportFilters.action;
    const matchesDate = !reportFilters.date || getLogDateValue(log.timestamp) === reportFilters.date;

    return matchesSearch && matchesAction && matchesDate;
  });
}

function getSummary(logs) {
  return logs.reduce(
    (summary, log) => {
      const action = normalizeAction(log.action);

      summary.totalLogs += 1;

      if (action === "entry") summary.totalEntries += 1;
      if (action === "exit") summary.totalExits += 1;

      summary.totalFees += Number(log.fee || 0);

      return summary;
    },
    {
      totalLogs: 0,
      totalEntries: 0,
      totalExits: 0,
      totalFees: 0,
    }
  );
}

function renderSummary(logs) {
  const container = document.getElementById("report-summary-grid");

  if (!(container instanceof HTMLElement)) {
    return;
  }

  const summary = getSummary(logs);

  container.innerHTML = `
    <article class="report-summary-card">
      <span>Total Logs</span>
      <strong>${summary.totalLogs}</strong>
    </article>
    <article class="report-summary-card">
      <span>Total Entries</span>
      <strong>${summary.totalEntries}</strong>
    </article>
    <article class="report-summary-card">
      <span>Total Exits</span>
      <strong>${summary.totalExits}</strong>
    </article>
    <article class="report-summary-card">
      <span>Total Fees Collected</span>
      <strong>${formatFee(summary.totalFees)}</strong>
    </article>
  `;
}

function renderPagination(filteredLogs) {
  const pageInfo = document.getElementById("report-page-info");
  const previousButton = document.getElementById("report-prev-page");
  const nextButton = document.getElementById("report-next-page");
  const pageCount = Math.max(1, Math.ceil(filteredLogs.length / ROWS_PER_PAGE));

  reportFilters.page = Math.min(reportFilters.page, pageCount);

  if (pageInfo) {
    pageInfo.textContent = `Page ${reportFilters.page} of ${pageCount} · ${filteredLogs.length} logs`;
  }

  if (previousButton instanceof HTMLButtonElement) {
    previousButton.disabled = reportFilters.page <= 1;
  }

  if (nextButton instanceof HTMLButtonElement) {
    nextButton.disabled = reportFilters.page >= pageCount;
  }
}

export function renderReports(logs) {
  const tableBody = document.getElementById("reports-table-body");

  if (!(tableBody instanceof HTMLTableSectionElement)) {
    return;
  }

  latestLogs = Array.isArray(logs) ? logs : [];
  renderSummary(latestLogs);

  const filteredLogs = getFilteredLogs(latestLogs);
  renderPagination(filteredLogs);

  if (filteredLogs.length === 0) {
    tableBody.innerHTML = `
      <tr class="report-empty-row">
        <td colspan="6">
          <strong>No reports found</strong>
          <span>Adjust the search, action, or date filters.</span>
        </td>
      </tr>
    `;
    return;
  }

  const startIndex = (reportFilters.page - 1) * ROWS_PER_PAGE;
  const visibleLogs = filteredLogs.slice(startIndex, startIndex + ROWS_PER_PAGE);

  tableBody.innerHTML = visibleLogs
    .map((log) => {
      const action = normalizeAction(log.action);
      const actionLabel = formatActionLabel(action);

      return `
        <tr>
          <td class="report-plate">${escapeHtml(log.plateNumber || "Unknown")}</td>
          <td>${escapeHtml(log.vehicleType || "Vehicle")}</td>
          <td class="report-slot">${escapeHtml(log.slotId || "N/A")}</td>
          <td>
            <span class="report-action-badge ${escapeHtml(action)}">
              ${escapeHtml(actionLabel)}
            </span>
          </td>
          <td class="report-fee">${escapeHtml(formatFee(log.fee))}</td>
          <td class="report-time">${escapeHtml(formatDateTime(log.timestamp))}</td>
        </tr>
      `;
    })
    .join("");
}

export function bindReportsActions({ onReset } = {}) {
  const resetButton = document.getElementById("clear-demo-data-button");
  const searchInput = document.getElementById("report-search");
  const actionFilter = document.getElementById("report-action-filter");
  const dateFilter = document.getElementById("report-date-filter");
  const previousButton = document.getElementById("report-prev-page");
  const nextButton = document.getElementById("report-next-page");

  searchInput?.addEventListener("input", () => {
    reportFilters.search = String(searchInput.value || "").trim().toUpperCase();
    reportFilters.page = 1;
    renderReports(latestLogs);
  });

  actionFilter?.addEventListener("change", () => {
    reportFilters.action = actionFilter.value;
    reportFilters.page = 1;
    renderReports(latestLogs);
  });

  dateFilter?.addEventListener("change", () => {
    reportFilters.date = dateFilter.value;
    reportFilters.page = 1;
    renderReports(latestLogs);
  });

  previousButton?.addEventListener("click", () => {
    reportFilters.page = Math.max(1, reportFilters.page - 1);
    renderReports(latestLogs);
  });

  nextButton?.addEventListener("click", () => {
    reportFilters.page += 1;
    renderReports(latestLogs);
  });

  if (!(resetButton instanceof HTMLButtonElement)) {
    return;
  }

  resetButton.addEventListener("click", () => {
    const confirmed = window.confirm(
      "Reset demo/database data? This will restore default slots and clear activity logs."
    );

    if (!confirmed) {
      return;
    }

    if (typeof onReset === "function") {
      onReset();
    }
  });
}
