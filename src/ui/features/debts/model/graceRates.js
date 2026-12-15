/**
 * Carência e as duas taxas (K6, SPEC-consignado §1.3): linhas de texto a partir de `grace` e `rates` do E2/E3.
 * Ausência nunca vira zero: dinheiro ou taxa `null` mostra “—” (R-G1).
 */
import { ABSENT, fmtMoney, fmtRate } from "./debtFormat.js";

export const RATE_INFO_TEXT = "A parcela do contrato vale. O Fincla calcula a taxa que chega nela com as datas informadas; a diferença costuma ser seguro ou tarifa embutidos no contrato.";

/** `{ grace, rates }` → `{ grace: string|null, rates: [{ key, dataSpec, text }], info: string|null }`. */
export function graceRateLines(source, { currency = null, isMobile = false } = {}) {
  const grace = source?.grace ?? null;
  const rates = source?.rates ?? null;
  const out = { grace: null, rates: [], info: null };
  if (grace) {
    const interest = grace.capitalized_interest ? fmtMoney(grace.capitalized_interest, currency) : ABSENT;
    out.grace = isMobile
      ? `Carência de ${grace.days} dias · ${grace.capitalized_interest ? "+" : ""}${interest}`
      : `Carência: ${grace.days} dias · ${interest} de juros somados ao saldo`;
  }
  if (rates?.used_source === "implied_rate") {
    if (rates.contract) {
      out.rates.push({ key: "contract", dataSpec: "K6-RATE-CONTRACT", text: `Taxa do contrato: ${fmtRate(rates.contract)}` });
      out.rates.push({ key: "used", dataSpec: "K6-RATE-USED", text: `Taxa que fecha com a parcela: ${fmtRate(rates.used)}` });
      out.info = RATE_INFO_TEXT;
    } else {
      out.rates.push({ key: "used", dataSpec: "K6-RATE-USED", text: `Taxa calculada pela parcela: ${fmtRate(rates.used)}` });
    }
  }
  return out;
}
