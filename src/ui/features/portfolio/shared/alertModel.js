/**
 * Modelo dos avisos da carteira (SPEC-telas B10 §3, R-AV1..R-AV12): ordem, selo, frase, opções de adiar, linha de
 * adiados e textos dos avisos pretos, tudo em função pura. O servidor decide QUANDO o aviso existe e QUAIS datas de
 * adiar valem (`snooze_options`, R-AV5); a tela só traduz código → rótulo e manda o `until` que veio pronto.
 * Nenhum texto põe artigo antes do nome de uma instituição (O5): “de Avenue”, “Avenue” depois de dois-pontos.
 */
import { SAVE_FAILED_NOTICE } from "../../cards/model/hooks/useUndoNotice.js";
import { fmtDate, fmtParamMoney, monthName } from "../model/portfolioFormat.js";

const byName = (a, b) => alertName(a).localeCompare(alertName(b), "pt-BR");
const dayKey = (iso) => (typeof iso === "string" ? iso : "9999-12-31");

/** O nome citado no aviso: o investimento (vencimento) ou a instituição (sem atualizar). */
export function alertName(alert) {
  const p = alert?.params ?? {};
  if (alert?.kind === "maturity") return p.position_name ?? p.account_short_name ?? p.account_name ?? "";
  return p.account_short_name ?? p.account_name ?? "";
}

/** R-AV1: vencimento (mais perto primeiro), depois sem atualizar (mais antigo primeiro); empate → nome. Não muda a entrada. */
export function sortAlerts(alerts) {
  const rank = (a) => (a.kind === "maturity" ? 0 : 1);
  return [...(alerts ?? [])].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.kind === "maturity") {
      const days = (a.params?.days_left ?? Number.MAX_SAFE_INTEGER) - (b.params?.days_left ?? Number.MAX_SAFE_INTEGER);
      return days || byName(a, b);
    }
    const order = dayKey(a.params?.last_checked_on).localeCompare(dayKey(b.params?.last_checked_on));
    return order || byName(a, b);
  });
}

/** R-AV3: o selo do aviso. Texto sempre escrito (a cor âmbar não é o único sinal). */
export function alertBadge(alert, today) {
  const p = alert?.params ?? {};
  if (alert?.kind !== "maturity") return { label: "falta conferir", tone: "amber" };
  if (p.status === "overdue") return { label: `venceu em ${fmtDate(p.maturity_on, today)} · confira o valor`, tone: "amber" };
  if (p.status === "due_today" || p.days_left === 0) return { label: "vence hoje", tone: "amber" };
  if (p.days_left === 1) return { label: "vence amanhã", tone: "amber" };
  return { label: `vence em ${p.days_left} dias`, tone: "amber" };
}

const previousMonth = (today) => {
  const m = /^(\d{4})-(\d{2})/.exec(today ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
};

/**
 * R-AV4 e AV4: a frase do aviso em trechos (`strong` = nome em negrito). Dinheiro ou data ausente tira só o trecho,
 * nunca vira “R$ 0,00” (R-G1). Vencido (`overdue`): o selo diz “venceu em…”; a frase fica com o nome e o valor.
 */
export function alertSentence(alert, today) {
  const p = alert?.params ?? {};
  const name = alertName(alert);
  if (alert?.kind === "maturity") {
    const value = fmtParamMoney(p.value);
    const tail = value && p.checked_on ? ` · ${value} conferidos em ${fmtDate(p.checked_on, today)}` : "";
    const lead = p.status === "overdue" ? "" : ` vence em ${fmtDate(p.maturity_on, today)}`;
    return [{ text: name, strong: true }, { text: `${lead}${tail}`, strong: false }];
  }
  const since = p.missing_month && p.missing_month < (previousMonth(today) ?? "") ? "desde" : "em";
  const month = monthName(p.missing_month);
  const value = fmtParamMoney(p.last_value);
  const tail = value && p.last_checked_on ? ` · último valor ${value} em ${fmtDate(p.last_checked_on, today)}` : "";
  return [{ text: month ? `Sem conferência ${since} ${month}: ` : "Sem conferência: ", strong: false }, { text: name, strong: true }, { text: tail, strong: false }];
}

export const alertPrimaryLabel = (alert) => (alert?.kind === "maturity" ? "Ver o investimento" : "Conferir valor");
export const alertAriaName = (alert) => `Abrir ${alertName(alert)}`;

const OPTION_LABELS = Object.freeze({
  in_7_days: "Em 7 dias",
  week_before_maturity: "7 dias antes de vencer",
  on_maturity: "No dia em que vence",
  end_of_month: "No fim do mês",
});

/** R-AV5: opções do servidor com rótulo e data `dd/mm` (R-AV12). Código sem texto → só a data, nunca o código cru. */
export function snoozeOptionList(alert, today) {
  return (alert?.snooze_options ?? []).map((option) => {
    const date = fmtDate(option.until, today).split("/").slice(0, 2).join("/");
    const label = OPTION_LABELS[option.code];
    return { key: option.code, label: label ? `${label} (${date})` : date, until: option.until };
  });
}

/** AV-M4: o título da folha de adiar. */
export const snoozeSheetTitle = (alert) => (alert?.kind === "maturity" ? `Adiar o aviso do ${alertName(alert)}` : `Adiar o aviso de ${alertName(alert)}`);

/** R-AV7: 1 → “1 aviso adiado · o aviso do CDB volta em 22/12”; n ≥ 2 → “n avisos adiados · o próximo volta em …”; 0 → sem linha. */
export function snoozedLineText(snoozed, today) {
  const count = snoozed?.count ?? 0;
  if (count <= 0) return null;
  if (count === 1) {
    const item = snoozed.items?.[0];
    const when = fmtDate(item?.snooze_until ?? snoozed.next_return_on, today);
    if (!item?.alert) return `1 aviso adiado · volta em ${when}`;
    const of = item.alert.kind === "maturity" ? "do" : "de";
    return `1 aviso adiado · o aviso ${of} ${alertName(item.alert)} volta em ${when}`;
  }
  return `${count} avisos adiados · o próximo volta em ${fmtDate(snoozed.next_return_on, today)}`;
}

/** AV10–AV12 e “Aviso de volta.”: o texto do aviso preto de cada ação. Na conta da cliente, o adiar diz de quem é. */
export function alertNoticeText(action, alert, { today, until = null, clientName = null } = {}) {
  if (action === "snooze") {
    const when = fmtDate(until, today);
    const name = typeof clientName === "string" ? clientName.trim() : "";
    return name ? `Aviso adiado para ${when} na conta de ${name}.` : `Aviso adiado para ${when}.`;
  }
  if (action === "dismiss") {
    return alert?.kind === "maturity"
      ? `Aviso do ${alertName(alert)} dispensado.`
      : `Aviso dispensado: ${alertName(alert)}. Volta se passar mais um mês sem conferir.`;
  }
  return "Aviso de volta.";
}

const ERROR_TEXT = Object.freeze({
  ALERT_NOT_ACTIVE: "Este aviso já mudou. A lista foi atualizada.",
  SNOOZE_DATE_INVALID: "Escolha uma das datas da lista.",
  INVESTMENT_BUSY: "Outra alteração está em andamento. Tente de novo em alguns segundos.",
});

/** A8: o texto de um erro de escrita de aviso; sem texto próprio, “Não foi possível salvar”. */
export const alertErrorText = (code) => ERROR_TEXT[code] ?? SAVE_FAILED_NOTICE;

/** Erros que pedem reler a carteira (o aviso mudou de estado no servidor). */
export const alertErrorReloads = (code) => code === "ALERT_NOT_ACTIVE" || code === "SNOOZE_DATE_INVALID";
