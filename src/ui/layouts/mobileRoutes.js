// O que o topo do celular mostra em cada rota (final-topo-celular):
// - `main`: tela principal. Título grande na própria tela; ao rolar, a barra compacta de 44 px.
// - `inner`: tela de dentro. Barra compacta desde o início, com "‹ <tela de cima>" e o título no centro.

import { cardHomeTarget } from "../routing/cardNav.js";

const MAIN_TITLES = {
  dashboard: "Início",
  transactions: "Transações",
  planning: "Planejar",
  recurring: "Recorrências",
  rhythm: "Ritmo de gastos",
  accounts: "Minhas Contas",
  cards: "Cartões",
  debts: "Dívidas",
  investments: "Meus Investimentos",
  reports: "Relatórios",
  profile: "Meu Perfil",
};

export function mobileTopConfig(pathname) {
  const parts = String(pathname ?? "").split("/").filter(Boolean);
  const [seg, id, third, year, month] = parts;
  if (seg === "cards" && id) {
    const back = { label: "Cartões", ...cardHomeTarget(id) };
    if (third === "invoices" && year && month) {
      return { kind: "inner", title: "Fatura", back };
    }
    if (third === "reconcile") return { kind: "inner", title: parts[4] === "undo" ? "Desfazer importação" : "Conciliar fatura", back };
    if (third === "commitments") return { kind: "inner", title: "Compromissos", back };
    return { kind: "inner", title: "Lançamentos do cartão", back };
  }
  if (seg === "investments" && id) {
    // Carteira (SPEC-telas A7): lote e cadastro são telas de dentro com "‹" sem rótulo e "Cancelar" à direita (CF-M1, CR-M1);
    // o detalhe do investimento tem o nome como título grande que sobe para a barra (DI-M1). A tela troca o rótulo do
    // voltar pela instituição quando souber (`useMobileTop`).
    const home = "/investments";
    // O roteador não diferencia maiúsculas nos caminhos fixos (como `investmentRouteParams`).
    const key = id.toLowerCase();
    if (key === "check") return { kind: "inner", title: "Conferir valores", back: { label: "", to: home }, action: { label: "Cancelar", to: home } };
    if (key === "new" || key === "idle") return { kind: "inner", title: "", back: { label: "", to: home }, action: { label: "Cancelar", to: home } };
    return { kind: "inner", title: "", back: { label: "Investimentos", to: home }, largeTitle: true };
  }
  // Detalhe da conta (DC-M1): uma rota só para a conta corrente e a instituição; a tela diz de onde veio (`useMobileTop`).
  if (seg === "accounts" && id && !third) {
    return { kind: "inner", title: "", back: { label: "Minhas Contas", to: "/accounts" }, largeTitle: true };
  }
  if (seg === "accounts" && id) {
    return { kind: "inner", title: third === "reconcile" && parts[4] === "undo" ? "Desfazer importação" : "Conciliar extrato", back: { label: "Minhas Contas", to: "/accounts" } };
  }
  if (seg === "debts" && id) {
    const back = { label: "Dívidas", to: "/debts" };
    // Cadastro (B4/B5 celular): "‹" sem rótulo (no passo 1 fecha) e "Cancelar" à direita; o passo a passo vem da página.
    if (id === "new") return { kind: "inner", title: "", back: { label: "", to: "/debts" }, action: { label: "Cancelar", to: "/debts" } };
    // D-M1: o nome da dívida é o título grande da página; ao rolar ele sobe para a barra.
    return { kind: "inner", title: "", back, largeTitle: true };
  }
  const key = seg ?? "dashboard";
  return { kind: "main", title: MAIN_TITLES[key] ?? "Início" };
}

/**
 * Quanto o shell reserva no topo do conteúdo. Tela principal: só a área segura, porque o título grande é o da
 * própria tela e a barra compacta só aparece depois que o rolador anda. Tela de dentro: a barra compacta está
 * sempre ali, então o conteúdo começa abaixo dela.
 */
export function mobileTopMode(config) {
  return config.kind === "inner" ? "compact" : "large";
}
