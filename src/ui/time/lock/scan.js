// A trava F-H5 (SPEC-telas §3.3): o que procurar em `src/` e como contar. Puro (recebe o texto, devolve contagens).
import { DEFINITION_LINES } from "./permanentExceptions.js";

/** Padrões proibidos fora de `src/ui/time/` e das listas de exceção. A chave é o texto mostrado na falha. */
export const PATTERNS = Object.freeze({
  "todayLocalYmd(": /todayLocalYmd\(/g,
  "localToday(": /localToday\(/g,
  "useToday(": /\buseToday\(/g,
  ".toISOString().slice(0, 10)": /\.toISOString\(\)\.slice\(0,\s*10\)/g,
  "resolvedOptions().timeZone": /resolvedOptions\(\)\.timeZone/g,
  "formatLocalIsoDate(new Date": /formatLocalIsoDate\(\s*new Date/g,
  "paid_at / paidAt": /paid_at|paidAt/g,
  // Dia ISO pelo aparelho por outro caminho: `en-CA` e `sv` formatam `YYYY-MM-DD`.
  "ISO-locale date (en-CA / fr-CA / sv)": /(?:toLocaleDateString|DateTimeFormat)\(\s*["'](?:en-CA|fr-CA|en-SE|sv(?:-SE)?|lt(?:-LT)?)["']/g,
  // "Hoje" lido do relógio do aparelho por partes.
  "new Date().getFullYear/getMonth/getDate(": /new Date\(\)\.get(?:FullYear|Month|Date)\(/g,
  // A próxima instrução pode vir depois de linhas em branco ou de comentários de linha.
  "new Date() then .getFullYear() (local-day builder)": /new Date\(\);(?:[ \t]*\n|[ \t]*\/\/[^\n]*\n)*[^\n]*\.getFullYear\(\)/g,
  // `new Date()` como valor padrão de parâmetro (`f(x, now = new Date())`): o "hoje" do aparelho entra por omissão.
  "new Date() as a default parameter": /\b[A-Za-z_$][\w$]*\s*=\s*new Date\(\)\s*[,)}]/g,
  // O dia derivado do relógio do aparelho por outro caminho. Só conta quando o receptor É o relógio (`new Date()` /
  // `new Date(Date.now())`): formatar uma data que o chamador entrega (um dia civil ou um instante da API) não é "hoje".
  "clock-derived toLocaleDateString(": /new Date\(\s*(?:Date\.now\(\))?\s*\)\s*\.toLocaleDateString\(/g,
  "clock-derived .getDay(": /new Date\(\s*(?:Date\.now\(\))?\s*\)\s*\.getDay\(/g,
  "new Date(Date.now())": /new Date\(\s*Date\.now\(\)\s*\)/g,
  ".toJSON().slice(": /\.toJSON\(\)\.slice\(/g,
  // O hoje do USUÁRIO (F-H3) só serve a data sugerida, a marca "Hoje" do calendário e nomes de arquivo: nunca a tela de dinheiro.
  // Cada uso fica numa lista FECHADA (`permanentExceptions.js`) com o motivo; um uso novo pede justificativa.
  "useUserToday(": /\buseUserToday\(/g,
  "userTodayYmd(": /\buserTodayYmd\(/g,
  "todayParts(": /\btodayParts\(/g,
});

const isDefinition = (line) => DEFINITION_LINES.some((pattern) => pattern.test(line));

/** `{padrão: n}` do texto de um arquivo (só os que aparecem). Linhas que DEFINEM um dos helpers não contam. */
export function scanText(text) {
  const counts = {};
  const lines = text.split("\n").filter((line) => !isDefinition(line));
  const body = lines.join("\n");
  for (const [name, pattern] of Object.entries(PATTERNS)) {
    const found = body.match(pattern)?.length ?? 0;
    if (found) counts[name] = found;
  }
  return counts;
}

const SCANNED = /\.(js|jsx|ts|tsx)$/;
const SKIPPED = /(^|\/)(__tests__|__fixtures__|test)\/|\.(test|spec)\.[cm]?[jt]sx?$|^src\/ui\/time\//;

/** O arquivo entra na varredura? (código de produção de `src/`, fora de `src/ui/time/` e dos testes). */
export const isScanned = (path) => SCANNED.test(path) && !SKIPPED.test(path);

/**
 * Compara o que há nos arquivos com as listas de exceção.
 * `files`: `{caminho: texto}`; `exceptions`: `{caminho: {padrão: n}}` (as quatro listas já juntas).
 * Devolve as violações (texto): padrão novo (mais do que o permitido) ou exceção velha (menos do que o listado).
 */
export function checkLock({ files, exceptions }) {
  const problems = [];
  const seen = new Set();
  for (const [path, text] of Object.entries(files)) {
    if (!isScanned(path)) continue;
    const found = scanText(text);
    const allowed = exceptions[path] ?? {};
    for (const name of new Set([...Object.keys(found), ...Object.keys(allowed)])) {
      const have = found[name] ?? 0;
      const may = allowed[name] ?? 0;
      if (have > may) problems.push(`${path}: ${have - may} new \`${name}\` (the lock only allows ${may}). Use the foundation (useOrganizationToday / useUserToday / paid_on).`);
      if (have < may) problems.push(`${path}: the exception list still allows ${may} \`${name}\` but only ${have} remain. Lower it (the list only shrinks).`);
    }
    seen.add(path);
  }
  for (const path of Object.keys(exceptions)) {
    if (!seen.has(path)) problems.push(`${path}: listed as an exception but the file is gone or not scanned. Remove it from the list.`);
  }
  return problems;
}
