import { useKeyedResource } from "../../cards/model/hooks/requestKey.js";
import { getPosition } from "../../../../api/portfolio";
import { portfolioRequestKey } from "./portfolioFormat.js";
import { useRefetchOnPortfolioChange } from "./portfolioInvalidation.js";

/** E3: o detalhe de um investimento. Chave = organização + investimento; 404 chega como `error.notFound`. */
export function usePosition({ organizationId, positionId, enabled = true } = {}) {
  const resource = useKeyedResource({
    key: positionId ? portfolioRequestKey("position", organizationId, positionId) : null,
    load: () => getPosition(organizationId, positionId),
    enabled,
  });
  useRefetchOnPortfolioChange({ organizationId, positionId, reload: resource.reload, enabled: enabled && Boolean(positionId) });
  return resource;
}
