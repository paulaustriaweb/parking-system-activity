import { renderDashboard } from "./features/dashboard/dashboard.js";
import {
  bindParkingSlotFilters,
  bindSlotManagement,
  renderParkingSlotFilters,
  renderParkingSlotOverview,
  renderParkingSlots,
  renderSlotManagement,
} from "./features/parking-slots/parking-slots.js";
import { bindReportsActions, renderReports } from "./features/reports/reports.js";
import {
  applySettings,
  bindSettingsForm,
  loadSettings,
  renderConfigurationSummary,
} from "./features/settings/settings.js";
import { bindVehicleEntryForm } from "./features/vehicle-entry/vehicle-entry.js";
import { bindVehicleExitForm } from "./features/vehicle-exit/vehicle-exit.js";
import {
  getBackendState,
  getCurrentAdmin,
  loginAdmin,
  logoutAdmin,
  resetBackendDemoData,
} from "./services/api.js";
import {
  getActivityLogs,
  getSlots,
  initializeStorage,
  resetDemoData,
} from "./services/storage.js";

const PAGE_META = Object.freeze({
  dashboard: {
    title: "Parking Overview",
    description: "Monitor parking slots, vehicle movement, and daily activity.",
  },
  "parking-slots": {
    title: "Parking Slots",
    description: "View all parking spaces and their current availability.",
  },
  "vehicle-entry": {
    title: "Vehicle Entry",
    description: "Record incoming vehicles and assign available parking slots.",
  },
  "vehicle-exit": {
    title: "Vehicle Exit",
    description: "Clear parked vehicles, calculate duration, and free up slots.",
  },
  reports: {
    title: "Reports",
    description: "Review parking activity and transaction history.",
  },
  settings: {
    title: "Data Configuration",
    description: "Manage facility data, billing rules, vehicle types, and slots.",
  },
});

const ACTIVE_VIEW_KEY = "parkflow.activeAdminView";

let currentSettings = null;
let formsBound = false;

function getElement(id) {
  return document.getElementById(id);
}

function setText(id, value) {
  const element = getElement(id);

  if (element) {
    element.textContent = value;
  }
}

function getCurrentState() {
  return {
    slots: getSlots(),
    logs: getActivityLogs(),
  };
}

function renderAll(state = getCurrentState()) {
  renderDashboard(state.slots, state.logs);

  renderParkingSlotFilters(getElement("parking-slot-filters"), state.slots);
  renderParkingSlotOverview(getElement("parking-slots-grid"), state.slots);
  renderSlotManagement(getElement("slot-management"), state.slots);
  renderConfigurationSummary(getElement("configuration-summary"), currentSettings, state.slots);

  renderReports(state.logs);
}

function setActiveView(viewName) {
  const meta = PAGE_META[viewName] ?? PAGE_META.dashboard;
  const activeViewName = PAGE_META[viewName] ? viewName : "dashboard";

  document.querySelectorAll("[data-page]").forEach((section) => {
    section.classList.toggle("active", section.dataset.page === activeViewName);
  });

  document.querySelectorAll("[data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === activeViewName);
  });

  setText("page-title", meta.title);
  setText("page-description", meta.description);
  localStorage.setItem(ACTIVE_VIEW_KEY, activeViewName);
}

function getSavedActiveView() {
  const savedView = localStorage.getItem(ACTIVE_VIEW_KEY);

  return PAGE_META[savedView] ? savedView : "dashboard";
}

function bindNavigation() {
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      const viewName = button.dataset.view;

      if (!viewName) {
        return;
      }

      setActiveView(viewName);
    });
  });

  document.querySelectorAll("[data-view-shortcut]").forEach((button) => {
    button.addEventListener("click", () => {
      const viewName = button.dataset.viewShortcut;

      if (!viewName) {
        return;
      }

      setActiveView(viewName);
    });
  });
}

function handleDataChanged(nextState) {
  renderAll(nextState);
}

function bindFeatureForms() {
  if (formsBound) {
    return;
  }

  formsBound = true;

  bindVehicleEntryForm("quick-entry-form", {
    onSuccess: handleDataChanged,
  });

  bindVehicleEntryForm("vehicle-entry-form", {
    onSuccess: handleDataChanged,
  });

  bindVehicleExitForm("vehicle-exit-form", {
    onSuccess: handleDataChanged,
  });

  bindParkingSlotFilters();

  bindSlotManagement({
    onChange: handleDataChanged,
  });

  bindReportsActions({
    onReset: async () => {
      let resetState;

      try {
        const payload = await resetBackendDemoData();
        resetState = payload.data.state;
      } catch (error) {
        console.warn(error.message);
        resetState = resetDemoData();
      }

      renderAll(resetState);
      setActiveView("dashboard");
    },
  });

  bindSettingsForm({
    onSaved: (settings) => {
      currentSettings = settings;
      renderAll();
    },
  });
}

function showLogin() {
  getElement("login-screen")?.classList.remove("auth-hidden");
  getElement("app-shell")?.classList.add("auth-hidden");
}

function showApp() {
  getElement("login-screen")?.classList.add("auth-hidden");
  getElement("app-shell")?.classList.remove("auth-hidden");
}

async function getInitialState() {
  try {
    return await getBackendState();
  } catch (error) {
    console.warn(error.message);
    return initializeStorage();
  }
}

async function boot() {
  bindLoginForm();

  try {
    await getCurrentAdmin();
  } catch {
    showLogin();
    return;
  }

  await startApp();
}

async function startApp() {
  const [initialState, settings] = await Promise.all([getInitialState(), loadSettings()]);
  currentSettings = settings;

  bindNavigation();
  bindFeatureForms();
  applySettings(settings);
  renderAll(initialState);
  setActiveView(getSavedActiveView());
  showApp();
}

function bindLoginForm() {
  const loginForm = getElement("login-form");
  const loginError = getElement("login-error");
  const logoutButton = getElement("logout-button");

  if (loginForm instanceof HTMLFormElement) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const formData = new FormData(loginForm);

      try {
        await loginAdmin({
          username: formData.get("username"),
          password: formData.get("password"),
        });

        if (loginError) {
          loginError.textContent = "";
        }

        loginForm.reset();
        await startApp();
      } catch (error) {
        if (loginError) {
          loginError.textContent = error.message || "Login failed.";
        }
      }
    });
  }

  if (logoutButton instanceof HTMLButtonElement) {
    logoutButton.addEventListener("click", async () => {
      if (!window.confirm("Log out of the admin system?")) {
        return;
      }

      await logoutAdmin();
      localStorage.removeItem(ACTIVE_VIEW_KEY);
      showLogin();
    });
  }
}

document.addEventListener("DOMContentLoaded", boot);
