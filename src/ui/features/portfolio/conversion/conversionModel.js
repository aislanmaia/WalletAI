/**
 * Convite de conversão em Transações (SPEC-telas B7): textos e escolhas, em funções puras.
 *
 * Nada aqui decide se uma Receita é rendimento (R-CV1): isso é do servidor (`investment_yield`). Nada soma nem converte
 * dinheiro (R-CV2, R-CV6): o efeito vem pronto do E20a e só é formatado na moeda do próprio valor.
 */
import { fmtMoney, fmtSignedMoney } from "../model/portfolioFormat.js";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Falha de qualquer escrita do convite (B7 §5 Erro). */
export const CONVERSION_ERROR_TEXT = "Não foi possível converter. Tente de novo.";
/** O preview não carregou (derivado, novo; rodada 3): o convite não pode prometer o que não tem. */
export const LOAD_ERROR_TEXT = "Não foi possível carregar o convite. Tente de novo.";
/** Falha ao desfazer pelo aviso (derivado, novo): o aviso fica e o Desfazer tenta de novo. */
export const UNDO_FAILED_TEXT = "Não foi possível desfazer. Tente de novo.";
/** Aviso de "Deixar como receita" (CV; Q-B7-2 / Q-C3). */
export const KEEP_NOTICE_TEXT = "Convite dispensado.";

/** "2026-10" ou "2026-10-31" → "outubro" (R-CV5: mês por extenso, minúsculo). `null` quando não é uma data. */
export function monthName(value) {
  const m = typeof value === "string" ? /^(\d{4})-(\d{2})/.exec(value) : null;
  const index = m ? Number(m[2]) - 1 : -1;
  return MONTHS[index] ?? null;
}

export const isYieldCandidate = (tx) => tx?.investmentYield?.status === "candidate";
export const isYieldConverted = (tx) => tx?.investmentYield?.status === "converted";

/**
 * CV5: as três frases do efeito, ANTES do botão. `txDateYmd` é o dia do lançamento (o servidor calcula o ganho no mês dele).
 * R-CV5: "Receitas de {mês}" usa o `income_month` do servidor (mês de competência da Receita); "rendeu em {mês}" usa o mês
 * da data do lançamento, o mesmo em que o servidor calculou o ganho. As duas podem diferir e nenhuma é recalculada aqui.
 * R-CV2: ganho ou valor `null` => a frase some; nunca "+R$ 0,00" nem "R$ 0,00".
 * Cada frase vem como texto e como [começo, destaque] (o destaque sai em negrito).
 */
export function buildEffect(preview, txDateYmd) {
  const inst = preview.institution_name;
  // Mês desconhecido: a parte "de {mês}" sai; nunca se imprime "null".
  const of = (m) => (m ? ` de ${m}` : "");
  const em = (m) => (m ? ` em ${m}` : "");
  const incomeMonth = monthName(preview.income_month);
  const gainMonth = monthName(txDateYmd) ?? incomeMonth;
  const parts = {
    income: [`Receitas${of(incomeMonth)}: ${fmtMoney(preview.income_before)} → `, fmtMoney(preview.income_after)],
    gain: preview.institution_month_gain == null ? null : [`${inst} rendeu${em(gainMonth)}: `, fmtSignedMoney(preview.institution_month_gain)],
    value: preview.institution_value == null ? null : [`${inst}: valor continua `, fmtMoney(preview.institution_value)],
  };
  const text = (p) => (p ? p.join("") : null);
  return { incomeLine: text(parts.income), gainLine: text(parts.gain), valueLine: text(parts.value), parts };
}

/** CV8: " · por {nome}" (consultor) ou " · por um assistente de IA conectado" (conector, nunca com nome); a própria pessoa não leva nome. */
export function authorSuffix(label) {
  if (!label) return "";
  if (label.kind === "connector") return " · por um assistente de IA conectado";
  if (label.kind === "consultant" && label.name) return ` · por ${label.name}`;
  return "";
}

/** CV8: a descrição da linha convertida. */
export const convertedDescription = (y) => `Rendimento · ${y.institution_name}`;
/** CV8: a meta da linha convertida (no lugar do método), com o autor quando houver. */
export const convertedMeta = (y) => `rendimento do investimento · ${y.institution_name}${authorSuffix(y.author_label)}`;

const viewCache = new WeakMap();
/**
 * A linha como a lista a desenha (CV8). Só a linha convertida muda: descrição e meta; o resto do lançamento (e o que a
 * sanfona e a edição leem) continua o do servidor. O resultado é guardado por lançamento para a linha memorizada não refazer.
 */
export function rowViewOf(tx) {
  if (!isYieldConverted(tx)) return tx;
  const hit = viewCache.get(tx);
  if (hit) return hit;
  const view = { ...tx, desc: convertedDescription(tx.investmentYield), method: convertedMeta(tx.investmentYield) };
  viewCache.set(tx, view);
  return view;
}

/** CV10 / CV-M7: o aviso depois de converter. O mês é o `income_month` do servidor (R-CV5). */
export const convertedNoticeText = (institutionName, incomeMonth) => {
  const month = monthName(incomeMonth);
  return `Agora conta como rendimento: ${institutionName}. Saiu das receitas${month ? ` de ${month}` : ""}.`;
};
