// Exceções PENDENTES da trava F-H5 (dono que esvazia: Troca dos hoje do aparelho e dia do pagamento, F-2).
// Cada linha é um "hoje" do aparelho (hora, dia, mês ou ano lidos do relógio do aparelho) ou uma leitura de `paid_at`
// que o F-2 troca pela fundação (§3.6 e as varreduras de `new Date()`). Inclui o modo demonstração (`demoCardsApi.js`).
// A lista só encolhe: ao trocar um caso, baixe a quantidade (ou apague o arquivo da lista). Esvaziada pelo F-2.
// Formato: `{ "caminho": { "padrão": quantidade } }`.
export const PENDING_SWEEP = Object.freeze({});
