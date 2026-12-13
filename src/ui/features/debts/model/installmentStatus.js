/**
 * Situação da parcela → texto e cor (R-D8, D20) e a linha única “pagas antes do Fincla” (R-D7). SPEC-telas A6.
 * Situações do contrato (C3): `paid_before_fincla·paid·partially_paid·due·overdue·to_confirm·projected·settled`.
 */
import { T } from "../../../tokens.js";
import { fmtAxisMonth, ordinalRange } from "./debtFormat.js";

export const INSTALLMENT_STATUSES = Object.freeze(["paid_before_fincla", "paid", "partially_paid", "due", "overdue", "to_confirm", "projected", "settled"]);

const LABEL = Object.freeze({
  projected: "prevista",
  due: "a pagar",
  paid: "paga",
  partially_paid: "parcial",
  overdue: "atrasada",
  paid_before_fincla: "paga antes do Fincla",
  to_confirm: "a confirmar",
  // Sem etiqueta na legenda D20: derivada de D75 (“36 quitadas juntas em …”). Ver qa/dividas-notes/u3-desvios.md.
  settled: "quitada",
});

/** Janela da contagem “prevista em N dias” (R-D8, decisão técnica da SPEC: 7 dias). */
const NEXT_WINDOW_DAYS = 7;

const dayNumber = (ymd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd ?? ""));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : null;
};

/**
 * R-D8: texto da situação. Só a próxima prevista (`isNext`) ganha “prevista em N dias” (1 ≤ N ≤ 7) ou “vence hoje” (N = 0).
 * `today` é o hoje da organização (`OrganizationResponse.today`), nunca o dia do aparelho.
 */
export function installmentStatusLabel(row, { today = null, isNext = false } = {}) {
  const status = row?.status;
  if (status === "projected" && isNext && today) {
    const a = dayNumber(today);
    const b = dayNumber(row.due_date);
    const days = a == null || b == null ? null : b - a;
    if (days === 0) return "vence hoje";
    if (days != null && days >= 1 && days <= NEXT_WINDOW_DAYS) return `prevista em ${days} ${days === 1 ? "dia" : "dias"}`;
  }
  return LABEL[status] ?? null;
}

const TONE = Object.freeze({
  projected: { color: T.inkMid, background: T.grayLight },
  due: { color: T.blueDeep, background: T.blueLight },
  paid: { color: T.greenDeep, background: T.greenLight },
  partially_paid: { color: T.amberInk, background: T.amberLight },
  to_confirm: { color: T.amberInk, background: T.amberLight },
  overdue: { color: T.redDeep, background: T.redLight },
  paid_before_fincla: { color: T.inkLight, background: T.bg },
  settled: { color: T.inkMid, background: T.grayLight },
});

/** D20: cor da etiqueta (`TYPE.stateTag`) por situação. */
export const installmentStatusTone = (status) => TONE[status] ?? TONE.projected;

/** R-D7: “1ª a 8ª” / “dez/25 a jul/26”; uma só → “1ª” / “dez/25”. */
export function paidBeforeGroupText({ from_number: from, to_number: to, from_due: fromDue, to_due: toDue }) {
  const a = fmtAxisMonth(fromDue);
  const b = fmtAxisMonth(toDue);
  return { numbers: ordinalRange(from, to), period: a === b ? a : `${a} a ${b}` };
}
