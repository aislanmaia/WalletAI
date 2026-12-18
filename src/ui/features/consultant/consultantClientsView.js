import { sumByCurrency } from "./consultantCurrency.js";

/**
 * Modelo puro da carteira de clientes do consultor (A2.2): busca + filtro por
 * faixa de risco + ordenação. Sem React — a `ConsultantClientsPage` liga o hook
 * `useConsultantClients` a esta seleção client-side e às visões card/tabela.
 *
 * Ids em inglês (estado/URL futura), labels PT-BR na UI.
 */

/**
 * Faixa de saúde 0–100 (maior = melhor): em dia ≥70 · atenção 40–69 · em risco <40.
 * `health` (índice de saúde) e o `risk_score` de `ConsultantAttentionList` são
 * campos calculados de forma independente no backend — não são complementares.
 *
 * `health == null` = **ainda não calculado**, e não zero. O backend só tem score
 * depois que o snapshot canônico (`financial_health_scores`) existe. Um cliente
 * não avaliado não pode ser pintado de vermelho: ele recebe a faixa neutra
 * `"none"`, que não aparece em nenhum filtro de risco.
 */
export const HEALTH_BAND_NONE = "none";

export function clientHealthBand(health) {
  if (health == null || Number.isNaN(Number(health))) return HEALTH_BAND_NONE;
  if (health >= 70) return "healthy";
  if (health >= 40) return "attention";
  return "risk";
}

/**
 * Filtros por faixa de SAÚDE — 'all' primeiro; os demais casam com `clientHealthBand`.
 *
 * Os rótulos descrevem o **nível** de saúde, não risco. "Em risco" ficou reservado
 * para a lista do Painel (`clients-at-risk`), que é outra coisa: um **gatilho** por
 * regras ("gasto > renda em 4 meses"), com motivo textual e limiares configuráveis.
 *
 * Os dois são ortogonais. Cliente sem transação nenhuma tem saúde baixa e risco
 * ZERO; cliente com patrimônio alto pode estar gastando mais do que ganha há 4
 * meses — saúde boa, risco real. Chamar a faixa `<40` de "Em risco" fazia parecer
 * que um substituía o outro.
 */
export const RISK_FILTERS = [
  { id: "all", label: "Todos" },
  { id: "risk", label: "Frágil" },
  { id: "attention", label: "Atenção" },
  { id: "healthy", label: "Saudável" },
  { id: HEALTH_BAND_NONE, label: "Sem score" },
];

/** Chaves de ordenação (saúde/patrimônio/nome). */
export const SORT_OPTIONS = [
  { id: "health", label: "Saúde" },
  { id: "patrimonio", label: "Patrimônio" },
  { id: "name", label: "Nome" },
  // R-PC11: pelo investido consolidado na moeda base do consultor (`investments_total`, ver
  // `withInvestmentTotals`); sem investimento ou sem cotação vai para o fim, nunca como o menor.
  { id: "investments", label: "Investimentos" },
];

/** Direção inicial de cada chave: investimentos do maior para o menor; as demais crescente ("piores primeiro" em saúde). */
export function defaultSortDir(sortKey) {
  return sortKey === "investments" ? "desc" : "asc";
}

/**
 * `?sort=` de `/consultant/clients`: só um id conhecido sobrevive. É texto não numérico de propósito
 * (o TanStack põe aspas em string que parece número). Usado no `validateSearch` da rota.
 */
export function clientsSortFromSearch(search) {
  const sort = search?.sort;
  // `sort: undefined` (e não `{}`): a raiz deixa passar chaves desconhecidas e o merge do TanStack só a derruba assim.
  return { sort: typeof sort === "string" && SORT_OPTIONS.some((o) => o.id === sort) ? sort : undefined };
}

/**
 * Contagem de clientes por faixa (para os contadores dos filtros da carteira,
 * fiel à referência): `all` + `healthy`/`attention`/`risk`. Pura.
 */
export function countClientsByBand(clients) {
  const list = Array.isArray(clients) ? clients : [];
  // `none` conta separado: cliente sem score não é "em risco". `Number(x) || 0`
  // transformaria `null` em 0 e o jogaria na pior faixa.
  const counts = { all: list.length, healthy: 0, attention: 0, risk: 0, none: 0 };
  for (const c of list) counts[clientHealthBand(c?.health)] += 1;
  return counts;
}

/** Soma o patrimônio de todos os clientes, POR MOEDA (kicker "… sob acompanhamento").
 *
 * Devolve `[{ currency, amount }]` — uma entrada por moeda base de cliente. Somar
 * um patrimônio em dólar com outro em real sob o mesmo símbolo era o defeito da
 * #314; aqui não há cotação para converter, então a carteira mista sai como a
 * quebra por moeda (`fmtTotals`), e a de moeda única como um valor só.
 *
 * `null` quando QUALQUER cliente não consolidou: um total parcial é pior que
 * ausência, porque o consultor decide sobre ele sem saber que falta gente dentro.
 * É a mesma regra que o backend aplica em `consolidate_portfolio`, e mantê-la aqui
 * é o que impede a tela de reconstruir o número que o servidor se recusou a dar.
 * Um cliente sem moeda conhecida entra na mesma regra: não há pilha onde pô-lo.
 */
export function totalPatrimonio(clients) {
  return sumByCurrency(clients, (c) => c?.patrimonio, (c) => c?.currency);
}

/** Normaliza para busca: minúsculas e sem acentos. */
function normalize(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** Valor comparável de uma chave de ordenação. `null` em `health` vira `null`, não 0. */
function sortValue(clientItem, sortKey) {
  // `null` em `patrimonio` vira `null` (ordenado por último), não 0 — senão o
  // cliente que não consolidou aparece como o mais pobre da carteira.
  //
  // Ordena pelo patrimônio CONVERTIDO para a moeda de leitura do consultor
  // (fincla-api#537): o número cru de cada cliente está na moeda dele, e US$ 10 mil
  // ficava "abaixo" de R$ 20 mil. Sem cotação o convertido vem `null` e o cliente
  // vai para o fim. Resposta antiga, sem o campo: o cru, como antes.
  if (sortKey === "patrimonio") {
    const bruto = "patrimonio_converted" in clientItem ? clientItem.patrimonio_converted : clientItem.patrimonio;
    const valor = Number.parseFloat(bruto);
    return Number.isFinite(valor) ? valor : null;
  }
  if (sortKey === "investments") {
    // `null`/ausente = "não sabemos" (sem investimento, sem cotação, fora do E23): ordena por último, não como 0.
    const raw = clientItem.investments_total;
    if (raw === null || raw === undefined || raw === "") return null;
    const valor = Number.parseFloat(raw);
    return Number.isFinite(valor) ? valor : null;
  }
  if (sortKey === "name") return normalize(clientItem.client_name || clientItem.organization_name);
  return clientItem.health == null ? null : Number(clientItem.health);
}

/**
 * Aplica busca (nome do cliente ou da org), filtro de risco e ordenação a uma
 * lista de `ConsultantClient`. Não muta a entrada. `sortKey` default = "health"
 * e `sortDir` default = "asc" (piores primeiro — a leitura que o consultor quer).
 */
export function selectConsultantClients(clients, { query = "", riskFilter = "all", sortKey = "health", sortDir = "asc" } = {}) {
  if (!Array.isArray(clients)) return [];

  const q = normalize(query).trim();
  const filtered = clients.filter((c) => {
    if (riskFilter !== "all" && clientHealthBand(c.health) !== riskFilter) return false;
    if (q && !normalize(c.client_name).includes(q) && !normalize(c.organization_name).includes(q)) return false;
    return true;
  });

  const dir = sortDir === "desc" ? -1 : 1;
  // `filtered` já é um array novo (de `.filter`), então `.sort` aqui não muta a entrada.
  return filtered.sort((a, b) => {
    const va = sortValue(a, sortKey);
    const vb = sortValue(b, sortKey);
    if (typeof va === "string") return va.localeCompare(vb, "pt-BR") * dir;
    // Sem score vai SEMPRE para o fim, independente da direção: ele não é "pior"
    // nem "melhor" que ninguém — não há diagnóstico para ordenar.
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va - vb) * dir;
  });
}

/**
 * CSV (pt-BR, separador ";") da carteira de clientes para o botão "Exportar" —
 * uma linha por cliente com os campos já carregados por `/consultant/clients`.
 * Sanitiza `;`/quebras de linha nos textos para não quebrar as colunas.
 */
function csvCell(value) {
  return String(value ?? "").replace(/[;\r\n]+/g, " ").trim();
}

/** Número finito, ou célula vazia — nunca `0` para o que não sabemos ler. */
function numeroOuVazio(value) {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : "";
}

export function buildClientsCsv(clients) {
  const list = Array.isArray(clients) ? clients : [];
  const header = ["Cliente", "Organização", "Saúde", "Patrimônio", "Saldo", "Poupança %", "Dívida %", "Comprometimento completo", "Última atividade"];
  const rows = list.map((c) => [
    csvCell(c?.client_name),
    csvCell(c?.organization_name),
    // Sem score exporta vazio, não `0`: uma planilha com 0 vira um diagnóstico falso.
    c?.health == null ? "" : Math.round(Number(c.health)),
    // A MESMA regra vale para o patrimônio, e não valia: `null` significa "o cliente
    // tem conta em mais de uma moeda e faltou cotação", não "não tem patrimônio".
    // A planilha sai da tela e vira decisão sem ninguém para conferir o "—".
    numeroOuVazio(c?.patrimonio),
    numeroOuVazio(c?.balance),
    Number(c?.savings_pct) || 0,
    Number(c?.debt_pct) || 0,
    // A coluna acima é só o número; esta diz se ele é completo (`false` = alguma dívida ficou fora da conta). Ausente = célula vazia.
    c?.debt_pct_complete === true ? "sim" : c?.debt_pct_complete === false ? "não" : "",
    csvCell(c?.last_active),
  ]);
  return [header, ...rows].map((r) => r.join(";")).join("\n");
}

// ── Parcela de dívida atrasada na lista de atenção ──────────────────────────

/** Prefixo técnico do `main_situation` de quem só está na lista por parcela atrasada (nunca vai para a tela). */
export const DEBT_LATE_PREFIX = "debt_late:";
const DEBT_INCOMPLETE_PREFIX = "debt_incomplete:";
// Sufixo que o backend acrescenta ao `main_situation` de quem já está em risco; a frase da parcela o substitui.
const LATE_SUFFIX = /;\s*parcela atrasada:.*$/;

/** `true` quando o cliente tem ao menos uma parcela de dívida atrasada (definição da tela Dívidas). */
export const hasLateDebt = (client) => Number(client?.late_debt_installments) > 0;

const ddmm = (iso) => {
  const [, m, d] = String(iso ?? "").slice(0, 10).split("-");
  return m && d ? `${d}/${m}` : null;
};

/** "Parcela de Carro venceu em 05/11 e mais 1" — a frase da parcela atrasada mais antiga (ou `null`). */
export function lateDebtSentence(client) {
  if (!hasLateDebt(client)) return null;
  const count = Number(client.late_debt_installments);
  const first = client.first_late_debt;
  const date = ddmm(first?.due_date);
  const more = count > 1 ? ` e mais ${count - 1}` : "";
  if (!first?.debt_name || !date) return `${count} ${count === 1 ? "parcela de dívida atrasada" : "parcelas de dívida atrasadas"}`;
  return `Parcela de ${first.debt_name} venceu em ${date}${more}`;
}

/**
 * O texto de risco que pode ir para a tela: o `main_situation` sem o código técnico
 * (`debt_late:` / `debt_incomplete:` viram `null`: têm selo próprio) e sem o sufixo da parcela atrasada
 * (a frase de `lateDebtSentence` o substitui).
 */
export function riskSituationText(client) {
  const text = client?.main_situation;
  if (!text || text.startsWith(DEBT_LATE_PREFIX) || text.startsWith(DEBT_INCOMPLETE_PREFIX)) return null;
  return text.replace(LATE_SUFFIX, "");
}
