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
const MONEY = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function evidenceLabel(evidence, metricLabels) {
  return metricLabels?.[`${evidence.source_tool}/${evidence.metric}`] ?? null;
}

export function watchPointLabel(watchPoint, metricLabels) {
  return metricLabels?.[watchPoint.metric] ?? null;
}

/** O valor na unidade que o servidor declarou: `0.61` de `ratio` é "61%", nunca "0,61". */
export function formatMetricValue(value, label) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (typeof value === "string") return label?.values?.[value] ?? value;
  if (typeof value !== "number") return String(value);
  switch (label?.unit) {
    case "ratio":
      return `${ONE_DECIMAL.format(value * 100)}%`;
    case "percent":
      return `${ONE_DECIMAL.format(value)}%`;
    case "months":
      return `${ONE_DECIMAL.format(value)} ${value === 1 ? "mês" : "meses"}`;
    case "money":
      return MONEY.format(value);
    default:
      return NUMBER.format(value);
  }
}

/** "Reserva de emergência: 5,3 meses" — ou só "5,3" quando a métrica não tem nome. */
export function evidenceChipText(evidence, metricLabels) {
  const label = evidenceLabel(evidence, metricLabels);
  const value = formatMetricValue(evidence.value, label);
  return label ? `${label.label}: ${value}` : value;
}
