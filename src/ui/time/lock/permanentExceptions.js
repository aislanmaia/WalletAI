// Exceções PERMANENTES da trava F-H5 (dono: Base de fusos do app, F-1). Não encolhem: não são "hoje" do aparelho.
// Formato: `{ "caminho": { "padrão": quantidade } }` (a quantidade é exata: mudar o arquivo pede mudar a lista).

/** SPEC-telas §3.6, linhas "M": mantêm o aparelho de propósito ou só fazem aritmética de data civil em UTC. */
export const PERMANENT_EXCEPTIONS = Object.freeze({
  // Aritmética de datas civis em UTC (período anterior): não é "hoje".
  "src/ui/features/consultant/PortfolioExpenseDistribution.jsx": { ".toISOString().slice(0, 10)": 2, "useUserToday(": 1 }, // + o período da distribuição de gastos DA CARTEIRA do consultor (várias organizações, sem uma organização única)
  "src/ui/features/accounts/AdjustBalanceModal.jsx": { ".toISOString().slice(0, 10)": 1 },
  "src/ui/features/cardTransactions/ledgerHistory.js": { ".toISOString().slice(0, 10)": 1 },
  // O hoje do USUÁRIO (F-H3): lista FECHADA. Só data sugerida, a marca "Hoje" do calendário, nome de arquivo, cabeçalho do consultor
  // e o dia do fuso escolhido no cadastro. Tela de dinheiro NUNCA usa o hoje do usuário (usa `useOrganizationToday`/`useBlockToday`).
  "src/ui/App.jsx": { "userTodayYmd(": 2 }, // (1) data sugerida do lançamento novo; (2) dia do fuso ESCOLHIDO no cadastro (F-K1) para a prévia da recorrência
  "src/ui/components/LocaleDatePicker.jsx": { "useUserToday(": 1 }, // o botão "Hoje" e o mês em que o calendário abre sem valor
  "src/ui/features/accounts/TransferModal.jsx": { "useUserToday(": 1 }, // data SUGERIDA da transferência (a pessoa pode trocá-la)
  "src/ui/features/goals/ContributionModal.jsx": { "useUserToday(": 1 }, // data SUGERIDA do aporte e o limite do campo
  "src/ui/features/novaTransacao/NovaTransacaoModal.jsx": { "useUserToday(": 1 }, // F-H3: data SUGERIDA do lançamento novo (a pessoa pode trocá-la); o dinheiro lê o hoje da organização
  "src/ui/features/timezone/newTransaction/OrgDayHint.jsx": { "useUserToday(": 1 }, // F-H3: o dia do usuário COMPARADO com o da organização no aviso do lançamento (não é leitura de dinheiro)
  "src/ui/features/export/ExportPanel.jsx": { "useUserToday(": 1 }, // nome do arquivo exportado
  "src/ui/pages/consultant/ConsultantClientsPage.jsx": { "useUserToday(": 1 }, // nome do arquivo CSV da carteira
  "src/ui/pages/consultant/ConsultantPainelPage.jsx": { "useUserToday(": 1 }, // data do cabeçalho do painel do consultor
  "src/ui/pages/consultant/ConsultantInsightsPage.jsx": { "useUserToday(": 1 }, // "gerado em" dos insights do consultor
  // (a mesma linha de cima ganha o uso do hoje do usuário) período da distribuição de gastos DA CARTEIRA do consultor (várias organizações, sem uma organização única)
  "src/ui/features/onboarding/onboardingApi.js": { "userTodayYmd(": 1 }, // data de início sugerida da recorrência, no fuso escolhido no cadastro
  "src/ui/features/onboarding/submitConversationalOnboarding.js": { "userTodayYmd(": 1 }, // dia sugerido do cadastro, no fuso escolhido
  "src/ui/features/cards/demo/demoCardsApi.js": { "userTodayYmd(": 1 }, // demonstração sem organização
  // Não é dinheiro nem dia da organização: `aiApps/catalog.js` compara DIAS CIVIS do aparelho ("Hoje 14:32" / "Ontem 21:05" do último uso
  // de um app de IA, no fuso de quem olha); `HealthScoreControl.jsx` mede tempo decorrido desde um instante ("há N horas").
  "src/ui/features/aiApps/catalog.js": { "new Date() as a default parameter": 1 },
  "src/ui/features/consultant/HealthScoreControl.jsx": { "new Date() as a default parameter": 2 },
});

/** As próprias definições dos helpers antigos não contam (quem os chama é que conta). */
export const DEFINITION_LINES = Object.freeze([
  /\b(?:export\s+)?(?:async\s+)?function\s+(?:localToday|useToday)\b/,
  /\b(?:export\s+)?const\s+(?:localToday|useToday)\s*=/,
]);
