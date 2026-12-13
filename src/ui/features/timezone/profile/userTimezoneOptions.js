import { TIMEZONE_CATALOG } from "../../../time/timezoneCatalog.js";
import { areEquivalentZones } from "../../../time/timezoneEquivalence.js";
import { isValidTimeZone } from "../../../time/zoneId.js";
import { formatCivilDay, formatHour, shortZoneName, todayInZone } from "../../../time/zonedFormat.js";

// SPEC-telas §2.4 (opções da folha "Seu fuso horário") e F-Z5 (aparelho equivalente à organização some).
// Puro: o relógio entra como argumento.

/** `null` = "usa o da organização". Escolher o próprio id da organização é o mesmo que não ter fuso próprio. */
export function normalizeUserZone(zone, organizationZone) {
  return zone && zone !== organizationZone ? zone : null;
}

function zoneIdentity(id) {
  const known = TIMEZONE_CATALOG.find((zone) => zone.id === id);
  return { title: known ? known.label : shortZoneName(id), country: known?.country ?? "" };
}

function zoneOption(key, id, now, { fromDevice = false } = {}) {
  const { title, country } = zoneIdentity(id);
  const meta = [country || null, id, fromDevice ? "do seu aparelho" : null].filter(Boolean).join(" · ");
  return { key, value: id, title, meta, hour: formatHour(now, id) ?? "--:--" };
}

/**
 * As opções da folha, na ordem: "organização" (valor `null`), "aparelho" (some se ≡ organização ou sem aparelho),
 * "salvo/escolhido" (só se não é nenhum dos dois). `chosen` = o id escolhido agora (ou `null`). Uma só tem `selected`.
 */
export function buildUserTimezoneOptions({ organizationZone, deviceZone = null, chosen = null, now }) {
  const picked = normalizeUserZone(chosen, organizationZone);
  const orgToday = todayInZone(now, organizationZone);
  const options = [{
    key: "organization",
    value: null,
    title: "Usar o da organização",
    meta: `${shortZoneName(organizationZone)} · ${formatCivilDay(orgToday)} · ${formatHour(now, organizationZone)}`,
    hour: null,
  }];
  const showDevice = isValidTimeZone(deviceZone) && !areEquivalentZones(deviceZone, organizationZone, now);
  if (showDevice) options.push(zoneOption("device", deviceZone, now, { fromDevice: true }));
  if (picked && !(showDevice && picked === deviceZone)) options.push(zoneOption("saved", picked, now));

  const selectedKey = !picked ? "organization" : showDevice && picked === deviceZone ? "device" : "saved";
  return options.map((option) => ({ ...option, selected: option.key === selectedKey }));
}
