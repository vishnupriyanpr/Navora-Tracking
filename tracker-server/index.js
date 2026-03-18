const { WebSocketServer, WebSocket } = require("ws");

const PORT = process.env.PORT || 8080;

// ═══════════════════════════════════════════════════════════════
// NAVORA Live Tracker — WebSocket Relay Server
// Receives GPS data from tracker apps, broadcasts to dashboards.
// Deploy to Railway. This is the single public middleman.
// ═══════════════════════════════════════════════════════════════

// Data structures
const trackerClients = new Map();    // shipmentId → WebSocket
const dashboardClients = new Map();  // shipmentId → Set<WebSocket>
const lastLocation = new Map();      // shipmentId → last location object

const wss = new WebSocketServer({ port: PORT });
console.log(`[NAVORA Relay] WebSocket server running on port ${PORT}`);

wss.on("connection", (ws) => {
  console.log("[NAVORA Relay] New client connected");
  ws.isAlive = true;
  ws.shipmentId = null;
  ws.clientType = null;

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());

      switch (msg.type) {
        case "TRACKER_INIT": {
          trackerClients.set(msg.shipmentId, ws);
          ws.shipmentId = msg.shipmentId;
          ws.clientType = "tracker";
          ws.send(
            JSON.stringify({
              type: "SERVER_ACK",
              message: "connected",
              shipmentId: msg.shipmentId,
            })
          );
          console.log(
            `[NAVORA Relay] Tracker connected: ${msg.shipmentId}`
          );
          break;
        }

        case "DASHBOARD_INIT": {
          if (!dashboardClients.has(msg.shipmentId)) {
            dashboardClients.set(msg.shipmentId, new Set());
          }
          dashboardClients.get(msg.shipmentId).add(ws);
          ws.shipmentId = msg.shipmentId;
          ws.clientType = "dashboard";
          console.log(
            `[NAVORA Relay] Dashboard connected: ${msg.shipmentId}`
          );

          // Send cached last location so dashboard doesn't start blank
          if (lastLocation.has(msg.shipmentId)) {
            ws.send(JSON.stringify(lastLocation.get(msg.shipmentId)));
          }
          break;
        }

        case "LOCATION_UPDATE": {
          lastLocation.set(msg.shipmentId, msg);
          console.log(
            `[NAVORA Relay] [${msg.shipmentId}] ` +
              `${msg.lat.toFixed(5)}, ${msg.lng.toFixed(5)} ` +
              `${msg.speed}km/h accuracy:${msg.accuracy}m`
          );

          const dashboards = dashboardClients.get(msg.shipmentId);
          if (dashboards) {
            const payload = JSON.stringify(msg);
            dashboards.forEach((client) => {
              if (client.readyState === WebSocket.OPEN) {
                client.send(payload);
              }
            });
          }
          break;
        }

        default:
          console.log(
            `[NAVORA Relay] Unknown message type: ${msg.type}`
          );
      }
    } catch (err) {
      console.error("[NAVORA Relay] Failed to parse message:", err.message);
    }
  });

  ws.on("close", () => {
    const id = ws.shipmentId;
    const type = ws.clientType;

    if (type === "tracker") {
      trackerClients.delete(id);
      console.log(`[NAVORA Relay] Tracker disconnected: ${id}`);
    }

    if (type === "dashboard") {
      const set = dashboardClients.get(id);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          dashboardClients.delete(id);
        }
      }
      console.log(`[NAVORA Relay] Dashboard disconnected: ${id}`);
    }
  });

  ws.on("error", (err) => {
    console.error("[NAVORA Relay] WS error:", err.message);
  });
});

// Keepalive — prevent Railway from closing idle connections
setInterval(() => {
  wss.clients.forEach((client) => {
    if (client.isAlive === false) {
      console.log("[NAVORA Relay] Terminating dead connection");
      return client.terminate();
    }
    client.isAlive = false;
    client.ping();
  });
}, 25000);
