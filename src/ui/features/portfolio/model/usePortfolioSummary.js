import { useKeyedResource } from "../../cards/model/hooks/requestKey.js";
import { getPortfolio } from "../../../../api/portfolio";
import { portfolioRequestKey } from "./portfolioFormat.js";
import { useRefetchOnPortfolioChange } from "./portfolioInvalidation.js";

/**
 * E1: Meus Investimentos inteira. A chave carrega a organização; sem organização, `idle` e nada é pedido; resposta
 * atrasada de outra organização é descartada (`useKeyedResource`). Erro é `error`, nunca carteira vazia.
 */
export function usePortfolioSummary({ organizationId, sort = "value", enabled = true } = {}) {
  const resource = useKeyedResource({
    key: portfolioRequestKey("summary", organizationId, sort),
    load: () => getPortfolio(organizationId, { sort }),
    enabled,
  });
  useRefetchOnPortfolioChange({ organizationId, reload: resource.reload, enabled });
  return resource;
}
