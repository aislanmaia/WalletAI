import React, { useCallback, useEffect, useMemo, useState } from "react";

import { completeDebtTerms, getFinancialCapabilities, newUndoKey, previewDebt, replayUndo } from "../../../../api/debts";
import { Btn } from "../../../components/primitives.jsx";
import { useOrganizationBaseCurrency } from "../../../money/useOrganizationBaseCurrency.js";
import { SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { ConfirmShell } from "../../cardHome/archive/ArchiveCardDialog.jsx";
import { useKeyedResource } from "../../cards/model/hooks/requestKey.js";
import { useAccountsForPayment } from "../../cards/model/hooks/useAccountsForPayment.js";
import { afterWrite, useAction } from "../../cards/model/hooks/useUndoNotice.js";
import { debtRequestKey, fmtMoney } from "../model/debtFormat.js";
import { PendingToday, useBlockToday } from "../../cardHub/useToday.js";
import { errorMessage } from "../model/debtMessages.js";
import { useAdoptionCandidates } from "../model/hooks/useAdoptionCandidates.js";
import { AccountStep } from "./AccountStep.jsx";
import { AdoptionStep } from "./AdoptionStep.jsx";
import { AmountStep, CompleteTypeStep, DisbursementStep, FeesStep, InstallmentsStep, RateStep, SystemStep } from "./CompleteSteps.jsx";
import { CompletePreview } from "./CompletePreview.jsx";
import { CreateShell } from "./CreateShell.jsx";
import {
  COMPLETE_STEP_TITLES, COMPLETE_STEP_TITLES_MOBILE, addMonthsKeepingDay, completeCreateBody, completeInputsValid, completeName, completePreviewBody, completeSteps, createErrorText, dayOfMonth, firstPeriodWarning,
  isRateOmitted, moneyWire, paymentKindOf, rangeFieldOf, readMoney, suggestedName, systemOptions, termsBody, validateCompleteStep,
} from "./createModel.js";
import { notifyDebtChanged } from "../model/hooks/debtInvalidation.js";
import { showDebtNotice } from "../shared/debtNotice.jsx";
import { useSaveDebt } from "./useSaveDebt.js";
import { useNewAccountModal } from "./useNewAccountModal.jsx";
import { useDisbursementCandidates } from "../model/hooks/useDisbursementCandidates.js";
import { warningLines } from "../model/debtMessages.js";

const FLOW = "Cadastro completo";

const initialState = (today, debt = null) => ({
  type: debt?.product_type ?? null, name: debt?.name ?? "", mode: null,
  principalText: "", balanceText: "", balanceDate: today,
  rateText: "", ratePeriod: "month", rateBasis: "effective", amortization: null,
  originationDate: "", firstDue: "", numberText: "", paidBeforeText: "", remainingText: "", nextDue: "",
  contractPaymentText: "", paymentSource: null, feesText: "", cetText: "",
  accountId: null, settlementMode: "auto", paymentKind: null, adoption: undefined,
  disbursed: null, disbTransactionId: null, disbAccountId: null, disbDate: today, disbAmountText: "",
});

/** Trocar de modo limpa os campos do outro modo (R-CC1). */
const CONTRACT_FIELDS = { principalText: "", originationDate: "", firstDue: "", numberText: "", paidBeforeText: "", disbursed: null, disbTransactionId: null, disbAmountText: "" };
const BALANCE_FIELDS = { balanceText: "", remainingText: "", nextDue: "" };

/**
 * Cadastro completo (B5) e, com `terms`, “completar termos” do detalhe (E10): a mesma máquina de passos.
 * Entrada por modo (R-CC1), sistemas de E9, aviso P12 só com o código do BE, prévia com “não bate” que trava o cadastro (R-CC5).
 */
export function CompleteFlow({ today: todayProp = null, ...props }) {
  // F-H2: o início sugerido é o hoje da organização; sem ele, Carregando/Erro (nunca o dia do aparelho).
  const block = useBlockToday(todayProp);
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <CompleteContent {...props} today={block.today} />;
}

function CompleteContent({ organizationId, isMobile = false, navigate, router = null, today, terms = null, onClose = null, onSaved = null, onUndone = null }) {
  const base = useOrganizationBaseCurrency(organizationId);
  const currency = terms?.debt?.currency ?? base.currency ?? "BRL";
  const [state, setState] = useState(() => initialState(today, terms?.debt ?? null));
  const [stepKey, setStepKey] = useState(terms ? "amount" : "type");
  const [errors, setErrors] = useState({});
  const [leaving, setLeaving] = useState(false);
  // Erro de faixa da prévia (taxa ou prazo fora do limite): fica no campo e o passo não segue até a pessoa mexer nele.
  const [range, setRange] = useState(null);
  const patch = useCallback((changes) => {
    setState((s) => ({ ...s, ...changes }));
    setErrors({});
    if (["rateText", "ratePeriod", "rateBasis"].some((k) => k in changes)) setRange((r) => (r?.field === "rate" ? null : r));
    if (["numberText", "remainingText"].some((k) => k in changes)) setRange((r) => (r?.field === "term" ? null : r));
    if (["contractPaymentText", "principalText", "balanceText", "numberText", "remainingText", "amortization", "mode", "rateText"].some((k) => k in changes)) {
      setRange((r) => (r?.field === "contractPayment" ? null : r));
    }
  }, []);
  const withCurrency = useMemo(() => ({ ...state, currency }), [state, currency]);

  const capabilities = useKeyedResource({
    key: debtRequestKey("capabilities", organizationId, "BR"),
    load: () => getFinancialCapabilities(organizationId, { jurisdiction: "BR" }),
  });

  // Recorrência candidata (R-CR6) só no cadastro novo; sem filtro até a parcela existir.
  const all = useAdoptionCandidates({ organizationId, includeDismissed: true, enabled: !terms });
  const accounts = useAccountsForPayment({ organizationId, card: { id: "debt", currency } });

  // “Cadastrar conta” sem sair do cadastro: a conta nova vira a escolhida do passo que a pediu (se for da moeda da dívida).
  const newAccount = useNewAccountModal({
    organizationId, reload: accounts.reload, currency,
    onCreated: (account, target) => { if (account.currency === currency) patch(target === "disbursement" ? { disbAccountId: account.id } : { accountId: account.id }); },
  });

  const inputsValid = completeInputsValid(withCurrency, today);
  const previewWanted = inputsValid && ["installments", "fees", "adoption", "disbursement", "preview"].includes(stepKey);
  const previewBody = useMemo(() => (previewWanted ? completePreviewBody(withCurrency) : null), [previewWanted, withCurrency]);
  const preview = useKeyedResource({
    key: previewBody ? debtRequestKey("preview", organizationId, JSON.stringify(previewBody)) : null,
    load: () => previewDebt(organizationId, previewBody),
  });
  const previewData = preview.status === "ready" ? preview.data : null;
  useEffect(() => {
    if (preview.status === "ready") { setRange(null); return; }
    if (preview.status !== "error") return;
    const field = rangeFieldOf(preview.error);
    if (!field) return;
    setRange({ field, text: errorMessage(preview.error.cause ?? preview.error, { currency }).text });
    setStepKey(field === "rate" ? "rate" : "installments");
  }, [preview.status, preview.error, currency]);

  // E32 só no passo do dinheiro: valor do contrato + data do contrato + moeda (nunca palavras).
  const principal = readMoney(state.principalText, currency);
  const disbursementCandidates = useDisbursementCandidates({
    organizationId,
    amount: principal.status === "ok" && principal.value > 0 ? moneyWire(principal.value, currency) : null,
    date: state.originationDate || null,
    currency,
    enabled: !terms && stepKey === "disbursement",
  });
  useEffect(() => {
    if (state.disbursed !== "linked" || disbursementCandidates.status !== "ready") return;
    if (!(disbursementCandidates.data?.items ?? []).some((c) => c.id === state.disbTransactionId)) setState((s) => ({ ...s, disbursed: null, disbTransactionId: null }));
  }, [state.disbursed, state.disbTransactionId, disbursementCandidates.status, disbursementCandidates.data]);

  const typedContract = readMoney(state.contractPaymentText, currency);
  const installment = typedContract.status === "ok" && typedContract.value > 0
    ? moneyWire(typedContract.value, currency)
    : previewData?.remaining?.remaining_total_display?.installment?.amount ?? null;
  // R-CR5: a recorrência adotada para na véspera da PRÓXIMA parcela (não da 1ª do contrato).
  const firstOpenRow = previewData?.schedule?.rows?.find((r) => r.kind !== "paid_before_group" && r.status !== "paid_before_fincla");
  const nextInstallment = state.mode === "balance" ? state.nextDue : (firstOpenRow?.due_date ?? addMonthsKeepingDay(state.firstDue, Number(state.paidBeforeText) || 0));
  const dueDay = dayOfMonth(nextInstallment);
  const filtered = !terms && installment != null && dueDay != null;
  const matched = useAdoptionCandidates({
    organizationId, includeDismissed: true,
    ...(filtered ? { installmentAmount: installment, dueDay, currency, nextDueDate: nextInstallment } : {}),
    enabled: filtered,
  });
  const matchedReady = filtered && matched.status === "ready";
  const candidates = filtered ? matched : all;
  // Mesma regra do rápido (R-CR6): carregando conta como “tem”; erro na busca filtrada nunca esconde o passo.
  const allLoading = all.status === "loading" || all.status === "idle";
  const allHas = all.status === "error" || (all.data?.items ?? []).length > 0;
  const hasCandidates = !terms && (allLoading
    ? true
    : filtered && matched.status === "error" ? true
    : matchedReady ? (matched.data?.items ?? []).length > 0 : allHas);
  const candidate = (matched.data?.items ?? []).find((c) => c.series_id === state.adoption) ?? null;
  useEffect(() => {
    if (state.adoption && matchedReady && !candidate) setState((s) => ({ ...s, adoption: undefined }));
  }, [state.adoption, matchedReady, candidate]);

  const steps = completeSteps({ state: withCurrency, today, hasCandidates, terms: Boolean(terms) });
  const current = steps.includes(stepKey) ? stepKey : "preview";
  const index = steps.indexOf(current);

  // CC4: a sugestão do tipo entra marcada (pode trocar); sem sugestão, a escolha é da pessoa.
  useEffect(() => {
    if (current !== "system" || state.amortization || capabilities.status !== "ready") return;
    const suggested = systemOptions(capabilities.data, state.type).find((o) => o.suggested);
    if (suggested) setState((s) => (s.amortization ? s : { ...s, amortization: suggested.key }));
  }, [current, state.amortization, state.type, capabilities.status, capabilities.data]);

  const { save, pending: savingNew, error: saveNewError } = useSaveDebt({ organizationId, isMobile, navigate, router, currency, dataSpec: "CC11" });
  const termsAction = useAction();
  const pending = savingNew || termsAction.pending;
  const saveError = terms ? termsAction.error : saveNewError;

  const dirty = terms ? true : state.type !== null;
  const close = useCallback(() => {
    if (onClose) { onClose(); return; }
    if (terms) { navigate(`/debts/${terms.debt.id}`); return; }
    if (dirty) setLeaving(true); else navigate("/debts");
  }, [dirty, navigate, terms, onClose]);
  const back = useCallback(() => { if (index <= 0) close(); else setStepKey(steps[index - 1]); }, [index, steps, close]);

  const chooseType = (type) => setState((s) => ({ ...s, type, name: s.name && s.name !== suggestedName(s.type) ? s.name : suggestedName(type), amortization: null }));
  const chooseMode = (mode) => { if (mode === state.mode) return; patch({ mode, ...(mode === "contract" ? BALANCE_FIELDS : CONTRACT_FIELDS) }); };

  const rangeErrors = range
    ? range.field === "rate"
      ? { rate: range.text }
      : range.field === "contractPayment"
        ? { contractPayment: range.text }
        : { [state.mode === "balance" ? "remaining" : "number"]: range.text }
    : {};
  const shownErrors = { ...errors, ...rangeErrors };
  const rangeBlocks = (current === "rate" && range?.field === "rate") || (current === "installments" && (range?.field === "term" || range?.field === "contractPayment"));

  const next = () => {
    if (rangeBlocks) return;
    const found = validateCompleteStep(current, withCurrency, today);
    if (Object.keys(found).length) { setErrors(found); return; }
    setErrors({});
    const target = steps[index + 1];
    if (target === "disbursement") {
      setState((s) => ({ ...s, disbAccountId: s.disbAccountId ?? s.accountId, disbAmountText: s.disbAmountText || s.principalText }));
    }
    setStepKey(target);
  };

  const name = completeName(withCurrency);
  const mismatch = previewData?.payment_check && previewData.payment_check.matches === false;
  const blocked = current === "preview" && (preview.status === "loading" || preview.status === "idle" || (mismatch && state.paymentSource !== "contract"));

  const submit = async () => {
    // O passo de recorrência existe e a escolha não foi feita (corrida): volta a pedi-la, nunca grava sem ela (adoção silenciosa = contagem dobrada).
    if (!terms && steps.includes("adoption") && state.adoption === undefined) {
      setStepKey("adoption");
      setErrors({ adoption: validateCompleteStep("adoption", withCurrency, today).adoption });
      return;
    }
    if (terms) {
      const body = termsBody(withCurrency);
      const out = await termsAction.run(() => completeDebtTerms(organizationId, terms.debt.id, body), (error) => createErrorText(errorMessage(error, { currency }).text));
      if (!out.ok) return;
      afterWrite(organizationId, [terms.reload]);
      notifyDebtChanged(organizationId, terms.debt.id);
      const undoKey = newUndoKey();
      const undo = out.value?.undo ? { run: async () => { await replayUndo(organizationId, out.value.undo, { idempotencyKey: undoKey }); afterWrite(organizationId, [terms.reload]); } } : null;
      const path = `/debts/${terms.debt.id}`;
      // Quem embute o fluxo (o detalhe) refaz a leitura em onSaved/onUndone; sem isso, a rota leva ao detalhe, que lê de novo (a memória da organização foi esquecida).
      showDebtNotice({ id: `terms:${terms.debt.id}`, text: "Dados da dívida completados.", undo, isMobile, organizationId, debtId: terms.debt.id, onUndone: () => { onUndone?.(); navigate(path); }, router, arrivePath: path });
      onSaved?.({ id: terms.debt.id });
      navigate(path);
      return;
    }
    const body = completeCreateBody({ ...withCurrency, adoption: steps.includes("adoption") ? state.adoption : undefined }, today);
    const noticeText = candidate ? `“${candidate.description}” agora é a dívida ${name}` : `${name} cadastrado`;
    await save(body, { noticeText });
  };

  const firstWarning = previewData && !String(state.contractPaymentText).trim() ? firstPeriodWarning(previewData.calculation) : null;
  const firstPeriod = firstWarning ? { text: (warningLines(firstWarning, { currency }) ?? []).join(" "), installment: previewData.remaining?.remaining_total_display?.installment } : null;
  const inferredRate = isRateOmitted(state) && previewData?.inferred_rate
    ? { monthly: previewData.inferred_rate, annual: previewData.inferred_rate_annual ?? null }
    : null;

  let body;
  if (current === "type") body = <CompleteTypeStep state={state} onType={chooseType} error={errors.type} />;
  else if (current === "amount") body = <AmountStep state={state} patch={(c) => (c.mode ? chooseMode(c.mode) : patch(c))} errors={errors} isMobile={isMobile} currency={currency} today={today} />;
  else if (current === "rate") body = <RateStep state={state} patch={patch} errors={shownErrors} isMobile={isMobile} currency={currency} />;
  else if (current === "system") body = <SystemStep capabilities={capabilities} state={state} patch={patch} error={errors.system} />;
  else if (current === "installments") body = <InstallmentsStep state={state} patch={patch} errors={shownErrors} isMobile={isMobile} currency={currency} firstPeriod={firstPeriod} inferredRate={inferredRate} />;
  else if (current === "fees") {
    body = (
      <FeesStep state={state} patch={patch} errors={errors} isMobile={isMobile} currency={currency}
        account={<AccountStep dataSpec="CC6-account" label="De onde sai a parcela" confirmLabel="Confirmo cada uma" accounts={accounts} accountId={state.accountId} onAccount={(id) => patch({ accountId: id })} settlementMode={state.settlementMode}
          onSettlementMode={(m) => patch({ settlementMode: m })} isMobile={isMobile} error={errors.account} onCreateAccount={() => newAccount.open("payment")}
          paymentKind={paymentKindOf(state)} onPaymentKind={(k) => patch({ paymentKind: k })} />} />
    );
  } else if (current === "adoption") {
    body = (
      <>
        <AdoptionStep candidates={candidates} value={state.adoption} onChange={(v) => patch({ adoption: v })} nextDue={nextInstallment} isMobile={isMobile} />
        {errors.adoption ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.adoption}</span> : null}
      </>
    );
  } else if (current === "disbursement") {
    body = <DisbursementStep state={state} patch={patch} errors={errors} accounts={accounts} isMobile={isMobile} currency={currency} today={today}
      candidates={disbursementCandidates} onCreateAccount={() => newAccount.open("disbursement")}
      debtLine={`${name} · ${fmtMoney(moneyWire(readMoney(state.principalText, currency).value ?? 0, currency), currency)} · contratado hoje`} />;
  } else {
    body = <CompletePreview preview={preview} state={withCurrency} name={name} currency={currency} isMobile={isMobile}
      onUseContract={() => patch({ paymentSource: "contract" })} onFixRate={() => { patch({ paymentSource: null }); setStepKey("rate"); }} />;
  }

  const isPreview = current === "preview";
  const primary = isPreview
    ? { label: pending ? (terms ? "Salvando…" : "Cadastrando…") : (terms ? "Salvar" : "Cadastrar dívida"), onClick: submit, disabled: pending || blocked }
    : { label: "Continuar", onClick: next, disabled: rangeBlocks || (current === "adoption" && state.adoption === undefined) || (current === "system" && capabilities.status === "error") };

  return (
    <>
      <CreateShell isMobile={isMobile} flowLabel={FLOW} step={index + 1} total={steps.length} question={(isMobile ? COMPLETE_STEP_TITLES_MOBILE : COMPLETE_STEP_TITLES)[current]} onBack={back} onClose={close}
        primary={primary} wide={isPreview} busy={pending || newAccount.isOpen} error={isPreview ? saveError : null}>
        {body}
        {newAccount.modal}
      </CreateShell>
      {leaving ? (
        <ConfirmShell title="Sair sem cadastrar?" isMobile={isMobile} onClose={() => setLeaving(false)}>
          <span style={{ ...TYPE.rowText, color: T.inkMid }}>O que você digitou não fica salvo.</span>
          <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", justifyContent: "flex-end", gap: SPACE[8] }}>
            <Btn variant="secondary" size={isMobile ? "xl" : "lg"} onClick={() => setLeaving(false)}>Continuar cadastro</Btn>
            <Btn variant="dark" size={isMobile ? "xl" : "lg"} onClick={() => navigate("/debts")}>Sair</Btn>
          </div>
        </ConfirmShell>
      ) : null}
    </>
  );
}
