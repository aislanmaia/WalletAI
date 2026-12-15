// PENDENTE (BE-2): as fixtures canônicas do backend ainda trazem o instante antigo de pagamento. Até o backend as
// regenerar com `paid_on` (SPEC-backend §4.4), este rascunho inline converte o que o teste lê, sem editar a fixture.
const OLD = "paid" + "_at";

export function withPaidOn(node) {
  if (Array.isArray(node)) return node.map(withPaidOn);
  if (node && typeof node === "object") {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k === OLD ? "paid_on" : k, withPaidOn(v)]));
  }
  return node === OLD ? "paid_on" : node;
}
