/**
 * Linhas da tabela R11 (`clientAccountStrip.writeSurfaces.rtl.test.jsx`) da área "Dívidas e empréstimos".
 *
 * Toda janela de ação de dívida é um `ActionShell`, que monta o `ActionDialogShell` (a casca dos cartões): a faixa aparece no
 * computador e a folha do celular a recebe por `writes="change"`. Ids: `debt-action-desktop` e `debt-action-mobile`.
 * Os fluxos de cadastro (`CreateShell`) são janela no computador (`debt-create-desktop`); no celular são página sob a faixa
 * superior do cliente, sem janela onde pôr a faixa.
 */
const ACTION = { strip: ["debt-action-desktop", "debt-action-mobile"] };
const CREATE = { strip: ["debt-create-desktop"] };

export const WRITERS = {
  "features/debts/actions/DebtActionsHost.jsx": ACTION,
  "features/debts/actions/MarkPaidDialog.jsx": ACTION,
  "features/debts/actions/OverdraftPaymentDialog.jsx": ACTION,
  "features/debts/actions/PrepaymentDialog.jsx": ACTION,
  "features/debts/actions/SettleDialog.jsx": ACTION,
  "features/debts/actions/SimpleDialogs.jsx": ACTION,
  "features/debts/detail/DebtDisbursementAction.jsx": ACTION,
  "features/transactions/DebtLinkAction.jsx": ACTION,
  "features/debts/create/CompleteFlow.jsx": CREATE,
  "features/debts/create/QuickCreateFlow.jsx": CREATE,
  // Abre o `AccountFormModal` por cima do passo (a faixa vem do `ModalShell`).
  "features/debts/create/useNewAccountModal.jsx": { strip: ["account-form"] },
  // Só a prévia do excesso (leitura por POST de simulação): não grava nada.
  "features/debts/actions/ExcessPrepaymentChoice.jsx": { readonly: "only previews the excess (simulation), saves nothing" },
  "features/debts/detail/DebtSimulateTab.jsx": { readonly: "simulator: posts a what-if calculation, saves nothing" },
  // "Reabrir" um arquivado: um clique com aviso e Desfazer, sem janela (como as ações de um clique do R11).
  "features/debts/list/DebtsListPage.jsx": { exempt: "one click (unarchive) with an undo notice, covered by the top band" },
};
