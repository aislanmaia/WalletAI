import React from "react";

import { Select } from "../../../components/primitives.jsx";
import { CONTROL_H, SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { DateField, Field, MoneyField, TextField } from "../../debts/create/fields.jsx";
import {
  CLASS_LABELS, LIQUIDITY_OPTIONS, PRODUCT_TYPES, YIELD_KINDS, displayedName, formKindOf, typeGroups,
} from "./createModel.js";
import { DateWithTag, OptionGrid } from "./InstitutionStep.jsx";

export const VALUE_HELP = "O valor total que o app mostra, antes do imposto (às vezes aparece como “valor bruto”).";
const grid = (isMobile, columns = "minmax(0, 1fr) minmax(0, 1fr)") => ({ display: "grid", gridTemplateColumns: columns, gap: SPACE[10] });
const col = { display: "flex", flexDirection: "column", gap: SPACE[14] };

/** CC3/CC5: “O que é?” com os tipos agrupados pela classe (L11). A tela manda só o tipo; a classe é do servidor. */
export function TypeStep({ form, patch, isMobile, withoutCrypto = false }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: SPACE[14] }} data-spec="CC5">
      {typeGroups({ withoutCrypto }).map((group) => (
        <div key={group.group} style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}>
          <span style={{ ...TYPE.kpiLabel, color: T.inkLight }}>{group.label}</span>
          <OptionGrid ariaLabel={group.label} columns={isMobile ? 1 : 2} value={form.productType} onChange={(productType) => patch({ productType })}
            options={group.types.map((t) => ({ key: t.key, label: t.label, hint: t.hint }))} />
        </div>
      ))}
    </div>
  );
}

/** OT14: o tipo do item novo do “O que tem aqui?” num seletor, com a classe que o servidor deduz. */
export function TypeSelect({ form, patch, isMobile }) {
  const group = PRODUCT_TYPES[form.productType]?.group;
  return (
    <Field label="O que é?" htmlFor="invest-type" help={`Classe: ${CLASS_LABELS[group] ?? ""} · o Fincla deduz pelo tipo`}>
      <Select id="invest-type" value={form.productType} onChange={(e) => patch({ productType: e.target.value })}
        style={{ ...(isMobile ? TYPE.inputMobile : TYPE.input), width: "100%", height: isMobile ? CONTROL_H.xl : CONTROL_H.lg, boxSizing: "border-box" }}>
        {typeGroups({ withoutCrypto: true }).map((g) => (
          <optgroup key={g.group} label={g.label}>{g.types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</optgroup>
        ))}
      </Select>
    </Field>
  );
}

function YieldField({ form, patch, errors, isMobile }) {
  return (
    <Field label="Quanto rende" htmlFor="invest-yield" error={errors.yield_value}
      help={isMobile ? null : "Como está escrito no app: “110% do CDI”, “IPCA + 6%”, “12% ao ano”."}>
      <div style={grid(isMobile, isMobile ? "minmax(0, 1.4fr) minmax(0, 1fr)" : "minmax(0, 1.3fr) minmax(0, 1fr)")}>
        <Select aria-label="Como rende" value={form.yieldKind} onChange={(e) => patch({ yieldKind: e.target.value })}
          style={{ ...(isMobile ? TYPE.inputMobile : TYPE.input), height: isMobile ? CONTROL_H.xl : CONTROL_H.lg, boxSizing: "border-box" }}>
          {YIELD_KINDS.map((y) => <option key={y.key} value={y.key}>{y.label}</option>)}
        </Select>
        <TextField id="invest-yield" isMobile={isMobile} inputMode="decimal" value={form.yieldText} invalid={Boolean(errors.yield_value)} placeholder="110"
          onChange={(v) => patch({ yieldText: v.replace(/[^\d.,]/g, "") })} />
      </div>
    </Field>
  );
}

const NAME_HELP_DESKTOP = "Sugerido pelos campos. Pode trocar.";
const NAME_HELP_MOBILE = "Sugerido pelos campos.";

function NameField({ form, patch, errors, isMobile, suggestedName, placeholder = undefined, help }) {
  return (
    <Field label="Nome" htmlFor="invest-name" error={errors.name} help={help}>
      <TextField id="invest-name" isMobile={isMobile} value={displayedName(form, suggestedName)} placeholder={placeholder} invalid={Boolean(errors.name)}
        onChange={(v) => patch({ name: v, nameTouched: true })} />
    </Field>
  );
}

/**
 * Passo “campos do tipo” (CC7–CC11, CC18–CC21, P13): renda fixa (Tipo, Nome, aplicado, rende, vence, liquidez), ação/FII/ETF
 * (código, quantidade, preço médio, preço de hoje, dividendos), fundo/previdência/outro (nome, aplicou e quando opcionais,
 * valor de hoje) e cripto (moeda, quantidade, valor ou preço de hoje).
 */
export function TermsStep({ form, patch, errors, isMobile, currency, today, suggestedName = null, hideName = false, hideValue = false, editing = false }) {
  const kind = formKindOf(form.productType);
  if (kind === "fixed") {
    const fixedTypes = typeGroups()[0].types;
    const type = (
      <Field key="type" label="Tipo" htmlFor="invest-product">
        <Select id="invest-product" value={form.productType} onChange={(e) => patch({ productType: e.target.value })}
          style={{ ...TYPE.input, width: "100%", height: CONTROL_H.lg, boxSizing: "border-box" }}>
          {fixedTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </Select>
      </Field>
    );
    const applied = (
      <div key="applied" style={grid(isMobile)}>
        <Field label={isMobile ? "Quanto aplicou" : "Quanto você aplicou"} htmlFor="invest-applied" error={errors.applied_amount}>
          <MoneyField id="invest-applied" autoFocus isMobile={isMobile} currency={currency} value={form.appliedText} invalid={Boolean(errors.applied_amount)} onChange={(v) => patch({ appliedText: v })} />
        </Field>
        <Field label="Quando" htmlFor="invest-applied-on" error={errors.applied_on}>
          <DateField id="invest-applied-on" ariaLabel="Quando aplicou" isMobile={isMobile} value={form.appliedOn} max={today} onChange={(v) => patch({ appliedOn: v })} />
        </Field>
      </div>
    );
    const maturity = (
      <Field key="maturity" label="Vence em" htmlFor="invest-maturity" error={errors.maturity_on}>
        <DateField id="invest-maturity" ariaLabel="Vence em" isMobile={isMobile} value={form.maturityOn} onChange={(v) => patch({ maturityOn: v })} />
      </Field>
    );
    const liquidity = (
      <Field key="liquidity" label="Quando dá para tirar o dinheiro?">
        <OptionGrid ariaLabel="Quando dá para tirar o dinheiro?" value={form.liquidity} onChange={(value) => patch({ liquidity: value })} options={LIQUIDITY_OPTIONS} compact={!isMobile} />
      </Field>
    );
    if (isMobile) {
      return (
        <div style={col}>
          {editing ? type : null}
          {editing ? null : applied}
          <YieldField form={form} patch={patch} errors={errors} isMobile />
          {maturity}
          {liquidity}
          {hideName ? null : <NameField form={form} patch={patch} errors={errors} isMobile suggestedName={suggestedName} help={editing ? null : NAME_HELP_MOBILE} />}
        </div>
      );
    }
    return (
      <div style={col}>
        <div style={grid(false)}>
          {type}
          {hideName ? <span /> : <NameField form={form} patch={patch} errors={errors} isMobile={false} suggestedName={suggestedName} help={editing ? null : NAME_HELP_DESKTOP} />}
        </div>
        {editing ? null : applied}
        <YieldField form={form} patch={patch} errors={errors} isMobile={false} />
        <div style={grid(false)}>{maturity}{liquidity}</div>
      </div>
    );
  }
  if (kind === "equity") {
    return (
      <div style={col}>
        <Field label="Código na bolsa" htmlFor="invest-ticker" error={errors.ticker} help={isMobile ? null : "Ação ou fundo imobiliário, como aparece no app."}>
          <TextField id="invest-ticker" autoFocus isMobile={isMobile} value={form.ticker} invalid={Boolean(errors.ticker)} onChange={(v) => patch({ ticker: v.toUpperCase() })} />
        </Field>
        <div style={grid(isMobile)}>
          <Field label="Quantidade" htmlFor="invest-quantity" error={errors.quantity}>
            <TextField id="invest-quantity" isMobile={isMobile} inputMode="decimal" value={form.quantityText} invalid={Boolean(errors.quantity)} onChange={(v) => patch({ quantityText: v.replace(/[^\d.,]/g, "") })} />
          </Field>
          <Field label="Preço médio" htmlFor="invest-average" error={errors.average_price} help={isMobile ? null : "Está no app, perto da quantidade."}>
            <MoneyField id="invest-average" isMobile={isMobile} currency={currency} value={form.averageText} invalid={Boolean(errors.average_price)} onChange={(v) => patch({ averageText: v })} />
          </Field>
        </div>
        <div style={grid(isMobile)}>
          {editing ? null : (
            <Field label="Preço de hoje" htmlFor="invest-unit" error={errors.unit_price}>
              <MoneyField id="invest-unit" isMobile={isMobile} currency={currency} value={form.unitText} invalid={Boolean(errors.unit_price)} onChange={(v) => patch({ unitText: v })} />
            </Field>
          )}
          <Field label={isMobile ? "Dividendos" : <>Dividendos recebidos <span style={{ ...TYPE.support, color: T.inkGhost }}>· opcional</span></>} htmlFor="invest-dividends" error={errors.dividends_received}
            help={isMobile ? null : "Entram no quanto rendeu."}>
            <MoneyField id="invest-dividends" isMobile={isMobile} currency={currency} value={form.dividendsText} invalid={Boolean(errors.dividends_received)} onChange={(v) => patch({ dividendsText: v })} />
          </Field>
        </div>
      </div>
    );
  }
  const applied = (
    <div style={grid(isMobile)}>
      <Field label={isMobile ? "Quanto aplicou" : "Quanto você aplicou"} htmlFor="invest-applied" error={errors.applied_amount}>
        <MoneyField id="invest-applied" isMobile={isMobile} currency={currency} value={form.appliedText} invalid={Boolean(errors.applied_amount)} onChange={(v) => patch({ appliedText: v })} />
      </Field>
      <Field label="Quando" htmlFor="invest-applied-on" error={errors.applied_on}>
        <DateField id="invest-applied-on" ariaLabel="Quando aplicou" isMobile={isMobile} value={form.appliedOn} max={today} onChange={(v) => patch({ appliedOn: v })} />
      </Field>
    </div>
  );
  if (kind === "crypto") {
    return (
      <div style={col}>
        <Field label="Moeda" htmlFor="invest-coin" error={errors.name}>
          <TextField id="invest-coin" autoFocus isMobile={isMobile} placeholder="Ex.: Bitcoin" value={form.ticker} invalid={Boolean(errors.name)} onChange={(v) => patch({ ticker: v })} />
        </Field>
        <div style={grid(isMobile)}>
          <Field label="Quantidade" htmlFor="invest-quantity" error={errors.quantity}>
            <TextField id="invest-quantity" isMobile={isMobile} inputMode="decimal" placeholder="0,0052" value={form.quantityText} invalid={Boolean(errors.quantity)} onChange={(v) => patch({ quantityText: v.replace(/[^\d.,]/g, "") })} />
          </Field>
          {editing ? null : (
            <Field label="Valor de hoje" htmlFor="invest-value" error={errors.value} help={isMobile ? null : VALUE_HELP}>
              <MoneyField id="invest-value" isMobile={isMobile} currency={currency} value={form.valueText} invalid={Boolean(errors.value)} onChange={(v) => patch({ valueText: v })} />
            </Field>
          )}
        </div>
        {editing ? null : (
          <>
            <Field label="Preço de hoje" htmlFor="invest-unit" error={errors.unit_price} help="Se preferir, informe o preço da moeda no lugar do valor de hoje.">
              <MoneyField id="invest-unit" isMobile={isMobile} currency={currency} value={form.unitText} invalid={Boolean(errors.unit_price)} onChange={(v) => patch({ unitText: v })} />
            </Field>
            {applied}
          </>
        )}
      </div>
    );
  }
  return (
    <div style={col}>
      {hideName ? null : <NameField form={form} patch={patch} errors={errors} isMobile={isMobile} suggestedName={null} help={null} />}
      {editing ? null : applied}
      {hideValue || editing ? null : <ValueFields form={form} patch={patch} errors={errors} isMobile={isMobile} currency={currency} today={today} />}
    </div>
  );
}

/** CC13/CC14: “Valor de hoje” + “Em que data?” (selo “hoje” quando a data é hoje, R-CC5). */
export function ValueFields({ form, patch, errors, isMobile, currency, today, autoFocus = false, help = VALUE_HELP, valueLabel = "Valor de hoje" }) {
  return (
    <div style={grid(isMobile)}>
      <Field label={valueLabel} htmlFor="invest-value" error={errors.value} help={isMobile ? null : help}>
        <MoneyField id="invest-value" autoFocus={autoFocus} isMobile={isMobile} currency={currency} value={form.valueText} invalid={Boolean(errors.value)} onChange={(v) => patch({ valueText: v })} />
      </Field>
      <Field label="Em que data?" htmlFor="invest-as-of" error={errors.as_of}>
        <DateWithTag showTag={form.asOf === today}>
          <DateField id="invest-as-of" ariaLabel="Em que data?" isMobile={isMobile} value={form.asOf} max={today} onChange={(v) => patch({ asOf: v })} />
        </DateWithTag>
      </Field>
    </div>
  );
}
