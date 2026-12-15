// Catálogo curado de fusos, grupos do seletor, busca e texto de apoio (SPEC-telas §3.2, F-Z1 … F-Z8, F-S9).
// O seletor só devolve ids IANA (F-Z8): nunca `-03:00` nem `BRT`.
import { canonicalZone, isValidTimeZone as isValid } from "./zoneId.js";

export const REGION_KEYS = Object.freeze({
  south: "América do Sul",
  north: "América do Norte",
  central: "América Central e Caribe",
  europe: "Europa",
  africa: "África",
  asia: "Ásia",
  oceania: "Oceania",
  other: "Outros fusos",
});

/** F-Z2: ordem fixa dos grupos (o de "Outros fusos" só aparece com busca). */
export const REGION_ORDER = Object.freeze([
  "Do seu aparelho",
  "América do Sul",
  "América do Norte",
  "América Central e Caribe",
  "Europa",
  "África",
  "Ásia",
  "Oceania",
]);

export const DEVICE_GROUP_LABEL = "Do seu aparelho";
export const CURRENT_GROUP_LABEL = "Atual";
export const OTHER_GROUP_LABEL = "Outros fusos";

const z = (id, short, label, country, region, rank) => Object.freeze({ id, short, label, country, region: REGION_KEYS[region], rank });

/** F-Z1: `{id, short, label, country, region, rank}`; `rank` ordena dentro do grupo (Brasil primeiro). */
export const TIMEZONE_CATALOG = Object.freeze([
  // América do Sul
  z("America/Sao_Paulo", "Brasília", "Brasília, São Paulo, Belo Horizonte", "Brasil", "south", 10),
  z("America/Fortaleza", "Fortaleza", "Fortaleza, Recife, Salvador", "Brasil", "south", 11),
  z("America/Belem", "Belém", "Belém", "Brasil", "south", 12),
  z("America/Manaus", "Manaus", "Manaus", "Brasil", "south", 13),
  z("America/Cuiaba", "Cuiabá", "Cuiabá, Campo Grande", "Brasil", "south", 14),
  z("America/Porto_Velho", "Porto Velho", "Porto Velho", "Brasil", "south", 15),
  z("America/Rio_Branco", "Rio Branco", "Rio Branco", "Brasil", "south", 16),
  z("America/Noronha", "Fernando de Noronha", "Fernando de Noronha", "Brasil", "south", 17),
  z("America/Argentina/Buenos_Aires", "Buenos Aires", "Buenos Aires", "Argentina", "south", 20),
  z("America/Santiago", "Santiago", "Santiago", "Chile", "south", 21),
  z("America/Montevideo", "Montevidéu", "Montevidéu", "Uruguai", "south", 22),
  z("America/Asuncion", "Assunção", "Assunção", "Paraguai", "south", 23),
  z("America/La_Paz", "La Paz", "La Paz", "Bolívia", "south", 24),
  z("America/Lima", "Lima", "Lima", "Peru", "south", 25),
  z("America/Bogota", "Bogotá", "Bogotá", "Colômbia", "south", 26),
  z("America/Guayaquil", "Quito", "Quito, Guayaquil", "Equador", "south", 27),
  z("America/Caracas", "Caracas", "Caracas", "Venezuela", "south", 28),
  // América do Norte
  z("America/New_York", "Nova York", "Nova York, Miami", "Estados Unidos", "north", 10),
  z("America/Chicago", "Chicago", "Chicago, Dallas", "Estados Unidos", "north", 11),
  z("America/Denver", "Denver", "Denver", "Estados Unidos", "north", 12),
  z("America/Los_Angeles", "Los Angeles", "Los Angeles, São Francisco", "Estados Unidos", "north", 13),
  z("America/Toronto", "Toronto", "Toronto, Montreal", "Canadá", "north", 20),
  z("America/Vancouver", "Vancouver", "Vancouver", "Canadá", "north", 21),
  z("America/Mexico_City", "Cidade do México", "Cidade do México", "México", "north", 30),
  // América Central e Caribe
  z("America/Panama", "Panamá", "Panamá", "Panamá", "central", 10),
  z("America/Costa_Rica", "Costa Rica", "San José", "Costa Rica", "central", 11),
  z("America/Guatemala", "Guatemala", "Cidade da Guatemala", "Guatemala", "central", 12),
  z("America/Havana", "Havana", "Havana", "Cuba", "central", 13),
  z("America/Santo_Domingo", "Santo Domingo", "Santo Domingo", "República Dominicana", "central", 14),
  z("America/Jamaica", "Jamaica", "Kingston", "Jamaica", "central", 15),
  // Europa
  z("Europe/Lisbon", "Lisboa", "Lisboa", "Portugal", "europe", 10),
  z("Europe/London", "Londres", "Londres", "Reino Unido", "europe", 11),
  z("Europe/Dublin", "Dublin", "Dublin", "Irlanda", "europe", 12),
  z("Europe/Madrid", "Madri", "Madri", "Espanha", "europe", 13),
  z("Europe/Paris", "Paris", "Paris", "França", "europe", 14),
  z("Europe/Berlin", "Berlim", "Berlim", "Alemanha", "europe", 15),
  z("Europe/Rome", "Roma", "Roma", "Itália", "europe", 16),
  z("Europe/Amsterdam", "Amsterdã", "Amsterdã", "Países Baixos", "europe", 17),
  z("Europe/Brussels", "Bruxelas", "Bruxelas", "Bélgica", "europe", 18),
  z("Europe/Zurich", "Zurique", "Zurique", "Suíça", "europe", 19),
  z("Europe/Vienna", "Viena", "Viena", "Áustria", "europe", 20),
  z("Europe/Stockholm", "Estocolmo", "Estocolmo", "Suécia", "europe", 21),
  z("Europe/Warsaw", "Varsóvia", "Varsóvia", "Polônia", "europe", 22),
  z("Europe/Athens", "Atenas", "Atenas", "Grécia", "europe", 23),
  z("Europe/Istanbul", "Istambul", "Istambul", "Turquia", "europe", 24),
  z("Europe/Moscow", "Moscou", "Moscou", "Rússia", "europe", 25),
  // África
  z("Africa/Luanda", "Luanda", "Luanda", "Angola", "africa", 10),
  z("Africa/Maputo", "Maputo", "Maputo", "Moçambique", "africa", 11),
  z("Atlantic/Cape_Verde", "Cabo Verde", "Cabo Verde", "Cabo Verde", "africa", 12),
  z("Africa/Johannesburg", "Joanesburgo", "Joanesburgo", "África do Sul", "africa", 13),
  z("Africa/Lagos", "Lagos", "Lagos", "Nigéria", "africa", 14),
  z("Africa/Nairobi", "Nairóbi", "Nairóbi", "Quênia", "africa", 15),
  z("Africa/Cairo", "Cairo", "Cairo", "Egito", "africa", 16),
  z("Africa/Casablanca", "Casablanca", "Casablanca", "Marrocos", "africa", 17),
  // Ásia
  z("Asia/Tokyo", "Tóquio", "Tóquio", "Japão", "asia", 10),
  z("Asia/Shanghai", "Xangai", "Xangai, Pequim", "China", "asia", 11),
  z("Asia/Hong_Kong", "Hong Kong", "Hong Kong", "China", "asia", 12),
  z("Asia/Seoul", "Seul", "Seul", "Coreia do Sul", "asia", 13),
  z("Asia/Singapore", "Singapura", "Singapura", "Singapura", "asia", 14),
  z("Asia/Bangkok", "Bangcoc", "Bangcoc", "Tailândia", "asia", 15),
  z("Asia/Jakarta", "Jacarta", "Jacarta", "Indonésia", "asia", 16),
  z("Asia/Manila", "Manila", "Manila", "Filipinas", "asia", 17),
  z("Asia/Kolkata", "Índia", "Nova Délhi, Mumbai", "Índia", "asia", 18),
  z("Asia/Dubai", "Dubai", "Dubai", "Emirados Árabes Unidos", "asia", 19),
  z("Asia/Riyadh", "Riade", "Riade", "Arábia Saudita", "asia", 20),
  z("Asia/Jerusalem", "Jerusalém", "Jerusalém, Tel Aviv", "Israel", "asia", 21),
  // Oceania
  z("Australia/Sydney", "Sydney", "Sydney, Melbourne", "Austrália", "oceania", 10),
  z("Australia/Perth", "Perth", "Perth", "Austrália", "oceania", 11),
  z("Pacific/Auckland", "Auckland", "Auckland", "Nova Zelândia", "oceania", 20),
  // Sem região do seletor: só aparece na busca (grupo "Outros fusos")
  z("UTC", "UTC", "UTC, Tempo Universal", "Universal", "other", 10),
]);

const CATALOG_BY_ID = new Map(TIMEZONE_CATALOG.map((zone) => [zone.id, zone]));
const CATALOG_BY_CANONICAL = new Map(TIMEZONE_CATALOG.map((zone) => [canonicalZone(zone.id), zone]));

/** A entrada do catálogo deste id: o próprio id ou um alias do mesmo fuso canônico (não por deslocamento igual). */
function catalogEntryFor(id) {
  return CATALOG_BY_ID.get(id) ?? CATALOG_BY_CANONICAL.get(canonicalZone(id)) ?? null;
}

/** F-F8 sem depender do catálogo inteiro: nome do que não é do catálogo. */
function fallbackShort(id) {
  return id.split("/").pop().replace(/_/g, " ");
}

/** O fuso do aparelho: a ÚNICA leitura de `resolvedOptions().timeZone` do app. `null` se indisponível ou inválido. */
export function deviceTimezone() {
  try {
    const id = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValid(id) ? id : null;
  } catch {
    return null;
  }
}

/** F-Z6: minúsculas, sem acento. */
export function normalizeSearch(text) {
  return String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

const spaced = (id) => id.replace(/[/_]/g, " ");

function matches(zone, needle) {
  if (!needle) return true;
  return [zone.label, zone.short, zone.country, zone.id, spaced(zone.id)].some((field) => normalizeSearch(field).includes(needle));
}

/** Zona fora do catálogo, no formato das do catálogo (nome por F-F8). */
function uncataloged(id) {
  return { id, short: fallbackShort(id), label: fallbackShort(id), country: "", region: OTHER_GROUP_LABEL, rank: 0 };
}

function supportedZones() {
  try {
    return typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  } catch {
    return [];
  }
}

/**
 * Grupos do seletor, na ordem fixa de F-Z2.
 *  - F-Z3: o fuso do aparelho só aparece em "Do seu aparelho" e sai do grupo da região.
 *  - F-Z4: o escolhido fora do catálogo (e ≠ aparelho) abre o grupo "Atual", no topo.
 *  - F-Z6: busca sem acento; grupo vazio some; com >= 2 letras entra "Outros fusos" (sem duplicar o catálogo).
 * Retorna `[{key, label, zones: [{id, short, label, country}]}]`.
 */
export function groupTimezones({ deviceZone = null, selectedZone = null, query = "" } = {}) {
  const needle = normalizeSearch(query);
  const device = isValid(deviceZone) ? deviceZone : null;
  const groups = [];
  const deviceEntry = device ? catalogEntryFor(device) : null;

  const selectedOutside = selectedZone && selectedZone !== device && !CATALOG_BY_ID.has(selectedZone) && isValid(selectedZone) ? selectedZone : null;
  if (selectedOutside) {
    const zone = uncataloged(selectedOutside);
    if (matches(zone, needle)) groups.push({ key: "current", label: CURRENT_GROUP_LABEL, zones: [zone] });
  }

  if (device) {
    const zone = deviceEntry ?? uncataloged(device);
    if (matches(zone, needle)) groups.push({ key: "device", label: DEVICE_GROUP_LABEL, zones: [zone] });
  }

  for (const region of REGION_ORDER.slice(1)) {
    const zones = TIMEZONE_CATALOG
      .filter((zone) => zone.region === region && zone.id !== (deviceEntry?.id ?? device) && matches(zone, needle))
      .sort((a, b) => a.rank - b.rank);
    if (zones.length) groups.push({ key: region, label: region, zones });
  }

  if (needle) {
    // Só com busca. UTC é do catálogo mas sem região: mora aqui.
    const seen = new Set(groups.flatMap((group) => group.zones.map((zone) => zone.id)));
    const others = TIMEZONE_CATALOG.filter((zone) => zone.region === OTHER_GROUP_LABEL && !seen.has(zone.id) && zone.id !== device && matches(zone, needle));
    if (needle.length >= 2) {
      for (const id of supportedZones()) {
        if (catalogEntryFor(id) || seen.has(id) || id === device || id === selectedOutside) continue;
        const zone = uncataloged(id);
        if (!matches(zone, needle)) continue;
        others.push(zone);
      }
    }
    others.sort((a, b) => a.short.localeCompare(b.short, "pt-BR"));
    if (others.length) groups.push({ key: "other", label: OTHER_GROUP_LABEL, zones: others });
  }

  return groups;
}

/** F-S9: texto de apoio por contexto (`bold` = trecho em negrito). */
export const SUPPORT_TEXT = Object.freeze({
  onboarding: Object.freeze([
    { text: "Ele define o " }, { text: "\"hoje\"", bold: true }, { text: " e o saldo do seu Fincla. Dá para mudar depois em Perfil." },
  ]),
  organization: Object.freeze([
    { text: "Ele define o " }, { text: "\"hoje\"", bold: true }, { text: " e o saldo do seu Fincla." },
  ]),
  user: Object.freeze([
    { text: "Usado na data sugerida quando você lança algo e na hora dos seus avisos." },
  ]),
});
