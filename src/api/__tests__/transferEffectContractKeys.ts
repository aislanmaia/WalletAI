/** Nível de tipos do contrato de `investment_effect` (tsc, `npm run check`): a fixture é aceita pelo tipo da API. */
import type { TransferInvestmentEffect } from "../transfers";
import fixture from "../__fixtures__/investments/transfer_to_investment_effect.json";

export const effect: TransferInvestmentEffect = fixture.investment_effect as TransferInvestmentEffect;
