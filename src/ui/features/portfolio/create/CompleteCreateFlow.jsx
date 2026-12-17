import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createPosition } from "../../../../api/portfolio";
import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { useOrganizationBaseCurrency } from "../../../money/useOrganizationBaseCurrency.js";
import { SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { ConfirmShell } from "../../cardHome/archive/ArchiveCardDialog.jsx";
import { PendingToday, useBlockToday } from "../../cardHub/useToday.js";
import { useClientView } from "../../clientView/clientViewContext.js";
import { CreateShell } from "../../debts/create/CreateShell.jsx";
import { amountOf, fmtMoney } from "../model/portfolioFormat.js";
import { useInstitution } from "../model/useInstitution.js";
import { CheckValueDialog } from "../shared/CheckValueDialog.jsx";
import { ExcessSourceDialog, excessPromptFromError } from "../shared/ExcessSourceDialog.jsx";
import { investmentErrorView } from "../shared/portfolioNotice.jsx";
import { PreviewBox, RewardLine, usePositionPreview } from "./CompletePreview.jsx";
import { TermsStep, TypeStep, ValueFields } from "./CompleteSteps.jsx";
import {
  INVESTMENTS_PATH, checkRequestedNotice, completeSteps, emptyInvestment, formKindOf, newMoneyNotice, positionBody, previewReady,
  resolveInstitution, validateInstitution, validateInvestmentStep,
} from "./createModel.js";
import { InstitutionStep, NONE_INSTITUTION_KEY } from "./InstitutionStep.jsx";
import { useSaveInvestment } from "./useSaveInvestment.js";

const FLOW = "Informar um investimento";
const TITLES = Object.freeze({ institution: "Onde está o dinheiro?", type: "O que é?", value: "Quanto vale hoje?" });
const termsTitle = (productType) => {
  const kind = formKindOf(productType);
  if (kind === "equity") return "Conte sobre a ação";
  if (kind === "crypto") return "Conte sobre a moeda";
  if (kind === "fund") return productType === "other" ? "Conte sobre o investimento" : "Conte sobre o fundo";
  return `Conte sobre o ${({ cdb: "CDB", lci: "LCI", lca: "LCA", treasury: "Tesouro", debenture: "título", other_fixed_income: "título" })[productType] ?? "título"}`;
};
/** O passo que tem o campo recusado pelo servidor (o 422 volta a pessoa para lá). */
const fieldStep = (field, productType) => (field === "value" || field === "as_of" ? (formKindOf(productType) === "fixed" ? "value" : "terms") : "terms");
const hasBucket = (institution) => (institution?.positions ?? []).some((p) => p.is_bucket && Number(amountOf(p.value) ?? 0) > 0);

/**
 * Cadastro completo de UM investimento (B5 B): tipo → campos do tipo → valor de hoje (renda fixa), com prévia do servidor.
 * `accountId` = a instituição da tela de origem (R-CC2); sem ela o primeiro passo é a escolha da instituição (Q-B5-1).
 * Instituição com valor sem detalhe começa pelo “O que tem aqui?” (R-CC8). Passou do que havia sem detalhe: pergunta de onde
 * veio (P5) antes de gravar.
 */
export function CompleteCreateFlow({ today: todayProp = null, ...props }) {
  const block = useBlockToday(todayProp);
  if (!block.today) return <PendingToday state={block.state} onRetry={block.retry} />;
  return <CompleteContent {...props} today={block.today} />;
}

function CompleteContent({ organizationId, isMobile = false, navigate, router = null, accountId: originAccountId = null, from = null, today }) {
  const base = useOrganizationBaseCurrency(organizationId);
  const clientView = useClientView();
  const firstOrg = useRef(organizationId);
  const [chosen, setChosen] = useState({ accountId: originAccountId, none: false });
  const [institutionForm, setInstitutionForm] = useState({ name: "", selectedKey: null, placeKind: "bank_or_broker" });
  const [suggestions, setSuggestions] = useState([]);
  const [form, setForm] = useState(() => emptyInvestment(today));
  const [stepKey, setStepKey] = useState(originAccountId ? "type" : "institution");
  const [errors, setErrors] = useState({});
  const [leaving, setLeaving] = useState(false);
  const [excess, setExcess] = useState(null);
  const [checking, setChecking] = useState(null);
  const [changing, setChanging] = useState(false);

  useEffect(() => { if (firstOrg.current !== organizationId) navigate(INVESTMENTS_PATH); }, [organizationId, navigate]);

  const accountId = chosen.accountId;
  const institution = useInstitution({ organizationId, accountId });
  const currency = institution.data?.currency ?? base.currency ?? "BRL";
  const shortName = institution.data?.short_name ?? institution.data?.name ?? null;
  // A conta pré-selecionada (`accountId`) não diz de onde a pessoa veio: só `from="account"` volta ao detalhe da conta.
  const cameFromAccount = from === "account" && Boolean(originAccountId);
  const returnPath = cameFromAccount ? `/accounts/${originAccountId}` : INVESTMENTS_PATH;
  const { save, pending, error: saveError } = useSaveInvestment({ organizationId, isMobile, router, arrivePath: returnPath });

  // R-CC8: instituição com dinheiro sem detalhe começa pelo “O que tem aqui?”.
  const bucketRedirect = accountId && institution.status === "ready" && hasBucket(institution.data);
  const idleOrigin = cameFromAccount && accountId === originAccountId ? "?from=account" : "";
  useEffect(() => { if (bucketRedirect) navigate(`/investments/idle/${accountId}${idleOrigin}`); }, [bucketRedirect, accountId, idleOrigin, navigate]);

  const needsInstitution = !originAccountId;
  const flow = completeSteps(form.productType);
  const steps = needsInstitution ? ["institution", ...flow] : flow;
  const current = changing ? "institution" : steps.includes(stepKey) ? stepKey : steps[0];
  const index = changing ? 0 : steps.indexOf(current);
  // Um campo que repete o valor que já tem (o seletor de data confirma ao montar) não apaga o erro vindo do servidor.
  const formRef = useRef(form);
  formRef.current = form;
  const patch = useCallback((changes) => {
    if (Object.keys(changes).every((k) => formRef.current[k] === changes[k])) return;
    setForm((f) => ({ ...f, ...changes }));
    setErrors({});
  }, []);

  // O nome sugerido pelo servidor precisa de um valor: no passo dos campos usa o aplicado só para perguntar (a prévia que aparece vem do valor real).
  const probe = current === "terms" && formKindOf(form.productType) === "fixed" && !form.valueText ? { ...form, valueText: form.appliedText } : form;
  const previewBody = useMemo(() => (
    (current === "terms" || current === "value") && previewReady(probe, { currency }) ? positionBody(probe, { accountId, currency }) : null
  ), [current, probe, accountId, currency]);
  const preview = usePositionPreview({ organizationId, body: previewBody });
  const suggestedName = preview.data?.suggested_name ?? null;
  // Salvar espera a prévia do que está na tela: sem ela cairia o nome sugerido e a checagem do excesso.
  const previewLoading = Boolean(previewBody) && preview.status === "loading";

  const dirty = Boolean(form.appliedText || form.valueText || form.ticker || form.name || institutionForm.name);
  const close = useCallback(() => { if (dirty) setLeaving(true); else navigate(returnPath); }, [dirty, navigate, returnPath]);
  const back = useCallback(() => { if (changing) setChanging(false); else if (index <= 0) close(); else setStepKey(steps[index - 1]); }, [changing, index, steps, close]);

  const next = () => {
    if (current === "institution") {
      if (institutionForm.selectedKey === NONE_INSTITUTION_KEY) { setChosen({ accountId: null, none: true }); setChanging(false); setStepKey("type"); return; }
      const found = validateInstitution(institutionForm);
      const picked = resolveInstitution({ name: institutionForm.name, suggestions: suggestions.filter((s) => s.account_id), selectedKey: institutionForm.selectedKey });
      if (!picked.account_id) found.name = "Informe onde está o dinheiro.";
      if (Object.keys(found).length) { setErrors(found); return; }
      setChosen({ accountId: picked.account_id, none: false });
      setChanging(false);
      setStepKey("type");
      return;
    }
    const found = validateInvestmentStep(current, form, { today, currency });
    if (Object.keys(found).length) { setErrors(found); return; }
    setErrors({});
    setStepKey(steps[index + 1]);
  };

  const sendBody = (answer) => {
    const body = positionBody(form, { accountId, currency, suggestedName });
    return answer ? { ...body, excess_answer: answer } : body;
  };

  const doSave = async (answer = null) => {
    const body = sendBody(answer);
    const out = await save({
      signature: JSON.stringify(body),
      send: (key) => createPosition(organizationId, body, { idempotencyKey: key }),
      handled: (error) => {
        const view = investmentErrorView(error);
        if (view.code === "EXCESS_ANSWER_REQUIRED") return true;
        if (view.field) {
          setErrors({ [view.field]: view.text });
          setStepKey(fieldStep(view.field, form.productType));
          return true;
        }
        return false;
      },
      notice: (response) => {
        const name = response.position?.name ?? "Investimento";
        const inst = response.institution;
        const text = response.check_requested
          ? checkRequestedNotice(name)
          : response.new_money_declared
            ? newMoneyNotice({ name, shortName: inst?.short_name ?? shortName ?? "a instituição", institutionValue: inst?.value, excess: response.new_money_declared })
            : <><strong>{name}</strong>{` entrou em Meus Investimentos: ${fmtMoney(response.position?.value)}`}</>;
        return { id: response.position?.position_id, accountId: inst?.account_id ?? accountId, text };
      },
    });
    if (out.ok) {
      setExcess(null);
      if (out.value.check_requested && accountId) setChecking(accountId);
      else navigate(returnPath);
      return out;
    }
    const prompt = excessPromptFromError(out.error, { currency });
    if (prompt) { setExcess(prompt); }
    return out;
  };

  const submit = async () => {
    const found = validateInvestmentStep(current, form, { today, currency });
    if (Object.keys(found).length) { setErrors(found); return; }
    const over = amountOf(preview.data?.excess);
    if (over != null && Number(over) > 0 && preview.data?.available) {
      setExcess({ sourceBucket: null, available: preview.data.available, value: preview.data.value, excess: preview.data.excess, currency });
      return;
    }
    await doSave(null);
  };

  const answerExcess = async (answer) => {
    const out = await doSave(answer);
    if (!out.ok) throw out.error ?? new Error("save");
  };

  if (checking) {
    return <CheckValueDialog organizationId={organizationId} accountId={checking} isMobile={isMobile} router={router} arrivePath={returnPath} onClose={() => navigate(returnPath)} onSaved={() => navigate(returnPath)} />;
  }
  if (accountId && institution.status === "error") {
    return (
      <CreateShell isMobile={isMobile} flowLabel={FLOW} step={1} total={3} question={TITLES.type} onBack={close} onClose={close} wide>
        <div role="alert" style={{ ...TYPE.rowText, color: T.inkMid, display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start" }}>
          <span>Não foi possível carregar a instituição.</span>
          <Btn variant="outGray" small onClick={institution.retry}>Tentar de novo</Btn>
        </div>
      </CreateShell>
    );
  }
  if (accountId && (institution.status === "loading" || bucketRedirect)) {
    return (
      <CreateShell isMobile={isMobile} flowLabel={FLOW} step={1} total={3} question={TITLES.type} onBack={close} onClose={close} wide>
        <SkelBlock width="100%" height={SPACE[28] * 4} />
      </CreateShell>
    );
  }

  const isLast = index === steps.length - 1;
  const question = current === "terms" ? termsTitle(form.productType) : TITLES[current];
  const primary = isLast
    ? { label: pending ? "Salvando…" : "Salvar investimento", onClick: submit, disabled: pending || previewLoading }
    : { label: "Continuar", onClick: next };

  let body = null;
  if (current === "institution") {
    body = <InstitutionStep organizationId={organizationId} isMobile={isMobile} existingOnly state={institutionForm} errors={errors}
      onChange={(c) => { setInstitutionForm((f) => ({ ...f, ...c })); setErrors({}); }} onSuggestions={setSuggestions} />;
  } else if (current === "type") {
    body = (
      <>
        <WhereLine name={chosen.none ? null : institution.data?.name ?? null} none={chosen.none} isMobile={isMobile} onChange={() => setChanging(true)} />
        <TypeStep form={form} patch={patch} isMobile={isMobile} />
      </>
    );
  } else if (current === "terms") {
    body = (
      <>
        <TermsStep form={form} patch={patch} errors={errors} isMobile={isMobile} currency={currency} today={today} suggestedName={suggestedName} />
        {formKindOf(form.productType) === "equity" ? <PreviewBox form={form} preview={preview.data} currency={currency} today={today} isMobile={isMobile} /> : null}
      </>
    );
  } else {
    body = (
      <>
        <ValueFields form={form} patch={patch} errors={errors} isMobile={isMobile} currency={currency} today={today} autoFocus />
        <PreviewBox form={form} preview={preview.data} currency={currency} today={today} isMobile={isMobile} />
        <RewardLine maturityOn={form.maturityOn} today={today} />
      </>
    );
  }

  return (
    <>
      <CreateShell isMobile={isMobile} flowLabel={FLOW} step={index + 1} total={steps.length} question={question} onBack={back} onClose={close}
        primary={primary} wide busy={pending} error={isLast ? saveError : null}>
        {body}
      </CreateShell>
      {excess ? (
        <ExcessSourceDialog institutionShortName={shortName} available={excess.available} value={excess.value} excess={excess.excess} currency={excess.currency ?? currency}
          audience={clientView.isClientView ? "consultant" : "self"} clientName={clientView.clientFirstName || null} isMobile={isMobile}
          onAnswer={answerExcess} onCancel={() => setExcess(null)} />
      ) : null}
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

/** CC4: “Em **XP Investimentos** · trocar” (a instituição da tela de origem; “trocar” abre o seletor). */
function WhereLine({ name, none, isMobile, onChange }) {
  return (
    <span style={{ ...TYPE.support, color: isMobile ? T.inkLight : T.inkMid }}>
      {none ? "Sem instituição" : <>Em <span style={TYPE.supportStrong}>{name ?? "…"}</span></>}{" · "}
      <button type="button" onClick={onChange} style={{ ...TYPE.link, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer" }}>trocar</button>
    </span>
  );
}
