/**
 * Regras puras do card principal e da frase do topo da Visão Geral (épico #367, #369).
 *
 * Nada aqui lê rede, relógio ou React: tudo entra por parâmetro, então cada regra tem
 * teste unitário e a tela só desenha o que estas funções decidem.
 *
 * Duas regras compartilhadas moram aqui, cada uma uma vez só:
 *  - o VEREDITO (Bom / Atenção / Urgente), derivado da frase escolhida e do saldo;
 *  - o TOM DO SALDO (cor do card): vermelho com saldo negativo, âmbar com Atenção/Urgente, verde com Bom, neutro sem saldo conhecido;
 */
import { daysInclusive, parseLocalYmd } from "./dashboardDateRange.js";
import { daysLeftText } from "./overviewDetailFigures.js";

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** Nome do mês por extenso, em minúsculas ("novembro"). `monthIndex` é 0-based. */
export function monthName(monthIndex) {
  return MONTH_NAMES[monthIndex] ?? "";
}

const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "Bom dia" / "Boa tarde" / "Boa noite" pela hora LOCAL. */
export function greetingFor(now) {
  const h = now.getHours();
  if (h >= 5 && h < 12) return "Bom dia";
  if (h >= 12 && h < 18) return "Boa tarde";
  return "Boa noite";
}

/**
 * Gasto acumulado contra o previsto pela renda mensal do perfil.
 *
 * O previsto até hoje é a renda do período vezes a fração decorrida (gastar por igual
 * todos os dias). A régua é MENSAL: só um período dentro de um mês civil tem renda
 * definida — a do recorte é a renda mensal proporcional aos dias dele. Período que
 * cruza meses, renda ausente ou gasto desconhecido: `null` (sem régua), nunca zero.
 *
 * @param {{ spent: number | null, monthlyIncome: number | null, rangeStart: string, rangeEnd: string, today: Date }} input
 * @returns {{ periodIncome: number, expected: number, diff: number, points: number, elapsedDays: number, periodDays: number } | null}
 */
export function periodRhythm({ spent, monthlyIncome, rangeStart, rangeEnd, today }) {
  if (typeof spent !== "number" || !Number.isFinite(spent)) return null;
  if (typeof monthlyIncome !== "number" || !Number.isFinite(monthlyIncome) || monthlyIncome <= 0) return null;
  const start = parseLocalYmd(rangeStart);
  const end = parseLocalYmd(rangeEnd);
  if (!start || !end || start > end) return null;
  if (start.getFullYear() !== end.getFullYear() || start.getMonth() !== end.getMonth()) return null;
  const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const periodDays = daysInclusive(start, end);
  const periodIncome = monthlyIncome * (periodDays / daysInMonth);
  const upTo = today < end ? today : end;
  const elapsedDays = Math.min(Math.max(daysInclusive(start, upTo), 0), periodDays);
  const expected = periodIncome * (elapsedDays / periodDays);
  // A diferença é arredondada UMA vez, para reais inteiros: a frase, a cor e a linha do ritmo
  // leem este mesmo número, então R$ 0,30 a mais não é "a mais" em um lugar e verde em outro.
  const diff = Math.round(spent - expected);
  return { periodIncome, expected, diff, points: (diff / monthlyIncome) * 100, elapsedDays, periodDays };
}

/**
 * Saldo por moeda: `[{ currency, amount }]`, ordenado por código, SEM converter nem somar
 * moedas diferentes. Conta sem saldo conhecido torna o conjunto desconhecido (`null`):
 * um total que ignora uma conta é um número errado que parece certo.
 * @param {{ currency?: string | null, balance: number | null }[]} accounts
 */
export function balancesByCurrency(accounts) {
  const cents = new Map();
  for (const a of accounts) {
    if (typeof a.balance !== "number" || !Number.isFinite(a.balance)) return null;
    const code = a.currency || null;
    if (!code) return null;
    cents.set(code, (cents.get(code) ?? 0) + Math.round(a.balance * 100));
  }
  return [...cents.entries()]
    .sort(([x], [y]) => x.localeCompare(y))
    .map(([currency, c]) => ({ currency, amount: c / 100 }));
}

/** `balances`: `[{ currency, amount }]` por moeda (sem somar), ou `null` se desconhecido. */
export function hasNegativeBalance(balances) {
  return Array.isArray(balances) && balances.some((b) => typeof b.amount === "number" && b.amount < 0);
}

const seg = (text, strong = false) => (strong ? { text, strong: true } : { text });

const plural = (n, one, many) => (n === 1 ? one : many);

/**
 * A frase do topo: a PRIMEIRA linha da tabela que se aplica (a ordem é a prioridade),
 * com o período sem lançamentos na frente de todas. `null` = nenhuma se aplica.
 *
 * Entrada (tudo já derivado; esta função só decide e escreve):
 *  - `fmt.money(v, currency?)` valor com centavos (na moeda dada, senão na base); `fmt.whole(v)` valor inteiro em reais (sem sinal);
 *  - `monthName`: mês por extenso ("novembro");
 *  - `noActivity`: `isPeriodWithoutActivity`;
 *  - `baseCurrency`: código da moeda base (a receita de hoje só abate saldo nela);
 *  - `balances`: saldo por moeda ou `null`; `noIncomeSoFar`: o servidor diz que nenhuma receita entrou neste mês até hoje (aviso `no_income`);
 *  - `incomeToday`: receita que entrou hoje ou `null`;
 *  - `pace`: `{ diff, points }` de `periodRhythm` ou `null`;
 *  - `dueInvoice`: `{ cardName, amount, currency, status }` da fatura que vence hoje ou `null`;
 *  - `budgetAlert`: `{ categoryName, categoryTagId, usagePercent, daysRemaining }` do aviso "orçamento ≥ 80%" ou `null`.
 *
 * @returns {{ id: string, level: "urgent" | "attention" | "good", segments: {text: string, strong?: boolean}[], action: object | null } | null}
 */
export function pickStatement({
  fmt,
  monthName: month,
  noActivity = false,
  baseCurrency = null,
  balances = null,
  noIncomeSoFar = false,
  incomeToday = null,
  pace = null,
  dueInvoice = null,
  budgetAlert = null,
}) {
  const negative = hasNegativeBalance(balances);
  const balanceKnown = Array.isArray(balances) && balances.length > 0;
  const Month = capitalize(month);

  // Período sem lançamentos: precede todas. "No azul" é afirmação sobre o saldo, então
  // só vale com saldo conhecido e não negativo; senão vale a regra da conta no vermelho.
  if (noActivity && balanceKnown && !negative) {
    return {
      id: "no-activity",
      level: "good",
      segments: [
        seg(`${Month} começou`, true),
        seg(" com a conta no azul. Bom momento para registrar as primeiras contas do mês."),
      ],
      action: null,
    };
  }

  if (negative && noIncomeSoFar) {
    return {
      id: "negative-no-income",
      level: "urgent",
      segments: [
        seg("Sua conta está "),
        seg("no vermelho", true),
        seg(` e ainda não entrou receita em ${month}.`),
      ],
      action: { kind: "register-income", label: "Registrar receita", style: "button" },
    };
  }

  if (dueInvoice) {
    const closed = dueInvoice.status === "closed";
    const amount = fmt.money(dueInvoice.amount, dueInvoice.currency);
    return {
      id: "invoice-due-today",
      level: "urgent",
      segments: [seg(`A fatura do ${dueInvoice.cardName} (`), seg(amount, true), seg(") vence hoje.")],
      action: closed
        ? { kind: "mark-invoice-paid", label: "Marcar como paga", style: "button" }
        : { kind: "view-invoice", label: "Ver fatura →", style: "link" },
    };
  }

  if (budgetAlert) {
    const { categoryName, categoryTagId = null, usagePercent, daysRemaining } = budgetAlert;
    // Sem a contagem de dias (null/undefined/NaN) a frase não afirma nada sobre dias.
    const daysKnown = typeof daysRemaining === "number" && Number.isFinite(daysRemaining);
    // Hoje não conta: no último dia do mês não "faltam 0 dias" — a mesma regra do detalhe do aviso (`daysLeftText`).
    const daysClause = !daysKnown
      ? ""
      : daysRemaining <= 0
        ? ` e hoje é o ${daysLeftText(daysRemaining)}`
        : ` e ${plural(daysRemaining, "falta", "faltam")} ${daysRemaining} ${plural(daysRemaining, "dia", "dias")}`;
    return {
      id: "budget-near-limit",
      level: "attention",
      segments: [
        seg(categoryName, true),
        seg(` já usou ${Math.round(usagePercent)}% do orçamento${daysClause}.`),
      ],
      action: { kind: "view-category", label: `Ver ${categoryName} →`, style: "link", categoryName, categoryTagId },
    };
  }

  const diffWhole = pace ? Math.round(pace.diff) : 0; // `periodRhythm` já arredonda; idempotente

  if (pace && diffWhole > 0) {
    return {
      id: "above-forecast",
      level: "attention",
      segments: [
        seg("Você gastou "),
        seg(`${fmt.whole(pace.diff)} a mais`, true),
        seg(" que o previsto até hoje."),
      ],
      action: { kind: "see-where-it-went", label: "Ver para onde foi →", style: "link" },
    };
  }

  // "A conta voltou ao azul": o saldo de hoje é não negativo e, sem a receita de hoje, seria
  // negativo. Só com uma moeda, e a moeda base: a receita do dia vem na base e não dá para
  // abatê-la de um saldo em outra.
  if (
    typeof incomeToday === "number" &&
    incomeToday > 0 &&
    balanceKnown &&
    !negative &&
    balances.length === 1 &&
    baseCurrency != null &&
    balances[0].currency === baseCurrency &&
    balances[0].amount - incomeToday < 0
  ) {
    return {
      id: "income-today",
      level: "good",
      segments: [seg("Entrou "), seg(fmt.money(incomeToday), true), seg(" hoje e a conta voltou ao azul.")],
      action: { kind: "see-income", label: "Ver o que entrou →", style: "link" },
    };
  }

  // Conta negativa nunca é "tranquila", e saldo desconhecido não autoriza uma frase boa.
  if (pace && diffWhole < 0 && balanceKnown && !negative) {
    return {
      id: "calm-month",
      level: "good",
      segments: [
        seg(`${Month} segue tranquilo: você gastou `),
        seg(`${fmt.whole(pace.diff)} a menos`, true),
        seg(" que o previsto até hoje."),
      ],
      action: null,
    };
  }

  return null;
}

/**
 * Veredito único do card: saldo negativo vence tudo (mesmo com o ritmo bom); senão vale o
 * nível da frase escolhida. Sem frase: Bom com totais conhecidos, neutro sem eles — um
 * "Bom" sobre um número que não sabemos seria o falso-verde que o #256 proíbe.
 * @returns {"good" | "attention" | "urgent" | "neutral"}
 */
export function overviewVerdict({ statement, balanceNegative, totalsKnown }) {
  if (balanceNegative) return "urgent";
  if (statement && statement.level !== "good") return statement.level;
  // "Bom" afirma que sabemos: sem totais (ou sem saldo) o veredito é neutro.
  return totalsKnown ? "good" : "neutral";
}

/** Texto da etiqueta de cada veredito (neutro não tem etiqueta). */
export const VERDICT_LABEL = { good: "Bom", attention: "Atenção", urgent: "Urgente" };

/**
 * Tom do saldo: a cor do card principal (degradê e etiqueta). Decisão do Owner (28/11, substitui a
 * anterior): vermelho com Saldo total negativo; âmbar com veredito Atenção OU Urgente e saldo
 * positivo (fatura que vence hoje, por exemplo); verde com Bom; neutro com saldo desconhecido
 * (`balanceKnown: false`, inclusive lista de saldos vazia) ou veredito neutro.
 * @returns {"red" | "amber" | "green" | "neutral"}
 */
export function balanceTone({ balanceNegative, verdict, balanceKnown = true }) {
  if (balanceNegative) return "red";
  if (!balanceKnown || verdict === "neutral") return "neutral";
  if (verdict === "attention" || verdict === "urgent") return "amber";
  return "green";
}
