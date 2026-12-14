// Exceções PERMANENTES da trava F-H5 (dono: Base de fusos do app, F-1). Não encolhem: não são "hoje" do aparelho.
// Formato: `{ "caminho": { "padrão": quantidade } }` (a quantidade é exata: mudar o arquivo pede mudar a lista).

/** SPEC-telas §3.6, linhas "M": mantêm o aparelho de propósito ou só fazem aritmética de data civil em UTC. */
export const PERMANENT_EXCEPTIONS = Object.freeze({
  // Aritmética de datas civis em UTC (período anterior): não é "hoje".
  "src/ui/features/consultant/PortfolioExpenseDistribution.jsx": { ".toISOString().slice(0, 10)": 2 },
  "src/ui/features/accounts/AdjustBalanceModal.jsx": { ".toISOString().slice(0, 10)": 1 },
  "src/ui/features/cardTransactions/ledgerHistory.js": { ".toISOString().slice(0, 10)": 1 },
  // Não é dinheiro nem dia da organização: `aiApps/catalog.js` compara DIAS CIVIS do aparelho ("Hoje 14:32" / "Ontem 21:05" do último uso
  // de um app de IA, no fuso de quem olha); `HealthScoreControl.jsx` mede tempo decorrido desde um instante ("há N horas").
  "src/ui/features/aiApps/catalog.js": { "new Date() as a default parameter": 1 },
  "src/ui/features/consultant/HealthScoreControl.jsx": { "new Date() as a default parameter": 2 },
});

/** As próprias definições dos helpers antigos não contam (quem os chama é que conta). */
export const DEFINITION_LINES = Object.freeze([
  /\b(?:export\s+)?(?:async\s+)?function\s+(?:todayLocalYmd|localToday|useToday)\b/,
  /\b(?:export\s+)?const\s+(?:todayLocalYmd|localToday|useToday)\s*=/,
]);
