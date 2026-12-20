/**
 * "Tentar de novo" de um bloco: quais seções pedir de volta.
 *
 * Uma seção que falhou arrasta as que dependem dela (`GET /v1/overview`, SPEC "Insumos"): o servidor calcula `pace` e
 * `spending_curve` sobre os totais, e `assessment` (humor, frase) e `alerts` com o que sobrou das outras, SEM virar
 * `null` nem pôr uma entrada própria quando a seção de que dependem foi pedida junto. Pedir só a que a pessoa clicou
 * deixaria essas seções degradadas na tela e os `section_errors` pendurados (a resposta degradada nunca é guardada).
 *
 * Então um retry pede também:
 *  1. as seções da resposta que apontam para a retentada: `input_unavailable` com algum dos MESMOS insumos
 *     (`inputs`) da retentada, ou `piece_failed` que nomeia a retentada em `inputs` (como `pace` e `spending_curve`
 *     quando `totals` quebra por dentro);
 *  2. `pace` junto com `totals` (ele a lê por dentro, mesmo sem entrada de erro);
 *  3. `assessment` e `alerts`, que leem as seções de {@link DERIVED_FROM} e o servidor não marca como degradadas.
 */

/** O que cada seção derivada lê por dentro (ver `_p_assessment` e `_p_alerts` no backend). */
export const DERIVED_FROM = {
  assessment: ["totals", "pace", "balance", "invoices_due"],
  alerts: ["totals", "pace", "invoices_due"],
};

/**
 * @param {string[]} names  seções que a pessoa quer de volta (a primeira é a do botão)
 * @param {{ section: string, code: string, inputs?: string[] }[] | null | undefined} sectionErrors  os da resposta em tela
 * @returns {string[]}  `names` + as que dependem delas, sem repetir, `names` primeiro
 */
export function sectionsToRetry(names, sectionErrors) {
  const errors = sectionErrors ?? [];
  const out = [...new Set(names)];
  // 2 + 1: o fecho cresce até estabilizar (pace entra com totals; a seguir, quem lê pace/totals...).
  for (let grew = true; grew; ) {
    grew = false;
    const asked = new Set(out);
    const inputs = new Set(errors.filter((e) => asked.has(e.section)).flatMap((e) => e.inputs ?? []));
    const add = (n) => {
      if (!asked.has(n)) {
        out.push(n);
        asked.add(n);
        grew = true;
      }
    };
    if (asked.has("totals")) add("pace");
    for (const e of errors) {
      if (asked.has(e.section) || e.code === "field_unavailable") continue;
      const sharesInput = e.code === "input_unavailable" && (e.inputs ?? []).some((i) => inputs.has(i));
      const namesRetried = e.code === "piece_failed" && (e.inputs ?? []).some((i) => asked.has(i));
      if (sharesInput || namesRetried) add(e.section);
    }
    for (const [derived, reads] of Object.entries(DERIVED_FROM)) if (reads.some((r) => asked.has(r))) add(derived);
  }
  return out;
}
