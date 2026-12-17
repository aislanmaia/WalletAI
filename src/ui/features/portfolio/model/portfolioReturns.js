/**
 * Rendimento da Carteira (SPEC-telas A3: R-G4, R-G5, R-G6, R-G7), só escolha de texto e formatação dos campos
 * `gain`/`percent`/`reason` do servidor. NENHUMA conta aqui (Q-C18): o rendeu na hora vem de E12/E7/E15p, o do mês,
 * do ano e desde a aplicação vêm prontos. Ausente é “sem dados para calcular” (frase) ou “—” (número solto), nunca zero.
 */
import { ABSENT, NO_DATA_TEXT, fmtPercent, fmtSignedMoney, gainTone, monthName, signOf, fmtMoney } from "./portfolioFormat.js";

/**
 * Uma leitura de rendimento do servidor (`{gain, percent, reason}`) pronta para a tela. A leitura pode ser `null`
 * (`last_month` vem `null` em E1, E2 e E3): vira “sem dados”.
 * - `known`: há `gain` (R-G4/R-G5/R-G7). Sem `gain` não há rendimento conhecido, mesmo com `percent`.
 * - `hasPercent`: há `percent`; pode faltar sozinho e então `percentText` sai “—”.
 * - sem `gain`: `missingText` conforme `missing`: “text” (frase) ou “dash” (número solto).
 * - `reasonCode`: o código do servidor, para o ⓘ da tela; nunca inventado.
 */
export function gainView(read, { missing = "text" } = {}) {
  const { gain = null, percent = null, reason = null } = read ?? {};
  const tone = gainTone(gain, percent);
  const hasGain = signOf(gain) != null;
  const hasPercent = signOf(percent) != null;
  const known = hasGain;
  return {
    known,
    hasPercent,
    kind: tone.kind,
    tone: tone.tone,
    arrow: tone.arrow,
    amountText: hasGain ? fmtSignedMoney(gain) : ABSENT,
    percentText: hasPercent ? fmtPercent(percent) : ABSENT,
    missingText: known ? null : missing === "dash" ? ABSENT : NO_DATA_TEXT,
    reasonCode: reason?.code ?? null,
  };
}

/** R-G6: “= sem mudança em dezembro” (variação conhecida igual a zero); variação desconhecida não usa esta frase. */
export function stableText(month) {
  const name = monthName(month);
  return name ? `= sem mudança em ${name}` : "= sem mudança";
}

/** R-G6: a variação conhecida, em frase: zero → “= sem mudança em {mês}”; senão o valor com sinal; ausente `null`. */
export function variationText(amount, month) {
  const sign = signOf(amount);
  if (sign == null) return null;
  return sign === 0 ? stableText(month) : fmtSignedMoney(amount);
}

/**
 * R-G7: o trecho “, com R$ 200,00 de dividendos” de `since_applied.includes_dividends` (E3). Ausente ou `null` →
 * `null` (sem trecho, nunca “R$ 0,00”).
 */
export function dividendsNote(includesDividends) {
  const text = signOf(includesDividends) == null ? null : fmtMoney(includesDividends);
  return text ? `com ${text} de dividendos` : null;
}

/** “rendeu em novembro”: o verbo + mês de uma `LastMonth`; sem mês, só o verbo. */
export function gainPeriodLabel(month) {
  const name = monthName(month);
  return name ? `rendeu em ${name}` : "rendeu";
}
