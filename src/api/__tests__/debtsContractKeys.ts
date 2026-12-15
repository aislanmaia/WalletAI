/**
 * Contrato de Dívidas, nível de tipos: toda chave que os exemplos do BE trazem existe em `debtsTypes.ts`.
 * Roda no `tsc --noEmit` (`npm run check`); o Vitest não enxerga tipos. Uma chave que falta vira erro de
 * compilação com o caminho dela (ex.: "DebtDetail.position.latest_lender_quote.discount").
 * Só confere chaves (o JSON alarga os literais de string); valores e enums são conferidos em `debtsContract*.test.js`.
 */
import type {
  DebtDetail,
  DebtEventsResponse,
  DebtListResponse,
  DebtPreviewResponse,
  DebtScheduleResponse,
  AdoptionCandidatesResponse,
  FinancialCapabilitiesResponse,
  DebtMovement,
  InstallmentPaymentResponse,
  PrepaymentPreviewResponse,
  PrepaymentResponse,
  SettlePreviewResponse,
  SettleResponse,
  SettleUndoResponse,
  PayoffEstimateResponse,
  PayoffScenarioResponse,
  RevolvingPayoffResponse,
  DebtErrorDetail,
  DebtPaidSplitResponse,
  DisbursementCandidatesResponse,
} from "../debtsTypes";
import actions from "../__fixtures__/debt_actions.example.json";
import family from "../__fixtures__/debt_family.example.json";
import simulation from "../__fixtures__/debt_simulation.example.json";
import disbursementCandidates from "../__fixtures__/debt_disbursement_candidates.example.json";
import paidSplit from "../__fixtures__/debt_paid_split.example.json";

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
  Covered<Missing<typeof family.list, DebtListResponse, "DebtListResponse">>,
  Covered<Missing<typeof family.list_empty, DebtListResponse, "DebtListResponse(empty)">>,
  Covered<Missing<typeof family.detail_calculated, DebtDetail, "DebtDetail(calculated)">>,
  Covered<Missing<typeof family.detail_declared, DebtDetail, "DebtDetail(declared)">>,
  Covered<Missing<typeof family.detail_offer_pending, DebtDetail, "DebtDetail(offer)">>,
  Covered<Missing<typeof family.detail_unavailable, DebtDetail, "DebtDetail(unavailable)">>,
  Covered<Missing<typeof family.preview_complete_mismatch, DebtPreviewResponse, "DebtPreviewResponse(mismatch)">>,
  Covered<Missing<typeof family.preview_complete_from_today, DebtPreviewResponse, "DebtPreviewResponse(from_today)">>,
  Covered<Missing<typeof family.preview_p11, DebtPreviewResponse, "DebtPreviewResponse(p11)">>,
  Covered<Missing<typeof family.preview_grace_implied_rate, DebtPreviewResponse, "DebtPreviewResponse(grace)">>,
  Covered<Missing<typeof disbursementCandidates, DisbursementCandidatesResponse, "DisbursementCandidatesResponse">>,
  Covered<Missing<typeof family.preview_unsupported, DebtPreviewResponse, "DebtPreviewResponse(unsupported)">>,
  Covered<Missing<typeof family.detail_overdraft_declared, DebtDetail, "DebtDetail(overdraft declared)">>,
  Covered<Missing<typeof family.detail_overdraft_calculated, DebtDetail, "DebtDetail(overdraft calculated)">>,
  Covered<Missing<typeof family.preview_overdraft, DebtPreviewResponse, "DebtPreviewResponse(overdraft)">>,
  Covered<Missing<typeof family.revolving_payoff, RevolvingPayoffResponse, "RevolvingPayoffResponse">>,
  Covered<Missing<typeof family.schedule, DebtScheduleResponse, "DebtScheduleResponse">>,
  Covered<Missing<typeof family.events, DebtEventsResponse, "DebtEventsResponse">>,
  Covered<Missing<typeof family.adoption_candidates, AdoptionCandidatesResponse, "AdoptionCandidatesResponse">>,
  Covered<Missing<typeof family.capabilities, FinancialCapabilitiesResponse, "FinancialCapabilitiesResponse">>,

  Covered<Missing<typeof actions.mark_paid_response, InstallmentPaymentResponse, "InstallmentPaymentResponse">>,
  Covered<Missing<typeof actions.mark_paid_with_excess_response, InstallmentPaymentResponse, "InstallmentPaymentResponse(excess)">>,
  Covered<Missing<typeof actions.prepayment_preview, PrepaymentPreviewResponse, "PrepaymentPreviewResponse">>,
  Covered<Missing<typeof actions.prepayment_response, PrepaymentResponse, "PrepaymentResponse">>,
  Covered<Missing<typeof actions.settle_preview, SettlePreviewResponse, "SettlePreviewResponse">>,
  Covered<Missing<typeof actions.settle_response, SettleResponse, "SettleResponse">>,
  Covered<Missing<typeof actions.settle_undo_response, SettleUndoResponse, "SettleUndoResponse">>,
  Covered<Missing<typeof actions.movements, { items: DebtMovement[] }, "Movements">>,
  Covered<Missing<typeof actions.movements_received, { items: DebtMovement[] }, "Movements(received)">>,

  Covered<Missing<typeof paidSplit, DebtPaidSplitResponse, "DebtPaidSplitResponse">>,

  Covered<Missing<typeof simulation.payoff_estimate, PayoffEstimateResponse, "PayoffEstimateResponse">>,
  Covered<Missing<typeof simulation.payoff_scenarios, PayoffScenarioResponse, "PayoffScenarioResponse">>,
  Covered<Missing<typeof simulation.payoff_scenarios_settle_on, PayoffScenarioResponse, "PayoffScenarioResponse(settle_on)">>,
  Covered<Missing<typeof simulation.payoff_scenarios_unsupported, PayoffScenarioResponse, "PayoffScenarioResponse(unsupported)">>,
];

export type ErrorShape = Pick<DebtErrorDetail, "error">;
