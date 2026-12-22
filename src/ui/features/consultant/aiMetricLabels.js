/**
 * O que o consultor lê numa evidência ou num ponto de atenção da IA.
 *
 * `evidence[].metric` e `watch_points[].metric` são a CHAVE da ferramenta
 * (`emergency_fund_months`, `amount (Financiamento do carro)`): servem à
 * conferência do servidor, nunca à tela. O backend manda o nome em
 * `metric_labels` (ver FRONTEND_API_GUIDE, `MetricLabel`):
 *   evidência        → `metric_labels["<source_tool>/<metric>"]`
 *   ponto de atenção → `metric_labels[metric]`
 * Sem nome (código que o servidor ainda não conhece) mostra só o valor — nunca a chave.
 */

const NUMBER = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const ONE_DECIMAL = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const PLAIN_MONEY = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// `total (USD)`: the record in parentheses is a currency when the value is a per-currency total. Only a real ISO
// code counts ("Empréstimo (BMG)" is a bank, not a currency). Without it the chip writes the bare number: the value
// may be in the card's or the debt's own currency, and a symbol would assert one we do not know (#314).
const CURRENCY_OWNER = /\(([A-Z]{3})\)$/;
const ISO_CURRENCIES = (() => {
  try {
    return new Set(Intl.supportedValuesOf("currency"));
  } catch {
    return new Set(["BRL", "USD", "EUR", "GBP", "CAD", "ARS", "CLP", "MXN", "COP", "PEN", "UYU", "JPY", "CHF"]);
  }
})();

function currencyOf(metric) {
  const code = CURRENCY_OWNER.exec(metric ?? "")?.[1];
  return code && ISO_CURRENCIES.has(code) ? code : null;
}

function moneyText(value, currency) {
  if (!currency) return PLAIN_MONEY.format(value);
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value);
  } catch {
    return PLAIN_MONEY.format(value);
  }
}

export function evidenceLabel(evidence, metricLabels) {
  return metricLabels?.[`${evidence.source_tool}/${evidence.metric}`] ?? null;
}

export function watchPointLabel(watchPoint, metricLabels) {
  return metricLabels?.[watchPoint.metric] ?? null;
}

/**
 * O valor na unidade que o servidor declarou: `0.61` de `ratio` é "61%", nunca "0,61".
 * `currency`: a moeda do dinheiro, só quando a métrica a nomeia (`total (USD)`); sem ela, só o número.
 */
export function formatMetricValue(value, label, currency = null) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (typeof value === "string") return label?.values?.[value] ?? value;
  if (typeof value !== "number") return String(value);
  switch (label?.unit) {
    case "ratio":
      return `${ONE_DECIMAL.format(value * 100)}%`;
    case "percent":
      return `${ONE_DECIMAL.format(value)}%`;
    case "months": {
      const shown = ONE_DECIMAL.format(value);
      return `${shown} ${shown === "1" ? "mês" : "meses"}`;
    }
    case "money":
      return moneyText(value, currency);
    default:
      return NUMBER.format(value);
  }
}

/** "Reserva de emergência: 5,3 meses" — ou só "5,3" quando a métrica não tem nome. */
export function evidenceChipText(evidence, metricLabels) {
  const label = evidenceLabel(evidence, metricLabels);
  const value = formatMetricValue(evidence.value, label, currencyOf(evidence.metric));
  return label ? `${label.label}: ${value}` : value;
}
