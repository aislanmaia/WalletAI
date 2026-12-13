// Exceções PENDENTES da trava F-H5 (dono que esvazia: Aviso no lançamento, T-4): `NovaTransacaoModal.jsx` e o impacto no saldo.
// A lista só encolhe. Formato: `{ "caminho": { "padrão": quantidade } }`.
export const PENDING_NEW_TRANSACTION = Object.freeze({
  "src/ui/features/novaTransacao/NovaTransacaoModal.jsx": { "paid_at / paidAt": 8, "todayLocalYmd(": 2 },
  "src/ui/features/novaTransacao/useNovaTransacaoFinancialImpact.js": { "todayLocalYmd(": 2 },
});
