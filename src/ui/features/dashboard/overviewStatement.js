import { closedPeriodStatement } from "./closedPeriod.js";
import { cardName, cardShortName } from "./invoicesView.js";
import { daysLeftText } from "./overviewDetailFigures.js";

/**
 * A frase do topo a partir de `assessment.situation` (`GET /v1/overview`): o servidor decide QUAL situação vale e manda
 * só o código e os números; aqui o código vira o texto e a ação de sempre. Nenhuma regra de quando uma frase se aplica.
 *
 * Cada frase: `{ id, level, segments: {text, strong?}[], action }` (a mesma forma que o topo e o card desenham).
 */

const seg = (text, strong = false) => (strong ? { text, strong: true } : { text });
const plural = (n, one, many) => (n === 1 ? one : many);
const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
// `amount: null` é "não sei", nunca zero (`Number(null)` é 0).
const amountOf = (money) => (money && money.amount != null && Number.isFinite(Number(money.amount)) ? Number(money.amount) : null);

/** Nome curto do cartão nas frases e avisos: com dois cartões de mesmo nome curto, o nome inteiro (com o final). */
export function invoiceCardShortName({ card_description: description, brand, last4, short_name_needs_last4: needsLast4 }) {
  const card = { description, brand, last4 };
  return needsLast4 ? cardName(card) : cardShortName(card);
}

/**
 * @param {{ code: string, figures: Record<string, any> } | null | undefined} situation
 * @param {{
 *   fmt: { money: (v: number, currency?: string) => string, whole: (v: number) => string },
 *   monthName: string,
 *   closedRange?: { start: string, end: string } | null,
 *   todayYmd?: string,
 *   paceTone?: string | null,
 *   signed?: (v: number) => string,
 * }} ctx
 */
export function statementFromSituation(situation, ctx) {
  if (!situation) return null;
  const { code, figures = {} } = situation;
  const { fmt, monthName: month } = ctx;
  const Month = capitalize(month);
  switch (code) {
    case "no_activity":
      return {
        id: "no-activity",
        level: "good",
        segments: [seg(`${Month} começou`, true), seg(" com a conta no azul. Bom momento para registrar as primeiras contas do mês.")],
        action: null,
      };
    case "negative_balance_no_income":
      return {
        id: "negative-no-income",
        level: "urgent",
        segments: [seg("Sua conta está "), seg("no vermelho", true), seg(` e ainda não entrou receita em ${month}.`)],
        action: { kind: "register-income", label: "Registrar receita", style: "button" },
      };
    case "invoice_due_today": {
      const amount = fmt.money(amountOf(figures.amount), figures.amount?.currency);
      return {
        id: "invoice-due-today",
        level: "urgent",
        segments: [seg(`A fatura do ${invoiceCardShortName(figures)} (`), seg(amount, true), seg(") vence hoje.")],
        action: figures.can_mark_paid
          ? { kind: "mark-invoice-paid", label: "Marcar como paga", style: "button" }
          : { kind: "view-invoice", label: "Ver fatura →", style: "link" },
      };
    }
    case "budget_near_limit": {
      const categoryName = figures.category?.name ?? "";
      const days = figures.days_remaining;
      // Sem a contagem de dias a frase não afirma nada sobre dias; hoje não conta (no último dia do mês, "hoje é o último dia").
      const daysKnown = typeof days === "number" && Number.isFinite(days);
      const daysClause = !daysKnown
        ? ""
        : days <= 0
          ? ` e hoje é o ${daysLeftText(days)}`
          : ` e ${plural(days, "falta", "faltam")} ${days} ${plural(days, "dia", "dias")}`;
      return {
        id: "budget-near-limit",
        level: "attention",
        segments: [seg(categoryName, true), seg(` já usou ${Math.round(figures.usage_percent)}% do orçamento${daysClause}.`)],
        action: { kind: "view-category", label: `Ver ${categoryName} →`, style: "link", categoryName, categoryTagId: figures.category?.tag_id ?? null },
      };
    }
    case "spending_above_expected":
      // Sem a diferença não há o que afirmar: nunca "R$ 0 a mais".
      if (amountOf(figures.diff) === null) return null;
      return {
        id: "above-forecast",
        level: "attention",
        segments: [seg("Você gastou "), seg(`${fmt.whole(amountOf(figures.diff))} a mais`, true), seg(" que o previsto até hoje.")],
        action: { kind: "see-where-it-went", label: "Ver para onde foi →", style: "link" },
      };
    case "income_today_cleared_negative":
      if (amountOf(figures.income_today) === null) return null;
      return {
        id: "income-today",
        level: "good",
        segments: [seg("Entrou "), seg(fmt.money(amountOf(figures.income_today)), true), seg(" hoje e a conta voltou ao azul.")],
        action: { kind: "see-income", label: "Ver o que entrou →", style: "link" },
      };
    case "spending_below_expected":
      if (amountOf(figures.diff) === null) return null;
      return {
        id: "calm-month",
        level: "good",
        segments: [seg(`${Month} segue tranquilo: você gastou `), seg(`${fmt.whole(amountOf(figures.diff))} a menos`, true), seg(" que o previsto até hoje.")],
        action: null,
      };
    case "closed_vs_expected":
    case "closed_result": {
      if (!ctx.closedRange) return null;
      return closedPeriodStatement({
        range: ctx.closedRange,
        today: ctx.todayYmd ?? "",
        pace: code === "closed_vs_expected" ? { diff: amountOf(figures.diff) } : null,
        paceTone: ctx.paceTone ?? null,
        result: code === "closed_result" ? amountOf(figures.result) : null,
        noActivity: false,
        fmt: { whole: fmt.whole, signed: ctx.signed ?? ((v) => fmt.money(v)) },
      });
    }
    default:
      return null;
  }
}
