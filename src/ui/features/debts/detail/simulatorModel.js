/**
 * Simular (B3.4, R-D13 a R-D17): corpo do E26 a partir das entradas e frases do resultado. Todo número do resultado vem do BE
 * (`Comparison`); aqui só se formata e se escolhe o texto. O valor de “quitar numa data” é `settlement_amount` do
 * `Comparison`, nunca o último ponto do gráfico.
 */
import { moneyWire } from "../actions/actionsCommon.jsx";
import { fmtDayMonth, fmtEstimate, fmtMoney, fmtMonthYear, ordinal } from "../model/debtFormat.js";

/** Modo das entradas: `extra` (avulso/mensal) ou `settle` (quitar numa data). */
export function scenarioBody(inputs, currency) {
  if (inputs.settleOn) return { extra_payments: [], settle_on: inputs.settleOn, penalty: null };
  const extras = [];
  const one = moneyWire(inputs.amount, currency);
  if (one && Number(one) > 0) extras.push({ type: "one_off", on: inputs.date, amount: one });
  const monthly = moneyWire(inputs.monthly, currency);
  if (monthly && Number(monthly) > 0) extras.push({ type: "monthly", start: inputs.monthlyFrom || inputs.date, end: inputs.monthlyUntil || null, amount: monthly });
  return extras.length ? { extra_payments: extras, settle_on: null, penalty: null } : null;
}

/** Validação local (B3 §6): valor > 0, data ≥ hoje, “até” ≥ “a partir de”. `null` = válido. */
export function inputProblem(inputs, currency, today) {
  if (inputs.settleOn) return inputs.settleOn < today ? "Escolha hoje ou uma data futura." : null;
  for (const key of ["amount", "monthly"]) {
    const text = String(inputs[key] ?? "").trim();
    if (text !== "") { const w = moneyWire(text, currency); if (w == null || Number(w) <= 0) return "Digite um valor maior que zero."; }
  }
  if (String(inputs.amount ?? "").trim() !== "" && inputs.date && inputs.date < today) return "Escolha hoje ou uma data futura.";
  if (inputs.monthlyUntil && inputs.monthlyUntil < (inputs.monthlyFrom || inputs.date)) return "A data final precisa ser depois da data inicial.";
  return null;
}

/** Modo de exibição do resultado: `settle`, `monthly`, `one_off`. */
export const resultKind = (body) => (body?.settle_on ? "settle" : body?.extra_payments?.some((e) => e.type === "monthly") ? "monthly" : "one_off");

/** R-D14: extra único numa data de vencimento → “Parcelas depois da {n}ª”; senão “Parcelas que faltam”. */
export function remainingLabel(kind, onDate, schedule) {
  if (kind === "one_off") {
    const row = (schedule?.rows ?? []).find((r) => r.kind !== "paid_before_group" && r.due_date === onDate);
    if (row) return `Parcelas depois da ${ordinal(row.number)}`;
  }
  return "Parcelas que faltam";
}

/** Frase do resultado (D37/D44/D45/D46). `null` se não há comparação. */
export function resultSentences({ kind, objective, comparison, other, body, debt, thirdPerson = false }) {
  if (!comparison) return null;
  const cur = debt.currency;
  const d = comparison.delta;
  const saved = fmtMoney(d.interest_saved, cur);
  const zero = Number(d.interest_saved?.amount) === 0;
  if (kind === "settle") {
    const paying = comparison.alternative.remaining_payments;
    const last = (debt.next_installment?.number ?? 1) + paying - 1;
    // R-D17: data antes do 1º vencimento → sem “depois de pagar a …” e sem a faixa “13ª a 12ª”.
    if (paying === 0) {
      return {
        head: `Para quitar tudo em ${formatFull(body.settle_on)}`,
        value: fmtEstimate(comparison.settlement_amount, { currency: cur }),
        sub: "nesse dia, antes do próximo vencimento. O valor oficial vem do banco.",
        until: null,
        forgone: `Juros que deixa de pagar ${fmtEstimate(d.interest_saved, { currency: cur })}`,
      };
    }
    return {
      head: `Para quitar tudo em ${formatFull(body.settle_on)}`,
      value: fmtEstimate(comparison.settlement_amount, { currency: cur }),
      sub: `nesse dia, depois de pagar a ${ordinal(last)}. O valor oficial vem do banco.`,
      until: `Até lá, ${thirdPerson ? "ainda restam" : "você ainda paga"} ${comparison.alternative.remaining_payments} parcelas de ${fmtMoney(d.new_installment, cur)} (${ordinal(debt.next_installment?.number ?? 1)} a ${ordinal(last)})`,
      forgone: `Juros que deixa de pagar ${fmtEstimate(d.interest_saved, { currency: cur })}`,
    };
  }
  if (zero) return { head: "Com esse extra, os juros não mudam.", sub: null };
  if (objective === "reduce_payment") {
    return { head: `${thirdPerson ? "Economia de" : "Você economiza"} ${saved} em juros e a parcela cai para ${fmtMoney(d.new_installment, cur)}`, sub: d.months_saved === 0 ? `termina no mesmo mês, ${fmtMonthYear(comparison.alternative.payoff_date)}` : `termina em ${fmtMonthYear(comparison.alternative.payoff_date)}` };
  }
  const months = d.months_saved;
  const head = `${thirdPerson ? "Economia de" : "Você economiza"} ${saved} em juros e termina ${months} ${months === 1 ? "mês" : "meses"} antes`;
  const one = body?.extra_payments?.find((e) => e.type === "one_off");
  const sub = kind === "one_off" && one
    ? `com ${fmtMoney({ amount: one.amount, currency: cur })} a mais em ${fmtDayMonth(one.on)} · última parcela em ${fmtMonthYear(comparison.alternative.payoff_date)}, não em ${fmtMonthYear(comparison.base.payoff_date)}`
    : `última parcela em ${fmtMonthYear(comparison.alternative.payoff_date)}, não em ${fmtMonthYear(comparison.base.payoff_date)}`;
  return { head, sub };
}

const formatFull = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");

/** D41: a alternativa do outro objetivo, em uma linha. */
export function alternativeLine(other, objective, debt) {
  if (!other) return null;
  const cur = debt.currency;
  const d = other.delta;
  if (objective === "reduce_term") {
    const last = other.alternative.last_installment ? ` (a última de ${fmtMoney(other.alternative.last_installment, cur)})` : "";
    return { lead: "Se preferir diminuir a parcela:", rest: ` ${other.alternative.remaining_payments} de ${fmtMoney(d.new_installment, cur)}${last} · economia de ${fmtMoney(d.interest_saved, cur)}`, target: "reduce_payment" };
  }
  return { lead: "Se preferir terminar antes:", rest: ` ${other.alternative.remaining_payments} parcelas · economia de ${fmtMoney(d.interest_saved, cur)}`, target: "reduce_term" };
}
