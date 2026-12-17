import { useKeyedResource } from "../../cards/model/hooks/requestKey.js";
import { getInstitution } from "../../../../api/portfolio";
import { portfolioRequestKey } from "./portfolioFormat.js";
import { useRefetchOnPortfolioChange } from "./portfolioInvalidation.js";

/** E2: o detalhe de uma instituição. Chave = organização + conta + faixa do gráfico; 404 chega como `error.notFound`. */
export function useInstitution({ organizationId, accountId, chartRange = "6m", enabled = true } = {}) {
  const resource = useKeyedResource({
    key: accountId ? portfolioRequestKey("institution", organizationId, accountId, chartRange) : null,
    load: () => getInstitution(organizationId, accountId, { chartRange }),
    enabled,
  });
  useRefetchOnPortfolioChange({ organizationId, accountId, reload: resource.reload, enabled: enabled && Boolean(accountId) });
  return resource;
}
