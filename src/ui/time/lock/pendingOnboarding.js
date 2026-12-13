// Exceções PENDENTES da trava F-H5 (dono que esvazia: Resumo do cadastro, T-1): os "hoje" do cadastro (§3.6) já saíram.
// A lista só encolhe. Formato: `{ "caminho": { "padrão": quantidade } }`.
export const PENDING_ONBOARDING = Object.freeze({
  // Achado da trava reforçada (`new Date()` como valor padrão de parâmetro): a prévia da recorrência e a data local do cadastro
  // ainda partem do relógio do aparelho. Dono que esvazia: T-1 (cadastro).
  "src/ui/features/onboarding/onboardingValueUtils.js": { "new Date() as a default parameter": 3 },
});
