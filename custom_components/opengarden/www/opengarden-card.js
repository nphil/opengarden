/**
 * OpenGarden Bounty Card — zero-dependency ES module for Home Assistant.
 *
 * Architectural side-elevation SVG of the AeroGarden with live grow-light cone,
 * animated pump waves/bubbles, unified tactile light & water-pump switches,
 * stage-aware hydroponic care tips & botanical tidbits, responsive container
 * layout across phone/tablet/desktop, and a mobile-sheet controls dialog.
 */

const CARD_VERSION = "0.1.10";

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

/**
 * Curated indoor hydroponic care database keyed by OpenGarden plant type.
 * Each plant defines age-based growth stages (maxDay inclusive) plus real
 * botanical/hydroponic tidbits interleaved gently into the carousel.
 */
const HYDRO_GUIDES = {
  Lettuce: {
    stages: [
      {
        maxDay: 10,
        label: "Sprouting",
        tips: [
          "Keep the light hood at its lowest height so young sprouts build sturdy stems instead of stretching leggy.",
          "Remove humidity domes as soon as seedlings touch the plastic — trapped moisture encourages damping-off.",
          "Lettuce prefers cool water (60–70 °F) and mild nutrients (EC 0.8–1.2); avoid extra plant food early on.",
        ],
      },
      {
        maxDay: 28,
        label: "Leaf building",
        tips: [
          "Keep the LED hood 2–4 inches above the tallest leaves for tight, crisp rosettes rather than tall stalks.",
          "Give the canopy gentle room airflow if leaf edges curl or brown — tipburn is usually calcium transport stalling in still air.",
          "Top off with fresh room-temperature water as consumption rises; target pH 5.5–6.5 if you check your reservoir.",
        ],
      },
      {
        maxDay: 55,
        label: "Prime harvest",
        tips: [
          "Harvest outer leaves first from the base ('cut and come again') so the center crown keeps producing fresh growth.",
          "Never trim more than a third of a head at once — leaving the inner rosette intact speeds regrowth within days.",
          "Flush and refill the reservoir every 2–4 weeks to clear mineral salts and keep roots bright white.",
        ],
      },
      {
        maxDay: Infinity,
        label: "Mature & replant window",
        tips: [
          "Watch for bolting: a fast central stalk, milky sap, or bitter taste means the plant is done — harvest the rest and start a fresh batch.",
          "Lettuce peaks around 45–65 days in countertop hydroponics; rotating in new pods keeps leaves sweet and tender.",
          "Check the reservoir for matted brown roots near the pump intake and trim up to a third with clean scissors if crowded.",
          "Before starting a new batch, empty and wipe the basin thoroughly to clear biofilm and salt crust.",
        ],
      },
    ],
    tidbits: [
      "NASA grew and ate the first space-grown romaine lettuce aboard the ISS in 2015 using LED hydroponics very similar to your countertop unit.",
      "Lettuce belongs to the sunflower family (Asteraceae) — its Latin name, Lactuca, comes from the milky latex sap it produces when bolting.",
      "Hydroponic lettuce uses up to 90% less water than field-grown greens and typically reaches harvest 30–40% faster.",
    ],
  },

  Herbs: {
    stages: [
      {
        maxDay: 14,
        label: "Germination",
        tips: [
          "Basil sprouts in 4–7 days while parsley, thyme, and oregano can take 2–3 weeks — keep slower pods undisturbed.",
          "Don't thin herb seedlings: multiple stems per pod grow into fuller, heavier-yielding bunches.",
          "Pop humidity domes off each pod individually as soon as its sprouts brush the top.",
        ],
      },
      {
        maxDay: 35,
        label: "Shaping & canopy",
        tips: [
          "Pinch fast growers like basil just above a leaf node once they hit 5–6 inches — each cut splits into two bushy branches.",
          "Keep the hood 4–6 inches over the canopy and prune tall growers early so slower herbs like thyme aren't shaded out.",
          "Do a full water change every 3–4 weeks so aromatic oils stay vibrant and mineral salts don't build up.",
        ],
      },
      {
        maxDay: 90,
        label: "Active harvest",
        tips: [
          "Harvest regularly using 'cut and come again' — frequent light trims keep herbs tender and delay woody stems.",
          "Pinch off any flower buds on basil, mint, or cilantro right away; flowering shifts flavor bitter and slows leaf growth.",
          "Inspect roots monthly and trim up to a third of dense outer tangles (especially mint) to protect the pump intake.",
        ],
      },
      {
        maxDay: Infinity,
        label: "Long-term herb care",
        tips: [
          "Woody Mediterranean herbs (thyme, oregano, sage) can run for 6+ months with monthly root trims and fresh reservoir refills.",
          "If cilantro or dill bolts and turns feathery, swap just that pod for a fresh planting while keeping perennial herbs going.",
          "Clear yellowing lower leaves near the grow deck to keep airflow moving and prevent mold around the stems.",
        ],
      },
    ],
    tidbits: [
      "Pinching basil above a leaf pair removes apical auxin dominance, forcing two side shoots to grow — doubling your yield with every trim.",
      "Basil, mint, thyme, oregano, and sage all belong to the mint family (Lamiaceae), recognizable by their square stems.",
      "Indoor herbs often pack higher essential oil concentrations than outdoor ones because steady LED spectra eliminate weather stress.",
    ],
  },

  Peppers: {
    stages: [
      {
        maxDay: 20,
        label: "Warm germination",
        tips: [
          "Peppers sprout slowly (7–21 days) and love warmth (75–80 °F) — patience pays off if pods look quiet at first.",
          "Once true leaves appear, thin each pod down to the single strongest seedling so the woody stem and roots have room.",
          "Keep the hood low (3–4 inches above seedlings) to build a compact, sturdy trunk rather than a weak tall stem.",
        ],
      },
      {
        maxDay: 50,
        label: "Vegetative structure",
        tips: [
          "Prune lower leaves hovering right over the deck to keep airflow clean, and pinch early buds until the plant has a strong frame.",
          "Peppers are heavy feeders once established (EC 2.0–3.0, pH 5.8–6.5); keep the reservoir topped off between feedings.",
          "Space fruiting plants generously — leaving adjacent pods empty prevents branches from tangling and blocking light.",
        ],
      },
      {
        maxDay: 85,
        label: "Flowering & pollination",
        tips: [
          "Indoors has no wind or bees: gently tap open white blossoms daily with an electric toothbrush or cotton swab to set fruit.",
          "If flowers drop without fruiting, check room heat (over 85 °F causes blossom drop) and refresh the reservoir for balanced nutrients.",
          "Keep the LED hood 4–6 inches above the canopy; once at max height, top the highest growing tip to push energy into side branches.",
        ],
      },
      {
        maxDay: Infinity,
        label: "Perennial fruiting",
        tips: [
          "Peppers are true perennials — with monthly root trims (max 1/3 removed) and full water changes, a healthy plant can fruit for 1–3+ years.",
          "Harvest peppers as they reach full color and glossy skin; picking ripe pods triggers the plant to set another wave of blossoms.",
          "Support heavy fruiting branches if they lean, and prune back leggy upper shoots after a big harvest flush to rejuvenate growth.",
        ],
      },
    ],
    tidbits: [
      "Birds lack capsaicin pain receptors, so wild chili peppers evolved spiciness specifically to deter mammals while letting birds spread their seeds.",
      "Unlike lettuce, peppers are tropical perennials — indoors under LEDs, one well-tended plant can keep producing for years.",
      "Slight controlled stress between water top-ups can subtly boost capsaicin levels in hot peppers as they ripen.",
    ],
  },

  Tomatoes: {
    stages: [
      {
        maxDay: 14,
        label: "Germination",
        tips: [
          "Tomatoes germinate fastest above 70 °F; remove domes as soon as seedlings reach the plastic.",
          "Thin each pod to one strong stem once the first true leaves form — two vines in one pod will fight for roots and light.",
          "Keep the LED panel 2–4 inches above young shoots so stems stay thick and compact.",
        ],
      },
      {
        maxDay: 42,
        label: "Vine building",
        tips: [
          "Trim lower leaves touching the grow deck to keep moisture and mold away from the main stem.",
          "Give dwarf tomatoes plenty of breathing room — 1 plant per 2–3 pod slots keeps the canopy well lit and airy.",
          "Flush and refill the reservoir every 2–3 weeks; fruiting vines drink heavily and shift reservoir pH fast.",
        ],
      },
      {
        maxDay: 75,
        label: "Flowering & fruit set",
        tips: [
          "Tomatoes need vibration to release pollen indoors — shake flowering stems gently or buzz the back of clusters with an electric toothbrush daily.",
          "Once the canopy reaches max hood height, top the highest leader so energy goes into swelling fruit instead of scorched leaves.",
          "Steady water levels and fresh nutrient changes help prevent blossom-end rot, which stems from calcium uptake swings.",
        ],
      },
      {
        maxDay: Infinity,
        label: "Ripening & extended yield",
        tips: [
          "Let fruit color fully on the vine and pull away with a gentle twist for peak sweetness.",
          "Trim tangled roots by up to a third every 4–6 weeks so water circulates freely around the pump.",
          "Dwarf hydroponic tomatoes typically fruit heavily for 4–8 months; when new blossoms slow and stems turn woody, start a fresh planting.",
        ],
      },
    ],
    tidbits: [
      "Tomatoes use 'buzz pollination' — their anthers release pollen best around a bumblebee's 250 Hz hum, which is why an electric toothbrush works wonders indoors.",
      "Botanically a berry, tomatoes were mistrusted in 18th-century Europe because their acidity leached lead out of pewter plates.",
      "The distinct 'tomato vine' scent comes from tiny glandular hairs (trichomes) along the stems that release aromatic oils when brushed.",
    ],
  },

  Flowers: {
    stages: [
      {
        maxDay: 18,
        label: "Sprouting",
        tips: [
          "Keep the light hood low while seedlings establish and pull domes off once leaves touch the top.",
          "Flower varieties sprout at different paces — give slower pods up to 3 weeks before giving up on them.",
        ],
      },
      {
        maxDay: 45,
        label: "Bud formation",
        tips: [
          "Pinch growing tips lightly on bushy varieties (like petunias or marigolds) to double the number of blooming stems.",
          "Keep the LED hood 4–6 inches over the foliage and prune tall growers so shorter varieties still get full light.",
        ],
      },
      {
        maxDay: Infinity,
        label: "Continuous bloom",
        tips: [
          "Deadhead faded blooms right below the spent flower — stopping seed formation tells the plant to push fresh buds.",
          "Refresh the reservoir monthly and trim overgrown roots by up to a third to keep flowering strong for months.",
          "Rotate pods slightly if blooms lean outward so the whole arrangement stays balanced under the hood.",
        ],
      },
    ],
    tidbits: [
      "Deadheading interrupts a flower's hormonal signal to make seeds, tricking the plant into producing wave after wave of new blooms.",
      "Many indoor marigolds and nasturtiums are edible — nasturtium petals add a bright, peppery kick to salads.",
    ],
  },

  Microgreens: {
    stages: [
      {
        maxDay: 4,
        label: "Blackout & sprout",
        tips: [
          "Keep newly sown microgreen seeds evenly moist and mist lightly until roots anchor into the pad.",
          "Plain water is all microgreens need for the first 5–7 days — the seed itself holds their starter nutrition.",
        ],
      },
      {
        maxDay: 10,
        label: "Greening up",
        tips: [
          "Good room airflow is critical for dense trays to prevent white fuzz or damping-off (true root hairs look fuzzy only right at the base).",
          "Keep the light close so stems green up deeply without stretching thin.",
        ],
      },
      {
        maxDay: Infinity,
        label: "Harvest ready",
        tips: [
          "Snip microgreens right above the mat with sharp scissors once cotyledons are open or the first true leaves emerge (typically days 7–14).",
          "Microgreens are single-harvest crops — rinse the tray well after cutting and sow a fresh batch right away.",
        ],
      },
    ],
    tidbits: [
      "USDA research found microgreens like red cabbage, cilantro, and radish can contain 4 to 40 times more vitamins and antioxidants by weight than mature leaves.",
      "White fuzzy filaments hugging the base of microgreen stems are usually healthy root hairs, not mold — they vanish with a light mist while mold stays slimy.",
    ],
  },

  "Seed Starter": {
    stages: [
      {
        maxDay: 10,
        label: "Germination",
        tips: [
          "Keep the hood low and lights running 16–24 hours a day so seedlings build compact stems ready for transplanting.",
          "Remove humidity domes once sprouts emerge to harden stems and prevent damping-off.",
        ],
      },
      {
        maxDay: 24,
        label: "Root & true leaves",
        tips: [
          "Wait until seedlings have 2–3 sets of true leaves and firm white roots before moving them into soil.",
          "Add gentle air movement nearby to thicken stems before outdoor transplanting.",
        ],
      },
      {
        maxDay: Infinity,
        label: "Transplant window",
        tips: [
          "Transplant seedlings before roots tangle tightly across neighboring cells (usually weeks 3–5).",
          "Harden off outdoor starts gradually over 5–7 days of dappled shade, and plant out on a cool, overcast afternoon.",
        ],
      },
    ],
    tidbits: [
      "Every seed packs its own starch and protein pantry inside the endosperm — that's why seedlings don't need fertilizer until true leaves open.",
      "Hydroponic starts often develop root systems twice as fast as soil trays, cutting weeks off spring garden prep.",
    ],
  },

  "Grow Bowl": {
    stages: [
      {
        maxDay: 14,
        label: "Settling in",
        tips: [
          "After the first few pump runs, verify crowns sit just above the damp media — burying strawberry crowns invites rot.",
          "Bare-root crowns and dwarf plants wake up slower than seed pods; steady water cycles help feeder roots anchor.",
        ],
      },
      {
        maxDay: 45,
        label: "Establishing",
        tips: [
          "Pinch off the very first strawberry flowers for the first 3–4 weeks so the crown builds strong leaves and roots first.",
          "Keep the pump schedule brief and airy (e.g. 2 min on, long off cycles) so media drains cleanly between waterings.",
        ],
      },
      {
        maxDay: Infinity,
        label: "Fruiting & care",
        tips: [
          "Hand-pollinate strawberry blossoms gently with a soft brush for evenly shaped berries.",
          "Snip runners unless you want new daughter plants, and flush the reservoir monthly to keep salts from building up in the media.",
        ],
      },
    ],
    tidbits: [
      "Strawberries aren't true berries — each tiny speck on the skin is actually an individual fruit (an achene), and the red flesh is the swollen flower base.",
      "Everbearing strawberry crowns can produce waves of fruit for over a year indoors when runners are kept trimmed.",
    ],
  },

  Custom: {
    stages: [
      {
        maxDay: 14,
        label: "Early setup",
        tips: [
          "Keep the LED hood 2–4 inches above young sprouts and remove domes as soon as leaves reach the plastic.",
          "Start with normal nutrient strength and steady water top-ups while roots establish.",
        ],
      },
      {
        maxDay: 45,
        label: "Active growth",
        tips: [
          "Prune tall growers before they shade neighbors, never taking more than a third of a plant at once.",
          "Aim for a full reservoir rinse and refill every 2–4 weeks to keep pH balanced (5.5–6.5) and roots oxygen-rich.",
        ],
      },
      {
        maxDay: Infinity,
        label: "Mature care",
        tips: [
          "Trim dense outer roots by up to a third monthly if they crowd the pump intake, keeping crisp white roots intact.",
          "Clear yellowing lower leaves near the grow deck for airflow, and refresh spent annual pods while perennials keep producing.",
        ],
      },
    ],
    tidbits: [
      "Hydroponic plants often grow 30–50% faster than soil plants because roots absorb dissolved oxygen and nutrients directly without hunting through dirt.",
      "Healthy hydroponic roots look creamy white; dark, slimy roots are an early signal to flush the basin and lower water temperature.",
    ],
  },
};

function getTipsForCrop(plantType, daysPlanted) {
  const guide = HYDRO_GUIDES[plantType] || HYDRO_GUIDES.Custom;
  // daysPlanted null/non-finite = unknown age: no stage label, tips from every stage
  const ageKnown = Number.isFinite(daysPlanted) && daysPlanted >= 0;
  const stage = ageKnown
    ? guide.stages.find((s) => daysPlanted <= s.maxDay) || guide.stages[guide.stages.length - 1]
    : null;
  const careTips = stage ? stage.tips : guide.stages.flatMap((s) => s.tips);
  const badge = stage ? stage.label : "Care tip";

  // Interleave botanical tidbits so care advice stays primary; every tidbit
  // is shown once per rotation (extras are appended after the care tips)
  const items = [];
  const tidbits = guide.tidbits || [];
  let tidbitIdx = 0;
  careTips.forEach((text, i) => {
    items.push({ kind: "care", badge, text });
    if ((i + 1) % 2 === 0 && tidbitIdx < tidbits.length) {
      items.push({ kind: "tidbit", badge: "Plant tidbit", text: tidbits[tidbitIdx++] });
    }
  });
  while (tidbitIdx < tidbits.length) {
    items.push({ kind: "tidbit", badge: "Plant tidbit", text: tidbits[tidbitIdx++] });
  }
  return { stageLabel: stage ? stage.label : null, items };
}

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
  --og-gold-soft: rgba(242, 184, 75, 0.16);
  --og-gold-ink: #241905;
  --og-hydro: #38bdf8;
  --og-hydro-soft: rgba(56, 189, 248, 0.16);
  --og-hydro-deep: #0284c7;
  --og-leaf: #43a96a;
  --og-leaf-soft: rgba(67, 169, 106, 0.15);
  --og-warn: #f59e0b;
  --og-warn-soft: rgba(245, 158, 11, 0.16);
  --og-surface: color-mix(in srgb, var(--primary-text-color) 4.5%, transparent);
  --og-surface-hover: color-mix(in srgb, var(--primary-text-color) 8.5%, transparent);
  --og-border: color-mix(in srgb, var(--primary-text-color) 10%, transparent);
  --og-border-strong: color-mix(in srgb, var(--primary-text-color) 18%, transparent);
  --og-radius: var(--ha-card-border-radius, 14px);
  --og-ease: cubic-bezier(0.16, 1, 0.3, 1);
}
:host([data-theme="light"]) {
  --og-gold: #d98a0c;
  --og-gold-soft: rgba(217, 138, 12, 0.14);
  --og-gold-ink: #ffffff;
  --og-hydro: #0284c7;
  --og-hydro-soft: rgba(2, 132, 199, 0.12);
  --og-hydro-deep: #0369a1;
  --og-leaf: #2f855a;
  --og-leaf-soft: rgba(47, 133, 90, 0.13);
  --og-warn: #b45309;
  --og-warn-soft: rgba(180, 83, 9, 0.13);
  --og-surface: color-mix(in srgb, var(--primary-text-color) 3.8%, transparent);
  --og-surface-hover: color-mix(in srgb, var(--primary-text-color) 7.5%, transparent);
  --og-border: color-mix(in srgb, var(--primary-text-color) 11%, transparent);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

ha-card {
  overflow: hidden;
  border-radius: var(--og-radius);
  font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif));
  background: var(--ha-card-background, var(--card-background-color, #1c1c1e));
  color: var(--primary-text-color);
  max-width: 100%;
}

.og-shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  padding: 16px;
  min-width: 0;
}

@container (max-width: 359px) {
  .og-shell {
    padding: 12px;
    gap: 12px;
  }
}

@container (min-width: 540px) {
  .og-shell {
    grid-template-columns: minmax(215px, 0.86fr) minmax(0, 1.24fr);
    align-items: start;
    gap: 20px;
    padding: 20px;
  }
  .og-stage {
    align-self: stretch;
  }
}

@container (min-width: 540px) and (max-width: 719px) {
  .og-tips-wrap {
    grid-column: 1 / -1;
  }
}

@container (min-width: 720px) {
  .og-shell {
    grid-template-columns: minmax(245px, 0.88fr) minmax(0, 1.22fr);
    gap: 22px;
  }
  .og-tips-wrap {
    grid-column: 1 / -1;
  }
}

/* Hardware stage */
.og-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  padding: 10px 10px 6px;
  min-width: 0;
  background:
    radial-gradient(
      ellipse 80% 55% at 50% 22%,
      color-mix(in srgb, var(--og-gold) calc(var(--og-light-pct, 0) * 0.22%), transparent),
      transparent 72%
    ),
    radial-gradient(
      ellipse 70% 35% at 50% 85%,
      color-mix(in srgb, var(--og-hydro) 9%, transparent),
      transparent 75%
    ),
    var(--og-surface);
  border: 1px solid var(--og-border);
  transition: background 240ms var(--og-ease);
}

.og-svg {
  width: 100%;
  max-width: 248px;
  height: auto;
  display: block;
}

@container (min-width: 540px) {
  .og-svg {
    max-width: 280px;
  }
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

/* Control panel */
.og-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.og-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.og-title-wrap {
  min-width: 0;
  flex: 1;
}

.og-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.015em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.og-subtitle {
  margin: 3px 0 0;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  line-height: 1.3;
  color: var(--secondary-text-color);
  font-variant-numeric: tabular-nums;
  min-width: 0;
}

.og-subtext {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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

.og-icon-btn {
  appearance: none;
  border: 1px solid var(--og-border);
  background: var(--og-surface);
  color: var(--primary-text-color);
  width: 40px;
  height: 40px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 150ms ease, border-color 150ms ease, transform 120ms ease;
}

.og-icon-btn:hover {
  background: var(--og-surface-hover);
  border-color: var(--og-border-strong);
}

.og-icon-btn:active {
  transform: scale(0.95);
}

.og-icon-btn:focus-visible,
.og-switch:focus-visible,
.og-pill-action:focus-visible,
.og-tip-nav:focus-visible,
.og-schedule:focus-visible,
.og-slider:focus-visible,
.og-dlg-close:focus-visible,
.og-ctrl:focus-visible {
  outline: 2px solid var(--og-hydro);
  outline-offset: 2px;
}

/* Primary controls: unified tactile hardware surfaces */
.og-controls {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.og-ctrl-card {
  background: var(--og-surface);
  border: 1px solid var(--og-border);
  border-radius: 12px;
  padding: 11px 13px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  transition: border-color 180ms ease, background 180ms ease;
}

.og-ctrl-card[data-active="light"] {
  border-color: color-mix(in srgb, var(--og-gold) 38%, var(--og-border));
  background: color-mix(in srgb, var(--og-gold) 6.5%, var(--og-surface));
}

.og-ctrl-card[data-active="pump"] {
  border-color: color-mix(in srgb, var(--og-hydro) 42%, var(--og-border));
  background: color-mix(in srgb, var(--og-hydro) 7%, var(--og-surface));
}

.og-ctrl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.og-ctrl-row--clickable {
  cursor: pointer;
}

.og-ctrl-lead {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
  flex: 1;
}

.og-badge-ico {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  background: color-mix(in srgb, var(--primary-text-color) 7%, transparent);
  color: var(--secondary-text-color);
  transition: background 180ms ease, color 180ms ease;
}

.og-ctrl-card[data-active="light"] .og-badge-ico {
  background: var(--og-gold);
  color: var(--og-gold-ink);
}

.og-ctrl-card[data-active="pump"] .og-badge-ico {
  background: var(--og-hydro);
  color: #062134;
}

:host([data-theme="light"]) .og-ctrl-card[data-active="pump"] .og-badge-ico {
  color: #ffffff;
}

.og-ctrl-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}

.og-ctrl-name {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--primary-text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.og-ctrl-state {
  font-size: 12.5px;
  line-height: 1.3;
  color: var(--secondary-text-color);
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.og-ctrl-card[data-active="pump"] .og-ctrl-state {
  color: var(--og-hydro);
  font-weight: 500;
}

.og-ctrl-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.og-pct {
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--primary-text-color);
  min-width: 34px;
  text-align: right;
}

@container (max-width: 340px) {
  .og-ctrl-card {
    padding: 10px 11px;
  }
  .og-ctrl-row {
    gap: 8px;
  }
  .og-ctrl-lead {
    gap: 8px;
  }
  .og-ctrl-right {
    gap: 6px;
  }
  .og-badge-ico {
    width: 30px;
    height: 30px;
  }
  .og-pct {
    font-size: 13.5px;
    min-width: 0;
  }
}

@container (max-width: 270px) {
  .og-pct {
    display: none;
  }
}

/* Native-feeling hardware toggle switch */
.og-switch {
  appearance: none;
  border: none;
  padding: 0;
  margin: 0;
  position: relative;
  width: 48px;
  height: 28px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--primary-text-color) 18%, transparent);
  cursor: pointer;
  flex-shrink: 0;
  transition: background 180ms var(--og-ease);
}

.og-switch::after {
  content: "";
  position: absolute;
  top: 3px;
  left: 3px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.32);
  transition: transform 180ms var(--og-ease);
}

.og-switch[aria-checked="true"]::after {
  transform: translateX(20px);
}

.og-switch[data-accent="gold"][aria-checked="true"] {
  background: var(--og-gold);
}

.og-switch[data-accent="hydro"][aria-checked="true"] {
  background: var(--og-hydro);
}

.og-switch[data-accent="leaf"][aria-checked="true"] {
  background: var(--og-leaf);
}

.og-switch:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* Brightness slider */
.og-slider-wrap {
  display: flex;
  align-items: center;
  height: 24px;
}

.og-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--og-gold) 0%,
    var(--og-gold) var(--og-fill, 0%),
    color-mix(in srgb, var(--primary-text-color) 14%, transparent) var(--og-fill, 0%),
    color-mix(in srgb, var(--primary-text-color) 14%, transparent) 100%
  );
  cursor: pointer;
  margin: 0;
}

.og-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #ffffff;
  border: 2px solid var(--og-gold);
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.28);
  transition: transform 120ms ease;
}

.og-slider:active::-webkit-slider-thumb {
  transform: scale(1.1);
}

.og-slider::-moz-range-thumb {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #ffffff;
  border: 2px solid var(--og-gold);
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.28);
}

/* Compact care strip (Water + Plant food with safe inline actions) */
.og-care-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(215px, 1fr));
  gap: 8px;
  min-width: 0;
}

.og-care-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 11px;
  min-height: 44px;
  border-radius: 11px;
  background: var(--og-surface);
  border: 1px solid var(--og-border);
  min-width: 0;
  transition: border-color 160ms ease, background 160ms ease;
}

.og-care-item[data-tone="warn"] {
  background: var(--og-warn-soft);
  border-color: color-mix(in srgb, var(--og-warn) 45%, transparent);
}

.og-care-info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.og-care-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--og-leaf);
}

.og-care-item[data-tone="hydro"] .og-care-dot { background: var(--og-hydro); }
.og-care-item[data-tone="warn"] .og-care-dot { background: var(--og-warn); }
.og-care-item[data-tone="unknown"] .og-care-dot { background: var(--secondary-text-color); opacity: 0.6; }

.og-care-text {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.25;
  color: var(--primary-text-color);
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.og-care-item[data-tone="warn"] .og-care-text {
  color: var(--og-warn);
  font-weight: 600;
}

.og-pill-action {
  appearance: none;
  border: 1px solid var(--og-border-strong);
  background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
  color: var(--primary-text-color);
  border-radius: 999px;
  padding: 5px 10px;
  min-height: 28px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: background 150ms ease, border-color 150ms ease, color 150ms ease, transform 110ms ease;
}

.og-pill-action:hover {
  background: color-mix(in srgb, var(--primary-text-color) 12%, transparent);
}

.og-pill-action:disabled {
  opacity: 0.5;
  cursor: default;
}

.og-pill-action:active {
  transform: scale(0.95);
}

.og-pill-action[data-confirmed="true"] {
  background: var(--og-leaf);
  border-color: var(--og-leaf);
  color: #ffffff;
}

.og-care-item[data-tone="warn"] .og-pill-action {
  background: var(--og-warn);
  border-color: var(--og-warn);
  color: #1f1302;
}

:host([data-theme="light"]) .og-care-item[data-tone="warn"] .og-pill-action {
  color: #ffffff;
}

.og-pill-action[hidden] {
  display: none;
}

/* Schedule summary row */
.og-schedule {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 2px 0;
  font-size: 12.5px;
  color: var(--secondary-text-color);
  line-height: 1.4;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  border-radius: 6px;
  transition: color 150ms ease;
}

.og-schedule:hover {
  color: var(--primary-text-color);
}

.og-schedule-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Stage-aware hydroponic tips & tidbits strip */
.og-tips-wrap {
  position: relative;
  overflow: hidden;
  border-radius: 12px;
  background: var(--og-surface);
  border: 1px solid var(--og-border);
  padding: 11px 13px 13px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.og-tips-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.og-tip-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  padding: 4px 9px;
  border-radius: 999px;
  background: var(--og-leaf-soft);
  color: var(--og-leaf);
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background 220ms ease, color 220ms ease;
}

.og-tip-tag[data-kind="tidbit"] {
  background: var(--og-gold-soft);
  color: var(--og-gold);
}

.og-tips-controls {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.og-tip-count {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--secondary-text-color);
  font-variant-numeric: tabular-nums;
  padding: 0 4px;
}

.og-tip-nav {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--secondary-text-color);
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease;
}

.og-tip-nav:hover {
  background: var(--og-surface-hover);
  color: var(--primary-text-color);
}

.og-tip-viewport {
  min-height: 22px;
  display: flex;
  align-items: center;
}

@container (max-width: 539px) {
  .og-tip-viewport {
    min-height: 42px;
  }
}

.og-tip-body {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  max-width: 72ch;
  color: var(--primary-text-color);
  opacity: 0.92;
  transition: opacity 260ms var(--og-ease), transform 260ms var(--og-ease);
}

.og-tip-body[data-phase="out"] {
  opacity: 0;
  transform: translateY(-4px);
}

.og-tip-body[data-phase="in"] {
  opacity: 0;
  transform: translateY(6px);
  transition: none;
}

.og-tip-progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: color-mix(in srgb, var(--primary-text-color) 6%, transparent);
  overflow: hidden;
}

.og-tip-bar {
  height: 100%;
  width: 100%;
  transform-origin: left center;
  background: color-mix(in srgb, var(--og-leaf) 65%, transparent);
  animation: og-tip-timer 12s linear infinite;
}

.og-tips-wrap[data-kind="tidbit"] .og-tip-bar {
  background: color-mix(in srgb, var(--og-gold) 72%, transparent);
}

.og-tips-wrap:hover .og-tip-bar,
.og-tips-wrap:focus-within .og-tip-bar,
.og-tips-wrap[data-paused="true"] .og-tip-bar {
  animation-play-state: paused;
}

@keyframes og-tip-timer {
  0% { transform: scaleX(0); }
  100% { transform: scaleX(1); }
}

@media (prefers-reduced-motion: reduce) {
  .og-stage[data-pump="on"] .og-wave-path,
  .og-stage[data-pump="on"] .og-wave-path-2,
  .og-stage[data-pump="on"] .og-bubble,
  .og-stage[data-pump="on"] .og-drop,
  .og-stage[data-lit="on"] .og-canopy,
  .og-tip-bar {
    animation: none !important;
  }
  .og-tip-body[data-phase="out"],
  .og-tip-body[data-phase="in"] {
    transform: none;
  }
  .og-tip-progress {
    display: none;
  }
}

/* Fallback controls dialog — desktop modal, full-height mobile sheet <= 680px */
dialog.og-dialog {
  border: 1px solid var(--og-border-strong);
  border-radius: 16px;
  background: var(--ha-card-background, var(--card-background-color, #1e242d));
  color: var(--primary-text-color);
  padding: 0;
  max-width: 460px;
  width: calc(100vw - 32px);
  max-height: 85dvh;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
  overflow: hidden;
}

dialog.og-dialog::backdrop {
  background: rgba(0, 0, 0, 0.56);
  backdrop-filter: blur(4px);
}

.og-dlg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--divider-color, var(--og-border));
  position: sticky;
  top: 0;
  background: inherit;
  z-index: 2;
}

.og-dlg-title {
  font-size: 16px;
  font-weight: 600;
  margin: 0;
}

.og-dlg-close {
  appearance: none;
  border: 1px solid var(--og-border);
  background: var(--og-surface);
  color: var(--primary-text-color);
  width: 36px;
  height: 36px;
  border-radius: 10px;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  display: grid;
  place-items: center;
}

.og-dlg-body {
  padding: 16px 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  overflow-y: auto;
  overflow-x: hidden;
  max-height: calc(85dvh - 66px);
}

@media (max-width: 680px) {
  dialog.og-dialog {
    width: 100%;
    max-width: 100%;
    height: 100dvh;
    max-height: 100dvh;
    margin: 0;
    border-radius: 0;
    border: none;
  }
  .og-dlg-head {
    padding-top: calc(14px + env(safe-area-inset-top, 0px));
  }
  .og-dlg-body {
    max-height: calc(100dvh - 66px - env(safe-area-inset-top, 0px));
    padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
  }
}

.og-dlg-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.og-dlg-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--secondary-text-color);
}

.og-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
  font-size: 13.5px;
  min-width: 0;
}

.og-ctrl {
  font: inherit;
  font-size: 13px;
  padding: 7px 11px;
  min-height: 36px;
  border-radius: 9px;
  border: 1px solid var(--og-border-strong);
  background: var(--og-surface);
  color: var(--primary-text-color);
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

  <ellipse cx="160" cy="272" rx="108" ry="8" fill="url(#og-floor-shadow)"/>

  <rect x="154" y="42" width="12" height="144" rx="4" fill="url(#og-metal)"/>
  <rect x="157" y="42" width="2.5" height="144" fill="#ffffff" opacity="0.42"/>
  <rect x="151" y="138" width="18" height="7" rx="2.5" fill="url(#og-metal-h)" stroke="rgba(15,23,42,0.28)" stroke-width="0.6"/>

  <polygon class="og-cone" points="64,53 256,53 288,188 32,188" fill="url(#og-cone-grad)" opacity="0"/>
  <polygon class="og-cone-core" points="86,53 234,53 254,186 66,186" fill="url(#og-cone-core-grad)" opacity="0"/>
  <ellipse class="og-deck-glow" cx="160" cy="182" rx="92" ry="12" fill="url(#og-deck-wash)" opacity="0"/>

  <path class="og-hood-body"
        d="M50,28 C53,17 70,13 160,13 C250,13 267,17 270,28 L256,51 C251,54 69,54 64,51 Z"
        fill="url(#og-body-dark)" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
  <path d="M72,19 Q160,15 248,19" stroke="url(#og-metal-h)" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="0.55"/>
  <rect x="74" y="48" width="172" height="5.5" rx="2.75" fill="#46505d"/>
  <rect class="og-led-bar" x="74" y="48" width="172" height="5.5" rx="2.75" fill="#fff2b8" filter="url(#og-glow)" opacity="0"/>

  <g class="og-canopy">
    <path d="M98,179 C84,154 64,142 56,122 C76,120 96,136 105,168 Z" fill="#1e6f4c"/>
    <path d="M148,179 C130,142 120,114 134,84 C150,104 158,136 156,179 Z" fill="#237550"/>
    <path d="M222,179 C234,154 256,144 264,124 C244,122 224,136 216,168 Z" fill="#257a53"/>
    <path d="M104,179 C95,148 92,122 106,100 C120,118 122,148 112,179 Z" fill="#2f9462"/>
    <path d="M114,179 C124,152 140,140 150,124 C134,122 118,136 110,168 Z" fill="#3dad72"/>
    <path d="M161,179 C155,134 170,98 188,80 C196,112 186,148 168,179 Z" fill="#349e68"/>
    <path d="M214,179 C205,152 198,132 208,110 C224,124 228,148 220,179 Z" fill="#2f9462"/>
    <path d="M166,179 C180,148 202,134 212,112 C194,114 176,130 164,166 Z" fill="#52c786" opacity="0.92"/>
    <path d="M138,179 C132,162 122,150 112,140 C125,142 135,154 142,179 Z" fill="#63d494" opacity="0.9"/>
    <path d="M196,179 C202,162 212,152 222,144 C210,144 200,156 192,179 Z" fill="#63d494" opacity="0.9"/>
    <path class="og-leaf-hi" d="M106,102 C113,120 113,142 108,162" stroke="#d1fae5" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="0.22"/>
    <path class="og-leaf-hi" d="M187,82 C186,112 178,140 169,164" stroke="#d1fae5" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.24"/>
    <path class="og-leaf-hi" d="M210,113 C200,130 186,146 174,162" stroke="#d1fae5" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.18"/>
  </g>

  <path d="M46,189 C46,182 54,179 66,179 L254,179 C266,179 274,182 274,189 L269,197 L51,197 Z"
        fill="url(#og-deck-grad)" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>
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

  <path class="og-basin-body"
        d="M44,196 L276,196 L266,252 C264,262 254,269 240,269 L80,269 C66,269 56,262 54,252 Z"
        fill="url(#og-body-dark)" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
  <rect x="46" y="194" width="228" height="4.5" rx="2.25" fill="url(#og-metal-h)" opacity="0.92"/>

  <rect x="68" y="208" width="184" height="44" rx="11" fill="#09101a" stroke="rgba(255,255,255,0.15)" stroke-width="1.1"/>
  <g clip-path="url(#og-tank-clip)">
    <rect class="og-water-fill" x="66" y="218" width="188" height="36" fill="url(#og-water-ok)"/>
    <g class="og-water-wave-2">
      <path class="og-wave-path-2"
            d="M62,220 Q73,225 84,220 T106,220 T128,220 T150,220 T172,220 T194,220 T216,220 T238,220 T260,220 T282,220 T304,220 L304,234 L62,234 Z"
            fill="#0ea5e9" opacity="0.40"/>
    </g>
    <g class="og-water-wave">
      <path class="og-wave-path"
            d="M62,219 Q73,213 84,219 T106,219 T128,219 T150,219 T172,219 T194,219 T216,219 T238,219 T260,219 T282,219 T304,219 L304,232 L62,232 Z"
            fill="#a5f3fc" opacity="0.52"/>
    </g>
    <g class="og-trickle">
      <line class="og-drop" x1="108" y1="207" x2="108" y2="216" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
      <line class="og-drop og-drop-b" x1="160" y1="207" x2="160" y2="216" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
      <line class="og-drop og-drop-c" x1="212" y1="207" x2="212" y2="216" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/>
    </g>
    <g class="og-bubbles">
      <circle class="og-bubble" cx="92" cy="248" r="2.4" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-b" cx="122" cy="249" r="1.9" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-c" cx="152" cy="247" r="2.8" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-d" cx="176" cy="249" r="2.0" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-e" cx="204" cy="248" r="2.5" fill="#e0f2fe"/>
      <circle class="og-bubble og-bubble-f" cx="228" cy="249" r="1.7" fill="#e0f2fe"/>
    </g>
  </g>
  <g stroke="#ffffff" stroke-width="1" stroke-linecap="round" opacity="0.28">
    <line x1="242" y1="219" x2="247" y2="219"/>
    <line x1="244" y1="229" x2="247" y2="229"/>
    <line x1="242" y1="239" x2="247" y2="239"/>
  </g>
  <path d="M76,212 L244,212" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.24"/>
  <circle class="og-status-led" cx="160" cy="260.5" r="3.2" fill="#43a96a"/>
</svg>
`;

const ICON_CARE = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17,8C8,10 5.9,16.17 3.82,21.34L5.71,22L6.66,19.7C7.14,19.87 7.64,20 8,20C19,20 22,3 22,3C21,5 14,5.25 9,6.25C4,7.25 2,11.5 2,13.5C2,15.5 3.75,17.25 3.75,17.25C7,8 17,8 17,8Z"/></svg>`;
const ICON_TIDBIT = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12,1L9,9L1,12L9,15L12,23L15,15L23,12L15,9L12,1Z"/></svg>`;

class OpenGardenCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._dragging = false;
    this._dragPct = null;
    this._built = false;
    this._tipKey = "";
    this._tips = [];
    this._tipIndex = 0;
    this._tipTimer = null;
    this._tipSwapTimer = null;
    this._tipPaused = false;
    this._tipHover = false;
    this._tipFocus = false;
    this._tipOffscreen = false;
    this._tipOffline = false;
    this._tipObserver = null;
    this._dlgSwitches = [];
    this._foodConfirmTimer = null;
    this._onVisChange = () => {
      this._syncTipTimer();
    };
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
    return 6;
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  connectedCallback() {
    document.addEventListener("visibilitychange", this._onVisChange);
    if (this._built) {
      this._observeTips();
      this._syncTipTimer();
    }
  }

  disconnectedCallback() {
    document.removeEventListener("visibilitychange", this._onVisChange);
    this._stopTipTimer();
    this._tipObserver?.disconnect();
    this._tipObserver = null;
    clearTimeout(this._tipSwapTimer);
    clearTimeout(this._foodConfirmTimer);
    this._resetFoodLabel();
  }

  _resetFoodLabel() {
    if (!this._els) return;
    this._els.foodBtn.dataset.confirmed = "false";
    this._els.foodBtn.textContent = "Log fed";
  }

  _observeTips() {
    if (this._tipObserver || !this._els?.tipsWrap || typeof IntersectionObserver === "undefined") return;
    this._tipObserver = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      this._tipOffscreen = !last.isIntersecting;
      this._syncTipTimer();
    });
    this._tipObserver.observe(this._els.tipsWrap);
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
              <button class="og-icon-btn og-gear" type="button" title="Garden settings" aria-label="Garden settings">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12,15.5A3.5,3.5 0 0,1 8.5,12A3.5,3.5 0 0,1 12,8.5A3.5,3.5 0 0,1 15.5,12A3.5,3.5 0 0,1 12,15.5M19.43,12.97C19.47,12.65 19.5,12.33 19.5,12C19.5,11.67 19.47,11.34 19.43,11L21.54,9.37C21.73,9.22 21.78,8.95 21.66,8.73L19.66,5.27C19.54,5.05 19.27,4.96 19.05,5.05L16.56,6.05C16.04,5.66 15.5,5.32 14.87,5.07L14.5,2.42C14.46,2.18 14.25,2 14,2H10C9.75,2 9.54,2.18 9.5,2.42L9.13,5.07C8.5,5.32 7.96,5.66 7.44,6.05L4.95,5.05C4.73,4.96 4.46,5.05 4.34,5.27L2.34,8.73C2.21,8.95 2.27,9.22 2.46,9.37L4.57,11C4.53,11.34 4.5,11.67 4.5,12C4.5,12.33 4.53,12.65 4.57,12.97L2.46,14.63C2.27,14.78 2.21,15.05 2.34,15.27L4.34,18.73C4.46,18.95 4.73,19.03 4.95,18.95L7.44,17.94C7.96,18.34 8.5,18.68 9.13,18.93L9.5,21.58C9.54,21.82 9.75,22 10,22H14C14.25,22 14.46,21.82 14.5,21.58L14.87,18.93C15.5,18.67 16.04,18.34 16.56,17.94L19.05,18.95C19.27,19.03 19.54,18.95 19.66,18.73L21.66,15.27C21.78,15.05 21.73,14.78 21.54,14.63L19.43,12.97Z"/>
                </svg>
              </button>
            </div>

            <div class="og-controls">
              <div class="og-ctrl-card og-light-card" data-active="off">
                <div class="og-ctrl-row og-ctrl-row--clickable og-light-row">
                  <div class="og-ctrl-lead">
                    <span class="og-badge-ico">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M12,2A7,7 0 0,0 5,9C5,11.38 6.19,13.47 8,14.74V17A1,1 0 0,0 9,18H15A1,1 0 0,0 16,17V14.74C17.81,13.47 19,11.38 19,9A7,7 0 0,0 12,2M9,21A1,1 0 0,0 10,22H14A1,1 0 0,0 15,21V20H9V21Z"/>
                      </svg>
                    </span>
                    <div class="og-ctrl-meta">
                      <span class="og-ctrl-name">Grow light</span>
                      <span class="og-ctrl-state og-light-state">Off</span>
                    </div>
                  </div>
                  <div class="og-ctrl-right">
                    <span class="og-pct">0%</span>
                    <button
                      class="og-switch og-light-switch"
                      type="button"
                      role="switch"
                      aria-checked="false"
                      aria-label="Toggle grow light"
                      data-accent="gold"
                    ></button>
                  </div>
                </div>
                <div class="og-slider-wrap">
                  <input class="og-slider" type="range" min="0" max="100" step="1" value="0" aria-label="Grow light brightness">
                </div>
              </div>

              <div class="og-ctrl-card og-pump-card" data-active="off">
                <div class="og-ctrl-row og-ctrl-row--clickable og-pump-row">
                  <div class="og-ctrl-lead">
                    <span class="og-badge-ico">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M12,20A6,6 0 0,1 6,14C6,10 12,3.25 12,3.25C12,3.25 18,10 18,14A6,6 0 0,1 12,20Z"/>
                      </svg>
                    </span>
                    <div class="og-ctrl-meta">
                      <span class="og-ctrl-name">Water pump</span>
                      <span class="og-ctrl-state og-pump-state">Standby</span>
                    </div>
                  </div>
                  <div class="og-ctrl-right">
                    <button
                      class="og-switch og-pump-switch"
                      type="button"
                      role="switch"
                      aria-checked="false"
                      aria-label="Toggle water pump"
                      data-accent="hydro"
                    ></button>
                  </div>
                </div>
              </div>
            </div>

            <div class="og-care-grid">
              <div class="og-care-item og-water-item" data-tone="hydro">
                <div class="og-care-info">
                  <span class="og-care-dot"></span>
                  <span class="og-care-text og-water-text">Water ok</span>
                </div>
                <button class="og-pill-action og-snooze-btn" type="button" hidden>Snooze 4h</button>
              </div>
              <div class="og-care-item og-food-item" data-tone="ok">
                <div class="og-care-info">
                  <span class="og-care-dot"></span>
                  <span class="og-care-text og-food-text">Feed in 14 d</span>
                </div>
                <button class="og-pill-action og-food-btn" type="button" title="Reset plant food countdown">Log fed</button>
              </div>
            </div>

            <div class="og-schedule" role="button" tabindex="0" aria-label="Open light and pump schedules">
              <span class="og-schedule-text">Tap to adjust schedules</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="flex-shrink:0;opacity:0.65;">
                <path d="M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z"/>
              </svg>
            </div>
          </div>

          <div class="og-tips-wrap" data-kind="care" data-paused="false" aria-live="polite">
            <div class="og-tips-head">
              <span class="og-tip-tag" data-kind="care">
                <span class="og-tip-ico">${ICON_CARE}</span>
                <span class="og-tip-label">Care tip</span>
              </span>
              <div class="og-tips-controls">
                <span class="og-tip-count">1 / 1</span>
                <button class="og-tip-nav og-tip-prev" type="button" aria-label="Previous plant tip">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M15.41,16.58L10.83,12L15.41,7.41L14,6L8,12L14,18L15.41,16.58Z"/>
                  </svg>
                </button>
                <button class="og-tip-nav og-tip-next" type="button" aria-label="Next plant tip">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z"/>
                  </svg>
                </button>
              </div>
            </div>
            <div class="og-tip-viewport">
              <p class="og-tip-body" data-phase="idle"></p>
            </div>
            <div class="og-tip-progress" aria-hidden="true">
              <div class="og-tip-bar"></div>
            </div>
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
      lightCard: root.querySelector(".og-light-card"),
      lightRow: root.querySelector(".og-light-row"),
      lightState: root.querySelector(".og-light-state"),
      lightSwitch: root.querySelector(".og-light-switch"),
      pct: root.querySelector(".og-pct"),
      slider: root.querySelector(".og-slider"),
      pumpCard: root.querySelector(".og-pump-card"),
      pumpRow: root.querySelector(".og-pump-row"),
      pumpState: root.querySelector(".og-pump-state"),
      pumpSwitch: root.querySelector(".og-pump-switch"),
      waterItem: root.querySelector(".og-water-item"),
      waterText: root.querySelector(".og-water-text"),
      snoozeBtn: root.querySelector(".og-snooze-btn"),
      foodItem: root.querySelector(".og-food-item"),
      foodText: root.querySelector(".og-food-text"),
      foodBtn: root.querySelector(".og-food-btn"),
      schedule: root.querySelector(".og-schedule"),
      scheduleText: root.querySelector(".og-schedule-text"),
      tipsWrap: root.querySelector(".og-tips-wrap"),
      tipTag: root.querySelector(".og-tip-tag"),
      tipIco: root.querySelector(".og-tip-ico"),
      tipLabel: root.querySelector(".og-tip-label"),
      tipCount: root.querySelector(".og-tip-count"),
      tipBody: root.querySelector(".og-tip-body"),
      tipBar: root.querySelector(".og-tip-bar"),
      tipPrev: root.querySelector(".og-tip-prev"),
      tipNext: root.querySelector(".og-tip-next"),
      dialog: root.querySelector(".og-dialog"),
      dlgBody: root.querySelector(".og-dlg-body"),
    };

    // Grow light toggle (clicking the switch or the row)
    this._els.lightRow.addEventListener("click", (e) => {
      if (e.target.closest(".og-light-switch")) return;
      this._toggleLight();
    });
    this._els.lightSwitch.addEventListener("click", () => this._toggleLight());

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

    // Water pump toggle (clicking the switch or the row)
    this._els.pumpRow.addEventListener("click", (e) => {
      if (e.target.closest(".og-pump-switch")) return;
      this._togglePump();
    });
    this._els.pumpSwitch.addEventListener("click", () => this._togglePump());

    // Water snooze & plant food reset
    this._els.snoozeBtn.addEventListener("click", () => this._pressButton("snoozeLowWater")?.catch(() => {}));
    this._els.foodBtn.addEventListener("click", () => {
      if (this._els.foodBtn.disabled) return;
      const pending = this._pressButton("resetPlantFood");
      if (!pending) return;
      Promise.resolve(pending).then(
        () => {
          if (!this._els) return;
          this._els.foodBtn.dataset.confirmed = "true";
          this._els.foodBtn.textContent = "Logged";
          clearTimeout(this._foodConfirmTimer);
          this._foodConfirmTimer = setTimeout(() => this._resetFoodLabel(), 2200);
        },
        () => {}
      );
    });

    // Settings & schedule triggers with keyboard support
    this._els.gear.addEventListener("click", () => this._openSettings());
    this._els.schedule.addEventListener("click", () => this._openSchedule());
    this._els.schedule.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this._openSchedule();
      }
    });

    // Care tips navigation & hover pause
    this._els.tipPrev.addEventListener("click", () => this._stepTip(-1, true));
    this._els.tipNext.addEventListener("click", () => this._stepTip(1, true));
    this._els.tipsWrap.addEventListener("mouseenter", () => {
      this._tipHover = true;
      this._syncTipTimer();
    });
    this._els.tipsWrap.addEventListener("mouseleave", () => {
      this._tipHover = false;
      this._syncTipTimer();
    });
    this._els.tipsWrap.addEventListener("focusin", () => {
      this._tipFocus = true;
      this._syncTipTimer();
    });
    this._els.tipsWrap.addEventListener("focusout", (e) => {
      if (e.relatedTarget && this._els.tipsWrap.contains(e.relatedTarget)) return;
      this._tipFocus = false;
      this._syncTipTimer();
    });
    this._observeTips();

    root.querySelector(".og-dlg-close").addEventListener("click", () => this._els.dialog.close());
    this._els.dialog.addEventListener("click", (e) => {
      if (e.target === this._els.dialog) this._els.dialog.close();
    });
  }

  _prefersReducedMotion() {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  }

  _stopTipTimer() {
    if (this._tipTimer !== null) {
      clearInterval(this._tipTimer);
      this._tipTimer = null;
    }
  }

  _restartTipBar() {
    if (!this._els?.tipBar) return;
    this._els.tipBar.style.animation = "none";
    void this._els.tipBar.offsetWidth;
    this._els.tipBar.style.animation = "";
  }

  _syncTipTimer() {
    this._stopTipTimer();
    const shouldPause =
      this._tipHover ||
      this._tipPaused ||
      this._tipFocus ||
      this._tipOffscreen ||
      this._tipOffline ||
      document.hidden ||
      this._tips.length <= 1 ||
      this._prefersReducedMotion();

    if (this._els?.tipsWrap) {
      this._els.tipsWrap.dataset.paused = String(shouldPause);
    }
    if (shouldPause) return;

    this._tipTimer = setInterval(() => {
      this._stepTip(1, false);
    }, 12000);
  }

  _renderTip(animate) {
    if (!this._els || !this._tips.length) return;
    clearTimeout(this._tipSwapTimer);
    const item = this._tips[this._tipIndex % this._tips.length];
    const applyContent = () => {
      this._els.tipsWrap.dataset.kind = item.kind;
      this._els.tipTag.dataset.kind = item.kind;
      this._els.tipIco.innerHTML = item.kind === "tidbit" ? ICON_TIDBIT : ICON_CARE;
      this._els.tipLabel.textContent = item.badge;
      this._els.tipCount.textContent = `${this._tipIndex + 1} / ${this._tips.length}`;
      this._els.tipBody.textContent = item.text;
      this._restartTipBar();
    };

    if (!animate) {
      this._els.tipBody.dataset.phase = "idle";
      applyContent();
      return;
    }

    clearTimeout(this._tipSwapTimer);
    this._els.tipBody.dataset.phase = "out";
    this._tipSwapTimer = setTimeout(() => {
      applyContent();
      this._els.tipBody.dataset.phase = "in";
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (this._els) this._els.tipBody.dataset.phase = "idle";
        });
      });
    }, 160);
  }

  _stepTip(delta, manual) {
    if (this._tips.length <= 1) return;
    this._tipIndex = (this._tipIndex + delta + this._tips.length) % this._tips.length;
    this._renderTip(true);
    if (manual) {
      this._syncTipTimer();
    }
  }

  _updateTips(plantType, daysPlanted) {
    const crop = plantType && plantType !== "unknown" && plantType !== "unavailable" ? plantType : "Custom";
    const raw = typeof daysPlanted === "string" ? daysPlanted.trim() : daysPlanted;
    const parsedDay = raw === "" || raw == null ? NaN : Number(raw);
    const ageKnown = Number.isFinite(parsedDay);
    const dayBucket = ageKnown ? Math.floor(parsedDay) : 0;
    const { stageLabel, items } = getTipsForCrop(crop, ageKnown ? dayBucket : null);
    const key = `${crop}:${stageLabel || ""}`;
    if (key === this._tipKey) return;

    this._tipKey = key;
    this._tips = items;
    // Start on a deterministic tip for the current day so reloads feel steady
    this._tipIndex = items.length ? dayBucket % items.length : 0;
    this._renderTip(false);
    this._syncTipTimer();
  }

  _state(key) {
    const eid = this._map?.[key];
    return eid ? this._hass?.states?.[eid] : undefined;
  }

  _usable(key) {
    const s = this._state(key)?.state;
    return s !== undefined && s !== "unavailable" && s !== "unknown";
  }

  _canControl(key) {
    return this._state("connected")?.state === "on" && this._usable(key);
  }

  _toggleLight() {
    const eid = this._map?.growLight;
    if (!eid || !this._hass || !this._canControl("growLight")) return;
    const isOn = this._state("growLight")?.state === "on";
    this._hass.callService("light", isOn ? "turn_off" : "turn_on", { entity_id: eid });
  }

  _setLightBrightness(pct) {
    const eid = this._map?.growLight;
    if (!eid || !this._hass || !this._canControl("growLight")) return;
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
    if (!eid || !this._hass || !this._canControl("pumpTest")) return;
    const isOn = this._state("pumpTest")?.state === "on";
    this._hass.callService("switch", isOn ? "turn_off" : "turn_on", { entity_id: eid });
  }

  // A button entity reads "unknown" until its first press, so only "unavailable" blocks it.
  _pressable(key) {
    const s = this._state(key)?.state;
    return this._state("connected")?.state === "on" && s !== undefined && s !== "unavailable";
  }

  _pressButton(key) {
    const eid = this._map?.[key];
    if (!eid || !this._hass || !this._pressable(key)) return undefined;
    return Promise.resolve(this._hass.callService("button", "press", { entity_id: eid }));
  }

  _syncDialogSwitches() {
    for (const { btn, key } of this._dlgSwitches || []) {
      btn.setAttribute("aria-checked", String(this._state(key)?.state === "on"));
    }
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
    const isOn = p > 0;
    this._els.stage.dataset.lit = isOn ? "on" : "off";
    this._els.stage.style.setProperty("--og-light-pct", String(p));
    this._els.cone.setAttribute("opacity", isOn ? (0.14 + 0.86 * frac).toFixed(2) : "0");
    this._els.coneCore.setAttribute("opacity", isOn ? (0.12 + 0.78 * frac).toFixed(2) : "0");
    this._els.deckGlow.setAttribute("opacity", isOn ? (0.15 + 0.75 * frac).toFixed(2) : "0");
    this._els.ledBar.setAttribute("opacity", isOn ? (0.4 + 0.6 * frac).toFixed(2) : "0");
    this._els.leafHis.forEach((el) =>
      el.setAttribute("opacity", isOn ? (0.18 + 0.58 * frac).toFixed(2) : "0.06")
    );
    this._els.pct.textContent = `${Math.round(p)}%`;
    this._els.slider.style.setProperty("--og-fill", `${p}%`);
    if (!this._dragging) {
      this._els.slider.value = String(Math.round(p));
    }
    this._els.lightCard.dataset.active = isOn ? "light" : "off";
    this._els.lightSwitch.setAttribute("aria-checked", String(isOn));
    this._els.lightState.textContent = isOn ? "On" : "Off";
  }

  _populateDialog() {
    const body = this._els.dlgBody;
    body.innerHTML = "";
    this._dlgSwitches = [];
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
      inp.style.width = "88px";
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

    const addSwitch = (grp, label, key, accent = "leaf") => {
      const st = this._state(key);
      if (!st) return;
      const row = document.createElement("div");
      row.className = "og-row";
      row.innerHTML = `<span>${escapeHtml(label)}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "og-switch";
      btn.setAttribute("role", "switch");
      btn.setAttribute("aria-label", label);
      btn.dataset.accent = accent;
      const curOn = () => this._state(key)?.state === "on";
      btn.setAttribute("aria-checked", String(curOn()));
      btn.addEventListener("click", () => {
        const next = !curOn();
        btn.setAttribute("aria-checked", String(next));
        this._hass.callService("switch", next ? "turn_on" : "turn_off", {
          entity_id: st.entity_id,
        });
      });
      this._dlgSwitches.push({ btn, key });
      row.appendChild(btn);
      grp.appendChild(row);
    };

    const addButton = (grp, label, key, actionText = "Run") => {
      const st = this._state(key);
      if (!st) return;
      const row = document.createElement("div");
      row.className = "og-row";
      row.innerHTML = `<span>${escapeHtml(label)}</span>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "og-pill-action";
      btn.textContent = actionText;
      btn.addEventListener("click", () => this._pressButton(key)?.catch(() => {}));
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
    addButton(gPlant, "Reset plant food", "resetPlantFood", "Reset");
    addButton(gPlant, "Sync garden clock", "syncClock", "Sync");

    const gLight = addGroup("Light schedule");
    addTime(gLight, "Light on", "lightOnTime");
    addTime(gLight, "Light off", "lightOffTime");
    addSwitch(gLight, "Sunrise & sunset", "sunriseSunset", "gold");
    addNumber(gLight, "Sunrise ramp", "sunriseDuration");
    addNumber(gLight, "Sunset ramp", "sunsetDuration");

    const gPump = addGroup("Pump & modes");
    addSwitch(gPump, "Water pump", "pumpTest", "hydro");
    addNumber(gPump, "Pump on duration", "pumpOnDuration");
    addNumber(gPump, "Pump off duration", "pumpOffDuration");
    addButton(gPump, "Snooze low water (4 h)", "snoozeLowWater", "Snooze");
    addSwitch(gPump, "Vacation mode", "vacationMode", "leaf");
    addSwitch(gPump, "Audio alerts", "audioAlerts", "leaf");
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

    const online = this._state("connected")?.state === "on";
    const canAct = (key) => online && this._usable(key);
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

    // Grow light state
    const lightState = this._state("growLight");
    const lightOn = lightState?.state === "on";
    const bri = Number(lightState?.attributes?.brightness ?? (lightOn ? 255 : 0));
    const livePct = lightOn ? Math.max(1, Math.round((bri * 100) / 255)) : 0;
    this._applyLightVisuals(this._dragging && this._dragPct !== null ? this._dragPct : livePct);
    this._els.lightSwitch.disabled = !canAct("growLight");
    this._els.slider.disabled = !canAct("growLight");

    // Water pump state
    // The switch is the manual pump only; scheduled runs show via pumpRunning.
    const pumpManual = this._state("pumpTest")?.state === "on";
    const pumpRunning = pumpManual || this._state("pumpRunning")?.state === "on";
    const pumpFinishing = !pumpManual && this._state("pumpTest")?.attributes?.finishing_run === true;
    const pumpSched = this._state("pumpSchedule")?.state;
    this._els.stage.dataset.pump = pumpRunning ? "on" : "off";
    this._els.pumpCard.dataset.active = pumpRunning ? "pump" : "off";
    this._els.pumpSwitch.setAttribute("aria-checked", String(pumpManual));
    this._els.pumpSwitch.disabled = !canAct("pumpTest");
    const pumpBase = pumpManual
      ? "On"
      : pumpFinishing && pumpRunning
        ? "Stopping"
        : pumpRunning
          ? "Running on schedule"
          : "Off";
    this._els.pumpState.textContent =
      pumpSched && pumpSched !== "unknown" && pumpSched !== "unavailable"
        ? `${pumpBase}, ${pumpSched}`
        : pumpBase;

    // Water status & conditional snooze
    const lowWater =
      this._state("lowWater")?.state === "on" || this._state("waterLevel")?.state === "low";
    const waterKnown = this._usable("lowWater") || this._usable("waterLevel");
    this._els.waterItem.dataset.tone = lowWater ? "warn" : waterKnown ? "hydro" : "unknown";
    this._els.waterText.textContent = lowWater ? "Low water" : waterKnown ? "Water ok" : "Water unavailable";
    this._els.snoozeBtn.hidden = !lowWater;
    this._els.waterFill.setAttribute("fill", lowWater ? "url(#og-water-low)" : "url(#og-water-ok)");
    this._els.waterFill.setAttribute("y", lowWater ? "238" : "218");
    this._els.waterFill.setAttribute("height", lowWater ? "16" : "36");
    this._els.wavePath.setAttribute("transform", lowWater ? "translate(0, 20)" : "translate(0, 0)");
    this._els.wavePath2.setAttribute("transform", lowWater ? "translate(0, 20)" : "translate(0, 0)");

    // Plant food status & reset
    const addFood = this._state("addPlantFood")?.state === "on";
    const foodDays = this._state("plantFoodReminder")?.state;
    const foodDaysOk = this._usable("plantFoodReminder");
    const foodAlarmOk = this._usable("addPlantFood");
    this._els.foodItem.dataset.tone = addFood ? "warn" : foodAlarmOk || foodDaysOk ? "ok" : "unknown";
    this._els.foodText.textContent = addFood
      ? "Add plant food"
      : foodDaysOk
        ? `Feed in ${foodDays} d`
        : foodAlarmOk
          ? "Plant food ok"
          : "Plant food unavailable";
    this._els.foodBtn.disabled = !this._pressable("resetPlantFood");

    // Hardware status LED
    this._els.statusLed.setAttribute(
      "fill",
      !online ? "#ef4444" : lowWater || addFood ? "#f59e0b" : pumpRunning ? "#38bdf8" : "#43a96a"
    );

    // Schedule summary
    const lightSched = this._state("lightSchedule")?.state;
    const schedPieces = [];
    if (lightSched && lightSched !== "unknown" && lightSched !== "unavailable") {
      schedPieces.push(`Lights ${lightSched}`);
    }
    if (pumpSched && pumpSched !== "unknown" && pumpSched !== "unavailable") {
      schedPieces.push(schedPieces.length ? `pump ${pumpSched}` : `Pump ${pumpSched}`);
    }
    this._els.scheduleText.textContent = schedPieces.join(", ") || "Tap to adjust schedules";

    // Stage-aware hydroponic tips & tidbits
    if (this._tipOffline === online) {
      this._tipOffline = !online;
      this._syncTipTimer();
    }
    this._updateTips(plantType, days);
    if (this._els.dialog.open) this._syncDialogSwitches();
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
