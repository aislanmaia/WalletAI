import { createElement } from "react";

import { T } from "../../tokens.js";
import { TYPE } from "../../typography.js";
import { Btn } from "../../components/primitives.jsx";
import { useActiveOrganization } from "../../time/ActiveOrganizationProvider.jsx";
import { useOrganizationToday } from "../../time/useOrganizationToday.js";

/**
 * O "hoje" de um bloco de dinheiro (SPEC-telas F-H1/F-H2, §3.6 linhas O): `OrganizationResponse.today`, lido pelo provedor.
 * `todayProp` = um dia que o pai já decidiu (o do cliente do consultor, F-H4; ou o de um teste) e que vale como está.
 * Enquanto o dia da organização não chegou, `today` é `null` e `state` diz "loading" ou "error": o bloco mostra
 * `PendingToday`, NUNCA um dia calculado com o relógio do aparelho. `retry` relê a organização.
 */
export function useBlockToday(todayProp = null) {
  const { today, status } = useOrganizationToday();
  const { reload } = useActiveOrganization();
  if (todayProp) return { today: todayProp, state: "ready", retry: reload };
  if (today) return { today, state: "ready", retry: reload };
  return { today: null, state: status === "error" ? "error" : "loading", retry: reload };
}

/** O estado do bloco sem o dia da organização: Carregando, ou erro com "Tentar de novo" (relê a organização; SPEC-telas §5). */
export function PendingToday({ state = "loading", onRetry = null }) {
  if (state === "error") {
    return createElement(
      "div",
      { role: "alert", style: { ...TYPE.rowText, color: T.inkMid, display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start", padding: 16 } },
      createElement("span", null, "Não foi possível carregar a data da organização."),
      createElement(Btn, { variant: "outGray", small: true, onClick: onRetry ?? undefined }, "Tentar de novo"),
    );
  }
  return createElement("div", { role: "status", "aria-busy": "true", style: { ...TYPE.rowText, color: T.inkLight, padding: 16 } }, "Carregando…");
}
