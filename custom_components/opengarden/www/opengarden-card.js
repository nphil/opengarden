/**
 * OpenGarden Bounty Card — zero-dependency ES module for Home Assistant.
 *
 * Features an architectural side-elevation SVG illustration of the AeroGarden
 * with live brightness light cone, animated water waves/bubbles during pump
 * operation, theme-matched frosted-glass/ceramic finish, container-query layout,
 * and a full hardware controls dialog.
 */

const CARD_VERSION = "0.1.0";

const SUFFIX_KEYS = [
  ["light", "grow_light", "growLight"],
  ["switch", "pump_test", "pumpTest"],
  ["switch", "sunrise_sunset", "sunriseSunset"],
  ["switch", "vacation_mode", "vacationMode"],
  ["switch", "audio_alerts", "audioAlerts"],
  ["switch", "pump_safety_mode", "pumpSafetyMode"],
  ["switch", "hydro_mode", "hydroMode"],
  ["number", "sunrise_duration", "sunriseDuration"],
  ["number", "sunset_duration", "sunsetDuration"],
  ["number", "nutrient_cycle", "nutrientCycle"],
  ["number", "days_planted", "daysPlanted"],
  ["number", "pump_on_duration", "pumpOnDuration"],
  ["number", "pump_off_duration", "pumpOffDuration"],
  ["time", "light_on_time", "lightOnTime"],
  ["time", "light_off_time", "lightOffTime"],
  ["time", "audio_alerts_start", "audioAlertsStart"],
  ["time", "audio_alerts_end", "audioAlertsEnd"],
  ["select", "plant_type", "plantType"],
  ["button", "reset_plant_food", "resetPlantFood"],
  ["button", "sync_clock", "syncClock"],
  ["sensor", "water_level", "waterLevel"],
  ["sensor", "plant_food_reminder", "plantFoodReminder"],
  ["sensor", "light_schedule", "lightSchedule"],
  ["sensor", "pump_schedule", "pumpSchedule"],
  ["sensor", "garden_clock", "gardenClock"],
  ["binary_sensor", "connected", "connected"],
  ["binary_sensor", "low_water", "lowWater"],
  ["binary_sensor", "add_plant_food", "addPlantFood"],
  ["binary_sensor", "pump_running", "pumpRunning"],
];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function resolveGardenEntities(hass, config) {
  const regEntities = hass?.entities || {};
  const deviceIds = new Set();

  if (config?.device_id) {
    deviceIds.add(config.device_id);
  } else {
    for (const entry of Object.values(regEntities)) {
      if (entry?.platform === "opengarden" && entry.device_id) {
        deviceIds.add(entry.device_id);
        break;
      }
    }
  }

  const candidates = [];
  if (deviceIds.size > 0) {
    for (const [eid, entry] of Object.entries(regEntities)) {
      if (entry?.platform === "opengarden" && deviceIds.has(entry.device_id)) {
        candidates.push(eid);
      }
    }
  } else {
    for (const eid of Object.keys(hass?.states || {})) {
      if (eid.includes("aerogarden") || eid.includes("opengarden")) {
        candidates.push(eid);
      }
    }
  }

  const map = { deviceId: [...deviceIds][0] || "" };
  for (const [domain, suffix, prop] of SUFFIX_KEYS) {
    const exact = candidates.find(
      (eid) => eid.startsWith(`${domain}.`) && eid.endsWith(`_${suffix}`)
    );
    const fallback = candidates.find(
      (eid) => eid.startsWith(`${domain}.`) && eid.includes(suffix)
    );
    if (exact || fallback) {
      map[prop] = exact || fallback;
    }
  }
  return map;
}

const STYLES = `
:host {
  display: block;
  container-type: inline-size;
  --og-gold: #f2b84b;
  --og-gold-ink: #241905;
  --og-hydro: #38bdf8;
  --og-hydro-deep: #0284c7;
  --og-leaf: #43a96a;
  --og-radius: var(--ha-card-border-radius, 12px);
}
:host([data-theme="light"]) {
  --og-gold: #e09c24;
  --og-hydro: #0ea5e9;
  --og-hydro-deep: #0369a1;
  --og-leaf: #2f855a;
}

ha-card {
  overflow: hidden;
  border-radius: var(--og-radius);
  font-family: var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif);
  background: var(--ha-card-background, var(--card-background-color, #1c1c1e));
  color: var(--primary-text-color);
  transition: border-color 150ms ease;
}

.og-shell {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  padding: 16px;
}

@container (min-width: 520px) {
  .og-shell {
    grid-template-columns: minmax(220px, 0.95fr) 1.15fr;
    align-items: center;
    gap: 20px;
    padding: 20px;
  }
}

.og-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  padding: 10px 8px 6px;
  background: radial-gradient(
    circle at 50% 24%,
    color-mix(in srgb, var(--og-gold) calc(var(--og-light-pct, 0) * 0.16%), transparent),
    transparent 70%
  ),
  color-mix(in srgb, var(--primary-text-color) 4%, transparent);
  border: 1px solid color-mix(in srgb, var(--primary-text-color) 8%, transparent);
}

.og-svg {
  width: 100%;
  max-width: 280px;
  height: auto;
  display: block;
}

.og-cone {
  transition: opacity 220ms ease;
}

.og-led-bar {
  transition: opacity 220ms ease, filter 220ms ease;
}

.og-water-wave {
  transform-origin: center;
  opacity: 0;
  transition: opacity 240ms ease;
}

.og-bubbles,
.og-trickle {
  opacity: 0;
  transition: opacity 240ms ease;
}

.og-stage[data-pump="on"] .og-water-wave,
.og-stage[data-pump="on"] .og-bubbles,
.og-stage[data-pump="on"] .og-trickle {
  opacity: 1;
}

.og-stage[data-pump="on"] .og-wave-path {
  animation: og-wave-slide 2.8s linear infinite;
}

.og-stage[data-pump="on"] .og-bubble {
  animation: og-bubble-rise 2.2s ease-in infinite;
}

.og-stage[data-pump="on"] .og-bubble-b { animation-delay: 0.55s; animation-duration: 2.5s; }
.og-stage[data-pump="on"] .og-bubble-c { animation-delay: 1.1s; animation-duration: 1.9s; }
.og-stage[data-pump="on"] .og-bubble-d { animation-delay: 1.55s; animation-duration: 2.4s; }
.og-stage[data-pump="on"] .og-bubble-e { animation-delay: 0.3s; animation-duration: 2.7s; }

.og-stage[data-pump="on"] .og-drop {
  animation: og-drop-fall 1.15s ease-in infinite;
}
.og-stage[data-pump="on"] .og-drop-b { animation-delay: 0.38s; }
.og-stage[data-pump="on"] .og-drop-c { animation-delay: 0.76s; }

.og-stage[data-lit="on"] .og-canopy {
  animation: og-sway 5.5s ease-in-out infinite;
  transform-origin: 160px 176px;
}

@keyframes og-wave-slide {
  0% { transform: translateX(0); }
  100% { transform: translateX(-44px); }
}

@keyframes og-bubble-rise {
  0% { transform: translateY(0) scale(0.75); opacity: 0; }
  20% { opacity: 0.85; }
  85% { opacity: 0.65; }
  100% { transform: translateY(-28px) scale(1.1); opacity: 0; }
}

@keyframes og-drop-fall {
  0% { transform: translateY(0); opacity: 0; }
  25% { opacity: 0.85; }
  100% { transform: translateY(20px); opacity: 0; }
}

@keyframes og-sway {
  0%, 100% { transform: rotate(-0.6deg); }
  50% { transform: rotate(0.8deg); }
}

@media (prefers-reduced-motion: reduce) {
  .og-stage[data-pump="on"] .og-wave-path,
  .og-stage[data-pump="on"] .og-bubble,
  .og-stage[data-pump="on"] .og-drop,
  .og-stage[data-lit="on"] .og-canopy {
    animation: none !important;
  }
}

.og-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.og-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.og-title-wrap {
  min-width: 0;
}

.og-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.01em;
}

.og-subtitle {
  margin: 4px 0 0;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  color: var(--secondary-text-color);
  font-variant-numeric: tabular-nums;
}

.og-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--og-leaf);
  flex-shrink: 0;
}

.og-dot[data-online="false"] {
  background: var(--error-color, #ef4444);
}

.og-gear {
  appearance: none;
  border: 1px solid color-mix(in srgb, var(--primary-text-color) 12%, transparent);
  background: color-mix(in srgb, var(--primary-text-color) 5%, transparent);
  color: var(--primary-text-color);
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 150ms ease;
}

.og-gear:hover {
  background: color-mix(in srgb, var(--primary-text-color) 10%, transparent);
}

.og-light-box {
  background: color-mix(in srgb, var(--primary-text-color) 4.5%, transparent);
  border: 1px solid color-mix(in srgb, var(--primary-text-color) 9%, transparent);
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.og-light-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.og-light-toggle {
  appearance: none;
  border: none;
  border-radius: 9px;
  padding: 8px 12px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  background: color-mix(in srgb, var(--primary-text-color) 9%, transparent);
  color: var(--primary-text-color);
  transition: background 150ms ease, color 150ms ease;
}

.og-light-toggle[data-on="true"] {
  background: var(--og-gold);
  color: var(--og-gold-ink);
}

.og-pct {
  font-size: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.og-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 10px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--og-gold) 0%,
    var(--og-gold) var(--og-fill, 0%),
    color-mix(in srgb, var(--primary-text-color) 14%, transparent) var(--og-fill, 0%),
    color-mix(in srgb, var(--primary-text-color) 14%, transparent) 100%
  );
  outline: none;
  cursor: pointer;
}

.og-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--og-gold);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28);
}

.og-slider::-moz-range-thumb {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--og-gold);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28);
}

.og-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.og-btn {
  appearance: none;
  border: 1px solid color-mix(in srgb, var(--primary-text-color) 11%, transparent);
  background: color-mix(in srgb, var(--primary-text-color) 4.5%, transparent);
  color: var(--primary-text-color);
  border-radius: 11px;
  padding: 10px 12px;
  min-height: 44px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  cursor: pointer;
  transition: background 150ms ease, border-color 150ms ease, color 150ms ease;
}

.og-btn:hover {
  background: color-mix(in srgb, var(--primary-text-color) 9%, transparent);
}

.og-btn[data-active="pump"] {
  background: color-mix(in srgb, var(--og-hydro) 22%, transparent);
  border-color: var(--og-hydro);
  color: var(--og-hydro);
}

.og-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.og-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  padding: 6px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
  color: var(--primary-text-color);
  font-variant-numeric: tabular-nums;
}

.og-chip-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--og-leaf);
}

.og-chip[data-tone="hydro"] .og-chip-dot { background: var(--og-hydro); }
.og-chip[data-tone="warn"] {
  background: color-mix(in srgb, var(--warning-color, #f59e0b) 16%, transparent);
  color: var(--warning-color, #f59e0b);
}
.og-chip[data-tone="warn"] .og-chip-dot { background: var(--warning-color, #f59e0b); }

.og-schedule {
  font-size: 12.5px;
  color: var(--secondary-text-color);
  line-height: 1.4;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
}

.og-schedule:hover {
  color: var(--primary-text-color);
}

dialog.og-dialog {
  border: 1px solid color-mix(in srgb, var(--primary-text-color) 14%, transparent);
  border-radius: 16px;
  background: var(--ha-card-background, var(--card-background-color, #1e242d));
  color: var(--primary-text-color);
  padding: 0;
  max-width: 460px;
  width: calc(100vw - 32px);
  max-height: 85vh;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
}

dialog.og-dialog::backdrop {
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(4px);
}

.og-dlg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px;
  border-bottom: 1px solid var(--divider-color, rgba(255, 255, 255, 0.08));
}

.og-dlg-title {
  font-size: 16px;
  font-weight: 600;
  margin: 0;
}

.og-dlg-close {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--secondary-text-color);
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  padding: 4px 8px;
}

.og-dlg-body {
  padding: 14px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  max-height: calc(85vh - 64px);
}

.og-dlg-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.og-dlg-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--secondary-text-color);
}

.og-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 36px;
  font-size: 13.5px;
}

.og-ctrl {
  font: inherit;
  font-size: 13px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--primary-text-color) 16%, transparent);
  background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
  color: var(--primary-text-color);
}

.og-empty {
  padding: 20px;
  font-size: 14px;
  color: var(--secondary-text-color);
}
`;

const SVG_MARKUP = `
<svg class="og-svg" viewBox="0 0 320 278" role="img" aria-label="AeroGarden illustration">
  <defs>
    <linearGradient id="og-metal" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#8c99a8"/>
      <stop offset="45%" stop-color="#dce4ee"/>
      <stop offset="100%" stop-color="#64707d"/>
    </linearGradient>
    <linearGradient id="og-body-dark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#222c3a"/>
      <stop offset="100%" stop-color="#131922"/>
    </linearGradient>
    <linearGradient id="og-body-light" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#e3eaf1"/>
    </linearGradient>
    <linearGradient id="og-cone-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffe79a" stop-opacity="0.62"/>
      <stop offset="55%" stop-color="#f2b84b" stop-opacity="0.20"/>
      <stop offset="100%" stop-color="#f2b84b" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="og-water-ok" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#56ccf2" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="#0284c7" stop-opacity="0.95"/>
    </linearGradient>
    <linearGradient id="og-water-low" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fbbf24" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="#d97706" stop-opacity="0.95"/>
    </linearGradient>
    <clipPath id="og-tank-clip">
      <rect x="66" y="202" width="188" height="44" rx="11"/>
    </clipPath>
  </defs>

  <!-- Telescoping rear stainless post -->
  <rect x="153" y="42" width="14" height="142" rx="4" fill="url(#og-metal)"/>
  <rect x="156" y="42" width="3" height="142" fill="#ffffff" opacity="0.35"/>

  <!-- Volumetric grow light cone -->
  <polygon class="og-cone" points="72,56 248,56 276,184 44,184" fill="url(#og-cone-grad)" opacity="0"/>

  <!-- Light hood -->
  <path class="og-hood-body" d="M52,32 C54,22 66,18 160,18 C254,18 266,22 268,32 L254,55 C250,58 70,58 66,55 Z"
        fill="url(#og-body-dark)" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
  <rect x="74" y="51" width="172" height="6" rx="3" fill="#464d57"/>
  <rect class="og-led-bar" x="74" y="51" width="172" height="6" rx="3" fill="#ffe699" opacity="0"/>

  <!-- Botanical canopy rising from pods -->
  <g class="og-canopy">
    <!-- Left herbs -->
    <path d="M98,176 C88,156 72,148 64,132 C80,130 96,140 103,166 Z" fill="#2f855a"/>
    <path d="M104,176 C98,150 94,128 106,108 C118,124 120,148 112,176 Z" fill="#38a169"/>
    <path d="M114,176 C122,150 138,142 146,126 C132,126 118,138 110,166 Z" fill="#48bb78"/>
    <!-- Center tall bush -->
    <path d="M154,176 C140,146 130,118 142,92 C158,108 164,138 160,176 Z" fill="#2f855a"/>
    <path d="M162,176 C158,138 170,104 186,86 C192,114 184,146 168,176 Z" fill="#43a96a"/>
    <path d="M166,176 C178,150 198,138 206,118 C190,118 174,132 164,164 Z" fill="#68d391" opacity="0.88"/>
    <!-- Right herbs -->
    <path d="M214,176 C206,154 198,136 208,118 C222,130 226,150 220,176 Z" fill="#38a169"/>
    <path d="M222,176 C230,156 248,148 256,132 C240,130 226,142 218,166 Z" fill="#48bb78"/>
    <!-- Sunlit highlight leaves (fade with brightness) -->
    <path class="og-leaf-hi" d="M106,108 C114,122 114,140 109,156" stroke="#c6f6d5" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.25"/>
    <path class="og-leaf-hi" d="M186,86 C185,112 178,138 169,158" stroke="#c6f6d5" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.25"/>
  </g>

  <!-- Grow deck & pod rims -->
  <path d="M46,184 C46,178 54,175 66,175 L254,175 C266,175 274,178 274,184 L268,191 L52,191 Z"
        fill="#2b3544" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>
  <rect x="86" y="173" width="22" height="5" rx="2.5" fill="#718096"/>
  <rect x="130" y="173" width="22" height="5" rx="2.5" fill="#718096"/>
  <rect x="172" y="173" width="22" height="5" rx="2.5" fill="#718096"/>
  <rect x="214" y="173" width="22" height="5" rx="2.5" fill="#718096"/>

  <!-- Reservoir outer shell -->
  <path class="og-basin-body" d="M44,191 L276,191 L266,246 C264,256 254,262 240,262 L80,262 C66,262 56,256 54,246 Z"
        fill="url(#og-body-dark)" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
  <rect x="46" y="189" width="228" height="4" rx="2" fill="url(#og-metal)" opacity="0.8"/>

  <!-- Cutaway water reservoir window -->
  <rect x="66" y="202" width="188" height="44" rx="11" fill="#0b111a" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
  <g clip-path="url(#og-tank-clip)">
    <!-- Water column (y/height adjusted dynamically for water level) -->
    <rect class="og-water-fill" x="64" y="212" width="192" height="36" fill="url(#og-water-ok)"/>
    <!-- Animated water wave surface -->
    <g class="og-water-wave">
      <path class="og-wave-path" d="M60,213 Q71,208 82,213 T104,213 T126,213 T148,213 T170,213 T192,213 T214,213 T236,213 T258,213 T280,213 T302,213 L302,226 L60,226 Z"
            fill="#90e0ef" opacity="0.48"/>
    </g>
    <!-- Root trickle drops from grow deck when pump active -->
    <g class="og-trickle">
      <line class="og-drop" x1="110" y1="201" x2="110" y2="209" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
      <line class="og-drop og-drop-b" x1="160" y1="201" x2="160" y2="209" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
      <line class="og-drop og-drop-c" x1="210" y1="201" x2="210" y2="209" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
    </g>
    <!-- Rising pump bubbles -->
    <g class="og-bubbles">
      <circle class="og-bubble" cx="96" cy="242" r="2.6" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-b" cx="128" cy="243" r="2.1" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-c" cx="160" cy="241" r="2.9" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-d" cx="192" cy="243" r="2.2" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-e" cx="224" cy="242" r="2.5" fill="#e0f2fe"/>
    </g>
  </g>
  <!-- Subtle glass highlight on tank window -->
  <path d="M74,206 L246,206" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.22"/>

  <!-- Front status dot -->
  <circle class="og-status-led" cx="160" cy="254" r="3" fill="#43a96a"/>
</svg>
`;

class OpenGardenCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._dragging = false;
    this._dragPct = null;
    this._built = false;
  }

  static getStubConfig() {
    return {};
  }

  static getConfigElement() {
    return document.createElement("opengarden-card-editor");
  }

  setConfig(config) {
    this._config = { ...(config || {}) };
    if (this._hass) this._render();
  }

  getCardSize() {
    return 5;
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  _buildDom() {
    if (this._built) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <ha-card>
        <div class="og-shell">
          <div class="og-stage" data-pump="off" data-lit="off">
            ${SVG_MARKUP}
          </div>
          <div class="og-panel">
            <div class="og-header">
              <div class="og-title-wrap">
                <h2 class="og-title">AeroGarden</h2>
                <p class="og-subtitle">
                  <span class="og-dot" data-online="false"></span>
                  <span class="og-subtext">Waiting for garden</span>
                </p>
              </div>
              <button class="og-gear" type="button" title="Garden settings" aria-label="Garden settings">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12,15.5A3.5,3.5 0 0,1 8.5,12A3.5,3.5 0 0,1 12,8.5A3.5,3.5 0 0,1 15.5,12A3.5,3.5 0 0,1 12,15.5M19.43,12.97C19.47,12.65 19.5,12.33 19.5,12C19.5,11.67 19.47,11.34 19.43,11L21.54,9.37C21.73,9.22 21.78,8.95 21.66,8.73L19.66,5.27C19.54,5.05 19.27,4.96 19.05,5.05L16.56,6.05C16.04,5.66 15.5,5.32 14.87,5.07L14.5,2.42C14.46,2.18 14.25,2 14,2H10C9.75,2 9.54,2.18 9.5,2.42L9.13,5.07C8.5,5.32 7.96,5.66 7.44,6.05L4.95,5.05C4.73,4.96 4.46,5.05 4.34,5.27L2.34,8.73C2.21,8.95 2.27,9.22 2.46,9.37L4.57,11C4.53,11.34 4.5,11.67 4.5,12C4.5,12.33 4.53,12.65 4.57,12.97L2.46,14.63C2.27,14.78 2.21,15.05 2.34,15.27L4.34,18.73C4.46,18.95 4.73,19.03 4.95,18.95L7.44,17.94C7.96,18.34 8.5,18.68 9.13,18.93L9.5,21.58C9.54,21.82 9.75,22 10,22H14C14.25,22 14.46,21.82 14.5,21.58L14.87,18.93C15.5,18.67 16.04,18.34 16.56,17.94L19.05,18.95C19.27,19.03 19.54,18.95 19.66,18.73L21.66,15.27C21.78,15.05 21.73,14.78 21.54,14.63L19.43,12.97Z"/>
                </svg>
              </button>
            </div>

            <div class="og-light-box">
              <div class="og-light-top">
                <button class="og-light-toggle" type="button" data-on="false">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12,2A7,7 0 0,0 5,9C5,11.38 6.19,13.47 8,14.74V17A1,1 0 0,0 9,18H15A1,1 0 0,0 16,17V14.74C17.81,13.47 19,11.38 19,9A7,7 0 0,0 12,2M9,21A1,1 0 0,0 10,22H14A1,1 0 0,0 15,21V20H9V21Z"/>
                  </svg>
                  <span class="og-light-label">Grow light</span>
                </button>
                <span class="og-pct">0%</span>
              </div>
              <input class="og-slider" type="range" min="0" max="100" step="1" value="0" aria-label="Grow light brightness">
            </div>

            <div class="og-actions">
              <button class="og-btn og-pump-btn" type="button" data-active="off">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12,20A6,6 0 0,1 6,14C6,10 12,3.25 12,3.25C12,3.25 18,10 18,14A6,6 0 0,1 12,20Z"/>
                </svg>
                <span class="og-pump-label">Pump test</span>
              </button>
              <button class="og-btn og-food-btn" type="button">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M7,2V4H8V18A4,4 0 0,0 12,22A4,4 0 0,0 16,18V4H17V2H7M11,16C10.4,16 10,15.6 10,15C10,14.4 10.4,14 11,14C11.6,14 12,14.4 12,15C12,15.6 11.6,16 11,16M13,12C12.4,12 12,11.6 12,11C12,10.4 12.4,10 13,10C13.6,10 14,10.4 14,11C14,11.6 13.6,12 13,12M14,7H10V4H14V7Z"/>
                </svg>
                <span>Plant food added</span>
              </button>
            </div>

            <div class="og-chips">
              <span class="og-chip og-water-chip" data-tone="hydro">
                <span class="og-chip-dot"></span>
                <span class="og-water-text">Water ok</span>
              </span>
              <span class="og-chip og-food-chip" data-tone="ok">
                <span class="og-chip-dot"></span>
                <span class="og-food-text">Feed in 14 d</span>
              </span>
            </div>

            <div class="og-schedule" role="button" tabindex="0"></div>
          </div>
        </div>
      </ha-card>
      <dialog class="og-dialog">
        <div class="og-dlg-head">
          <h3 class="og-dlg-title">Garden controls</h3>
          <button class="og-dlg-close" type="button" aria-label="Close">&times;</button>
        </div>
        <div class="og-dlg-body"></div>
      </dialog>
    `;

    const root = this.shadowRoot;
    this._els = {
      stage: root.querySelector(".og-stage"),
      cone: root.querySelector(".og-cone"),
      ledBar: root.querySelector(".og-led-bar"),
      hoodBody: root.querySelector(".og-hood-body"),
      basinBody: root.querySelector(".og-basin-body"),
      waterFill: root.querySelector(".og-water-fill"),
      wavePath: root.querySelector(".og-wave-path"),
      statusLed: root.querySelector(".og-status-led"),
      leafHis: root.querySelectorAll(".og-leaf-hi"),
      title: root.querySelector(".og-title"),
      dot: root.querySelector(".og-dot"),
      subtext: root.querySelector(".og-subtext"),
      gear: root.querySelector(".og-gear"),
      lightBtn: root.querySelector(".og-light-toggle"),
      lightLabel: root.querySelector(".og-light-label"),
      pct: root.querySelector(".og-pct"),
      slider: root.querySelector(".og-slider"),
      pumpBtn: root.querySelector(".og-pump-btn"),
      pumpLabel: root.querySelector(".og-pump-label"),
      foodBtn: root.querySelector(".og-food-btn"),
      waterChip: root.querySelector(".og-water-chip"),
      waterText: root.querySelector(".og-water-text"),
      foodChip: root.querySelector(".og-food-chip"),
      foodText: root.querySelector(".og-food-text"),
      schedule: root.querySelector(".og-schedule"),
      dialog: root.querySelector(".og-dialog"),
      dlgBody: root.querySelector(".og-dlg-body"),
    };

    this._els.lightBtn.addEventListener("click", () => this._toggleLight());
    this._els.slider.addEventListener("input", (e) => {
      this._dragging = true;
      this._dragPct = Number(e.target.value);
      this._applyLightVisuals(this._dragPct);
    });
    this._els.slider.addEventListener("change", (e) => {
      const pct = Number(e.target.value);
      this._dragging = false;
      this._dragPct = null;
      this._setLightBrightness(pct);
    });
    this._els.pumpBtn.addEventListener("click", () => this._togglePump());
    this._els.foodBtn.addEventListener("click", () => this._pressButton("resetPlantFood"));
    this._els.gear.addEventListener("click", () => this._openSettings());
    this._els.schedule.addEventListener("click", () => this._openSchedule());
    root.querySelector(".og-dlg-close").addEventListener("click", () => this._els.dialog.close());
    this._els.dialog.addEventListener("click", (e) => {
      if (e.target === this._els.dialog) this._els.dialog.close();
    });
  }

  _state(key) {
    const eid = this._map?.[key];
    return eid ? this._hass?.states?.[eid] : undefined;
  }

  _toggleLight() {
    const eid = this._map?.growLight;
    if (!eid || !this._hass) return;
    const isOn = this._state("growLight")?.state === "on";
    this._hass.callService("light", isOn ? "turn_off" : "turn_on", { entity_id: eid });
  }

  _setLightBrightness(pct) {
    const eid = this._map?.growLight;
    if (!eid || !this._hass) return;
    if (pct <= 0) {
      this._hass.callService("light", "turn_off", { entity_id: eid });
    } else {
      this._hass.callService("light", "turn_on", {
        entity_id: eid,
        brightness_pct: Math.min(100, Math.max(1, Math.round(pct))),
      });
    }
  }

  _togglePump() {
    const eid = this._map?.pumpTest;
    if (!eid || !this._hass) return;
    this._hass.callService("switch", "toggle", { entity_id: eid });
  }

  _pressButton(key) {
    const eid = this._map?.[key];
    if (!eid || !this._hass) return;
    this._hass.callService("button", "press", { entity_id: eid });
  }

  _openHash(hash) {
    if (!hash) return false;
    window.history.pushState(null, "", hash);
    window.dispatchEvent(new Event("location-changed"));
    return true;
  }

  _openSettings() {
    if (this._config.settings_hash && this._openHash(this._config.settings_hash)) return;
    this._populateDialog();
    this._els.dialog.showModal();
  }

  _openSchedule() {
    if (this._config.schedule_hash && this._openHash(this._config.schedule_hash)) return;
    this._openSettings();
  }

  _applyLightVisuals(pct) {
    const p = Math.max(0, Math.min(100, pct));
    const frac = p / 100;
    this._els.stage.dataset.lit = p > 0 ? "on" : "off";
    this._els.stage.style.setProperty("--og-light-pct", String(p));
    this._els.cone.setAttribute("opacity", p > 0 ? (0.12 + 0.88 * frac).toFixed(2) : "0");
    this._els.ledBar.setAttribute("opacity", p > 0 ? (0.35 + 0.65 * frac).toFixed(2) : "0");
    this._els.leafHis.forEach((el) =>
      el.setAttribute("opacity", p > 0 ? (0.2 + 0.65 * frac).toFixed(2) : "0.08")
    );
    this._els.pct.textContent = `${Math.round(p)}%`;
    this._els.slider.style.setProperty("--og-fill", `${p}%`);
    if (!this._dragging) {
      this._els.slider.value = String(Math.round(p));
    }
    this._els.lightBtn.dataset.on = p > 0 ? "true" : "false";
    this._els.lightLabel.textContent = p > 0 ? "Lights on" : "Lights off";
  }

  _populateDialog() {
    const body = this._els.dlgBody;
    body.innerHTML = "";
    const addGroup = (title) => {
      const grp = document.createElement("div");
      grp.className = "og-dlg-group";
      const lbl = document.createElement("div");
      lbl.className = "og-dlg-label";
      lbl.textContent = title;
      grp.appendChild(lbl);
      body.appendChild(grp);
      return grp;
    };

    const addSelect = (grp, label, key) => {
      const st = this._state(key);
      if (!st) return;
      const row = document.createElement("div");
      row.className = "og-row";
      row.innerHTML = `<span>${escapeHtml(label)}</span>`;
      const sel = document.createElement("select");
      sel.className = "og-ctrl";
      for (const opt of st.attributes?.options || []) {
        const o = document.createElement("option");
        o.value = opt;
        o.textContent = opt;
        o.selected = opt === st.state;
        sel.appendChild(o);
      }
      sel.addEventListener("change", () => {
        this._hass.callService("select", "select_option", {
          entity_id: st.entity_id,
          option: sel.value,
        });
      });
      row.appendChild(sel);
      grp.appendChild(row);
    };

    const addNumber = (grp, label, key) => {
      const st = this._state(key);
      if (!st) return;
      const row = document.createElement("div");
      row.className = "og-row";
      const unit = st.attributes?.unit_of_measurement || "";
      row.innerHTML = `<span>${escapeHtml(label)}${unit ? ` (${escapeHtml(unit)})` : ""}</span>`;
      const inp = document.createElement("input");
      inp.type = "number";
      inp.className = "og-ctrl";
      inp.style.width = "84px";
      inp.min = st.attributes?.min ?? 0;
      inp.max = st.attributes?.max ?? 999;
      inp.step = st.attributes?.step ?? 1;
      inp.value = st.state;
      inp.addEventListener("change", () => {
        this._hass.callService("number", "set_value", {
          entity_id: st.entity_id,
          value: Number(inp.value),
        });
      });
      row.appendChild(inp);
      grp.appendChild(row);
    };

    const addTime = (grp, label, key) => {
      const st = this._state(key);
      if (!st) return;
      const row = document.createElement("div");
      row.className = "og-row";
      row.innerHTML = `<span>${escapeHtml(label)}</span>`;
      const inp = document.createElement("input");
      inp.type = "time";
      inp.className = "og-ctrl";
      inp.value = String(st.state || "08:00").slice(0, 5);
      inp.addEventListener("change", () => {
        this._hass.callService("time", "set_value", {
          entity_id: st.entity_id,
          time: `${inp.value}:00`,
        });
      });
      row.appendChild(inp);
      grp.appendChild(row);
    };

    const addSwitch = (grp, label, key) => {
      const st = this._state(key);
      if (!st) return;
      const row = document.createElement("div");
      row.className = "og-row";
      row.innerHTML = `<span>${escapeHtml(label)}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "og-ctrl";
      btn.style.cursor = "pointer";
      const sync = (on) => {
        btn.textContent = on ? "On" : "Off";
        btn.style.background = on ? "var(--og-leaf)" : "";
        btn.style.color = on ? "#fff" : "";
      };
      sync(st.state === "on");
      btn.addEventListener("click", () => {
        const next = btn.textContent !== "On";
        sync(next);
        this._hass.callService("switch", next ? "turn_on" : "turn_off", {
          entity_id: st.entity_id,
        });
      });
      row.appendChild(btn);
      grp.appendChild(row);
    };

    const addButton = (grp, label, key) => {
      const st = this._state(key);
      if (!st) return;
      const row = document.createElement("div");
      row.className = "og-row";
      row.innerHTML = `<span>${escapeHtml(label)}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "og-ctrl";
      btn.textContent = "Run";
      btn.style.cursor = "pointer";
      btn.addEventListener("click", () => this._pressButton(key));
      row.appendChild(btn);
      grp.appendChild(row);
    };

    const gPlant = addGroup("Crop & nutrients");
    addSelect(gPlant, "Plant type", "plantType");
    addNumber(gPlant, "Days planted", "daysPlanted");
    addNumber(gPlant, "Nutrient cycle", "nutrientCycle");
    addButton(gPlant, "Reset plant food", "resetPlantFood");
    addButton(gPlant, "Sync garden clock", "syncClock");

    const gLight = addGroup("Light schedule");
    addTime(gLight, "Light on", "lightOnTime");
    addTime(gLight, "Light off", "lightOffTime");
    addSwitch(gLight, "Sunrise & sunset", "sunriseSunset");
    addNumber(gLight, "Sunrise ramp", "sunriseDuration");
    addNumber(gLight, "Sunset ramp", "sunsetDuration");

    const gPump = addGroup("Pump & modes");
    addNumber(gPump, "Pump on duration", "pumpOnDuration");
    addNumber(gPump, "Pump off duration", "pumpOffDuration");
    addSwitch(gPump, "Hydro mode", "hydroMode");
    addSwitch(gPump, "Pump safety mode", "pumpSafetyMode");
    addSwitch(gPump, "Vacation mode", "vacationMode");
    addSwitch(gPump, "Audio alerts", "audioAlerts");
    addTime(gPump, "Audio alerts start", "audioAlertsStart");
    addTime(gPump, "Audio alerts end", "audioAlertsEnd");
  }

  _render() {
    if (!this._hass) return;
    this._buildDom();
    this._map = resolveGardenEntities(this._hass, this._config);

    const isDark = Boolean(this._hass.themes?.darkMode);
    this.setAttribute("data-theme", isDark ? "dark" : "light");
    const bodyGrad = isDark ? "url(#og-body-dark)" : "url(#og-body-light)";
    const rim = isDark ? "rgba(255,255,255,0.16)" : "rgba(26,37,49,0.14)";
    this._els.hoodBody.setAttribute("fill", bodyGrad);
    this._els.hoodBody.setAttribute("stroke", rim);
    this._els.basinBody.setAttribute("fill", bodyGrad);
    this._els.basinBody.setAttribute("stroke", rim);

    const online = this._state("connected")?.state !== "off";
    const days = this._state("daysPlanted")?.state;
    const plantType = this._state("plantType")?.state;
    const parts = [online ? "Online" : "Offline"];
    if (days && days !== "unknown" && days !== "unavailable") parts.push(`Day ${days}`);
    if (plantType && plantType !== "unknown" && plantType !== "unavailable") parts.push(plantType);

    this._els.title.textContent = this._config.name || "AeroGarden";
    this._els.dot.dataset.online = String(online);
    this._els.subtext.textContent = parts.join(", ");

    const lightState = this._state("growLight");
    const lightOn = lightState?.state === "on";
    const bri = Number(lightState?.attributes?.brightness ?? (lightOn ? 255 : 0));
    const livePct = lightOn ? Math.max(1, Math.round((bri * 100) / 255)) : 0;
    this._applyLightVisuals(this._dragging && this._dragPct !== null ? this._dragPct : livePct);

    const pumpRunning =
      this._state("pumpRunning")?.state === "on" || this._state("pumpTest")?.state === "on";
    this._els.stage.dataset.pump = pumpRunning ? "on" : "off";
    this._els.pumpBtn.dataset.active = pumpRunning ? "pump" : "off";
    this._els.pumpLabel.textContent = pumpRunning ? "Pump running" : "Pump test";

    const lowWater =
      this._state("lowWater")?.state === "on" || this._state("waterLevel")?.state === "low";
    this._els.waterChip.dataset.tone = lowWater ? "warn" : "hydro";
    this._els.waterText.textContent = lowWater ? "Low water" : "Water ok";
    this._els.waterFill.setAttribute("fill", lowWater ? "url(#og-water-low)" : "url(#og-water-ok)");
    this._els.waterFill.setAttribute("y", lowWater ? "232" : "212");
    this._els.waterFill.setAttribute("height", lowWater ? "16" : "36");
    this._els.wavePath.setAttribute(
      "transform",
      lowWater ? "translate(0, 20)" : "translate(0, 0)"
    );

    const addFood = this._state("addPlantFood")?.state === "on";
    const foodDays = this._state("plantFoodReminder")?.state;
    this._els.foodChip.dataset.tone = addFood ? "warn" : "ok";
    this._els.foodText.textContent = addFood
      ? "Add plant food"
      : foodDays && foodDays !== "unknown"
        ? `Plant food in ${foodDays} d`
        : "Plant food ok";

    this._els.statusLed.setAttribute(
      "fill",
      !online ? "#ef4444" : lowWater || addFood ? "#f59e0b" : pumpRunning ? "#38bdf8" : "#43a96a"
    );

    const lightSched = this._state("lightSchedule")?.state;
    const pumpSched = this._state("pumpSchedule")?.state;
    const schedPieces = [];
    if (lightSched && lightSched !== "unknown") schedPieces.push(`Lights ${lightSched}`);
    if (pumpSched && pumpSched !== "unknown") schedPieces.push(`Pump ${pumpSched}`);
    this._els.schedule.textContent = schedPieces.join("   ") || "Tap to adjust schedules";
  }
}

class OpenGardenCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...(config || {}) };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
  }

  _render() {
    if (!this.innerHTML) {
      this.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:12px;padding:8px 0;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;">
            <span>Title</span>
            <input data-k="name" type="text" placeholder="AeroGarden" style="padding:8px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;">
            <span>Settings popup hash (optional)</span>
            <input data-k="settings_hash" type="text" placeholder="#garden-settings" style="padding:8px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;">
            <span>Schedule popup hash (optional)</span>
            <input data-k="schedule_hash" type="text" placeholder="#garden-schedule" style="padding:8px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);" />
          </label>
        </div>
      `;
      this.querySelectorAll("input").forEach((inp) => {
        inp.addEventListener("change", () => {
          const next = { ...this._config };
          const k = inp.dataset.k;
          if (inp.value.trim()) next[k] = inp.value.trim();
          else delete next[k];
          this._config = next;
          this.dispatchEvent(
            new CustomEvent("config-changed", {
              detail: { config: next },
              bubbles: true,
              composed: true,
            })
          );
        });
      });
    }
    this.querySelectorAll("input").forEach((inp) => {
      inp.value = this._config?.[inp.dataset.k] || "";
    });
  }
}

if (!customElements.get("opengarden-card")) {
  customElements.define("opengarden-card", OpenGardenCard);
}
if (!customElements.get("opengarden-card-editor")) {
  customElements.define("opengarden-card-editor", OpenGardenCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "opengarden-card")) {
  window.customCards.push({
    type: "opengarden-card",
    name: "OpenGarden Bounty Card",
    preview: true,
    description: `Interactive animated AeroGarden Bounty card (v${CARD_VERSION})`,
  });
}
