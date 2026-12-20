/**
 * Regras puras da tela “Conferir valores” em lote (B8, R-CF1..R-CF18). Nenhuma conta de dinheiro (Q-C18): o “rendeu”, a
 * contagem e o resumo vêm do E12; aqui só se monta o corpo, se escolhe o texto e se formata o que o servidor entregou.
 * Linha em branco é desconhecida (nunca 0,00); zero digitado é dado.
 */
import { moneyInputStatus } from "../../../money/moneyInput.js";
import { fmtDate, fmtMoney, monthName } from "../model/portfolioFormat.js";
import { moneyFieldText, toDecimal } from "../shared/CheckValueDialog.jsx";

export const DEBOUNCE_MS = 250;

/** O estado inicial de uma linha: valor vazio; resposta e quanto só do pré-preenchimento do servidor (R-CF6, R-G10). */
export function defaultLine(row) {
  const prefill = row?.prefill ?? null;
  return { value: "", answer: prefill?.flow_answer ?? null, amount: prefill ? moneyFieldText(prefill.amount, row.currency) : "" };
}

/** R-CF2: a primeira conferência da instituição (`question_since` null) não tem pergunta. */
export const asksFlow = (row) => Boolean(row?.question_since);

/**
 * O que a linha vale para o servidor. `value`: decimal do fio ou `null` (branco, ilegível ou negativo). `valueIssue`:
 * `null` | `"invalid"` | `"negative"` (só com algo digitado). `answer` já é `null` na primeira conferência. `amount`:
 * decimal do quanto (só com Coloquei/Tirei). `amountOk`: o quanto vale (> 0) ou não é preciso.
 */
export function lineStatus(row, line) {
  const currency = row.currency;
  const text = String(line?.value ?? "").trim();
  const value = toDecimal(text, currency);
  let valueIssue = null;
  if (text && value == null) valueIssue = moneyInputStatus(text, currency) === "ok" ? "negative" : "invalid";
  const answer = asksFlow(row) ? line?.answer ?? null : null;
  const needsAmount = answer === "added" || answer === "withdrew";
  const amount = needsAmount ? toDecimal(line?.amount ?? "", currency) : null;
  const amountOk = !needsAmount || (amount != null && Number(amount) > 0);
  return { value, valueIssue, answer, needsAmount, amount, amountOk };
}

/** O corpo da linha no E12. Sem valor (ou com o quanto faltando) a linha vai sem valor e sem resposta: não conta como completa. */
export function previewRow(row, line, asOf) {
  const s = lineStatus(row, line);
  if (s.value == null || !s.amountOk) return { account_id: row.account_id, value: null, as_of: asOf, flow_answer: null, flow_amount: null };
  return { account_id: row.account_id, value: s.value, as_of: asOf, flow_answer: s.answer, flow_amount: s.needsAmount ? s.amount : null };
}

/** O corpo da linha no E13; sem valor não há linha (R-H7: nunca vira 0,00). “Não mexi” nunca leva quanto (R-CF5). */
export function saveRow(row, line, asOf) {
  const s = lineStatus(row, line);
  if (s.value == null) return null;
  return { account_id: row.account_id, value: s.value, as_of: asOf, flow_answer: s.answer, flow_amount: s.needsAmount ? s.amount : null };
}

/** §6: o que a pessoa vê ao tentar salvar. Só linhas com algo digitado no valor; linha em branco não reclama. */
export function lineIssues(row, line) {
  const s = lineStatus(row, line);
  const issues = {};
  if (s.valueIssue === "invalid") issues.value = "Valor inválido.";
  else if (s.valueIssue === "negative") issues.value = "O valor não pode ser negativo.";
  else if (s.value != null && !s.amountOk) issues.flow_amount = s.answer === "withdrew" ? "Diga quanto tirou." : "Diga quanto colocou.";
  return issues;
}

/** Há algo digitado ou trocado em relação ao que o servidor já preencheu (“Cancelar sem nada digitado sai direto”). */
export function isDirty(rows, lines) {
  return rows.some((row) => {
    const line = lines[row.account_id];
    if (!line) return false;
    const base = defaultLine(row);
    return String(line.value ?? "").trim() !== "" || line.answer !== base.answer || (line.answer && line.amount !== base.amount);
  });
}

/** R-CF12: o selo “falta conferir” só com aviso aberto ou adiado. */
export const sealVisible = (row) => row?.stale_alert === "active" || row?.stale_alert === "snoozed";

/** “A”, “A e B”, “A, B e C”. */
export function joinNames(names) {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/**
 * R-CF9: contagem e resumo do lote a partir da prévia do servidor. `preview` `null` com `hasValues` = ainda não chegou
 * (contagem “—”, nunca um número velho); sem nenhum valor digitado a contagem é 0 e nada é pedido.
 */
export function batchSummary({ preview, rows, hasValues }) {
  const total = rows.length;
  if (!hasValues) return { countText: `0 de ${total} conferidas`, complete: 0, total, gains: [], skippedNames: [], skippedText: null };
  if (!preview) return { countText: `— de ${total} conferidas`, complete: null, total, gains: [], skippedNames: [], skippedText: null };
  const byId = new Map((preview.rows ?? []).map((r) => [r.account_id, r]));
  const skippedNames = rows.filter((row) => byId.get(row.account_id)?.complete === false).map((row) => row.short_name || row.name);
  const complete = preview.complete_count;
  const gains = (preview.gain_by_currency ?? []).map(({ currency, gain, percent }) => ({ currency, gain: gain ?? null, percent: percent ?? null }));
  const skippedText = skippedNames.length ? `${joinNames(skippedNames)} ${skippedNames.length === 1 ? "continua" : "continuam"} com o último valor` : null;
  return { countText: `${complete} de ${preview.total_count ?? total} conferidas`, complete, total, gains, skippedNames, skippedText };
}

export function saveButtonLabel(count) {
  if (count == null) return "Salvar conferências";
  return `Salvar ${count} ${count === 1 ? "conferência" : "conferências"}`;
}

/** CF26/CF-M15 e Q-B8-5: um texto nas duas larguras; na visão da consultora, “na conta de {Nome}” no lugar da data. */
export function savedNoticeText({ count, today, audience = "self", clientName = null }) {
  const noun = `${count} ${count === 1 ? "conferência salva" : "conferências salvas"}`;
  if (audience === "consultant") {
    const name = typeof clientName === "string" && clientName.trim() ? clientName : null;
    return name ? `${noun} na conta de ${name}.` : `${noun}.`;
  }
  return `${noun} em ${fmtDate(today, today)}.`;
}

/** CF9: “última conferência: R$ 67.000,00 em 30/11”; celular “última: …”; sem conferência “primeira conferência” (R-CF3). */
export function lastCheckText(row, today, { short = false } = {}) {
  const last = row?.last_check;
  if (!last) return "primeira conferência";
  return `${short ? "última" : "última conferência"}: ${fmtMoney(last.value)} em ${fmtDate(last.checked_on, today)}`;
}

/** R-CF10: os meses sem resposta, o mais antigo primeiro, com o texto de CF10. */
export function pendingMonths(row) {
  return [...(row?.pending_answers ?? [])]
    .sort((a, b) => String(a.period_end).localeCompare(String(b.period_end)) || String(a.month).localeCompare(String(b.month)))
    .map((check) => {
      const name = monthName(check.month) ?? "";
      return { check, label: `${name.charAt(0).toUpperCase()}${name.slice(1)} ficou sem resposta`, link: `Responder sobre ${name}` };
    });
}

/** R-CF11: o aviso “Está correto?” que o servidor põe na linha da prévia; nunca bloqueia salvar. */
export function valueDropWarning(previewLine) {
  return (previewLine?.warnings ?? []).find((w) => w.code === "VALUE_DROP_UNUSUAL") ?? null;
}
