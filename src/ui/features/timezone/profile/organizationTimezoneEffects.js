import { areEquivalentZones } from "../../../time/timezoneEquivalence.js";
import { formatCivilDay, formatDayMonth, formatHour, shortZoneName, todayInZone } from "../../../time/zonedFormat.js";

// SPEC-telas F-C2 (efeitos da troca, três casos) e F-C3 (escolher o mesmo fuso ou um equivalente não abre a janela).
// Puro: o relógio entra como argumento. Datas pela F-F5 no "agora", nos dois fusos.

const LAST_LINE = "Nenhum lançamento muda de data.";

const plain = (text) => ({ text });
const bold = (text) => ({ text, bold: true });
const item = (key, parts) => ({ key, parts, text: parts.map((part) => part.text).join("") });

function zoneCard(zone, now, today) {
  return { name: shortZoneName(zone), line: `${formatCivilDay(today)} · ${formatHour(now, zone)}` };
}

/**
 * `{kind, current, next, items}`: `kind` = `later` (o novo "hoje" é depois) | `earlier` | `same`;
 * `current`/`next` = os dois cartões ({name, line}); `items` = os efeitos na ordem da §2.3
 * (cada um `{key, parts:[{text, bold?}], text}`).
 */
export function describeTimezoneChange({ currentZone, newZone, now }) {
  const currentToday = todayInZone(now, currentZone);
  const newToday = todayInZone(now, newZone);
  const currentDay = formatDayMonth(currentToday);
  const newDay = formatDayMonth(newToday);
  const kind = newToday > currentToday ? "later" : newToday < currentToday ? "earlier" : "same";

  const items = [];
  if (kind === "same") {
    items.push(item("same", [plain('O "hoje" da organização continua '), bold(newDay), plain(".")]));
  } else {
    items.push(item("today", [plain('O "hoje" da organização passa a ser '), bold(newDay), plain(", para todos os membros.")]));
    if (kind === "later") {
      items.push(item("counts", [plain("O que já foi pago com data de "), bold(newDay), plain(" passa a contar no saldo agora.")]));
    } else {
      items.push(item("leaves", [
        plain("O que foi pago, transferido ou ajustado com data de "), bold(currentDay), plain(" sai do saldo de agora até "), bold(currentDay),
        plain(" chegar lá. Nenhum lançamento é apagado."),
      ]));
    }
  }
  items.push(item("last", [plain(LAST_LINE)]));

  return { kind, current: zoneCard(currentZone, now, currentToday), next: zoneCard(newZone, now, newToday), items };
}

/** F-C3: o mesmo fuso, ou um equivalente (F-Z5), não muda nada: fecha sem janela e sem pedido. */
export function isNoopTimezoneChange(currentZone, newZone, now) {
  return areEquivalentZones(currentZone, newZone, now);
}

