import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { declareBucket, previewBucketDeclaration, previewPosition } from "../../../../api/portfolio";
import { useFocusTrap } from "../../../components/useFocusTrap.js";
import { Btn } from "../../../components/primitives.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { useMobileTop } from "../../../layouts/mobileChrome.js";
import { INVESTMENT_CLASS_COLOR, RADIUS, SIZE, SPACE, T, TOUCH_TARGET } from "../../../tokens.js";
import { MONEY_SIZES, TYPE } from "../../../typography.js";
import { ConfirmShell } from "../../cardHome/archive/ArchiveCardDialog.jsx";
import { ClientAccountStrip } from "../../clientView/ClientAccountStrip.jsx";
import { useClientView } from "../../clientView/clientViewContext.js";
import { Field, MoneyField, OptionList, TextField } from "../../debts/create/fields.jsx";
import { amountOf, fmtMoney } from "../model/portfolioFormat.js";
import { useInstitution } from "../model/useInstitution.js";
import { CheckValueDialog } from "../shared/CheckValueDialog.jsx";
import { ExcessSourceDialog, excessPromptFromError } from "../shared/ExcessSourceDialog.jsx";
import { investmentErrorView } from "../shared/portfolioNotice.jsx";
import { ValueOriginTag } from "../shared/ValueOriginTag.jsx";
import { TermsStep, TypeSelect } from "./CompleteSteps.jsx";
import {
  INVESTMENTS_PATH, PRODUCT_TYPES, bucketOrigin, checkRequestedNotice, createFieldText, emptyInvestment, excessHint, formKindOf, idleFieldSlot, previewReady, idleQuestion, itemMeta, newMoneyNotice,
  positionBody, prefilledAmount as formatPrefilledAmount, readAmount, readAmountParam, validateInvestmentStep,
} from "./createModel.js";
import { useSaveInvestment } from "./useSaveInvestment.js";
import { useReportUnsaved } from "../shared/unsavedGuard.js";

const DIALOG_Z = 400; // tokens-ok: a mesma camada das janelas de Cartões e Dívidas (CreateShell)
/** Soma de `value` por moeda única, em unidades inteiras (sem float); moedas misturadas ou valor ausente: `null` (nunca zero). */
function sumValues(positions) {
  const values = (positions ?? []).map((p) => p?.value);
  if (!values.length || values.some((v) => amountOf(v) == null)) return null;
  const currencies = new Set(values.map((v) => v.currency));
  if (currencies.size !== 1) return null;
  const SCALE = 8;
  const units = values.reduce((sum, v) => {
    const neg = String(amountOf(v)).startsWith("-");
    const [whole, frac = ""] = String(amountOf(v)).replace("-", "").split(".");
    const n = BigInt(whole + frac.padEnd(SCALE, "0").slice(0, SCALE));
    return sum + (neg ? -n : n);
  }, 0n);
  const abs = (units < 0n ? -units : units).toString().padStart(SCALE + 1, "0");
  const text = `${units < 0n ? "-" : ""}${abs.slice(0, -SCALE)}.${abs.slice(-SCALE)}`;
  return { amount: text, currency: [...currencies][0] };
}
const FIELD_CODES = new Set(["INVESTMENT_FIELD_INVALID", "INVESTMENT_FIELD_REQUIRED", "INVESTMENT_DATE_IN_FUTURE"]);
const positive = (money) => { const a = amountOf(money); return a != null && Number(a) > 0; };

/** Casca do “O que tem aqui?” (OT1, OT12): janela sem progresso no computador, página no celular (barra “‹ … Cancelar”). */
function IdleShell({ isMobile, header, question, support = null, wide, busy, suspended = false, focusKey = null, onClose, onBack = null, footer, error = null, children }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const suspendedRef = useRef(suspended); // uma janela por cima (excesso, descartar, sair) é quem responde ao Esc
  suspendedRef.current = suspended;
  useMobileTop(isMobile ? { title: "", back: { label: "", run: onBack ?? onClose }, action: { label: "Cancelar", run: onClose } } : null);
  useFocusTrap(ref, !isMobile);
  // O foco entra uma vez, ao abrir; o “ocupado” muda a cada gravação e não pode puxar o foco de volta.
  // Ao trocar lista ↔ editor o botão focado some: o foco volta para a janela (um campo focado aqui apagaria o erro que o servidor acabou de mostrar).
  useEffect(() => { if (!isMobile) ref.current?.focus(); }, [isMobile, focusKey]);
  useEffect(() => {
    if (isMobile) return undefined;
    const onKey = (event) => { if (event.key === "Escape" && !busy && !suspendedRef.current) closeRef.current?.(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, isMobile]);

  if (isMobile) {
    return (
      <section data-testid="idle-flow" aria-label={question} style={{ display: "flex", flexDirection: "column", gap: SPACE[14], padding: `${SPACE[4]}px 0 ${SPACE[16]}px`, minHeight: "100%", boxSizing: "border-box" }}>
        <span style={{ ...TYPE.support, color: T.inkGhost }}>{header}</span>
        <h1 style={{ ...TYPE.emptyTitle, margin: 0, color: T.ink }}>{question}</h1>
        <ClientAccountStrip isMobile kind="change" />
        {support ? <span style={{ ...TYPE.support, color: T.inkLight }}>{support}</span> : null}
        {children}
        {error ? <div role="alert" style={{ ...TYPE.note, color: T.redDeep }}>{error}</div> : null}
        <div style={{ marginTop: "auto", paddingTop: SPACE[8] }}>{footer}</div>
      </section>
    );
  }
  return createPortal(
    <div onClick={() => { if (!busy) onClose?.(); }} style={{ position: "fixed", inset: 0, zIndex: DIALOG_Z, background: T.scrim, display: "flex", alignItems: "center", justifyContent: "center", padding: SPACE[16] }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={question} tabIndex={-1} data-testid="idle-flow" onClick={(e) => e.stopPropagation()}
        style={{ background: T.surface, border: `1px solid ${T.border}`, boxShadow: T.drawer, borderRadius: RADIUS.modal, width: wide ? SIZE.dialogWide : SIZE.dialog, maxWidth: "100%", maxHeight: "100%", overflowY: "auto", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: SPACE[14], padding: `${SPACE[20]}px ${SPACE[24]}px`, outline: "none" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ ...TYPE.support, color: T.inkGhost }}>{header}</span>
          <button type="button" aria-label="Fechar" disabled={busy} onClick={onClose}
            style={{ width: TOUCH_TARGET, height: TOUCH_TARGET, margin: `-${SPACE[12]}px -${SPACE[12]}px -${SPACE[12]}px 0`, display: "inline-flex", alignItems: "center", justifyContent: "center", border: 0, background: "transparent", color: T.inkLight, cursor: "pointer" }}>
            <X size={SPACE[16]} aria-hidden="true" />
          </button>
        </div>
        <h2 style={{ ...TYPE.drawerTitle, margin: 0, color: T.ink }}>{question}</h2>
        <ClientAccountStrip isMobile={false} kind="change" style={{ width: "auto", margin: `0 -${SPACE[24]}px`, flexShrink: 0 }} />
        {support ? <span style={{ ...TYPE.support, color: T.inkMid }}>{support}</span> : null}
        {children}
        {error ? <div role="alert" style={{ ...TYPE.note, color: T.redDeep }}>{error}</div> : null}
        {footer}
      </div>
    </div>,
    document.body,
  );
}

/** E6b-p com debounce de 300 ms: “continua sem detalhe”, o disponível e o excesso vêm do servidor; a tela nunca subtrai (R-OT2). */
function useBucketPreview({ organizationId, accountId, body, enabled }) {
  const [state, setState] = useState({ status: "idle", data: null, signature: null });
  const signature = enabled && body ? JSON.stringify(body) : null;
  useEffect(() => {
    if (!signature) { setState({ status: "idle", data: null, signature: null }); return undefined; }
    setState((prev) => (prev.signature === signature && prev.status === "ready" ? prev : { status: "loading", data: null, signature }));
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewBucketDeclaration(organizationId, accountId, JSON.parse(signature), { signal: controller.signal })
        .then((data) => { if (!controller.signal.aborted) setState({ status: "ready", data, signature }); })
        .catch(() => { if (!controller.signal.aborted) setState({ status: "idle", data: null, signature }); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [organizationId, accountId, signature]);
  // No quadro em que o corpo muda a resposta antiga ainda está no estado: ela nunca vale para o corpo novo.
  if (signature && state.signature !== signature) return { status: "loading", data: null };
  return state;
}

/**
 * “O que tem aqui?” (B5 C): a pessoa conta o que é o dinheiro sem detalhe de uma instituição (declara, não opera). Lista os
 * investimentos já informados, “Continua sem detalhe” (do servidor), “O resto está parado mesmo” e, ao salvar, grava tudo por E6b
 * com um Desfazer só. `from` = “account” volta ao detalhe da conta; senão a Meus Investimentos.
 */
export function IdleDeclarationFlow({ organizationId, accountId, isMobile = false, navigate, router = null, from = null, amount = null }) {
  const institution = useInstitution({ organizationId, accountId });
  const clientView = useClientView();
  const firstOrg = useRef(organizationId);
  useEffect(() => { if (firstOrg.current !== organizationId) navigate(INVESTMENTS_PATH); }, [organizationId, navigate]);

  // Depois de gravar, a recarga da instituição já não tem o balde: a tela não some nem redireciona (o “Conferir valor” vive aqui em cima).
  const [settled, setSettled] = useState(null); // null | "checking" | "done"
  const data = institution.data;
  const bucket = (data?.positions ?? []).find((p) => p.is_bucket && positive(p.value)) ?? null;
  const returnPath = from === "account" ? `/accounts/${accountId}` : INVESTMENTS_PATH;
  const noBucket = institution.status === "ready" && !bucket;
  const completeOrigin = from === "account" ? "&from=account" : "";
  useEffect(() => { if (noBucket && !settled) navigate(`/investments/new/complete?account=${encodeURIComponent(accountId)}${completeOrigin}`); }, [noBucket, settled, accountId, completeOrigin, navigate]);

  if (settled === "checking") {
    return <CheckValueDialog organizationId={organizationId} accountId={accountId} isMobile={isMobile} router={router} arrivePath={returnPath} onClose={() => navigate(returnPath)} onSaved={() => navigate(returnPath)} />;
  }
  if (institution.status === "error") {
    return (
      <IdleShell isMobile={isMobile} header="Sem detalhe" question="O que tem aqui?" wide busy={false} onClose={() => navigate(returnPath)} footer={null}>
        <div role="alert" style={{ ...TYPE.rowText, color: T.inkMid, display: "flex", flexDirection: "column", gap: SPACE[8], alignItems: "flex-start" }}>
          <span>Não foi possível carregar o dinheiro parado.</span>
          <Btn variant="outGray" small onClick={institution.retry}>Tentar de novo</Btn>
        </div>
      </IdleShell>
    );
  }
  if (!data || !bucket) {
    return (
      <IdleShell isMobile={isMobile} header="Sem detalhe" question="O que tem aqui?" wide busy={false} onClose={() => navigate(returnPath)} footer={null}>
        <SkelBlock width="100%" height={SPACE[28] * 4} />
      </IdleShell>
    );
  }
  return (
    <IdleContent key={accountId} organizationId={organizationId} accountId={accountId} institution={data} bucket={bucket} isMobile={isMobile} navigate={navigate} router={router}
      returnPath={returnPath} clientView={clientView} amount={amount} onSettled={setSettled} />
  );
}

function IdleContent({ organizationId, accountId, institution, bucket, isMobile, navigate, router, returnPath, clientView, amount = null, onSettled }) {
  const currency = institution.currency;
  const today = institution.today;
  const shortName = institution.short_name ?? institution.name;
  const bucketClass = bucket.asset_class === "unspecified" ? "unspecified" : "idle_cash";
  const [items, setItems] = useState([]); // [{ id, form, value }]
  const [acknowledge, setAcknowledge] = useState(false);
  const [editor, setEditor] = useState(null); // { id|null, step: "kind"|"terms", form, errors }
  const [excess, setExcess] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [discarding, setDiscarding] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const counter = useRef(0);
  // Quem está no editor: a resposta da prévia de uma ação só vale para o editor que a pediu (duplo clique, Voltar no meio).
  const editorSeq = useRef(0);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false); // o estado só chega no próximo quadro; dois cliques seguidos passam por aqui
  const closeEditor = () => { editorSeq.current += 1; setDiscarding(false); setEditor(null); };
  const { save, pending, error: saveError } = useSaveInvestment({ organizationId, isMobile, router, arrivePath: returnPath });

  const itemBodies = useMemo(() => items.map((i) => positionBody(i.form, { includeAccount: false, currency })), [items, currency]);
  // Ação sem código/quantidade/preços, ou renda fixa sem aplicado/data, levaria 422 (INVESTMENT_FIELD_REQUIRED) a cada tecla: só prevê quando o corpo está completo (os outros tipos só leem o “Quanto”).
  const draftBody = editor && readAmount(editor.form.valueText, currency).status === "ok" && (!["equity", "fixed"].includes(formKindOf(editor.form.productType)) || previewReady(editor.form, { currency })) ? positionBody(editor.form, { includeAccount: false, currency }) : null;
  // A prévia não leva `acknowledge_rest`: marcar “O resto está parado mesmo” não muda o que o servidor calcula, e mudar a assinatura recarregaria a prévia (a opção sumiria e o resto viraria “—”).
  const listBody = { source_bucket: bucketClass, items: itemBodies };
  const preview = useBucketPreview({ organizationId, accountId, body: listBody, enabled: items.length > 0 }); // sem itens o servidor recusa (items obrigatório): nada a prever
  const draftPreview = useBucketPreview({
    organizationId, accountId, enabled: Boolean(editor && draftBody),
    body: draftBody ? { source_bucket: bucketClass, items: [...items.filter((i) => i.id !== editor?.id).map((i) => positionBody(i.form, { includeAccount: false, currency })), draftBody], acknowledge_rest: false } : null,
  });

  const rest = preview.data?.bucket_after ?? (items.length === 0 ? preview.data?.available ?? bucket.value : null);
  const available = preview.data?.available ?? bucket.value;
  // Prévia que falhou com itens não diz o resto: vale o balde (a escolha da pessoa nunca vira `false` por uma resposta que não veio).
  const previewFailed = items.length > 0 && preview.status === "idle";
  const hasRest = previewFailed ? positive(bucket.value) : rest != null && positive(rest);
  const informed = preview.data?.items_total ?? null;
  const previewLoading = preview.status === "loading";
  // “O resto está parado mesmo” só existe com sobra: sem ela a marca cai (nunca vai `acknowledge_rest` sem resto).
  useEffect(() => { if (acknowledge && preview.status === "ready" && !hasRest) setAcknowledge(false); }, [acknowledge, preview.status, hasRest]);
  const dirty = items.length > 0 || acknowledge;
  useReportUnsaved(dirty, { title: "Sair sem salvar?", body: "O que você informou não fica salvo.", stay: "Continuar" });
  const close = useCallback(() => { if (dirty) setLeaving(true); else navigate(returnPath); }, [dirty, navigate, returnPath]);

  // `?amount=` é do primeiro item novo; os seguintes nascem com o que falta (a prévia).
  const amountUsed = useRef(false);
  const openNew = () => {
    const fromLink = amountUsed.current ? null : readAmountParam(amount);
    if (fromLink) amountUsed.current = true;
    const prefilledAmount = fromLink ? formatPrefilledAmount(fromLink, currency) : draftPreviewAvailable(preview.data, bucket.value, currency, { hasItems: items.length > 0 });
    editorSeq.current += 1;
    setFieldError(null);
    const form = { ...emptyInvestment(today), valueText: prefilledAmount };
    setEditor({ id: null, step: "kind", form, initial: form, errors: {} });
  };
  const openEdit = (item) => { editorSeq.current += 1; setFieldError(null); setEditor({ id: item.id, step: "kind", form: item.form, initial: item.form, errors: {} }); };
  // Fechar pelo X, Esc ou fundo com o rascunho mexido pergunta antes de descartar (como a lista).
  const requestCloseEditor = () => { if (editor && JSON.stringify(editor.form) !== JSON.stringify(editor.initial)) setDiscarding(true); else closeEditor(); };
  // Um campo que repete o valor que já tem (o seletor de data confirma ao montar/focar) não apaga o erro vindo do servidor.
  const patchEditor = (changes) => setEditor((e) => (Object.keys(changes).every((k) => e.form[k] === changes[k]) ? e : { ...e, form: { ...e.form, ...changes }, errors: {} }));

  const editorNext = async () => {
    const form = editor.form;
    const kind = formKindOf(form.productType);
    const needsName = kind === "fund";
    if (editor.step === "kind") {
      const errors = {};
      if (kind !== "equity") {
        const typed = readAmount(form.valueText, currency);
        if (typed.status === "empty") errors.value = "Informe quanto.";
        else if (typed.status === "invalid" || (typed.status === "ok" && !(Number(typed.decimal) > 0))) errors.value = "Confira este campo.";
      }
      if (needsName && !form.name.trim()) errors.name = "Informe o nome.";
      if (Object.keys(errors).length) { setEditor((e) => ({ ...e, errors })); return; }
      setEditor((e) => ({ ...e, step: "terms", errors: {} }));
      return;
    }
    const errors = validateInvestmentStep("terms", form, { today, currency });
    delete errors.name; delete errors.value; // o nome e o “Quanto” são do passo anterior
    if (Object.keys(errors).length) { setEditor((e) => ({ ...e, errors })); return; }
    if (addingRef.current) return;
    const seq = editorSeq.current;
    const editingId = editor.id;
    let value = { amount: readAmount(form.valueText, currency).decimal, currency };
    if (kind === "equity") {
      // O valor da ação é do servidor (quantidade × preço de hoje): a lista mostra o que ele calculou.
      addingRef.current = true;
      setAdding(true);
      try {
        const res = await previewPosition(organizationId, positionBody(form, { accountId, currency }));
        value = res.value;
      } catch { value = null; }
      addingRef.current = false;
      setAdding(false);
      if (seq !== editorSeq.current) return; // o editor mudou ou fechou enquanto o servidor respondia
    }
    const id = editingId ?? `item-${++counter.current}`;
    setItems((prev) => (editingId ? prev.map((i) => (i.id === id ? { id, form, value } : i)) : [...prev, { id, form, value }]));
    closeEditor();
  };

  // O servidor não diz qual item errou: com um só, abre o editor dele no campo; com vários, o texto do erro fica na linha de baixo.
  const showFieldError = (view) => {
    setExcess(null); // o campo recusado precisa estar à vista, não atrás da pergunta do excesso
    const only = items.length === 1 ? items[0] : null;
    const slot = only ? idleFieldSlot(view.field, only.form.productType) : null;
    if (!only || !slot) { setFieldError(createFieldText(view)); return; }
    editorSeq.current += 1;
    setEditor({ id: only.id, step: slot.step, form: only.form, initial: only.form, errors: { [slot.key]: createFieldText(view) } });
  };

  const sendBody = (answer) => ({ ...listBody, acknowledge_rest: acknowledge && hasRest, ...(answer ? { excess_answer: answer } : null) });
  const doSave = async (answer = null) => {
    setFieldError(null);
    const body = sendBody(answer);
    const out = await save({
      signature: JSON.stringify(body),
      send: async (key) => {
        const response = await declareBucket(organizationId, accountId, body, { idempotencyKey: key });
        onSettled(response?.check_requested ? "checking" : "done"); // antes da recarga que `save` dispara: o balde some dali em diante
        return response;
      },
      handled: (error) => {
        const view = investmentErrorView(error);
        if (view.code === "EXCESS_ANSWER_REQUIRED") return true;
        if (view.field && FIELD_CODES.has(view.code)) { showFieldError(view); return true; }
        return false;
      },
      notice: (response) => {
        const positions = response.positions ?? [];
        const inst = response.institution;
        let text;
        if (response.check_requested) text = checkRequestedNotice(positions[0]?.name ?? "Investimento");
        else if (response.new_money_declared) text = newMoneyNotice({ name: positions[0]?.name ?? "Investimento", shortName, institutionValue: inst?.value, excess: response.new_money_declared });
        else if (positions.length === 1) text = <><strong>{positions[0].name}</strong>{` entrou em Meus Investimentos: ${fmtMoney(positions[0].value)}`}</>;
        else if (positions.length > 1) text = `${positions.length} investimentos entraram em Meus Investimentos: ${fmtMoney(sumValues(positions) ?? informed)}`;
        else text = `Dinheiro parado confirmado em ${shortName}.`;
        return { id: response.batch_id, accountId, text };
      },
    });
    if (out.ok) {
      setExcess(null);
      if (!out.value.check_requested) navigate(returnPath);
      return out;
    }
    const prompt = excessPromptFromError(out.error, { currency });
    if (prompt) setExcess(prompt);
    return out;
  };
  const submit = async () => {
    if (previewLoading) return;
    if (preview.data?.exceeds && preview.data.excess) {
      setExcess({ sourceBucket: bucketClass, available: preview.data.available, value: preview.data.items_total, excess: preview.data.excess, currency });
      return;
    }
    await doSave(null);
  };
  const answerExcess = async (answer) => {
    const out = await doSave(answer);
    if (!out.ok) throw out.error ?? new Error("save");
  };

  const childOpen = Boolean(excess || discarding || leaving);
  const question = idleQuestion({ bucketClass, value: bucket.value, institutionShortName: shortName });
  const origin = bucketOrigin(bucket.bucket_detail, { today, pendingCount: institution.pending_new_money?.items?.length ?? 1 });
  const dialogs = (
    <>
      {excess ? (
        <ExcessSourceDialog institutionShortName={shortName} available={excess.available} value={excess.value} excess={excess.excess} currency={excess.currency ?? currency}
          acknowledged={Boolean(bucket.bucket_detail?.acknowledged)} audience={clientView.isClientView ? "consultant" : "self"} clientName={clientView.clientFirstName || null}
          isMobile={isMobile} onAnswer={answerExcess} onCancel={() => setExcess(null)} />
      ) : null}
      {discarding ? (
        <ConfirmShell title="Descartar este investimento?" isMobile={isMobile} onClose={() => setDiscarding(false)}>
          <span style={{ ...TYPE.rowText, color: T.inkMid }}>O que você preencheu aqui não fica salvo.</span>
          <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", justifyContent: "flex-end", gap: SPACE[8] }}>
            <Btn variant="secondary" size={isMobile ? "xl" : "lg"} onClick={() => setDiscarding(false)}>Continuar editando</Btn>
            <Btn variant="dark" size={isMobile ? "xl" : "lg"} onClick={closeEditor}>Descartar</Btn>
          </div>
        </ConfirmShell>
      ) : null}
      {leaving ? (
        <ConfirmShell title="Sair sem salvar?" isMobile={isMobile} onClose={() => setLeaving(false)}>
          <span style={{ ...TYPE.rowText, color: T.inkMid }}>O que você informou não fica salvo.</span>
          <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", justifyContent: "flex-end", gap: SPACE[8] }}>
            <Btn variant="secondary" size={isMobile ? "xl" : "lg"} onClick={() => setLeaving(false)}>Continuar</Btn>
            <Btn variant="dark" size={isMobile ? "xl" : "lg"} onClick={() => navigate(returnPath)}>Sair</Btn>
          </div>
        </ConfirmShell>
      ) : null}
    </>
  );

  if (editor) {
    const kind = formKindOf(editor.form.productType);
    const isKind = editor.step === "kind";
    const draftExcess = draftPreview.data?.excess ?? null;
    return (
      <>
        <IdleShell isMobile={isMobile} wide={false} busy={false} suspended={childOpen} focusKey={`${editor.id}:${editor.step}`} onClose={requestCloseEditor} onBack={() => (isKind ? requestCloseEditor() : setEditor((e) => ({ ...e, step: "kind" })))}
          header={isMobile ? "Novo investimento · sai do valor sem detalhe" : `${question} · novo investimento`} question={isKind ? "Informar outro investimento" : termsHeading(editor.form.productType)}
          support={isMobile && isKind ? `${fmtMoney(available)} disponíveis do valor sem detalhe.` : null}
          footer={(
            <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", justifyContent: "space-between", gap: SPACE[8] }}>
              {isMobile ? null : <Btn variant="ghost" size="md" onClick={() => (isKind ? requestCloseEditor() : setEditor((e) => ({ ...e, step: "kind" })))}>‹ Voltar</Btn>}
              <Btn variant="dark" size={isMobile ? "xl" : "md"} full={isMobile} disabled={adding} onClick={editorNext}>{isKind ? "Continuar" : "Incluir"}</Btn>
            </div>
          )}>
          {isKind ? (
            <div style={{ display: "flex", flexDirection: "column", gap: SPACE[14] }}>
              {isMobile ? null : (
                <div style={{ display: "flex", alignItems: "center", gap: SPACE[8] }}>
                  <ValueOriginTag kind="idle" label="sai do valor sem detalhe" />
                  <span style={{ ...TYPE.support, color: T.inkGhost }}>{fmtMoney(available)} disponíveis</span>
                </div>
              )}
              <TypeSelect form={editor.form} patch={patchEditor} isMobile={isMobile} />
              {kind === "equity" ? null : (
                <Field label="Quanto" htmlFor="idle-quanto" error={editor.errors.value} help={isMobile ? "Preenchido com o que falta." : "Preenchido com o que falta. Pode diminuir."}>
                  <MoneyField id="idle-quanto" isMobile={isMobile} currency={currency} value={editor.form.valueText} invalid={Boolean(editor.errors.value)} onChange={(v) => patchEditor({ valueText: v })} />
                </Field>
              )}
              {draftExcess && positive(draftExcess) ? <span data-spec="OT-excess" style={{ ...TYPE.support, color: T.inkMid }}>{excessHint(draftExcess, currency)}</span> : null}
              <Field label="Nome" htmlFor="idle-name" error={editor.errors.name}>
                <TextField id="idle-name" isMobile={isMobile} placeholder="Ex.: LCI 95% do CDI" value={editor.form.name} invalid={Boolean(editor.errors.name)} onChange={(v) => patchEditor({ name: v, nameTouched: true })} />
              </Field>
            </div>
          ) : (
            <TermsStep form={editor.form} patch={patchEditor} errors={editor.errors} isMobile={isMobile} currency={currency} today={today} hideName hideValue />
          )}
        </IdleShell>
        {dialogs}
      </>
    );
  }

  const informedLine = items.length ? `Já informado · ${fmtMoney(informed)} de ${fmtMoney(available)}` : null;
  const restLabel = bucket.bucket_detail?.acknowledged ? "Continua parado" : "Continua sem detalhe";
  const footer = (
    <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", justifyContent: "space-between", gap: SPACE[8] }}>
      {isMobile ? null : <Btn variant="ghost" size="md" disabled={pending} onClick={close}>Agora não</Btn>}
      <Btn variant="dark" size={isMobile ? "xl" : "md"} full={isMobile} disabled={pending || !dirty || previewLoading} onClick={submit}>{pending ? "Salvando…" : "Salvar"}</Btn>
    </div>
  );
  const list = (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
      {informedLine ? <span style={{ ...TYPE.kpiLabelMobile, color: T.inkLight }}>{informedLine}</span> : null}
      {items.map((item) => (
        <ItemRow key={item.id} item={item} isMobile={isMobile} onEdit={() => openEdit(item)} />
      ))}
      <Btn variant="outGray" size={isMobile ? "xl" : "md"} full disabled={items.length > 0 && previewLoading} onClick={openNew}>+ Informar outro investimento</Btn>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACE[12], padding: `${SPACE[8]}px 0` }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: SPACE[12] }}>
          <span aria-hidden="true" style={{ width: SIZE.swatchMd, height: SIZE.swatchMd, borderRadius: RADIUS.swatch, border: `1.5px solid ${T.inkFaint}`, boxSizing: "border-box" }} />
          <span style={{ ...TYPE.rowTextSheet, color: T.inkMid }}>{restLabel}</span>
        </span>
        <span style={{ ...TYPE.rowName, color: T.ink }}>{fmtMoney(rest)}</span>
      </div>
    </div>
  );
  return (
    <>
      <IdleShell isMobile={isMobile} wide busy={pending} suspended={childOpen} focusKey="list" onClose={close} header={`${institution.name} · sem detalhe`} question={question}
        support={isMobile ? <>O total de {shortName} continua <span style={{ whiteSpace: "nowrap" }}>{fmtMoney(institution.value)}</span>.</> : <>Conte o que você fez com esse dinheiro no app. Total de {shortName} continua <span style={{ ...TYPE.supportStrong, whiteSpace: "nowrap" }}>{fmtMoney(institution.value)}</span>.</>}
        footer={footer} error={fieldError ?? saveError}>
        {isMobile ? <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.card, padding: `${SPACE[4]}px ${SPACE[14]}px ${SPACE[12]}px` }}>{list}</div> : list}
        {hasRest ? (
          <OptionList ariaLabel="O resto está parado mesmo" value={acknowledge ? "rest" : null} onChange={() => setAcknowledge((v) => !v)}
            options={[{ key: "rest", label: "O resto está parado mesmo", hint: isMobile ? "fica como dinheiro parado, sem aviso" : `fica como dinheiro parado em ${shortName}, sem aviso` }]} />
        ) : null}
        {origin ? <span style={{ ...TYPE.support, color: T.inkGhost }}>{origin}</span> : null}
      </IdleShell>
      {dialogs}
    </>
  );
}

const termsHeading = (productType) => (formKindOf(productType) === "equity" ? "Conte sobre a ação" : formKindOf(productType) === "fixed" ? `Conte sobre o ${PRODUCT_TYPES[productType]?.label ?? "título"}` : "Conte sobre o investimento");

/** O “Quanto” do item novo nasce com o que falta (R-OT3): `bucket_after` do servidor (com os itens já incluídos), senão o `available`. */
function draftPreviewAvailable(preview, bucketValue, currency, { hasItems = false } = {}) {
  // Com itens, só o `bucket_after` (do servidor, para os itens de agora) diz o que falta: sem ele o campo nasce vazio, nunca com o balde inteiro.
  const amount = hasItems ? amountOf(preview?.bucket_after) : amountOf(preview?.bucket_after ?? preview?.available ?? bucketValue);
  // Balde coberto: nada falta, o campo nasce vazio (nunca “0,00”, que se salvaria como zero).
  return Number(amount) > 0 ? formatPrefilledAmount(amount, currency) : "";
}

function ItemRow({ item, isMobile, onEdit }) {
  const type = PRODUCT_TYPES[item.form.productType];
  const name = item.form.name || item.form.ticker || type?.label || "Investimento";
  return (
    <div data-testid="idle-item" onClick={isMobile ? onEdit : undefined}
      style={{ display: "grid", gridTemplateColumns: isMobile ? "10px 1fr auto 14px" : "10px 1fr auto auto", alignItems: "center", gap: SPACE[12], minHeight: 56, padding: `${SPACE[8]}px 0`, borderBottom: `1px solid ${T.grayLight}`, boxSizing: "border-box", cursor: isMobile ? "pointer" : "default" }}>
      <span aria-hidden="true" style={{ width: SIZE.swatchMd, height: SIZE.swatchMd, borderRadius: RADIUS.swatch, background: INVESTMENT_CLASS_COLOR[type?.group] ?? T.categoryNeutral }} />
      <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <span style={{ ...TYPE.rowName, color: T.ink }}>{name}</span>
        <span style={{ ...TYPE.rowMeta, color: T.inkGhost }}>{itemMeta(item.form.productType)}</span>
      </span>
      <span style={{ ...MONEY_SIZES.row, color: T.ink }}>{fmtMoney(item.value)}</span>
      {isMobile ? <span aria-hidden="true" style={{ color: T.inkGhost }}>›</span> : (
        <button type="button" aria-label={`Editar ${name}`} onClick={onEdit} style={{ ...TYPE.link, color: T.blue, background: "none", border: 0, padding: 0, cursor: "pointer" }}>Editar</button>
      )}
    </div>
  );
}
