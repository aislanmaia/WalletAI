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

// `total (USD)`: the record in parentheses is a currency code when the value is a per-currency total.
const CURRENCY_OWNER = /\(([A-Z]{3})\)$/;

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
 * `currency`: a moeda do dinheiro (a do registro, se a métrica a nomeia; senão a do cliente); sem ela, só o número.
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
export function evidenceChipText(evidence, metricLabels, currency = null) {
  const label = evidenceLabel(evidence, metricLabels);
  const ownCurrency = CURRENCY_OWNER.exec(evidence.metric ?? "")?.[1] ?? currency;
  const value = formatMetricValue(evidence.value, label, ownCurrency);
  return label ? `${label.label}: ${value}` : value;
}
