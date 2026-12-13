// Exceções PENDENTES da trava F-H5 (dono que esvazia: Resumo do cadastro, T-1): os três "hoje" do cadastro (§3.6).
// A lista só encolhe. Formato: `{ "caminho": { "padrão": quantidade } }`.
export const PENDING_ONBOARDING = Object.freeze({
  "src/ui/features/onboarding/onboardingApi.js": { "formatLocalIsoDate(new Date": 1 },
  "src/ui/features/onboarding/submitConversationalOnboarding.js": { "formatLocalIsoDate(new Date": 2 },
});
