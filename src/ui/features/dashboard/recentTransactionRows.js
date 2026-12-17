import { categoryLabelPtForTag, resolveCategoryColorForTag } from "../../data/categoryLabels.js";
import { pickCategoryTagFromApiTransaction, pickDisplayAmount, pickTransactionListDateRawForDisplay } from "../../data/transactionsAdapter.js";

/**
 * Linha de "Últimas transações": a transação da API (já normalizada: `value` número, moeda em `value_currency`)
 * escrita como a tela a desenha. Só apresentação: nenhuma escolha de quais transações entram (isso é do servidor).
 */

const SHORT_MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2 nov": dia sem zero e mês abreviado, como na prancha. Data pura (AAAA-MM-DD) não passa por fuso. */
function formatShortDate(value) {
  const ymd = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  if (ymd && value.length === 10) return `${Number(ymd[3])} ${SHORT_MONTHS[Number(ymd[2]) - 1]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
}

/**
 * `transaction.tags` traz VÁRIOS grupos (categoria/detalhe/contexto...), não
 * só o de categoria — pegar o primeiro tag de `Object.values(tags).flat()[0]`
 * cegamente e aplicar o tradutor de CATEGORIA nele traduz o que não é
 * categoria (ex.: primeiro grupo é "detalhe", mostra o slug cru como
 * categoria no dashboard). Mesmo defeito já corrigido em `mapUpcomingDebits`
 * via `firstCategoryTagFromSeries` (achado 4, issue #100) — aqui reaproveita
 * `pickCategoryTagFromApiTransaction`, que já resolve a tag de categoria de
 * verdade (por grupo/`tag_type`, sem fallback pra tag arbitrária de outro
 * grupo — achado 1 da rodada 3 de review), com o mesmo fallback pra
 * `transaction.category` usado em `aggregateExpenseCategoriesFromTransactions`
 * neste arquivo.
 *
 * Repassa `is_default` (achado 2, rodada 3): sem ele, `categoryLabelPtForTag`
 * não distingue uma categoria do USUÁRIO que coincide de texto com um nome
 * canônico (ex. "Health") de uma linha do seed de verdade — sequestraria o
 * nome pela tradução — e a rede de segurança do `icon_key` (categoria sem
 * nome, só ícone, de uma linha do seed legada) nunca dispara. `||` em vez de
 * `??`: string vazia precisa cair no próximo fallback igual a `null`/
 * `undefined`, senão "Sem categoria" vira o nome literal "" e o tradutor
 * devolve o genérico "Categoria" em vez do "Sem categoria" esperado.
 */
export function pickCategoryName(transaction) {
  const tag = pickCategoryTagFromApiTransaction(transaction);
  // A tag com nome decide sozinha: o `label` dela é o nome que a API mostra (fincla-api#534).
  if (tag && (tag.label || tag.name)) return categoryLabelPtForTag(tag);
  if (transaction.category) {
    return categoryLabelPtForTag({ name: transaction.category, is_default: tag?.is_default ?? null });
  }
  // Linha do seed sem nome nenhum: só o ícone ainda a identifica.
  const byIcon = tag ? categoryLabelPtForTag(tag) : null;
  return byIcon && byIcon !== "Categoria" ? byIcon : "Sem categoria";
}


/** Cor da categoria da transação (a mesma da lista de categorias) e a inicial do nome dela. */
function pickTransactionCategoryBadge(transaction, categoryName) {
  const tag = pickCategoryTagFromApiTransaction(transaction);
  const color = resolveCategoryColorForTag(
    tag ? { ...tag, name: tag.name || transaction.category || categoryName } : { name: transaction.category || categoryName },
  );
  const initial = String(categoryName || "").trim().charAt(0).toLocaleUpperCase("pt-BR");
  return { color, initial };
}

export function mapTransaction(transaction) {
  const dateRaw = pickTransactionListDateRawForDisplay(transaction);
  const expenseAmt =
    transaction.type === "expense" ? pickDisplayAmount(transaction) : 0;
  const cat = pickCategoryName(transaction);
  const badge = pickTransactionCategoryBadge(transaction, cat);
  return {
    id: transaction.id,
    desc: transaction.description,
    cat,
    // A moeda DESTA linha (a da conta). A lista não é um total: um gasto de
    // US$ 50 é escrito "US$ 50,00", nunca na moeda base da organização.
    currency: transaction.value_currency ?? null,
    date: formatShortDate(dateRaw),
    val:
      transaction.type === "income"
        ? Number(transaction.value) || 0
        : -expenseAmt,
    catColor: badge.color,
    catInitial: badge.initial,
    rec: transaction.recurring,
    status: transaction.status === "pending" ? "pendente" : "confirmado",
    method: transaction.payment_method,
  };
}

/** Alias do que a Visão Geral nova chama: uma linha de `recent_transactions.items`. */
export const recentRowFromTransaction = mapTransaction;
