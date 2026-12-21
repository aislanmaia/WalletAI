import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createAccount, deactivateAccount, listAccounts } from "../../../../api/accounts";
import { fulfillSuggestion } from "../../../../api/portfolioSuggestions";
import { previewPosition } from "../../../../api/portfolio";
import { newIdempotencyKey } from "../../../../api/idempotency";
import { newUndoKey, replayUndo } from "../../../../api/debts";
import { LocaleDatePicker } from "../../../components/LocaleDatePicker.jsx";
import { Btn, Select } from "../../../components/primitives.jsx";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { CONTROL_H, PILL_PAD, RADIUS, SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { useClientView } from "../../clientView/clientViewContext.js";
import { Field, MoneyField, TextField } from "../../debts/create/fields.jsx";
import { CLASS_LABELS } from "../create/createModel.js";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { DialogFrame, moneyFieldText, toDecimal } from "../shared/CheckValueDialog.jsx";
import { ExcessSourceDialog, excessPromptFromError } from "../shared/ExcessSourceDialog.jsx";
import { investmentErrorView, showPortfolioNotice } from "../shared/portfolioNotice.jsx";
import { LeaveConfirm } from "./SuggestFormDialog.jsx";
import { CREATE_ACCOUNT, GONE_NOTICE, cardView, createAccountBody, createAccountOption, matchInstitution, matchInvestmentAccount, effectView, fulfillBody, noticeText, respondFailure } from "./suggestionModel.js";

// O tipo do investimento só entra na PRÉVIA do efeito (E7 pede `product_type`); a gravação deixa o servidor completar (R-S4).
const PREVIEW_PRODUCT = Object.freeze({ fixed_income: "other_fixed_income", equity: "stock", fund: "fund", crypto: "crypto" });

/**
 * “Fiz este investimento” (B15 SC20–SC28): a janela enxuta (Q-B15-8), pré-preenchida pela sugestão. Grava por E19d só o que a
 * pessoa confirmou: o valor INFORMADO e a data (nunca o sugerido) e, se trocou, o nome e a instituição (R-S4, R-SC3). Valor acima do
 * parado: a resposta 422 `EXCESS_ANSWER_REQUIRED` abre “De onde veio o resto?” e a escolha reenvia (R-C11). A frase do efeito
 * (SC27) vem da prévia E7 do servidor; sem `bucket_after`, sem frase.
 */
export function SuggestionDoneDialog({ organizationId, card, institutions = [], today, isMobile = false, router = null, arrivePath = null, onClose, onGone = null, onDone = null, onUndone = null }) {
  const clientView = useClientView();
  const view = cardView(card, { institutions, today });
  // Instituição da sugestão que a cliente já tem (ou nome livre que já é uma instituição dela): vem escolhida. Senão “Onde” começa vazio.
  const initialWhere = card?.account_id && institutions.some((i) => i.account_id === card.account_id)
    ? card.account_id
    : (card?.account_id ? "" : (matchInstitution(card?.institution_name, institutions)?.account_id ?? ""));
  // Contas da cliente (a consulta que o app já tem): uma conta de investimento/cripto com o nome livre, mesmo sem declaração, é a escolhida
  // e a opção de criar some. Enquanto a consulta não volta, não se oferece criar (evita duplicar); se ela falhar, não dá para verificar e se oferece.
  const [accounts, setAccounts] = useState(null);
  const [baseWhere, setBaseWhere] = useState(initialWhere);
  const [baseAsOf, setBaseAsOf] = useState(today ?? null);
  const known = card?.account_id ? null : matchInvestmentAccount(card?.institution_name, accounts);
  const extra = known && !institutions.some((i) => i.account_id === known.id)
    ? { account_id: known.id, name: known.name, currency: known.currency }
    : null;
  const createOption = accounts == null ? null : createAccountOption(card, institutions, accounts);
  const initialCurrency = institutions.find((i) => i.account_id === initialWhere)?.currency ?? card?.amount?.currency ?? "BRL";
  const initial = useMemo(() => ({ name: card?.name ?? "", where: initialWhere, value: moneyFieldText(card?.amount, initialCurrency), asOf: today }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [form, setForm] = useState(initial);
  useEffect(() => {
    if (card?.account_id) { setAccounts([]); return undefined; }
    let alive = true;
    listAccounts(organizationId).then((list) => { if (alive) setAccounts(list); }).catch(() => { if (alive) setAccounts([]); });
    return () => { alive = false; };
  }, [organizationId, card?.account_id]);
  // `today` pode chegar depois da abertura (a leitura da tela ainda estava vindo): a data da janela passa a ser hoje, se ninguém mexeu nela.
  useEffect(() => {
    if (!today) return;
    setBaseAsOf((prev) => prev ?? today);
    setForm((prev) => (prev.asOf ? prev : { ...prev, asOf: today }));
  }, [today]);
  useEffect(() => {
    if (!known) return;
    setBaseWhere((prev) => (prev === "" ? known.id : prev));
    setForm((prev) => (prev.where === "" ? { ...prev, where: known.id } : prev));
  }, [known?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [excess, setExcess] = useState(null);
  const [effect, setEffect] = useState(null);
  const keyRef = useRef({ signature: null, key: null });
  const savingRef = useRef(false);
  const createdRef = useRef(null); // a conta criada nesta janela: “Fiz” que falha e tenta de novo reusa, nunca cria outra

  const chosen = institutions.find((i) => i.account_id === form.where) ?? null;
  const target = chosen ?? (extra && form.where === extra.account_id ? extra : null);
  const creating = form.where === CREATE_ACCOUNT && Boolean(createOption);
  const currency = target?.currency ?? initialCurrency;
  const dirty = form.name !== initial.name || form.where !== baseWhere || form.value !== initial.value || form.asOf !== baseAsOf;
  const decimal = toDecimal(form.value, currency);

  // SC27: o efeito vem do servidor (E7 com o mesmo investimento); só no computador (SC-M4 não tem a linha).
  useEffect(() => {
    setEffect(null);
    if (isMobile || !chosen || decimal == null || !(Number(decimal) > 0) || !PREVIEW_PRODUCT[card?.asset_class]) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewPosition(organizationId, { account_id: chosen.account_id, product_type: PREVIEW_PRODUCT[card.asset_class], name: form.name, value: decimal, as_of: form.asOf }, { signal: controller.signal })
        .then((res) => { if (!controller.signal.aborted) setEffect(effectView({ institution: chosen, bucketAfter: res?.bucket_after ?? null, assetClass: card.asset_class })); })
        .catch(() => { if (!controller.signal.aborted) setEffect(null); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [isMobile, chosen?.account_id, decimal, form.asOf, form.name, organizationId, card?.asset_class]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = useCallback((patch) => { setErrors({}); setForm((prev) => ({ ...prev, ...patch })); }, []);
  // A conta que ESTA janela criou e que não chegou a receber o “Fiz” (retirada, erro e saiu): sai junto. Nunca uma conta que já existia.
  const releaseCreated = () => {
    const id = createdRef.current;
    createdRef.current = null;
    if (id) deactivateAccount(id, organizationId).catch(() => {});
  };
  const leave = () => { releaseCreated(); onClose?.(); };
  const requestClose = () => { if (dirty) setLeaving(true); else leave(); };

  const validate = () => {
    const found = {};
    if (!form.name.trim()) found.name = "Informe o nome.";
    if (!target && !creating) found.where = "Informe onde está o dinheiro.";
    if (decimal == null || !(Number(decimal) > 0)) found.value = "Informe quanto você aplicou.";
    if (!form.asOf) found.as_of = "Informe a data.";
    else if (today && form.asOf > today) found.as_of = "A data não pode ser depois de hoje.";
    return found;
  };

  /** Envia; `excessAnswer` vem da pergunta “De onde veio o resto?”. Lança o erro para quem chamou mostrar onde couber. */
  const send = async (excessAnswer = null) => {
    // Nada é criado nem enviado sem um corpo válido (valor e data): a conta nova só nasce se o “Fiz” pode seguir.
    if (!fulfillBody({ value: form.value, asOf: form.asOf, currency, changes: {}, excessAnswer })) { const failure = new Error("invalid"); failure.invalidBody = true; throw failure; }
    const changes = {};
    if (form.name.trim() !== initial.name) changes.name = form.name.trim();
    if (creating) {
      if (!createdRef.current) {
        try {
          const account = await createAccount(organizationId, createAccountBody({ name: createOption.name, assetClass: card.asset_class, currency: initialCurrency }));
          createdRef.current = account?.id ?? null;
        } catch (cause) {
          const failure = new Error("create-account");
          failure.createAccountFailed = true;
          failure.cause = cause;
          throw failure;
        }
        if (!createdRef.current) { const failure = new Error("create-account"); failure.createAccountFailed = true; throw failure; }
      }
      changes.account_id = createdRef.current;
    } else if (form.where !== (card?.account_id ?? "")) changes.account_id = form.where; // o que a sugestão já traz fica com o servidor
    const body = fulfillBody({ value: form.value, asOf: form.asOf, currency, changes, excessAnswer });
    if (!body) { const failure = new Error("invalid"); failure.invalidBody = true; throw failure; }
    const signature = JSON.stringify(body);
    if (keyRef.current.signature !== signature) keyRef.current = { signature, key: newIdempotencyKey() };
    const res = await fulfillSuggestion(organizationId, card.suggestion_id, body, { idempotencyKey: keyRef.current.key });
    keyRef.current = { signature: null, key: null };
    notifyPortfolioChanged(organizationId, { accountId: target?.account_id ?? null });
    // Desfazer volta ao estado de antes: se ESTE “Fiz” criou a conta, ela sai junto, depois que o servidor desfez (nunca uma conta que já existia).
    const createdHere = creating ? createdRef.current : null;
    const undoKey = res?.undo && createdHere ? newUndoKey() : null;
    const undo = undoKey
      ? { run: async () => { await replayUndo(organizationId, res.undo, { idempotencyKey: undoKey }); await deactivateAccount(createdHere, organizationId).catch(() => {}); } }
      : (res?.undo ?? null);
    showPortfolioNotice({ id: `suggestion-done:${card.suggestion_id}`, text: noticeText("fulfilled", { card }), undo, organizationId, accountId: target?.account_id ?? null, isMobile, router, arrivePath, onUndone });
    onDone?.(res);
    onClose?.();
  };

  const gone = () => {
    releaseCreated();
    notifyPortfolioChanged(organizationId, {});
    showPortfolioNotice({ id: `suggestion-gone:${card.suggestion_id}`, text: GONE_NOTICE, isMobile, router, arrivePath });
    onGone?.();
    onClose?.();
  };

  const submit = async () => {
    if (savingRef.current) return;
    const found = validate();
    if (Object.keys(found).length) { setErrors(found); return; }
    savingRef.current = true;
    setSaving(true);
    try {
      await send();
    } catch (error) {
      const prompt = error?.createAccountFailed ? null : excessPromptFromError(error, { currency });
      if (error?.invalidBody) setErrors({ general: "Confira o valor e a data." });
      else if (error?.createAccountFailed) setErrors({ where: `Não foi possível criar a conta ${createOption?.name}. Tente de novo.` });
      else if (prompt) setExcess(prompt);
      else if (respondFailure(error).gone) gone();
      else {
        const shown = investmentErrorView(error, { today });
        const field = ["value", "as_of", "name"].includes(shown.field) ? shown.field : "general";
        setErrors({ [field]: shown.text });
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const answerExcess = async (key) => {
    try {
      await send(key);
    } catch (error) {
      if (respondFailure(error).gone) { gone(); return; }
      throw error;
    }
  };

  const footer = (
    <>
      <Btn variant="outGray" size={isMobile ? "xl" : "md"} disabled={saving} onClick={requestClose}>Cancelar</Btn>
      <Btn variant="dark" size={isMobile ? "xl" : "md"} full={isMobile} disabled={saving} onClick={submit}>Salvar</Btn>
    </>
  );
  const fieldHeight = isMobile ? CONTROL_H.xl : CONTROL_H.lg;
  const selectStyle = { ...(isMobile ? TYPE.inputMobile : TYPE.input), width: "100%", height: fieldHeight, boxSizing: "border-box" };
  const origin = isMobile
    ? `Da sugestão de ${view.badge}. Troque o que for diferente do que você fez.`
    : `Da sugestão de ${view.badge}: ${view.title}${view.where ? ` ${view.where}` : ""}. Confira e troque o que for diferente do que você fez.`;

  return (
    <>
      <DialogFrame title="Fiz este investimento" subtitle="Informar um investimento" ariaLabel="Fiz este investimento" onClose={requestClose} isMobile={isMobile} mobile="screen" busy={saving} footer={footer}>
        <div style={{ ...TYPE.support, background: T.purpleLight, color: T.purpleDark, borderRadius: RADIUS.panel, padding: `${SPACE[12]}px ${SPACE[14]}px` }}>{origin}</div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: SPACE[10] }}>
          {isMobile ? null : (
            <Field label="Tipo" htmlFor="done-type">
              <Select id="done-type" value={card?.asset_class ?? ""} disabled onChange={() => {}} style={selectStyle}>
                <option value={card?.asset_class ?? ""}>{CLASS_LABELS[card?.asset_class] ?? ""}</option>
              </Select>
            </Field>
          )}
          <Field label="Nome" htmlFor="done-name" error={errors.name}>
            <TextField id="done-name" value={form.name} isMobile={isMobile} disabled={saving} invalid={Boolean(errors.name)} onChange={(name) => change({ name })} />
          </Field>
        </div>
        <Field label="Onde" htmlFor="done-where" error={errors.where}>
          <Select id="done-where" value={form.where} disabled={saving} onChange={(e) => change({ where: e.target.value })} style={selectStyle}>
            <option value="">Escolha onde</option>
            {institutions.map((i) => <option key={i.account_id} value={i.account_id}>{i.name}</option>)}
            {extra ? <option value={extra.account_id}>{extra.name}</option> : null}
            {createOption ? <option value={CREATE_ACCOUNT}>{createOption.label}</option> : null}
          </Select>
        </Field>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: SPACE[10] }}>
          <Field label="Quanto você aplicou?" htmlFor="done-value" help={`Sugestão: ${view.amount}.`} error={errors.value}>
            <MoneyField id="done-value" value={form.value} currency={currency} isMobile={isMobile} disabled={saving} autoFocus invalid={Boolean(errors.value)} placeholder={`${currencyInfo(currency).symbol} 0,00`} onChange={(value) => change({ value })} />
          </Field>
          <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
            <label htmlFor="done-date" style={{ ...TYPE.link, color: T.ink }}>Em que data?</label>
            <div style={{ display: "flex", alignItems: "center", gap: SPACE[8] }}>
              <LocaleDatePicker id="done-date" ariaLabel="Em que data?" value={form.asOf} onChange={(asOf) => change({ asOf })} max={today} disabled={saving} variant={isMobile ? "mobile" : "desktop"} popoverMode="expand" />
              {form.asOf === today ? <span style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, borderRadius: RADIUS.pill, padding: PILL_PAD }}>hoje</span> : null}
            </div>
            {errors.as_of ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.as_of}</span> : null}
          </div>
        </div>
        {effect ? (
          <div style={{ ...TYPE.support, color: T.inkMid }}>
            {effect.lead}<strong style={{ ...TYPE.supportStrong, color: T.ink }}>{effect.strong}</strong>{effect.tail}
          </div>
        ) : null}
        {errors.general ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.general}</div> : null}
        {leaving ? <LeaveConfirm onStay={() => setLeaving(false)} onLeave={leave} stay="Continuar editando" /> : null}
      </DialogFrame>
      {excess ? (
        <ExcessSourceDialog
          institutionShortName={target?.short_name ?? target?.name ?? (creating ? createOption?.name : null) ?? null} available={excess.available} value={excess.value} excess={excess.excess} currency={currency}
          audience={clientView.isClientView ? "consultant" : "self"} clientName={clientView.clientFirstName ?? null} isMobile={isMobile}
          onAnswer={answerExcess} onCancel={() => setExcess(null)}
        />
      ) : null}
    </>
  );
}
