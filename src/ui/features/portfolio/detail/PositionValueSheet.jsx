import React, { useEffect, useMemo, useRef, useState } from "react";

import { addValuation, previewPosition } from "../../../../api/portfolio";
import { newIdempotencyKey } from "../../../../api/idempotency";
import { LocaleDatePicker } from "../../../components/LocaleDatePicker.jsx";
import { Btn } from "../../../components/primitives.jsx";
import { currencyInfo } from "../../../money/currencyRegistry.js";
import { moneyInputStatus } from "../../../money/moneyInput.js";
import { PILL_PAD, RADIUS, SIZE, SPACE, T } from "../../../tokens";
import { TYPE } from "../../../typography";
import { Field, MoneyField, TextField } from "../../debts/create/fields.jsx";
import { fmtMoney, amountOf } from "../model/portfolioFormat.js";
import { notifyPortfolioChanged } from "../model/portfolioInvalidation.js";
import { DialogFrame, checkDateError, toDecimal } from "../shared/CheckValueDialog.jsx";
import { investmentErrorView, showPortfolioNotice } from "../shared/portfolioNotice.jsx";
import { readUnitPrice, sheetCopy } from "./investmentDetailModel.js";

const GENERIC = "Não foi possível salvar. Tente de novo.";
const FIELD_OF = { value: "value", unit_price: "value", as_of: "as_of" };

/** A data mínima da folha: a de hoje para trás, nunca antes da última avaliação deste investimento (R-CF17). */
const lastValuationOn = (position) => (position.valuations ?? []).map((v) => v.as_of).filter(Boolean).sort().at(-1) ?? position.valued_on ?? null;

/**
 * A folha “Valor de hoje deste investimento” (DI15, P11; ação/cripto: “Preço de hoje”). Molde `CheckValueDialog` sem a
 * pergunta “colocou ou tirou”. Grava por E10 (`value` ou `unit_price`, `as_of`) com `Idempotency-Key`; o valor da instituição
 * NÃO muda (R-H11). Ação/cripto mostra a quantidade e o valor que o SERVIDOR calcula na prévia (E7): a prévia sai na hora
 * em que o preço muda (nunca mostra o valor de um preço já trocado). Erros 422 aparecem no campo certo (A8). Depois de salvar:
 * “Valor salvo” com Desfazer (o `undo` da resposta).
 */
export function PositionValueSheet({ organizationId, position, today, isMobile = false, onClose, onSaved = null, router = null, arrivePath = null }) {
  const copy = useMemo(() => sheetCopy(position), [position]);
  const currency = position.currency ?? position.value?.currency ?? "BRL";
  const lastOn = lastValuationOn(position);
  const [text, setText] = useState("");
  const [asOf, setAsOf] = useState(today);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const keyRef = useRef(null);
  // Ação/cripto: o preço mantém as casas que a API aceita (0,000123); dinheiro de conferência segue as casas da moeda.
  const decimal = copy.market ? readUnitPrice(text).decimal : toDecimal(text, currency);

  // Prévia do valor (E7) só para ação/cripto. O preço trocou → a velha sai NA HORA e a nova espera 250 ms.
  useEffect(() => {
    setPreview(null);
    if (!copy.market || decimal == null) return undefined;
    const controller = new AbortController();
    const c = position.conditions ?? {};
    const body = {
      account_id: position.account_id ?? undefined, currency, product_type: c.product_type ?? position.product_type, ticker: c.ticker ?? undefined,
      quantity: c.quantity ?? undefined, average_price: amountOf(c.average_price) ?? undefined, unit_price: decimal, as_of: asOf,
    };
    const timer = setTimeout(() => {
      previewPosition(organizationId, body, { signal: controller.signal })
        .then((res) => { if (!controller.signal.aborted) setPreview(res); })
        .catch(() => { if (!controller.signal.aborted) setPreview(null); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [copy.market, decimal, asOf, organizationId, position, currency]);

  const change = (patch) => { keyRef.current = null; setErrors({}); if ("text" in patch) setText(patch.text); if ("asOf" in patch) setAsOf(patch.asOf); };
  const dateIssue = errors.as_of ?? checkDateError(asOf, { lastCheckedOn: lastOn, today });

  const submit = async () => {
    if (saving) return;
    const next = {};
    const trimmed = text.trim();
    if (!trimmed) next.value = "Informe o valor de hoje.";
    else if (copy.market ? readUnitPrice(trimmed).status !== "ok" : moneyInputStatus(trimmed, currency) !== "ok") next.value = "Valor inválido.";
    else if (decimal == null) next.value = "O valor não pode ser negativo.";
    const dateError = checkDateError(asOf, { lastCheckedOn: lastOn, today });
    if (dateError) next.as_of = dateError;
    if (Object.keys(next).length) { setErrors(next); return; }
    keyRef.current = keyRef.current ?? newIdempotencyKey();
    setSaving(true);
    setErrors({});
    try {
      const res = await addValuation(organizationId, position.position_id, copy.market ? { unit_price: decimal, as_of: asOf } : { value: decimal, as_of: asOf }, { idempotencyKey: keyRef.current });
      keyRef.current = null;
      notifyPortfolioChanged(organizationId, { accountId: position.account_id, positionId: position.position_id });
      showPortfolioNotice({ id: `valuation:${res.valuation_id}`, text: "Valor salvo", undo: res.undo, organizationId, accountId: position.account_id, positionId: position.position_id, isMobile, router, arrivePath });
      onSaved?.(res);
      onClose?.();
    } catch (error) {
      const view = investmentErrorView(error, { today });
      const field = FIELD_OF[view.field] ?? "general";
      setErrors({ [field]: view.text ?? GENERIC });
    } finally {
      setSaving(false);
    }
  };

  const footer = (
    <>
      <Btn variant="outGray" size={isMobile ? "lg" : "md"} disabled={saving} onClick={onClose}>Cancelar</Btn>
      <Btn variant="dark" size={isMobile ? "lg" : "md"} full={isMobile} disabled={saving || Boolean(dateIssue)} onClick={submit}>{saving ? "Salvando…" : "Salvar"}</Btn>
    </>
  );
  const computed = preview?.value ? fmtMoney(preview.value) : null;

  return (
    <DialogFrame title={copy.title} subtitle={copy.subtitle} ariaLabel={copy.title} onClose={onClose} isMobile={isMobile} mobile="sheet" width={SIZE.dialog} titleSize="sheet" busy={saving} footer={footer}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: SPACE[10] }}>
        <Field label={copy.fieldLabel} htmlFor="position-value" error={errors.value} help={copy.help}>
          {copy.market
            ? <TextField id="position-value" value={text} inputMode="decimal" isMobile={isMobile} disabled={saving} invalid={Boolean(errors.value)} placeholder={`${currencyInfo(currency).symbol} —`} onChange={(value) => change({ text: value })} />
            : <MoneyField id="position-value" value={text} currency={currency} isMobile={isMobile} disabled={saving} invalid={Boolean(errors.value)} placeholder={`${currencyInfo(currency).symbol} —`} onChange={(value) => change({ text: value })} />}
        </Field>
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[6] }}>
          <label htmlFor="position-date" style={{ ...TYPE.link, color: T.ink }}>Em que data?</label>
          <div style={{ display: "flex", alignItems: "center", gap: SPACE[8] }}>
            <LocaleDatePicker id="position-date" ariaLabel="Em que data?" value={asOf} onChange={(value) => change({ asOf: value })} min={lastOn} max={today} disabled={saving} variant={isMobile ? "mobile" : "desktop"} popoverMode="expand" />
            {asOf === today ? <span style={{ ...TYPE.stateTag, color: T.inkMid, background: T.grayLight, borderRadius: RADIUS.pill, padding: PILL_PAD }}>hoje</span> : null}
          </div>
          {dateIssue ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{dateIssue}</span> : null}
        </div>
      </div>
      {copy.market ? (
        <span data-quantity style={{ ...TYPE.support, color: T.inkMid }}>{copy.quantity}{computed ? ` · ${computed}` : ""}</span>
      ) : null}
      {copy.note ? <span style={{ ...TYPE.support, color: T.inkGhost }}>{copy.note}</span> : null}
      {errors.general ? <div role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.general}</div> : null}
    </DialogFrame>
  );
}
