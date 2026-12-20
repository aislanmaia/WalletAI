import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createInstitution } from "../../../../api/portfolio";
import { Checkbox } from "../../../components/Checkbox.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { RADIUS, SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { ConfirmShell } from "../../cardHome/archive/ArchiveCardDialog.jsx";
import { PendingToday, useBlockToday } from "../../cardHub/useToday.js";
import { CreateShell } from "../../debts/create/CreateShell.jsx";
import { DateField, Field, MoneyField } from "../../debts/create/fields.jsx";
import { fmtMoney } from "../model/portfolioFormat.js";
import { useInstitution } from "../model/useInstitution.js";
import { investmentErrorView } from "../shared/portfolioNotice.jsx";
import { ValueOriginTag } from "../shared/ValueOriginTag.jsx";
import {
  INVESTMENTS_PATH, createFieldText, quickBody, readAmount, resolveInstitution, splitExceedsText, suggestionKey, splitRest, validateInstitution, validateQuickValue,
} from "./createModel.js";
import { DateWithTag, InstitutionStep } from "./InstitutionStep.jsx";
import { useBaseCurrency } from "./useBaseCurrency.js";
import { useSaveInvestment } from "./useSaveInvestment.js";
import { useReportUnsaved } from "../shared/unsavedGuard.js";

const FLOW = "Cadastro rápido";

/** Rótulo do passo de cima (CR2): “Cadastro rápido · passo n de 2” vem do `CreateShell`; a pergunta de cada passo é daqui. */
const askWhere = "Onde estão esses investimentos?";
const askHowMuch = (name, isMobile) => (isMobile ? `Quanto tem em ${name} hoje?` : `Quanto tem hoje em ${name}?`);

const VALUE_HELP = "O valor total que o app mostra, antes do imposto (às vezes aparece como “valor bruto”).";

/**
 * Cadastro rápido (B5 A): 2 passos, onde → quanto, com “Dividir” opcional. Computador em janela, celular em página
 * (`CreateShell`). Grava por E5 e volta para Meus Investimentos com o aviso e o Desfazer. `today` do dia da organização.
 */
export function QuickCreateFlow({ today: todayProp = null, ...props }) {
  const block = useBlockToday(todayProp);
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <QuickCreateContent {...props} today={block.today} />;
}

function QuickCreateContent({ organizationId, isMobile = false, navigate, router = null, today, accountId: originAccountId = null, from = null }) {
  // Quem veio de uma conta (`from="account"` + `?account=`) volta a ela; senão, a Meus Investimentos.
  const returnPath = from === "account" && originAccountId ? `/accounts/${originAccountId}` : INVESTMENTS_PATH;
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ name: "", selectedKey: null, placeKind: "bank_or_broker", suggestions: [] });
  const [value, setValue] = useState({ valueText: "", asOf: today, divide: false, fixedText: "", equityText: "" });
  const [errors, setErrors] = useState({});
  const [listReady, setListReady] = useState(false);
  const [touched, setTouched] = useState(false); // a pessoa mexeu no “onde” (o nome que veio de ?account= não conta)
  const [serverSplit, setServerSplit] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const firstOrg = useRef(organizationId);

  // Troca de organização com a janela aberta: fecha sem gravar (§5).
  useEffect(() => { if (firstOrg.current !== organizationId) navigate(INVESTMENTS_PATH); }, [organizationId, navigate]);

  const { save, pending, error: saveError } = useSaveInvestment({ organizationId, isMobile, router, arrivePath: returnPath });
  const institution = useMemo(() => resolveInstitution({ name: form.name, placeKind: form.placeKind, suggestions: form.suggestions, selectedKey: form.selectedKey }), [form]);
  const existing = useInstitution({ organizationId, accountId: step === 2 ? institution.account_id : null });
  // A moeda é a da conta existente; só a instituição nova usa a moeda base — e sem ela não há o que gravar (nada de “BRL” por falta).
  const base = useBaseCurrency(organizationId, { enabled: !institution.account_id });
  const currency = existing.data?.currency ?? base.currency ?? null;
  const shortName = existing.data?.short_name ?? institution.name;

  // `?account=`: a instituição de onde a pessoa veio já vem escolhida, assim que as sugestões chegam (uma vez só).
  const originApplied = useRef(false);
  const onSuggestions = useCallback((suggestions) => setForm((f) => {
    const origin = !originApplied.current && originAccountId ? suggestions.find((x) => x.account_id === originAccountId) : null;
    if (origin) originApplied.current = true;
    if (origin && !f.name.trim() && !f.selectedKey) {
      return { ...f, suggestions, selectedKey: suggestionKey(origin), name: origin.name, ...(origin.kind_hint ? { placeKind: origin.kind_hint } : null) };
    }
    return f.suggestions === suggestions ? f : { ...f, suggestions };
  }), [originAccountId]);
  const patchForm = (changes) => { setTouched(true); setForm((f) => ({ ...f, ...changes })); setErrors({}); };
  const patchValue = (changes) => { setValue((v) => ({ ...v, ...changes })); setErrors({}); setServerSplit(null); };

  const dirty = Boolean((touched && form.name.trim()) || value.valueText);
  useReportUnsaved(dirty, { title: "Sair sem cadastrar?", body: "O que você digitou não fica salvo.", stay: "Continuar cadastro" });
  const close = useCallback(() => { if (dirty) setLeaving(true); else navigate(returnPath); }, [dirty, navigate, returnPath]);
  const back = useCallback(() => { if (step === 1) close(); else setStep(1); }, [step, close]);

  const next = () => {
    const found = validateInstitution(form);
    if (Object.keys(found).length) { setErrors(found); return; }
    setStep(2);
  };

  const rest = splitRest({ valueText: value.valueText, fixedText: value.fixedText, equityText: value.equityText, currency: currency ?? "BRL" });
  const splitError = errors.split ?? serverSplit ?? (value.divide && rest.over ? splitExceedsText(null) : null);

  // Conta existente: a moeda é a dela, e só vale depois que o detalhe chegou (a moeda base é só da conta nova).
  const currencyPending = !currency;
  const currencyError = institution.account_id
    ? (existing.status === "error" ? { text: "Não foi possível carregar a instituição.", retry: existing.retry } : null)
    : (base.status === "error" ? { text: "Não foi possível carregar a moeda da organização.", retry: base.retry } : null);
  const submit = async () => {
    if (currencyPending) return;
    const found = validateQuickValue({ ...value, today, hasAccount: Boolean(institution.account_id), currency });
    if (Object.keys(found).length) { setErrors(found); return; }
    const body = quickBody({ institution, ...value, currency });
    const out = await save({
      signature: JSON.stringify(body),
      send: (key) => createInstitution(organizationId, body, { idempotencyKey: key }),
      handled: (error) => {
        const view = investmentErrorView(error);
        if (view.code === "SPLIT_EXCEEDS_VALUE") { setServerSplit(splitExceedsText(view.params, currency)); return true; }
        if (view.field === "value" || view.field === "as_of") { setErrors({ [view.field]: createFieldText(view) }); return true; }
        return false;
      },
      notice: (response) => {
        const inst = response.institution;
        const name = inst?.short_name ?? inst?.name ?? institution.name;
        const typed = readAmount(value.valueText, currency);
        const shown = typed.status === "ok" ? { amount: typed.decimal, currency } : inst?.value;
        return {
          id: response.check_id ?? inst?.account_id,
          accountId: inst?.account_id ?? null,
          text: <><strong>{name}</strong>{` entrou em Meus Investimentos: ${fmtMoney(shown)}`}</>,
        };
      },
    });
    if (out.ok) navigate(returnPath);
  };

  const isStep1 = step === 1;
  const question = isStep1 ? askWhere : askHowMuch(shortName || "este lugar", isMobile);
  const primary = isStep1 ? { label: "Continuar", onClick: next, disabled: !listReady } : { label: pending ? "Salvando…" : "Salvar", onClick: submit, disabled: pending || currencyPending || Boolean(splitError) };

  return (
    <>
      <CreateShell isMobile={isMobile} flowLabel={FLOW} step={step} total={2} question={question} onBack={back} onClose={close} primary={primary} busy={pending} error={isStep1 ? null : saveError}>
        {isStep1 ? (
          <InstitutionStep organizationId={organizationId} isMobile={isMobile} state={form} onChange={patchForm} errors={errors} onSuggestions={onSuggestions} onSettled={setListReady} />
        ) : (
          <ValueStep isMobile={isMobile} value={value} onChange={patchValue} errors={errors} today={today} currency={currency ?? "BRL"} rest={rest} splitError={splitError} currencyError={currencyError} currencyKnown={!currencyPending} />
        )}
      </CreateShell>
      {leaving ? (
        <ConfirmShell title="Sair sem cadastrar?" isMobile={isMobile} onClose={() => setLeaving(false)}>
          <span style={{ ...TYPE.rowText, color: T.inkMid }}>O que você digitou não fica salvo.</span>
          <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", justifyContent: "flex-end", gap: SPACE[8] }}>
            <Btn variant="secondary" size={isMobile ? "xl" : "lg"} onClick={() => setLeaving(false)}>Continuar cadastro</Btn>
            <Btn variant="dark" size={isMobile ? "xl" : "lg"} onClick={() => navigate(returnPath)}>Sair</Btn>
          </div>
        </ConfirmShell>
      ) : null}
    </>
  );
}

function ValueStep({ isMobile, value, onChange, errors, today, currency, rest, splitError, currencyError, currencyKnown }) {
  const divideOn = value.divide;
  const toggleDivide = (on) => onChange({ divide: on, ...(on ? null : { fixedText: "", equityText: "" }) });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[14] }}>
      {currencyError ? (
        <div role="alert" style={{ ...TYPE.rowText, color: T.inkMid, display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start" }}>
          <span>{currencyError.text}</span>
          <Btn variant="outGray" small onClick={currencyError.retry}>Tentar de novo</Btn>
        </div>
      ) : null}
      {/* Sem a moeda, nenhum campo de dinheiro aceita digitação (nada de “BRL” por falta). */}
      <fieldset disabled={!currencyKnown} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: SPACE[14] }}>
      {isMobile ? <span style={{ ...TYPE.support, color: T.inkLight }}>O total que o app mostra.</span> : null}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: SPACE[10] }}>
        <Field label="Valor de hoje" htmlFor="quick-value" error={errors.value} help={isMobile ? null : VALUE_HELP}>
          <MoneyField id="quick-value" autoFocus isMobile={isMobile} currency={currency} value={value.valueText} invalid={Boolean(errors.value)} onChange={(v) => onChange({ valueText: v })} />
        </Field>
        <Field label="Em que data?" htmlFor="quick-date" error={errors.as_of}>
          <DateWithTag showTag={value.asOf === today}>
            <DateField id="quick-date" ariaLabel="Em que data?" isMobile={isMobile} value={value.asOf} max={today} onChange={(v) => onChange({ asOf: v })} />
          </DateWithTag>
        </Field>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: SPACE[2], border: `1px solid ${T.border}`, borderRadius: RADIUS.option, padding: `${SPACE[8]}px ${SPACE[12]}px`, background: T.surface }}>
        <div style={{ display: "flex", alignItems: "center", gap: SPACE[12] }}>
          <Checkbox size={isMobile ? 22 : 16} checked={divideOn} ariaLabel="Dividir entre renda fixa e renda variável" onChange={toggleDivide} />
          <span aria-hidden="true" onClick={() => toggleDivide(!divideOn)} style={{ ...TYPE.rowText, color: T.ink, cursor: "pointer" }}>Dividir entre renda fixa e renda variável</span>
        </div>
        <span style={{ ...TYPE.support, color: T.inkGhost }}>opcional · dá para fazer depois</span>
      </div>
      {divideOn ? (
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[10] }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: SPACE[10] }}>
            <Field label="Renda fixa" htmlFor="quick-fixed">
              <MoneyField id="quick-fixed" autoFocus isMobile={isMobile} currency={currency} value={value.fixedText} invalid={Boolean(splitError)} onChange={(v) => onChange({ fixedText: v })} />
            </Field>
            <Field label="Renda variável" htmlFor="quick-equity">
              <MoneyField id="quick-equity" isMobile={isMobile} currency={currency} value={value.equityText} invalid={Boolean(splitError)} onChange={(v) => onChange({ equityText: v })} />
            </Field>
          </div>
          {splitError ? (
            <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{splitError}</div>
          ) : rest.rest ? (
            <div style={{ display: "flex", alignItems: "center", gap: SPACE[8], flexWrap: "wrap" }}>
              <ValueOriginTag kind="unspecified" />
              <span style={{ ...TYPE.support, color: T.inkMid }}><span style={TYPE.supportStrong}>{fmtMoney({ amount: rest.rest, currency })}</span> ficam sem detalhe até você contar o que são</span>
            </div>
          ) : null}
        </div>
      ) : null}
      </fieldset>
    </div>
  );
}
