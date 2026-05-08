const SETTINGS_KEY = "parkflow.settings";

export const defaultSettings = Object.freeze({
  facilityName: "ParkFlow",
  facilityLocation: "Main Facility",
  ratePerHour: 20,
  minimumBillableHours: 1,
  gracePeriodMinutes: 0,
  vehicleTypes: [
    { name: "Car", hourlyRate: 20, active: true },
    { name: "Motorcycle", hourlyRate: 20, active: true },
    { name: "Van", hourlyRate: 20, active: true },
  ],
});

function safeParse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function normalizeVehicleTypes(value) {
  const source = Array.isArray(value) ? value : defaultSettings.vehicleTypes;

  return source
    .map((type) => {
      if (typeof type === "string") {
        return {
          name: type.trim(),
          hourlyRate: defaultSettings.ratePerHour,
          active: true,
        };
      }

      return {
        name: String(type?.name ?? "").trim(),
        hourlyRate: Number(type?.hourlyRate ?? defaultSettings.ratePerHour),
        active: type?.active !== false,
      };
    })
    .filter((type) => type.name);
}

export function normalizeSettings(settings = {}) {
  return {
    ...defaultSettings,
    ...settings,
    ratePerHour: Number(settings.ratePerHour ?? defaultSettings.ratePerHour),
    minimumBillableHours: Number(
      settings.minimumBillableHours ?? defaultSettings.minimumBillableHours
    ),
    gracePeriodMinutes: Number(settings.gracePeriodMinutes ?? defaultSettings.gracePeriodMinutes),
    vehicleTypes: normalizeVehicleTypes(settings.vehicleTypes),
  };
}

export function getActiveVehicleTypeNames(settings = getLocalSettings()) {
  return normalizeVehicleTypes(settings.vehicleTypes)
    .filter((type) => type.active)
    .map((type) => type.name);
}

export function getVehicleTypeRate(settings, vehicleType) {
  const type = normalizeVehicleTypes(settings.vehicleTypes).find((item) => item.name === vehicleType);
  return Number(type?.hourlyRate || settings.ratePerHour || defaultSettings.ratePerHour);
}

export function getLocalSettings() {
  return normalizeSettings(safeParse(localStorage.getItem(SETTINGS_KEY)) || {});
}

export function saveLocalSettings(settings) {
  const nextSettings = normalizeSettings(settings);

  localStorage.setItem(SETTINGS_KEY, JSON.stringify(nextSettings));
  return nextSettings;
}
