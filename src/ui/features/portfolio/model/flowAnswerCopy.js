/**
 * R-G9 (SPEC-telas A3): a pergunta “colocou ou tirou dinheiro?” por voz e largura, e as respostas. Textos EXATOS da
 * SPEC; P3 (Owner 16/12): sem artigo nem pronome antes do nome. `clientName` é o `client_first_name` do servidor
 * (E11): o FE não corta nome. Sem nome (`null` ou vazio), o consultor pergunta por “Seu cliente”.
 */
import { ABSENT, fmtDate } from "./portfolioFormat.js";

export const AUDIENCES = Object.freeze(["self", "consultant"]);

export const FLOW_ANSWER_LABELS = Object.freeze({
  self: Object.freeze({ added: "Coloquei", withdrew: "Tirei", untouched: "Não mexi" }),
  consultant: Object.freeze({ added: "Colocou", withdrew: "Tirou", untouched: "Não mexeu" }),
});

export const FLOW_AMOUNT_LABELS = Object.freeze({ added: "Quanto colocou", withdrew: "Quanto tirou" });

/** Moldes da pergunta; `{data}` = “dd/mm”, `{nome}` = nome do cliente. Nenhum põe artigo antes de nome (O5). */
export const FLOW_QUESTION_TEMPLATES = Object.freeze({
  self: Object.freeze({
    desktop: "Você colocou ou tirou dinheiro daqui desde {data}?",
    mobile: "Colocou ou tirou dinheiro desde {data}?",
    desktopNoDate: "Você colocou ou tirou dinheiro daqui?",
    mobileNoDate: "Colocou ou tirou dinheiro?",
  }),
  consultant: Object.freeze({
    desktop: "{nome} colocou ou tirou dinheiro daqui desde {data}?",
    mobile: "{nome} colocou ou tirou desde {data}?",
    desktopNoDate: "{nome} colocou ou tirou dinheiro daqui?",
    mobileNoDate: "{nome} colocou ou tirou?",
  }),
});

const NO_NAME = "Seu cliente";

const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => values[key]);

/**
 * R-G9: a pergunta do mês. `since` = última conferência da instituição (ISO); `today` = dia da organização (R-G12,
 * “dd/mm” no ano corrente, “dd/mm/aaaa” fora dele).
 */
export function flowQuestion({ audience = "self", clientName = null, since, today = null, isMobile = false } = {}) {
  const voice = audience === "consultant" ? "consultant" : "self";
  // Sem data de conferência (a SPEC não escreve este caso): a pergunta sai sem o “desde”, nunca com “—” no meio.
  const date = fmtDate(since, today);
  const size = isMobile ? "mobile" : "desktop";
  const template = FLOW_QUESTION_TEMPLATES[voice][date === ABSENT ? `${size}NoDate` : size];
  const name = typeof clientName === "string" && clientName.trim() ? clientName : NO_NAME;
  return fill(template, { data: date, nome: name });
}

/** R-G9: o rótulo da resposta (“Coloquei” / “Colocou”…) na voz certa. */
export function flowAnswerLabel(answer, audience = "self") {
  const voice = audience === "consultant" ? "consultant" : "self";
  return FLOW_ANSWER_LABELS[voice][answer] ?? null;
}

/** R-G9: o rótulo do campo de valor; `untouched` e sem resposta não têm campo (R-G10). */
export function flowAmountLabel(answer) {
  return FLOW_AMOUNT_LABELS[answer] ?? null;
}
