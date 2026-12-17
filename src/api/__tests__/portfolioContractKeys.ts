/**
 * Contrato da Carteira, nível de tipos: toda chave que as fixtures do servidor trazem existe em `portfolioTypes.ts`.
 * Roda no `tsc --noEmit` (`npm run check`); o Vitest não enxerga tipos. Chave faltando vira erro de compilação com o caminho.
 * Só confere chaves; valores e enums são conferidos em `portfolio*Contract.test.js`.
 */
import type {
  AccountsOverviewResponse,
  InstitutionResponse,
  MonthEndBalancesResponse,
  MonthSummaryResponse,
  PortfolioResponse,
  PositionResponse,
} from "../portfolioTypes";
import base from "../__fixtures__/investments/investments_portfolio_base.json";
import xp from "../__fixtures__/investments/investments_institution_xp.json";
import cdb from "../__fixtures__/investments/investments_position_cdb.json";
import overview from "../__fixtures__/investments/accounts_overview.json";
import monthEnd from "../__fixtures__/investments/accounts_month_end_balances.json";
import monthSummary from "../__fixtures__/investments/accounts_month_summary.json";

type KeysOf<T> = T extends unknown ? keyof T : never;
type PropOf<T, K> = T extends unknown ? (K extends keyof T ? T[K] : never) : never;
type Join<P extends string, K> = `${P}.${K & (string | number)}`;

/** Caminhos que o exemplo `F` tem e o tipo `T` não declara. `never` = cobertura completa. */
type Missing<F, T, P extends string> = [F] extends [null]
  ? never
  : unknown extends T
    ? never // `unknown` e `Record<string, unknown>` são opacos de propósito (payload, undo.body)
    : F extends readonly (infer FE)[]
    ? Missing<FE, T extends readonly (infer TE)[] ? TE : never, `${P}[]`>
    : F extends object
      ? { [K in keyof F]-?: K extends KeysOf<NonNullable<T>> ? Missing<F[K], PropOf<NonNullable<T>, K>, Join<P, K>> : Join<P, K> }[keyof F]
      : never;

/** Falha de compilação se `M` não for `never`; o erro mostra os caminhos faltantes. */
type Covered<M extends never> = M;

export type Checks = [
  Covered<Missing<typeof base, PortfolioResponse, "PortfolioResponse">>,
  Covered<Missing<typeof xp, InstitutionResponse, "InstitutionResponse">>,
  Covered<Missing<typeof cdb, PositionResponse, "PositionResponse">>,
  Covered<Missing<typeof overview, AccountsOverviewResponse, "AccountsOverviewResponse">>,
  Covered<Missing<typeof monthEnd, MonthEndBalancesResponse, "MonthEndBalancesResponse">>,
  Covered<Missing<typeof monthSummary, MonthSummaryResponse, "MonthSummaryResponse">>,
];
