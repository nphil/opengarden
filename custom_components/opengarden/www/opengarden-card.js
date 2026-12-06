/**
 * OpenGarden Bounty Card — zero-dependency ES module for Home Assistant.
 *
 * Features an architectural side-elevation SVG illustration of the AeroGarden
 * with live brightness light cone, animated water waves/bubbles during pump
 * operation, theme-matched frosted-glass/ceramic finish, container-query layout,
 * and a full hardware controls dialog.
 */

const CARD_VERSION = "0.1.4";

const SUFFIX_KEYS = [
  ["light", "grow_light", "growLight"],
  ["switch", "pump_test", "pumpTest"],
  ["switch", "sunrise_sunset", "sunriseSunset"],
  ["switch", "vacation_mode", "vacationMode"],
  ["switch", "audio_alerts", "audioAlerts"],
  ["binary_sensor", "pump_safety_mode", "pumpSafetyMode"],
  ["binary_sensor", "hydro_mode", "hydroMode"],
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
  ["button", "snooze_low_water", "snoozeLowWater"],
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
  --og-gold: #df9a1f;
  --og-gold-ink: #231804;
  --og-hydro: #0284c7;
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
    grid-template-columns: minmax(235px, 0.96fr) 1.14fr;
    align-items: center;
    gap: 22px;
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
  padding: 12px 10px 8px;
  background:
    radial-gradient(
      ellipse 80% 55% at 50% 22%,
      color-mix(in srgb, var(--og-gold) calc(var(--og-light-pct, 0) * 0.20%), transparent),
      transparent 72%
    ),
    radial-gradient(
      ellipse 70% 35% at 50% 85%,
      color-mix(in srgb, var(--og-hydro) 8%, transparent),
      transparent 75%
    ),
    color-mix(in srgb, var(--primary-text-color) 3.5%, transparent);
  border: 1px solid color-mix(in srgb, var(--primary-text-color) 8%, transparent);
  transition: background 220ms ease;
}

.og-svg {
  width: 100%;
  max-width: 292px;
  height: auto;
  display: block;
}

.og-cone,
.og-cone-core,
.og-deck-glow {
  transition: opacity 220ms ease;
}

.og-led-bar {
  transition: opacity 220ms ease, filter 220ms ease;
}

.og-water-wave,
.og-water-wave-2 {
  transform-origin: center;
  opacity: 0;
  transition: opacity 260ms ease;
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

.og-stage[data-pump="on"] .og-water-wave-2 {
  opacity: 0.72;
}

.og-stage[data-pump="on"] .og-wave-path {
  animation: og-wave-slide 2.5s linear infinite;
}

.og-stage[data-pump="on"] .og-wave-path-2 {
  animation: og-wave-slide-rev 3.4s linear infinite;
}

.og-stage[data-pump="on"] .og-bubble {
  animation: og-bubble-rise 2.1s ease-in infinite;
}

.og-stage[data-pump="on"] .og-bubble-b { animation-delay: 0.45s; animation-duration: 2.4s; }
.og-stage[data-pump="on"] .og-bubble-c { animation-delay: 0.95s; animation-duration: 1.85s; }
.og-stage[data-pump="on"] .og-bubble-d { animation-delay: 1.35s; animation-duration: 2.3s; }
.og-stage[data-pump="on"] .og-bubble-e { animation-delay: 0.25s; animation-duration: 2.6s; }
.og-stage[data-pump="on"] .og-bubble-f { animation-delay: 1.7s; animation-duration: 2.0s; }

.og-stage[data-pump="on"] .og-drop {
  animation: og-drop-fall 1.1s ease-in infinite;
}
.og-stage[data-pump="on"] .og-drop-b { animation-delay: 0.36s; }
.og-stage[data-pump="on"] .og-drop-c { animation-delay: 0.72s; }

.og-stage[data-lit="on"] .og-canopy {
  animation: og-sway 5.8s ease-in-out infinite;
  transform-origin: 160px 182px;
}

@keyframes og-wave-slide {
  0% { transform: translateX(0); }
  100% { transform: translateX(-44px); }
}

@keyframes og-wave-slide-rev {
  0% { transform: translateX(-44px); }
  100% { transform: translateX(0); }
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
  .og-stage[data-pump="on"] .og-wave-path-2,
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
<svg class="og-svg" viewBox="0 0 320 286" role="img" aria-label="AeroGarden Bounty Elite illustration">
  <defs>
    <radialGradient id="og-floor-shadow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#000000" stop-opacity="0.34"/>
      <stop offset="65%" stop-color="#000000" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="og-metal" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#6e7a88"/>
      <stop offset="28%" stop-color="#cbd5e1"/>
      <stop offset="52%" stop-color="#f1f5f9"/>
      <stop offset="78%" stop-color="#94a3b8"/>
      <stop offset="100%" stop-color="#52606d"/>
    </linearGradient>
    <linearGradient id="og-metal-h" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#64748b"/>
      <stop offset="20%" stop-color="#cbd5e1"/>
      <stop offset="50%" stop-color="#f8fafc"/>
      <stop offset="80%" stop-color="#cbd5e1"/>
      <stop offset="100%" stop-color="#64748b"/>
    </linearGradient>
    <linearGradient id="og-body-dark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2a3444"/>
      <stop offset="55%" stop-color="#1b2330"/>
      <stop offset="100%" stop-color="#111722"/>
    </linearGradient>
    <linearGradient id="og-body-light" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="55%" stop-color="#f1f5f9"/>
      <stop offset="100%" stop-color="#dbe3ec"/>
    </linearGradient>
    <linearGradient id="og-deck-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#354152"/>
      <stop offset="100%" stop-color="#222b38"/>
    </linearGradient>
    <linearGradient id="og-cone-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fff0b3" stop-opacity="0.54"/>
      <stop offset="48%" stop-color="#f2b84b" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#f2b84b" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="og-cone-core-grad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fffbeb" stop-opacity="0.65"/>
      <stop offset="40%" stop-color="#fde68a" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#f2b84b" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="og-deck-wash" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fde68a" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#f2b84b" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="og-water-ok" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#67d8f7" stop-opacity="0.90"/>
      <stop offset="45%" stop-color="#22b0e8" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#026aa7" stop-opacity="0.98"/>
    </linearGradient>
    <linearGradient id="og-water-low" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fcd34d" stop-opacity="0.90"/>
      <stop offset="100%" stop-color="#d97706" stop-opacity="0.96"/>
    </linearGradient>
    <filter id="og-glow" x="-20%" y="-60%" width="140%" height="260%">
      <feGaussianBlur stdDeviation="4.5" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
    <clipPath id="og-tank-clip">
      <rect x="68" y="208" width="184" height="44" rx="11"/>
    </clipPath>
  </defs>

  <!-- Grounded ambient shadow -->
  <ellipse cx="160" cy="272" rx="108" ry="8" fill="url(#og-floor-shadow)"/>

  <!-- Telescoping stainless steel rear post + collar -->
  <rect x="154" y="42" width="12" height="144" rx="4" fill="url(#og-metal)"/>
  <rect x="157" y="42" width="2.5" height="144" fill="#ffffff" opacity="0.42"/>
  <rect x="151" y="138" width="18" height="7" rx="2.5" fill="url(#og-metal-h)" stroke="rgba(15,23,42,0.28)" stroke-width="0.6"/>

  <!-- Soft outer + crisp inner volumetric grow light cones -->
  <polygon class="og-cone" points="64,53 256,53 288,188 32,188" fill="url(#og-cone-grad)" opacity="0"/>
  <polygon class="og-cone-core" points="86,53 234,53 254,186 66,186" fill="url(#og-cone-core-grad)" opacity="0"/>

  <!-- Top light wash reflected off canopy deck -->
  <ellipse class="og-deck-glow" cx="160" cy="182" rx="92" ry="12" fill="url(#og-deck-wash)" opacity="0"/>

  <!-- Sleek Bounty Elite light hood -->
  <path class="og-hood-body"
        d="M50,28 C53,17 70,13 160,13 C250,13 267,17 270,28 L256,51 C251,54 69,54 64,51 Z"
        fill="url(#og-body-dark)" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
  <path d="M72,19 Q160,15 248,19" stroke="url(#og-metal-h)" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="0.55"/>
  <rect x="74" y="48" width="172" height="5.5" rx="2.75" fill="#46505d"/>
  <rect class="og-led-bar" x="74" y="48" width="172" height="5.5" rx="2.75" fill="#fff2b8" filter="url(#og-glow)" opacity="0"/>

  <!-- Botanical foliage canopy anchored into pod domes -->
  <g class="og-canopy">
    <!-- Deep-emerald background depth leaves -->
    <path d="M98,179 C84,154 64,142 56,122 C76,120 96,136 105,168 Z" fill="#1e6f4c"/>
    <path d="M148,179 C130,142 120,114 134,84 C150,104 158,136 156,179 Z" fill="#237550"/>
    <path d="M222,179 C234,154 256,144 264,124 C244,122 224,136 216,168 Z" fill="#257a53"/>

    <!-- Mid-tone lush herb leaves -->
    <path d="M104,179 C95,148 92,122 106,100 C120,118 122,148 112,179 Z" fill="#2f9462"/>
    <path d="M114,179 C124,152 140,140 150,124 C134,122 118,136 110,168 Z" fill="#3dad72"/>
    <path d="M161,179 C155,134 170,98 188,80 C196,112 186,148 168,179 Z" fill="#349e68"/>
    <path d="M214,179 C205,152 198,132 208,110 C224,124 228,148 220,179 Z" fill="#2f9462"/>

    <!-- Bright sunlit foreground shoots & leaf veins -->
    <path d="M166,179 C180,148 202,134 212,112 C194,114 176,130 164,166 Z" fill="#52c786" opacity="0.92"/>
    <path d="M138,179 C132,162 122,150 112,140 C125,142 135,154 142,179 Z" fill="#63d494" opacity="0.9"/>
    <path d="M196,179 C202,162 212,152 222,144 C210,144 200,156 192,179 Z" fill="#63d494" opacity="0.9"/>
    <path class="og-leaf-hi" d="M106,102 C113,120 113,142 108,162" stroke="#d1fae5" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="0.22"/>
    <path class="og-leaf-hi" d="M187,82 C186,112 178,140 169,164" stroke="#d1fae5" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.24"/>
    <path class="og-leaf-hi" d="M210,113 C200,130 186,146 174,162" stroke="#d1fae5" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.18"/>
  </g>

  <!-- Grow deck with sculpted pod collars and brown coco plugs -->
  <path d="M46,189 C46,182 54,179 66,179 L254,179 C266,179 274,182 274,189 L269,197 L51,197 Z"
        fill="url(#og-deck-grad)" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>
  <!-- Pod collars & peat plugs -->
  <g>
    <rect x="88" y="176" width="22" height="5" rx="2.5" fill="#7c8b9e"/>
    <rect x="93" y="174.5" width="12" height="3" rx="1.5" fill="#6b4f3a"/>
    <rect x="131" y="176" width="22" height="5" rx="2.5" fill="#7c8b9e"/>
    <rect x="136" y="174.5" width="12" height="3" rx="1.5" fill="#6b4f3a"/>
    <rect x="172" y="176" width="22" height="5" rx="2.5" fill="#7c8b9e"/>
    <rect x="177" y="174.5" width="12" height="3" rx="1.5" fill="#6b4f3a"/>
    <rect x="213" y="176" width="22" height="5" rx="2.5" fill="#7c8b9e"/>
    <rect x="218" y="174.5" width="12" height="3" rx="1.5" fill="#6b4f3a"/>
  </g>

  <!-- Tapered Bounty Elite basin body + stainless accent lip -->
  <path class="og-basin-body"
        d="M44,196 L276,196 L266,252 C264,262 254,269 240,269 L80,269 C66,269 56,262 54,252 Z"
        fill="url(#og-body-dark)" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
  <rect x="46" y="194" width="228" height="4.5" rx="2.25" fill="url(#og-metal-h)" opacity="0.92"/>

  <!-- Cutaway water reservoir window -->
  <rect x="68" y="208" width="184" height="44" rx="11" fill="#09101a" stroke="rgba(255,255,255,0.15)" stroke-width="1.1"/>
  <g clip-path="url(#og-tank-clip)">
    <!-- Water column (y/height adjusted dynamically for water level) -->
    <rect class="og-water-fill" x="66" y="218" width="188" height="36" fill="url(#og-water-ok)"/>
    <!-- Counter-phase secondary wave depth -->
    <g class="og-water-wave-2">
      <path class="og-wave-path-2"
            d="M62,220 Q73,225 84,220 T106,220 T128,220 T150,220 T172,220 T194,220 T216,220 T238,220 T260,220 T282,220 T304,220 L304,234 L62,234 Z"
            fill="#0ea5e9" opacity="0.40"/>
    </g>
    <!-- Primary shimmering surface wave -->
    <g class="og-water-wave">
      <path class="og-wave-path"
            d="M62,219 Q73,213 84,219 T106,219 T128,219 T150,219 T172,219 T194,219 T216,219 T238,219 T260,219 T282,219 T304,219 L304,232 L62,232 Z"
            fill="#a5f3fc" opacity="0.52"/>
    </g>
    <!-- Root trickle drops from grow deck when pump active -->
    <g class="og-trickle">
      <line class="og-drop" x1="108" y1="207" x2="108" y2="216" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
      <line class="og-drop og-drop-b" x1="160" y1="207" x2="160" y2="216" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
      <line class="og-drop og-drop-c" x1="212" y1="207" x2="212" y2="216" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
    </g>
    <!-- Rising micro-bubbles -->
    <g class="og-bubbles">
      <circle class="og-bubble" cx="92" cy="248" r="2.4" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-b" cx="122" cy="249" r="1.9" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-c" cx="152" cy="247" r="2.8" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-d" cx="176" cy="249" r="2.0" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-e" cx="204" cy="248" r="2.5" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-f" cx="228" cy="249" r="1.7" fill="#e0f2fe"/>
    </g>
  </g>
  <!-- Subtle sight-glass fill ticks + top specular highlight -->
  <g stroke="#ffffff" stroke-width="1" stroke-linecap="round" opacity="0.28">
    <line x1="242" y1="219" x2="247" y2="219"/>
    <line x1="244" y1="229" x2="247" y2="229"/>
    <line x1="242" y1="239" x2="247" y2="239"/>
  </g>
  <path d="M76,212 L244,212" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.24"/>

  <!-- Front status dot -->
  <circle class="og-status-led" cx="160" cy="260.5" r="3.2" fill="#43a96a"/>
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
      coneCore: root.querySelector(".og-cone-core"),
      deckGlow: root.querySelector(".og-deck-glow"),
      ledBar: root.querySelector(".og-led-bar"),
      hoodBody: root.querySelector(".og-hood-body"),
      basinBody: root.querySelector(".og-basin-body"),
      waterFill: root.querySelector(".og-water-fill"),
      wavePath: root.querySelector(".og-wave-path"),
      wavePath2: root.querySelector(".og-wave-path-2"),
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
    this._els.cone.setAttribute("opacity", p > 0 ? (0.14 + 0.86 * frac).toFixed(2) : "0");
    this._els.coneCore.setAttribute("opacity", p > 0 ? (0.12 + 0.78 * frac).toFixed(2) : "0");
    this._els.deckGlow.setAttribute("opacity", p > 0 ? (0.15 + 0.75 * frac).toFixed(2) : "0");
    this._els.ledBar.setAttribute("opacity", p > 0 ? (0.4 + 0.6 * frac).toFixed(2) : "0");
    this._els.leafHis.forEach((el) =>
      el.setAttribute("opacity", p > 0 ? (0.18 + 0.58 * frac).toFixed(2) : "0.06")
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

    const addReadOnly = (grp, label, key) => {
      const st = this._state(key);
      if (!st) return;
      const row = document.createElement("div");
      row.className = "og-row";
      const val = st.state === "on" ? "Enabled" : st.state === "off" ? "Off" : st.state;
      row.innerHTML = `<span>${escapeHtml(label)}</span><span style="color:var(--secondary-text-color)">${escapeHtml(val)}</span>`;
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
    addButton(gPump, "Snooze low water (4 h)", "snoozeLowWater");
    addSwitch(gPump, "Vacation mode", "vacationMode");
    addSwitch(gPump, "Audio alerts", "audioAlerts");
    addTime(gPump, "Audio alerts start", "audioAlertsStart");
    addTime(gPump, "Audio alerts end", "audioAlertsEnd");
    addReadOnly(gPump, "Pump safety mode", "pumpSafetyMode");
    addReadOnly(gPump, "Hydro mode", "hydroMode");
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
    if (days && days !== "unknown" && days !== "unavailable") {
      const n = Number(days);
      parts.push(`Day ${Number.isFinite(n) ? Math.round(n) : days}`);
    }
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
    this._els.waterFill.setAttribute("y", lowWater ? "238" : "218");
    this._els.waterFill.setAttribute("height", lowWater ? "16" : "36");
    this._els.wavePath.setAttribute(
      "transform",
      lowWater ? "translate(0, 20)" : "translate(0, 0)"
    );
    this._els.wavePath2.setAttribute(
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
    if (pumpSched && pumpSched !== "unknown") {
      schedPieces.push(schedPieces.length ? `pump ${pumpSched}` : `Pump ${pumpSched}`);
    }
    this._els.schedule.textContent = schedPieces.join(", ") || "Tap to adjust schedules";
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
