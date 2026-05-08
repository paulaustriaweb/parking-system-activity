const express = require("express");
const { AuthError, getSessionAdmin, login, logout, requireAuth } = require("./auth-service");
const { databasePath } = require("./db");
const {
  ParkingServiceError,
  createSlot,
  deleteSlot,
  getSettings,
  recordEntry,
  recordExit,
  resetDemoData,
  updateSettings,
  updateSlot,
} = require("./parking-service");
const {
  createParkingRequest,
  getActiveSession,
  getPublicAvailability,
  getPublicSettings,
  mockPayment,
} = require("./public-service");
const { getActivityLogs, getSlots, getState } = require("./repositories");
const { seedDatabase } = require("./seed");

const DEFAULT_PORT = 3001;

function createApp() {
  seedDatabase();

  const app = express();

  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");

    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }

    next();
  });

  app.use(express.json());

  app.get("/api/health", (req, res) => {
    res.json({
      ok: true,
      service: "parkflow-backend",
      database: databasePath,
      timestamp: new Date().toISOString(),
    });
  });

  app.post("/api/auth/login", (req, res, next) => {
    try {
      res.json({
        data: login(req.body),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    res.json({
      data: logout(req),
    });
  });

  app.get("/api/auth/me", (req, res) => {
    const admin = getSessionAdmin(req);

    if (!admin) {
      res.status(401).json({
        error: "UNAUTHENTICATED",
        message: "Login is required.",
      });
      return;
    }

    res.json({
      data: {
        admin,
      },
    });
  });

  app.get("/api/public/availability", (req, res) => {
    res.json({
      data: getPublicAvailability(),
    });
  });

  app.get("/api/public/settings", (req, res) => {
    res.json({
      data: getPublicSettings(),
    });
  });

  app.post("/api/public/parking-request", (req, res, next) => {
    try {
      res.status(201).json({
        data: createParkingRequest(req.body),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/public/parking-session/:plateNumber", (req, res, next) => {
    try {
      res.json({
        data: getActiveSession(req.params.plateNumber),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/public/mock-payment", (req, res, next) => {
    try {
      res.json({
        data: mockPayment(req.body),
      });
    } catch (error) {
      next(error);
    }
  });

  app.use(requireAuth);

  app.get("/api/slots", (req, res) => {
    res.json({
      data: getSlots(),
    });
  });

  app.get("/api/activity-logs", (req, res) => {
    res.json({
      data: getActivityLogs(),
    });
  });

  app.get("/api/state", (req, res) => {
    res.json({
      data: getState(),
    });
  });

  app.get("/api/settings", (req, res) => {
    res.json({
      data: getSettings(),
    });
  });

  app.patch("/api/settings", (req, res, next) => {
    try {
      res.json({
        data: updateSettings(req.body),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/slots", (req, res, next) => {
    try {
      res.status(201).json({
        data: createSlot(req.body),
      });
    } catch (error) {
      next(error);
    }
  });

  app.patch("/api/slots/:id", (req, res, next) => {
    try {
      res.json({
        data: updateSlot(req.params.id, req.body),
      });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/slots/:id", (req, res, next) => {
    try {
      res.json({
        data: deleteSlot(req.params.id),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/entries", (req, res, next) => {
    try {
      const result = recordEntry(req.body);

      res.status(201).json({
        data: result,
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/exits", (req, res, next) => {
    try {
      const result = recordExit(req.body);

      res.json({
        data: result,
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/reset-demo-data", (req, res, next) => {
    try {
      const result = resetDemoData();

      res.json({
        data: result,
      });
    } catch (error) {
      next(error);
    }
  });

  app.use((req, res) => {
    res.status(404).json({
      error: "NOT_FOUND",
      message: "The requested endpoint was not found.",
    });
  });

  app.use((error, req, res, next) => {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({
        error: error.code,
        message: error.message,
      });
      return;
    }

    if (error instanceof ParkingServiceError) {
      res.status(error.statusCode).json({
        error: error.code,
        message: error.message,
      });
      return;
    }

    console.error(error);

    res.status(500).json({
      error: "INTERNAL_SERVER_ERROR",
      message: "An unexpected server error occurred.",
    });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || DEFAULT_PORT);
  const app = createApp();

  app.listen(port, () => {
    console.log(`ParkFlow backend listening on http://localhost:${port}`);
  });
}

module.exports = {
  createApp,
};
