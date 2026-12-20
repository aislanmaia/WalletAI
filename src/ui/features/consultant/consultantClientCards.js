import { safePctOrFallback } from "../../data/creditCardsAdapter.js";

/**
 * Modelo puro da aba "Cartões" do relatório do cliente (RF.3, S3), fiel à
 * referência (`consultor/cons-relatorio-detail.jsx` → `CartoesTab`). Recebe os
 * cartões já mapeados pelo `creditCardsAdapter` (`listCreditCardsForUi`, o mesmo
 * caminho da página de cartões do cliente — resolve a fatura em aberto pelo ciclo
 * de fechamento e garante números idênticos aos que o cliente vê) e projeta só os
 * campos que o visual precisa: visual do cartão, uso do limite e itens da fatura
 * corrente. Sem React.
 */

/** Rótulo de parcelas " · n/tx" (vazio quando à vista/ausente). */
export function installmentsLabel(parcela) {
  if (!parcela || !parcela.t || parcela.t <= 1) return "";
  return ` · ${parcela.n}/${parcela.t}x`;
}

/**
 * Projeta um cartão do adapter para a view da aba (visual + limite + itens).
 *
 * `currency`: a moeda do cartão (`moeda`, a da conta que liquida a fatura) — é nela
 * que limite, fatura e itens se escrevem. Sem ela, `fallbackCurrency` (a base do
 * cliente); sem nenhuma, `null` e a tela escreve "—" (#314).
 */
export function toCardView(card, fallbackCurrency = null) {
  // Limite não informado: `null` (a tela escreve "Limite não informado"), nunca 0 nem 0% usado.
  const limit = Number(card.limite) > 0 ? Number(card.limite) : null;
  const available = limit != null && Number.isFinite(Number(card.disponivel)) ? Number(card.disponivel) : null;
  const used = limit != null && available != null ? Math.max(0, limit - available) : null;
  const invoice = card?.analytics?.currentInvoice || null;
  return {
    id: String(card.id),
    name: card.nome,
    last4: card.dig,
    brand: card.bandeira,
    dueDay: card.vencimento,
    closingDay: card.fechamento,
    gradient: [card.cor1, card.cor2],
    currency: card.moeda ?? fallbackCurrency ?? null,
    invoiceTotal: Number(invoice?.total_amount) || 0,
    usagePct: limit != null && used != null ? safePctOrFallback(used, limit) : null,
    available,
    limit,
    items: (card.itens || []).map((it) => ({
      id: it.id,
      desc: it.desc,
      dateLabel: it.data,
      installments: installmentsLabel(it.parcela),
      icon: it.icon,
      color: it.catColor,
      value: Number(it.val) || 0,
      isRefund: !!it.isRefund,
    })),
  };
}

/** Mapeia a lista de cartões do adapter para as views da aba. */
export function selectClientCards(cards, fallbackCurrency = null) {
  return (Array.isArray(cards) ? cards : []).map((card) => toCardView(card, fallbackCurrency));
}
