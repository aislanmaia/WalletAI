/**
 * Catálogo das abas do relatório do cliente (S3), fiel à referência de design.
 * Ids em inglês (estado/URL futura), labels PT-BR, ícone por aba. `soon: true` =
 * aba ainda não implementada (desabilitada com selo "em breve"). Ativas: "Visão
 * geral" (RF.1b), "Transações" (RF.2), "Cartões" (RF.3) e "Categorias" (RF.4) "Dívidas" (só leitura, espelha a lista do piloto) e "Investimentos" (B13, grava com autoria).
 */
export const CLIENT_REPORT_TABS = [
  { id: "overview", label: "Visão geral", icon: "layout", soon: false },
  { id: "transactions", label: "Transações", icon: "repeat", soon: false },
  { id: "cards", label: "Cartões", icon: "card", soon: false },
  { id: "categories", label: "Categorias", icon: "bar", soon: false },
  { id: "debts", label: "Dívidas", icon: "home", soon: false },
  { id: "investments", label: "Investimentos", icon: "trending", soon: false },
];

/** A aba padrão (primeira ativa). */
export const DEFAULT_CLIENT_REPORT_TAB = "overview";

/** `true` para o id de uma aba ativa (aceita no `?tab=` do endereço do relatório). */
export function isClientReportTab(id) {
  return CLIENT_REPORT_TABS.some((tab) => tab.id === id && !tab.soon);
}

/** A aba que o relatório abre para um cliente: Dívidas quando tem parcela atrasada, senão a padrão. */
export function clientReportTabFor(client) {
  return Number(client?.late_debt_installments) > 0 ? "debts" : undefined;
}
