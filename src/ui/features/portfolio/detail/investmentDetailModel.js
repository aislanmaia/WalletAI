/**
 * Regras do detalhe do investimento (B6 §3: R-DI1…R-DI10), em funções puras. NENHUMA conta de dinheiro aqui (Q-C18):
 * o rendimento desde a aplicação e o do mês chegam prontos do servidor (E3 `since_applied`, `last_month`, `valuations[]`),
 * e esta camada só escolhe o texto e formata. Ausência nunca vira zero (R-G1): sem `gain` é “sem dados para calcular”.
 * “Hoje” é o `today` da resposta (dia da organização), nunca o relógio do aparelho (R-G12).
 */
import { fmtDate, fmtMoney, fmtPercent, fmtSignedMoney, gainTone, monthName, signOf, amountOf } from "../model/portfolioFormat.js";
import { reasonText } from "../shared/GainText.jsx";
import { CLASS_LABEL } from "../shared/ClassBar.jsx";

const PRODUCT_TYPE_LABEL = Object.freeze({
  cdb: "CDB", lci: "LCI", lca: "LCA", treasury: "Tesouro Direto", debenture: "Debênture", other_fixed_income: "Outro de renda fixa",
  stock: "Ações", reit: "Fundo imobiliário (FII)", etf: "ETF", fund: "Fundo de investimento", pension_fund: "Previdência (PGBL/VGBL)",
  crypto: "Cripto", other: "Outro",
});

/** A4: rótulo do tipo do produto; sem tipo, `null` (a linha “Tipo” some). */
export const productTypeLabel = (type) => PRODUCT_TYPE_LABEL[type] ?? null;

/** Ação, cota ou cripto: o investimento tem quantidade e o “valor de hoje” é preço × quantidade (R-C8). */
export const isMarketPosition = (position) => position?.conditions?.quantity != null;

const PLAIN_NUMBER = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 8, useGrouping: false });
const decimalText = (value) => {
  const text = amountOf(value);
  return text == null ? null : PLAIN_NUMBER.format(Number(text));
};

/** DI15 “{quantidade} {ações/cotas/unidade}”: ação “ações”, FII e ETF “cotas”, cripto o código da moeda. */
export function quantityText(position) {
  const quantity = decimalText(position?.conditions?.quantity);
  if (quantity == null) return null;
  const type = position.conditions.product_type ?? position.product_type;
  if (type === "stock") return `${quantity} ações`;
  if (type === "reit" || type === "etf" || type === "fund") return `${quantity} cotas`;
  const ticker = position.conditions.ticker;
  return ticker ? `${quantity} ${ticker}` : `${quantity} ${Number(quantity) === 1 ? "unidade" : "unidades"}`;
}

/** DI11 “Quanto rende”: o texto é do FE (B6 §4). Sem tipo ou sem número, `null`. */
export function yieldText(kind, value) {
  const number = decimalText(value);
  if (!kind || number == null) return null;
  if (kind === "cdi_percent") return `${number}% do CDI`;
  if (kind === "ipca_plus") return `IPCA + ${number}% ao ano`;
  if (kind === "selic_plus") return `Selic + ${number}% ao ano`;
  if (kind === "prefixed_annual") return `${number}% ao ano`;
  return null;
}

/** DI1/DI-M1 e B6 §4: volta para a instituição pelo nome inteiro; sem instituição, para Meus Investimentos. */
export function backTarget(position) {
  if (position?.account_id && position?.institution_name) return { label: position.institution_name, to: `/accounts/${encodeURIComponent(position.account_id)}` };
  return { label: "Meus Investimentos", to: "/investments" };
}

/**
 * R-DI4: o selo de vencimento. Só renda fixa com vencimento, de 0 a 30 dias; N é o `days_left` do servidor (dia da
 * organização). Vencido vale até a próxima conferência: conferido depois do vencimento, o selo sai (S15).
 */
export function maturityBadge(position, today) {
  const maturity = position?.maturity;
  if (!maturity || maturity.days_left == null) return null;
  const n = maturity.days_left;
  if (n < 0) return position.valued_on && position.valued_on > maturity.on ? null : `venceu em ${fmtDate(maturity.on, today)} · confira o valor`;
  if (n === 0) return "vence hoje";
  if (n === 1) return "vence amanhã";
  return n <= 30 ? `vence em ${n} dias` : null;
}

/** R-DI2 / Q-B6-5: o texto da origem do valor; estimado troca o texto pelo selo “estimado”. */
export function originView(position, today) {
  if (position?.value_status === "estimated") return { estimated: true, text: null };
  const verb = position?.value_source === "bucket_move" ? "informado" : "conferido";
  return { estimated: false, text: `${verb} em ${fmtDate(position?.valued_on, today)}` };
}

const earliestValuationDate = (position) => (position?.valuations ?? []).map((v) => v.as_of).filter(Boolean).sort()[0] ?? null;

/** R-DI1/R-DI1b/R-G7: o que o servidor entregou em `since_applied`, formatado. */
export function sinceAppliedView(position, today) {
  const since = position?.since_applied ?? {};
  const conditions = position?.conditions ?? {};
  const purchase = since.method === "cost_basis_return";
  const date = conditions.applied_on ? ` (${fmtDate(conditions.applied_on, today)})` : "";
  const label = purchase ? "DESDE A COMPRA" : `DESDE QUE VOCÊ APLICOU${date}`;
  const known = signOf(since.gain) != null;
  const tone = gainTone(since.gain, since.percent);
  const dividends = signOf(since.includes_dividends) != null ? `com ${fmtMoney(since.includes_dividends)} de dividendos` : null;
  const earliest = earliestValuationDate(position);
  const firstName = position?.institution_short_name;
  const tip = !purchase && firstName && earliest && conditions.applied_on && earliest > conditions.applied_on
    ? `Conta o tempo todo desde a aplicação, por isso é maior que o rendimento de ${firstName} desde ${fmtDate(earliest, today)}.`
    : null;
  return {
    known,
    label: `RENDEU ${label}`,
    labelMobile: label,
    percentText: known ? (signOf(since.percent) != null ? fmtPercent(since.percent, { signed: true }) : "—") : null,
    gainText: known ? fmtMoney(since.gain) : null,
    appliedText: !purchase && signOf(conditions.applied_amount) != null ? fmtMoney(conditions.applied_amount) : null,
    dividendsText: dividends,
    tone: tone.tone,
    reasonCode: known ? null : since.reason?.code ?? null,
    reason: known ? null : since.reason ?? null,
    tip,
  };
}

const isMonthEnd = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return true;
  return Number(m[3]) === new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
};

/** R-DI3, R-DI5: o último mês conferido. Sem `last_month` (1 só conferência) o rótulo é “POR MÊS” e o motivo, a 1ª avaliação. */
export function lastMonthView(position, today) {
  const month = position?.last_month ?? null;
  const known = signOf(month?.gain) != null;
  const name = monthName(month?.month ?? month?.period_end);
  const until = month && !isMonthEnd(month.period_end) ? ` · ATÉ ${fmtDate(month.period_end, today)}` : "";
  const tone = gainTone(month?.gain, month?.percent);
  const single = (position?.valuations ?? []).length <= 1;
  const reason = known ? null : month?.reason ?? (month == null && single ? { code: "FIRST_VALUATION", params: {} } : null);
  return {
    known,
    label: name ? `RENDEU EM ${name.toUpperCase()}${until}` : "POR MÊS",
    labelMobile: name ? `EM ${name.toUpperCase()}${until}` : "POR MÊS",
    percentText: known ? (signOf(month.percent) != null ? fmtPercent(month.percent, { signed: true }) : "—") : null,
    gainText: known ? fmtSignedMoney(month.gain) : null,
    note: known && (month.assumptions ?? []).includes("NO_NEW_MONEY_DECLARED") ? "sem dinheiro colocado ou tirado (aplicação única)" : null,
    tone: tone.tone,
    reasonCode: reason?.code ?? null,
    reason,
  };
}

const daysPhrase = (n, today, on) => {
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n < 0) return `há ${-n} ${-n === 1 ? "dia" : "dias"}`;
  void today; void on;
  return `em ${n} dias`;
};

/** DI8, R-DI6: o cartão de vencimento; só com `maturity`. O aviso “já saiu” quando a data dele é de hoje para trás. */
export function maturityCardView(position, today) {
  const maturity = position?.maturity;
  if (!maturity || maturity.days_left == null) return null;
  const overdue = maturity.days_left < 0;
  // “Enviado” só com a data real de envio. `alert_on` é a data PREVISTA: passada e sem envio, o cartão não diz nada do aviso.
  const sentOn = maturity.alert_sent_on ?? null;
  const upcoming = !sentOn && maturity.alert_on && maturity.alert_on > today ? maturity.alert_on : null;
  return {
    label: `${overdue ? "VENCEU" : "VENCE"} EM ${fmtDate(maturity.on, today)}`,
    number: daysPhrase(maturity.days_left, today, maturity.on),
    support: sentOn ? `aviso enviado em ${fmtDate(sentOn, today)}` : upcoming ? `você recebe o aviso em ${fmtDate(upcoming, today)}` : null,
  };
}

/** O mês depois da conferência, mas nunca um mês que já passou: conferência velha cai no mês de `today` (a próxima ainda pode vir nele). */
const nextMonthName = (iso, today) => {
  const m = /^(\d{4})-(\d{2})/.exec(iso ?? "");
  if (!m) return null;
  const next = `${Number(m[2]) === 12 ? Number(m[1]) + 1 : m[1]}-${String(Number(m[2]) === 12 ? 1 : Number(m[2]) + 1).padStart(2, "0")}`;
  const current = /^(\d{4}-\d{2})/.exec(today ?? "")?.[1] ?? next;
  return monthName(`${next < current ? current : next}-01`);
};

/**
 * DI13 / DI-M12: a explicação do “sem dados para calcular”. Computador: dica curta (`tip`); celular: quadro com título e corpo.
 * A 1ª avaliação tem o texto da SPEC (com nome, data e o mês da próxima); os outros códigos leem o mapa único da F30.
 */
export function reasonExplain(position, reason, today) {
  const boxTitle = "Por que “sem dados”?";
  const first = reason?.code === "FIRST_VALUATION" || reason?.code === "FIRST_CHECK";
  if (first) {
    const as_of = earliestValuationDate(position) ?? position?.valued_on;
    const who = position?.conditions?.ticker ?? position?.name;
    const next = nextMonthName(as_of, today);
    return {
      tip: "Primeira conferência: não há mês anterior para comparar",
      boxTitle,
      boxBody: `Você informou o valor${who ? ` de ${who}` : ""} em ${fmtDate(as_of, today)}. O quanto rendeu no mês precisa de duas conferências: aparece depois da próxima${next ? `, em ${next}` : ""}.`,
    };
  }
  const text = reasonText(reason);
  return { tip: text, boxTitle, boxBody: text };
}

const LIQUIDITY_TEXT = Object.freeze({ at_maturity: "só no vencimento", daily: "a qualquer momento" });

/** DI11 / DI-M13: as linhas de “Condições”. Renda fixa: campo ausente some a linha; ação: ausente é “—” (B6 §4). */
export function conditionRows(position, today) {
  const c = position?.conditions ?? {};
  const rows = [];
  const type = productTypeLabel(c.product_type ?? position?.product_type);
  if (type) rows.push({ key: "type", label: "Tipo", value: type });
  const classText = CLASS_LABEL[position?.asset_class];
  if (classText) rows.push({ key: "class", label: "Classe", value: classText });
  if (isMarketPosition(position)) {
    rows.push({ key: "quantity", label: "Quantidade", value: quantityText(position) });
    rows.push({ key: "average_price", label: "Preço médio", value: fmtMoney(c.average_price) });
    rows.push({ key: "cost", label: "Custo", value: fmtMoney(c.cost) });
    rows.push({ key: "unit_price", label: "Preço de hoje", value: fmtMoney(c.unit_price) });
    rows.push({ key: "dividends", label: "Dividendos recebidos", value: fmtMoney(c.dividends_received) });
  } else {
    const yieldLine = yieldText(c.yield_kind, c.yield_value);
    if (yieldLine) rows.push({ key: "yield", label: "Quanto rende", value: yieldLine });
    if (signOf(c.applied_amount) != null) rows.push({ key: "applied", label: "Aplicado", value: `${fmtMoney(c.applied_amount)}${c.applied_on ? ` em ${fmtDate(c.applied_on, today)}` : ""}` });
    if (c.maturity_on) rows.push({ key: "maturity", label: "Vence em", value: fmtDate(c.maturity_on, today) });
    if (LIQUIDITY_TEXT[c.liquidity]) rows.push({ key: "liquidity", label: "Tirar o dinheiro", value: LIQUIDITY_TEXT[c.liquidity] });
  }
  const back = backTarget(position);
  rows.push(position?.account_id ? { key: "institution", label: "Instituição", value: back.label, link: back.to } : { key: "institution", label: "Instituição", value: "sem instituição", link: null });
  return rows;
}

const subtractMonths = (iso, months) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 - months, 1));
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(Number(m[3]), last));
  return date.toISOString().slice(0, 10);
};

/**
 * R-DI7, Q-B6-3: os pontos do gráfico do investimento. Só conferências com valor (ausência não é zero) e nunca ponto
 * estimado. Menos de 2 no total: sem gráfico; menos de 2 no período: “Poucas conferências neste período.”.
 */
export function chartWindow(position, range, today) {
  const all = (position?.chart ?? []).filter((p) => !p.estimated && amountOf(p.value) != null).map((p) => ({ date: p.on, value: p.value }));
  if (all.length < 2) return { status: "hidden", points: [], text: null };
  const months = range === "12m" ? 12 : range === "6m" ? 6 : null;
  const start = months ? subtractMonths(today, months) : null;
  const points = start ? all.filter((p) => p.date >= start) : all;
  if (points.length < 2) return { status: "short", points, text: "Poucas conferências neste período." };
  return { status: "ok", points, text: null };
}

/** R-DI9: uma linha por conferência, a mais recente primeiro, cada uma com o ganho do mês dela. */
export function checkRows(position, today) {
  return [...(position?.valuations ?? [])]
    .sort((a, b) => (a.as_of < b.as_of ? 1 : a.as_of > b.as_of ? -1 : 0))
    .map((v) => ({
      id: v.valuation_id,
      asOf: v.as_of,
      dateText: fmtDate(v.as_of, today),
      valueText: fmtMoney(v.value),
      known: signOf(v.gain) != null,
      gain: v.gain ?? null,
      percent: v.percent ?? null,
      reason: v.reason ?? null,
      authorLabel: v.author_label ?? null,
    }));
}

/** DI15: os textos da folha “Valor de hoje deste investimento” (ação/cripto: “Preço de hoje”). */
export function sheetCopy(position) {
  const market = isMarketPosition(position);
  const short = position?.institution_short_name;
  const label = market ? "Preço de hoje" : "Valor de hoje";
  return {
    market,
    title: market ? "Preço de hoje" : "Valor de hoje deste investimento",
    subtitle: short ? `${position.name} · ${short}` : position?.name ?? null,
    fieldLabel: label,
    help: market ? null : "O valor total que o app mostra, antes do imposto (às vezes aparece como “valor bruto”).",
    quantity: market ? quantityText(position) : null,
    note: short && position?.account_id ? `O total de ${short} continua vindo da conferência do mês.` : null,
  };
}

/**
 * Preço unitário de ação/cripto (DI15): preço pequeno não pode ser arredondado em 2 casas (“0,000123” vai como “0.000123”).
 * Mesmas regras do `readNumber` do cadastro (T3, `create/createModel.js`), COPIADAS aqui porque está fora da parede do T4:
 * com vírgula e ponto vale o último como decimal; só vírgula = decimal; um ponto só = decimal (“0.005” nunca vira 5); vários pontos = milhar.
 * Vazio `empty`; ilegível ou ≤ 0 `invalid`.
 */
export function readUnitPrice(text) {
  const raw = String(text ?? "").trim().replace(/\s/g, "");
  if (raw === "") return { status: "empty", decimal: null };
  const lastComma = raw.lastIndexOf(",");
  const lastDot = raw.lastIndexOf(".");
  let normalized;
  if (lastComma >= 0 && lastDot >= 0) {
    const decimalMark = lastComma > lastDot ? "," : ".";
    const thousandsMark = decimalMark === "," ? "." : ",";
    normalized = raw.split(thousandsMark).join("").replace(decimalMark, ".");
  } else if (lastComma >= 0) {
    normalized = (raw.match(/,/g) ?? []).length > 1 ? raw.split(",").join("") : raw.replace(",", ".");
  } else {
    normalized = (raw.match(/\./g) ?? []).length > 1 ? raw.split(".").join("") : raw;
  }
  if (!/^\d+(\.\d+)?$/.test(normalized) || Number(normalized) <= 0) return { status: "invalid", decimal: null };
  return { status: "ok", decimal: normalized };
}
