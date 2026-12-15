/**
 * Copy of "vincular uma transação já lançada a uma dívida" (SPEC-consignado §3.5, K7 bloco 1). Texto final, caractere
 * por caractere: nada aqui é livre. Puro (sem React), para o teste de cópia e para o bloco 4 (detalhe da dívida).
 */
import { errorMessage } from "../debts/model/debtMessages.js";

export const LINK_ACTION_INCOME = "É dinheiro de um empréstimo";
export const LINK_ACTION_EXPENSE = "É pagamento de uma dívida";
export const LINK_CONFIRM = "Vincular";
export const LINK_CANCEL = "Cancelar";

/** O texto da ação: receita → dinheiro do empréstimo; despesa → pagamento de uma dívida. `null` fora dessas duas. */
export const linkActionLabel = (type) => (type === "income" ? LINK_ACTION_INCOME : type === "expense" ? LINK_ACTION_EXPENSE : null);

/** O papel sugerido em palavras simples: “Parcela 3 de 84”, “Pagamento extra”, “Quitação”, “Dinheiro do empréstimo”. */
export function linkRoleLabel(option) {
  switch (option?.suggested_as) {
    case "installment":
      if (option.installment_number == null) return "Parcela";
      // Sem o total conhecido não há “de N”; a SPEC não escreve esse caso (pergunta aberta): só o número.
      return option.installments_total != null ? `Parcela ${option.installment_number} de ${option.installments_total}` : `Parcela ${option.installment_number}`;
    case "prepayment": return "Pagamento extra";
    case "settlement": return "Quitação";
    case "disbursement": return "Dinheiro do empréstimo";
    default: return null;
  }
}

/** Uma linha dizendo o efeito de vincular com este papel. */
export function linkEffectLine(option) {
  switch (option?.suggested_as) {
    case "disbursement": return "Sai da renda e passa a ser o dinheiro do empréstimo. O saldo da conta não muda.";
    case "installment": return `Continua como gasto e passa a contar como a parcela ${option.installment_number} da dívida. O saldo da conta não muda.`;
    case "prepayment": return "Vira pagamento extra da dívida; os juros e custos aparecem separados. O saldo da conta não muda.";
    case "settlement": return "Quita a dívida com este pagamento; os juros e custos aparecem separados. O saldo da conta não muda.";
    default: return null;
  }
}

/** `Vinculado a {dívida}.` */
export const linkedNotice = (debtName) => `Vinculado a ${debtName}.`;

/** `DEBT_LINK_REFUSED{reason}` → o motivo da recusa. */
export const LINK_REFUSAL_REASONS = Object.freeze({
  card_transaction: "transação de cartão não entra em dívida.",
  already_linked: "esta transação já está ligada a uma dívida.",
  currency_mismatch: "a moeda da transação é diferente da dívida.",
  before_debt_start: "a data é anterior ao começo da dívida.",
  debt_not_active: "a dívida está quitada ou arquivada.",
  disbursement_exists: "essa dívida já tem o dinheiro do empréstimo registrado.",
  wrong_transaction_type: "esse tipo de transação não serve para essa ação.",
  transaction_not_paid: "a transação ainda não está paga.",
  transaction_deleted: "a transação foi apagada.",
  transaction_without_account: "a transação não tem conta. Escolha a conta dela em Transações e tente de novo.",
  goal_contribution: "essa transação está guardada numa meta. Desfaça o aporte na meta e tente de novo.",
  transaction_in_use: "essa transação está sendo usada em outro lugar do Fincla.",
});

/**
 * O texto de erro da folha: `Não deu para vincular: {motivo}` para uma recusa conhecida (422 `DEBT_LINK_REFUSED`); qualquer
 * outro código usa a mensagem genérica de erro de dívida que já existe (`errorMessage`).
 */
export function linkErrorText(error) {
  const detail = error?.response?.data?.detail ?? error?.detail ?? null;
  if (detail?.error === "DEBT_LINK_REFUSED") {
    const reason = detail?.params?.reason;
    if (typeof reason === "string" && Object.hasOwn(LINK_REFUSAL_REASONS, reason)) return `Não deu para vincular: ${LINK_REFUSAL_REASONS[reason]}`;
  }
  return errorMessage(error).text;
}
