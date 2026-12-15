import React, { useCallback, useEffect, useMemo, useState } from "react";

import { previewDebt } from "../../../../api/debts";
import { Checkbox } from "../../../components/Checkbox.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { useOrganizationBaseCurrency } from "../../../money/useOrganizationBaseCurrency.js";
import { SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { ConfirmShell } from "../../cardHome/archive/ArchiveCardDialog.jsx";
import { useKeyedResource } from "../../cards/model/hooks/requestKey.js";
import { useAccountsForPayment } from "../../cards/model/hooks/useAccountsForPayment.js";
import { debtRequestKey, fmtDate, fmtMoney } from "../model/debtFormat.js";
import { PendingToday, useBlockToday } from "../../cardHub/useToday.js";
import { errorMessage } from "../model/debtMessages.js";
import { useAdoptionCandidates } from "../model/hooks/useAdoptionCandidates.js";
import { AccountStep } from "./AccountStep.jsx";
import { AdoptionStep } from "./AdoptionStep.jsx";
import { CreateShell } from "./CreateShell.jsx";
import {
  hasBalance, QUICK_STEP_TITLES, QUICK_STEP_TITLES_MOBILE, QUICK_TYPES, dayOfMonth, isOverdraftType, moneyWire, overdraftMinDate, quickCreateBody, rangeFieldOf, quickPreviewBody, quickSteps,
  paymentKindOf, quickTotals, readMoney, suggestedName, validateQuickStep,
} from "./createModel.js";
import { DateField, Field, InfoBox, MoneyField, OptionList, TextField } from "./fields.jsx";
import { OverdraftReview } from "./OverdraftReview.jsx";
import { QuickReview } from "./QuickReview.jsx";
import { useNewAccountModal } from "./useNewAccountModal.jsx";
import { useSaveDebt } from "./useSaveDebt.js";

const FLOW = "Cadastro rápido";
const RATE_INPUTS = ["balanceText", "balanceDate", "dontKnowBalance", "installmentText", "remainingText", "nextDue"];

const initialState = (today) => ({
  type: null, name: "", nameTouched: false, counterparty: "", balanceText: "", balanceDate: today, dontKnowBalance: false,
  installmentText: "", remainingText: "", totalText: "", nextDue: "", accountId: null, settlementMode: "auto", paymentKind: null, adoption: undefined, useImpliedRate: false,
  rateText: "", dontKnowRate: false, // cheque especial: juros ao mês ou “Não sei”
});

/**
 * Cadastro rápido (B4): 7 passos, 6 sem recorrência candidata. Computador em janela, celular em página (CreateShell).
 * `navigate(path)` leva ao detalhe da dívida nova (ou volta à lista); `router` deixa o aviso sair na próxima rota.
 */
export function QuickCreateFlow({ today: todayProp = null, ...props }) {
  // F-H2: o início sugerido é o hoje da organização; sem ele, Carregando/Erro (nunca o dia do aparelho).
  const block = useBlockToday(todayProp);
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <QuickCreateContent {...props} today={block.today} />;
}

function QuickCreateContent({ organizationId, isMobile = false, navigate, router = null, today }) {
  const base = useOrganizationBaseCurrency(organizationId);
  const currency = base.currency ?? "BRL";
  const [state, setState] = useState(() => initialState(today));
  const [range, setRange] = useState(null); // prazo fora da faixa recusado pela prévia: fica no campo e o passo não segue
  const [stepKey, setStepKey] = useState("type");
  const [errors, setErrors] = useState({});
  const [leaving, setLeaving] = useState(false);
  // Mexeu no saldo, na parcela, no prazo ou no vencimento: a oferta de taxa era de outros números e cai (nunca vai sem saldo e sem oferta vigente).
  const patch = useCallback((changes) => {
    const stale = RATE_INPUTS.some((k) => k in changes);
    if ("remainingText" in changes) setRange(null);
    setState((s) => ({ ...s, ...changes, ...(stale ? { useImpliedRate: false } : null), ...("rateText" in changes && changes.rateText ? { dontKnowRate: false } : null) }));
    setErrors({});
  }, []);
  const withCurrency = useMemo(() => ({ ...state, currency, today }), [state, currency, today]);

  // Candidatas: sem filtro desde o passo 1 (decide 6 ou 7); com a parcela, o dia e a moeda, as que combinam (R-CR4, R-CR6).
  const all = useAdoptionCandidates({ organizationId, includeDismissed: true });
  const money = readMoney(state.installmentText, currency);
  const dueDay = dayOfMonth(state.nextDue);
  const filtered = money.status === "ok" && money.value > 0 && dueDay != null;
  const matched = useAdoptionCandidates({
    organizationId, includeDismissed: true,
    ...(filtered ? { installmentAmount: moneyWire(money.value, currency), dueDay, currency, nextDueDate: state.nextDue } : {}),
    enabled: filtered,
  });
  const matchedReady = filtered && matched.status === "ready";
  const candidates = filtered ? matched : all;
  // R-CR6: enquanto as candidatas carregam, o passo conta (de 7); erro nunca esconde o passo (o passo mostra o erro e “Tentar de novo”).
  const allLoading = all.status === "loading" || all.status === "idle";
  const allHas = all.status === "error" || (all.data?.items ?? []).length > 0;
  const hasCandidates = allLoading
    ? true
    : filtered && matched.status === "error" ? true
    : matchedReady ? (matched.data?.items ?? []).length > 0 : allHas;
  const steps = quickSteps({ hasCandidates, type: state.type });
  const current = steps.includes(stepKey) ? stepKey : "review";
  const index = steps.indexOf(current);
  const candidate = (matched.data?.items ?? []).find((c) => c.series_id === state.adoption) ?? null;

  // Se a recorrência escolhida deixou de ser candidata (a parcela mudou), a escolha volta a ser pedida.
  useEffect(() => {
    if (state.adoption && matchedReady && !candidate) setState((s) => ({ ...s, adoption: undefined }));
  }, [state.adoption, matchedReady, candidate]);

  const accounts = useAccountsForPayment({ organizationId, card: { id: "debt", currency } });
  const accountName = accounts.options.find((a) => a.id === state.accountId)?.name ?? null;
  // “Cadastrar conta” sem sair do cadastro: a conta nova vira a escolhida (se for da moeda da dívida); o resto do digitado não muda.
  const newAccount = useNewAccountModal({ organizationId, reload: accounts.reload, currency, onCreated: (account) => { if (account.currency === currency) patch({ accountId: account.id }); } });

  const previewBody = useMemo(() => (current === "review" ? quickPreviewBody({ ...withCurrency, useImpliedRate: false }) : null), [current, withCurrency]);
  const preview = useKeyedResource({
    key: previewBody ? debtRequestKey("preview", organizationId, JSON.stringify(previewBody)) : null,
    load: () => previewDebt(organizationId, previewBody),
  });

  useEffect(() => {
    if (preview.status !== "error" || rangeFieldOf(preview.error) !== "term") return;
    setRange({ text: errorMessage(preview.error.cause ?? preview.error, { currency }).text });
    setStepKey("installments");
  }, [preview.status, preview.error, currency]);
  const offerNow = preview.status === "ready" && Boolean(preview.data?.implied_rate_offer);
  const useRate = Boolean(state.useImpliedRate) && hasBalance(withCurrency) && offerNow;
  const { save, pending, error: saveError } = useSaveDebt({ organizationId, isMobile, navigate, router, currency });

  const dirty = state.type !== null;
  const close = useCallback(() => { if (dirty) setLeaving(true); else navigate("/debts"); }, [dirty, navigate]);
  const back = useCallback(() => { if (index <= 0) close(); else setStepKey(steps[index - 1]); }, [index, steps, close]);

  const chooseType = (type) => {
    setState((s) => ({ ...s, type, name: s.nameTouched ? s.name : suggestedName(type) }));
    setErrors({});
  };

  const next = () => {
    if (range && current === "installments") return;
    const found = validateQuickStep(current, withCurrency);
    if (Object.keys(found).length) { setErrors(found); return; }
    setErrors({});
    setStepKey(steps[index + 1]);
  };

  const submit = async () => {
    // O passo de recorrência existe e a escolha não foi feita (as candidatas chegaram tarde): volta a pedi-la.
    if (steps.includes("adoption") && state.adoption === undefined) {
      setStepKey("adoption");
      setErrors(validateQuickStep("adoption", withCurrency));
      return;
    }
    const body = { ...quickCreateBody({ ...withCurrency, useImpliedRate: useRate }) };
    const adopted = candidate;
    const noticeText = adopted ? `“${adopted.description}” agora é a dívida ${body.name}` : `${body.name} cadastrado`;
    await save(body, { noticeText });
  };

  const totals = quickTotals({ ...withCurrency });
  const title = (isMobile ? QUICK_STEP_TITLES_MOBILE : QUICK_STEP_TITLES)[current];
  const isReview = current === "review";

  let body = null;
  if (current === "type") {
    body = (
      <>
        <OptionList dataSpec="CR1" ariaLabel="Tipo de dívida" value={state.type} onChange={chooseType} options={QUICK_TYPES.map((t) => ({ key: t.key, label: t.label, hint: t.hint }))} />
        {errors.type ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.type}</span> : null}
        <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{isMobile ? "Cartão de crédito fica em Cartões." : "Cartão de crédito não entra aqui: o que é do cartão fica em Cartões e já aparece na lista."}</span>
      </>
    );
  } else if (current === "name") {
    body = (
      <div data-spec="CR2" style={{ display: "flex", flexDirection: "column", gap: SPACE[16] }}>
        <Field label="Nome" htmlFor="debt-name" error={errors.name}>
          <TextField id="debt-name" autoFocus isMobile={isMobile} value={state.name} placeholder="Ex.: Empréstimo pessoal" invalid={Boolean(errors.name)} onChange={(v) => patch({ name: v, nameTouched: true })} />
        </Field>
        <Field label={isMobile ? "Com quem" : "Com quem · banco, financeira ou pessoa"} help={isMobile ? "banco, financeira ou pessoa" : null} htmlFor="debt-who">
          <TextField id="debt-who" isMobile={isMobile} value={state.counterparty} placeholder="Ex.: Banco Itaú" onChange={(v) => patch({ counterparty: v })} />
        </Field>
      </div>
    );
  } else if (current === "balance") {
    body = (
      <div data-spec="CR3" style={{ display: "flex", flexDirection: "column", gap: SPACE[16] }}>
        <span style={{ ...TYPE.support, color: T.inkGhost }}>Opcional. Com o saldo, o Fincla descobre a taxa.</span>
        <Field label="Saldo que o banco mostra" htmlFor="debt-balance" error={errors.balance}
          help={isMobile ? "No app do banco: “saldo devedor” ou “valor para quitar”." : "No app do banco aparece como “saldo devedor” ou “valor para quitar”."}>
          <MoneyField id="debt-balance" isMobile={isMobile} currency={currency} value={state.balanceText} disabled={state.dontKnowBalance} placeholder="R$ —" invalid={Boolean(errors.balance)} onChange={(v) => patch({ balanceText: v })} />
        </Field>
        <Field label="Em que data?" htmlFor="debt-balance-date">
          <DateField id="debt-balance-date" ariaLabel="Data do saldo" isMobile={isMobile} value={state.balanceDate} max={today} disabled={state.dontKnowBalance} onChange={(v) => patch({ balanceDate: v })} />
        </Field>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[4] }}>
          <Checkbox checked={state.dontKnowBalance} label="Não sei, só sei a parcela" onChange={(on) => patch({ dontKnowBalance: on, ...(on ? { balanceText: "" } : null) })} />
          <span style={{ ...TYPE.support, color: T.inkGhost }}>{isMobile ? "O Fincla guarda a parcela e o prazo; juros ficam em “—”." : "O Fincla guarda a parcela e o prazo; juros ficam em “—”."}</span>
        </div>
      </div>
    );
  } else if (current === "overdraft") {
    body = (
      <div data-spec="OD1" style={{ display: "flex", flexDirection: "column", gap: SPACE[16] }}>
        <Field label="Quanto está devendo" htmlFor="debt-od-balance" error={errors.balance}
          help={isMobile ? "No app do banco: saldo negativo da conta." : "No app do banco aparece como saldo negativo da conta, ou “cheque especial utilizado”."}>
          <MoneyField id="debt-od-balance" isMobile={isMobile} currency={currency} value={state.balanceText} placeholder="Ex.: R$ 1.000,00" invalid={Boolean(errors.balance)} onChange={(v) => patch({ balanceText: v })} />
        </Field>
        <Field label="Em que data" htmlFor="debt-od-date" error={errors.balanceDate}>
          <DateField id="debt-od-date" ariaLabel="Em que data" isMobile={isMobile} value={state.balanceDate} min={overdraftMinDate(today)} max={today} onChange={(v) => patch({ balanceDate: v })} />
        </Field>
        <Field label="Juros ao mês (%)" htmlFor="debt-od-rate" error={errors.rate}
          help={state.dontKnowRate ? "Sem os juros, o Fincla guarda só o saldo. Dá para informar depois." : "Está no contrato ou no app do banco. Ex.: 8 para 8% ao mês."}>
          <TextField id="debt-od-rate" isMobile={isMobile} inputMode="decimal" maxLength={6} value={state.rateText} placeholder="Ex.: 8" invalid={Boolean(errors.rate)} disabled={state.dontKnowRate}
            onChange={(v) => patch({ rateText: v.replace(/[^\d.,]/g, "") })} />
        </Field>
        <Checkbox checked={state.dontKnowRate} label="Não sei" onChange={(on) => patch({ dontKnowRate: on, ...(on ? { rateText: "" } : null) })} />
      </div>
    );
  } else if (current === "installments") {
    body = (
      <div data-spec="CR4" style={{ display: "flex", flexDirection: "column", gap: SPACE[16] }}>
        <Field label="Valor da parcela" htmlFor="debt-installment" error={errors.installment}>
          <MoneyField id="debt-installment" isMobile={isMobile} currency={currency} value={state.installmentText} placeholder="Ex.: R$ 612,40" invalid={Boolean(errors.installment)} onChange={(v) => patch({ installmentText: v })} />
        </Field>
        <Field label="Quantas faltam" htmlFor="debt-remaining" error={errors.remaining ?? range?.text}>
          <TextField id="debt-remaining" isMobile={isMobile} inputMode="numeric" maxLength={3} value={state.remainingText} placeholder="Ex.: 13" invalid={Boolean(errors.remaining ?? range)} onChange={(v) => patch({ remainingText: v.replace(/\D/g, "") })} />
        </Field>
        <Field label="Total de parcelas do contrato · opcional" htmlFor="debt-total" error={errors.total} help="Com o total, o Fincla mostra “11/24”.">
          <TextField id="debt-total" isMobile={isMobile} inputMode="numeric" maxLength={3} value={state.totalText} placeholder="Ex.: 24" invalid={Boolean(errors.total)} onChange={(v) => patch({ totalText: v.replace(/\D/g, "") })} />
        </Field>
        <Field label="Próximo vencimento" htmlFor="debt-next-due" error={errors.nextDue}>
          <DateField id="debt-next-due" ariaLabel="Próximo vencimento" isMobile={isMobile} value={state.nextDue} onChange={(v) => patch({ nextDue: v })} />
        </Field>
        {totals ? (
          <InfoBox dataSpec="CR4-total">
            <span style={{ ...TYPE.rowName, color: T.ink }}>{`Total a pagar: ${totals.count} × ${fmtMoney(totals.installment, currency)} = ${fmtMoney(totals.total, currency)}`}</span>
            <span>{`Última parcela em ${fmtDate(totals.lastDate)}.`}</span>
          </InfoBox>
        ) : null}
      </div>
    );
  } else if (current === "account") {
    body = (
      <AccountStep accounts={accounts} accountId={state.accountId} onAccount={(id) => patch({ accountId: id })} settlementMode={state.settlementMode}
        onSettlementMode={(m) => patch({ settlementMode: m })} isMobile={isMobile} error={errors.account} onCreateAccount={() => newAccount.open("payment")}
        paymentKind={paymentKindOf(state)} onPaymentKind={(k) => patch({ paymentKind: k })} />
    );
  } else if (current === "adoption") {
    body = (
      <>
        <AdoptionStep candidates={candidates} value={state.adoption} onChange={(v) => patch({ adoption: v })} nextDue={state.nextDue} isMobile={isMobile} />
        {errors.adoption ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.adoption}</span> : null}
      </>
    );
  } else if (isOverdraftType(state.type)) {
    body = <OverdraftReview state={state} preview={preview} isMobile={isMobile} currency={currency} onGoTo={setStepKey} />;
  } else {
    body = (
      <QuickReview state={{ ...state, paymentKind: paymentKindOf(state), useImpliedRate: useRate }} preview={preview} accountName={accountName} candidate={candidate} isMobile={isMobile} currency={currency}
        onGoTo={setStepKey} onUseRate={() => setState((s) => ({ ...s, useImpliedRate: true }))} onDropRate={() => setState((s) => ({ ...s, useImpliedRate: false }))} />
    );
  }

  const primary = isReview
    ? { label: pending ? "Cadastrando…" : "Cadastrar dívida", onClick: submit, disabled: pending }
    : { label: "Continuar", onClick: next, disabled: (current === "adoption" && state.adoption === undefined) || (current === "installments" && Boolean(range)) };

  return (
    <>
      <CreateShell isMobile={isMobile} flowLabel={FLOW} step={index + 1} total={steps.length} question={title} onBack={back} onClose={close}
        primary={primary} busy={pending || newAccount.isOpen} error={isReview ? saveError : null}>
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
