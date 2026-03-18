// ═══════════════════════════════════════════════════════════════
// NAVORA Live Tracker — Configuration
// After deploying tracker-server to Railway,
// replace the URL below with your Railway WebSocket URL.
// Format: wss://YOUR-APP-NAME.railway.app
// ═══════════════════════════════════════════════════════════════
const WS_URL = "wss://navora-tracking-production.up.railway.app/";

// ═══════════════════════════════════════════════════════════════
// Shipment ID from URL query parameter
// Usage: index.html?shipment=SHIP-042
// ═══════════════════════════════════════════════════════════════
const params = new URLSearchParams(window.location.search);
const shipmentId = params.get("shipment") || "SHIP-001";
document.getElementById("shipment-display").textContent =
  "SHIPMENT \u00B7 " + shipmentId;

// ═══════════════════════════════════════════════════════════════
// Geolocation options — maximum accuracy, no caching
// ═══════════════════════════════════════════════════════════════
const GEO_OPTIONS = {
  enableHighAccuracy: true,
  timeout: 15000,
  maximumAge: 0,
};

// ═══════════════════════════════════════════════════════════════
// DOM references
// ═══════════════════════════════════════════════════════════════
const speedEl = document.getElementById("speed");
const accuracyEl = document.getElementById("accuracy");
const coordsEl = document.getElementById("coords");
const headingEl = document.getElementById("heading-display");
const statusDot = document.querySelector(".status-dot");
const statusText = document.getElementById("status-text");

// ═══════════════════════════════════════════════════════════════
// WebSocket state
// ═══════════════════════════════════════════════════════════════
let ws = null;
let reconnectTimer = null;
let isReconnecting = false;

// ═══════════════════════════════════════════════════════════════
// WebSocket connection
// ═══════════════════════════════════════════════════════════════
function connect() {
  if (ws && ws.readyState === WebSocket.OPEN) return;

  setStatus("CONNECTING");

  try {
    ws = new WebSocket(WS_URL);
  } catch (err) {
    console.error("[Tracker] Failed to create WebSocket:", err);
    setStatus("ERROR");
    scheduleReconnect();
    return;
  }

  ws.onopen = function () {
    isReconnecting = false;
    clearTimeout(reconnectTimer);
    ws.send(
      JSON.stringify({
        type: "TRACKER_INIT",
        shipmentId: shipmentId,
      })
    );
    setStatus("LIVE");
    console.log("[Tracker] Connected to relay server");
  };

  ws.onclose = function () {
    console.log("[Tracker] Connection closed");
    setStatus("DISCONNECTED");
    scheduleReconnect();
  };

  ws.onerror = function (err) {
    console.error("[Tracker] WS error:", err);
    setStatus("ERROR");
  };
}

// ═══════════════════════════════════════════════════════════════
// Reconnect logic
// ═══════════════════════════════════════════════════════════════
function scheduleReconnect() {
  if (isReconnecting) return;
  isReconnecting = true;
  console.log("[Tracker] Reconnecting in 3s...");
  reconnectTimer = setTimeout(function () {
    isReconnecting = false;
    connect();
  }, 3000);
}

// ═══════════════════════════════════════════════════════════════
// Geolocation tracking
// ═══════════════════════════════════════════════════════════════
let watchId = null;

function startTracking() {
  if (!navigator.geolocation) {
    setStatus("NO GPS");
    console.error("[Tracker] Geolocation not supported");
    return;
  }
  watchId = navigator.geolocation.watchPosition(
    onPosition,
    onGeoError,
    GEO_OPTIONS
  );
  console.log("[Tracker] GPS watch started");
}

function onPosition(position) {
  var latitude = position.coords.latitude;
  var longitude = position.coords.longitude;
  var speed = position.coords.speed;
  var accuracy = position.coords.accuracy;
  var heading = position.coords.heading;

  var speedMs = speed !== null ? speed : 0;
  var speedKmh = (speedMs * 3.6).toFixed(1);
  var headingDeg = heading !== null ? Math.round(heading) : 0;
  var accuracyM = accuracy ? accuracy.toFixed(1) : "?";

  // Update speed display with color coding
  updateSpeedDisplay(parseFloat(speedKmh));

  // Update coordinates
  coordsEl.textContent =
    latitude.toFixed(6) + ", " + longitude.toFixed(6);

  // Update heading
  headingEl.textContent = "HEADING " + headingDeg + "\u00B0";

  // Update accuracy pill with color coding
  var accVal = parseFloat(accuracyM);
  if (!isNaN(accVal) && accVal < 10) {
    accuracyEl.style.color = "#00ff88";
    accuracyEl.textContent = "\u00B1 " + accuracyM + "m  EXCELLENT";
  } else if (!isNaN(accVal) && accVal < 25) {
    accuracyEl.style.color = "#ffaa00";
    accuracyEl.textContent = "\u00B1 " + accuracyM + "m  GOOD";
  } else {
    accuracyEl.style.color = "#ff4444";
    accuracyEl.textContent = "\u00B1 " + accuracyM + "m  POOR";
  }

  // Send to relay server
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(
      JSON.stringify({
        type: "LOCATION_UPDATE",
        shipmentId: shipmentId,
        lat: latitude,
        lng: longitude,
        speed: parseFloat(speedKmh),
        accuracy: parseFloat(accuracyM),
        heading: headingDeg,
        timestamp: Date.now(),
      })
    );
  }
}

function onGeoError(error) {
  var messages = {
    1: "GPS PERMISSION DENIED",
    2: "GPS UNAVAILABLE",
    3: "GPS TIMEOUT",
  };
  var msg = messages[error.code] || "GPS ERROR";
  setStatus(msg);
  console.error("[Tracker] Geo error:", error.code, error.message);
}

// ═══════════════════════════════════════════════════════════════
// Speed display with color thresholds
// ═══════════════════════════════════════════════════════════════
function updateSpeedDisplay(kmh) {
  speedEl.textContent = kmh.toFixed(1);
  if (kmh < 10) {
    speedEl.style.color = "#00ff88";
  } else if (kmh < 40) {
    speedEl.style.color = "#00aaff";
  } else if (kmh < 80) {
    speedEl.style.color = "#ffaa00";
  } else {
    speedEl.style.color = "#ff4444";
  }
}

// ═══════════════════════════════════════════════════════════════
// Status indicator
// ═══════════════════════════════════════════════════════════════
function setStatus(state) {
  var config = {
    LIVE: { color: "#00ff88", pulse: true },
    CONNECTING: { color: "#ffaa00", pulse: false },
    DISCONNECTED: { color: "#ff4444", pulse: false },
    ERROR: { color: "#ff4444", pulse: false },
    "NO GPS": { color: "#ff4444", pulse: false },
    "GPS PERMISSION DENIED": { color: "#ff4444", pulse: false },
    "GPS UNAVAILABLE": { color: "#ff4444", pulse: false },
    "GPS TIMEOUT": { color: "#ffaa00", pulse: false },
  };
  var c = config[state] || { color: "#888888", pulse: false };
  statusDot.style.backgroundColor = c.color;
  if (c.pulse) {
    statusDot.classList.add("pulse");
  } else {
    statusDot.classList.remove("pulse");
  }
  statusText.textContent = state;
}

// ═══════════════════════════════════════════════════════════════
// Wake Lock — prevent phone screen from sleeping
// ═══════════════════════════════════════════════════════════════
async function acquireWakeLock() {
  if (!("wakeLock" in navigator)) return;
  try {
    await navigator.wakeLock.request("screen");
    console.log("[Tracker] Wake lock acquired");
  } catch (err) {
    console.warn("[Tracker] Wake lock failed:", err);
  }
}

document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "visible") {
    acquireWakeLock();
  }
});

// ═══════════════════════════════════════════════════════════════
// Initialize everything on page load
// ═══════════════════════════════════════════════════════════════
acquireWakeLock();
connect();
startTracking();
