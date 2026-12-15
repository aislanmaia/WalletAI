import React, { useState } from "react";

import { Btn, Select } from "../../../components/primitives.jsx";
import { SPACE, T } from "../../../tokens.js";
import { TYPE } from "../../../typography.js";
import { SegmentedControl } from "../../../components/SegmentedControl.jsx";
import { SectionError } from "../../cardHome/HubTile.jsx";
import { SkelBlock } from "../../../components/Skeleton.jsx";
import { ABSENT, fmtDayMonth, fmtEstimatedRate, fmtMoney, fmtRate } from "../model/debtFormat.js";
import { CAPABILITIES_ERROR, COMPLETE_TYPES, isRateOmitted, rateConversion, systemOptions } from "./createModel.js";
import { DateField, Field, InfoBox, MoneyField, OptionList, TextField } from "./fields.jsx";

const stack = { display: "flex", flexDirection: "column", gap: SPACE[16] };
const digits = (v) => v.replace(/\D/g, "");

/** CC1: tipo (os mesmos de CR1, com a sugestão de sistema). */
export function CompleteTypeStep({ state, onType, error }) {
  return (
    <>
      <OptionList dataSpec="CC1" ariaLabel="Tipo de dívida" value={state.type} onChange={onType} options={COMPLETE_TYPES.map((t) => ({ key: t.key, label: t.label, hint: t.hint }))} />
      {error ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{error}</span> : null}
    </>
  );
}

/** CC2: “Desde o começo do contrato” × “A partir de hoje” (R-CC1) e o valor do modo escolhido. */
export function AmountStep({ state, patch, errors, isMobile, currency, today }) {
  return (
    <div data-spec="CC2" style={stack}>
      <OptionList ariaLabel="Como começar" value={state.mode} onChange={(mode) => patch({ mode })} options={[
        { key: "contract", label: "Desde o começo do contrato", hint: "valor financiado, 1ª parcela e quantas já pagou" },
        { key: "balance", label: "A partir de hoje", hint: "só o saldo de hoje; o passado fica de fora" },
      ]} />
      {errors.mode ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.mode}</span> : null}
      {state.mode === "contract" ? (
        <Field label="Valor financiado" htmlFor="debt-principal" error={errors.principal} help="Só o que o banco emprestou, sem a entrada.">
          <MoneyField id="debt-principal" isMobile={isMobile} currency={currency} value={state.principalText} placeholder="Ex.: R$ 60.000,00" invalid={Boolean(errors.principal)} onChange={(v) => patch({ principalText: v })} />
        </Field>
      ) : null}
      {state.mode === "balance" ? (
        <>
          <Field label="Saldo de hoje" htmlFor="debt-balance" error={errors.balance}>
            <MoneyField id="debt-balance" isMobile={isMobile} currency={currency} value={state.balanceText} placeholder="Ex.: R$ 49.403,17" invalid={Boolean(errors.balance)} onChange={(v) => patch({ balanceText: v })} />
          </Field>
          <Field label="Em que data?" htmlFor="debt-balance-date" error={errors.balanceDate}>
            <DateField id="debt-balance-date" ariaLabel="Data do saldo" isMobile={isMobile} value={state.balanceDate} max={today} onChange={(v) => patch({ balanceDate: v })} />
          </Field>
        </>
      ) : null}
    </div>
  );
}

/** CC3: taxa + “% ao mês / % ao ano”, a conversão (R-G4) e “Mais opções” (efetiva ou nominal, país, moeda). */
export function RateStep({ state, patch, errors, isMobile, currency }) {
  const [more, setMore] = useState(state.rateBasis !== "effective");
  const conversion = rateConversion(state);
  return (
    <div data-spec="CC3" style={stack}>
      <Field label="Taxa de juros" htmlFor="debt-rate" error={errors.rate}>
        <div style={{ display: "flex", gap: SPACE[8] }}>
          <div style={{ flex: 1 }}><TextField id="debt-rate" autoFocus isMobile={isMobile} inputMode="decimal" value={state.rateText} placeholder="Ex.: 1,79" invalid={Boolean(errors.rate)} onChange={(v) => patch({ rateText: v.replace(/[^\d.,]/g, "") })} /></div>
          <Select aria-label="Período da taxa" value={state.ratePeriod} onChange={(e) => patch({ ratePeriod: e.target.value })}>
            <option value="month">% ao mês</option>
            <option value="year">% ao ano</option>
          </Select>
        </div>
      </Field>
      {conversion ? <span data-spec="CC3-conversion" style={{ ...TYPE.support, color: T.inkLight }}>{conversion}</span> : null}
      {more ? (
        <div style={{ display: "flex", flexDirection: "column", gap: SPACE[12] }}>
          <Field label="Tipo de taxa">
            <SegmentedControl ariaLabel="Tipo de taxa" size={isMobile ? "mobile" : "desktop"} value={state.rateBasis} onChange={(rateBasis) => patch({ rateBasis })} options={[{ value: "effective", label: "Efetiva" }, { value: "nominal", label: "Nominal" }]} />
          </Field>
          <Field label="País"><Select aria-label="País" value="BR" disabled><option value="BR">Brasil</option></Select></Field>
          <Field label="Moeda"><Select aria-label="Moeda" value={currency} disabled><option value={currency}>{currency}</option></Select></Field>
        </div>
      ) : (
        <button type="button" onClick={() => setMore(true)} style={{ ...TYPE.link, alignSelf: "flex-start", border: 0, background: "transparent", color: T.blue, cursor: "pointer", padding: 0, textDecoration: "none" }}>Mais opções: efetiva ou nominal, país e moeda ›</button>
      )}
      <span style={{ ...TYPE.support, color: T.inkGhost }}>Não sabe a taxa? Deixe em branco e informe a parcela no passo 5: o Fincla descobre.</span>
    </div>
  );
}

const SYSTEM_TEXT = {
  price: { label: "Tabela Price", hint: "parcelas iguais; no começo, quase tudo é juros" },
  sac: { label: "SAC", hint: "a parcela começa maior e cai todo mês; abate sempre o mesmo valor" },
};
const NOT_CALCULATED = "O Fincla ainda não calcula este sistema.";

/** CC4: sistemas de `GET /financial/capabilities` (nada fixo); erro tem “Tentar de novo” e não deixa continuar. */
export function SystemStep({ capabilities, state, patch, error }) {
  let body;
  if (capabilities.status === "error") {
    body = <SectionError message={CAPABILITIES_ERROR} onRetry={capabilities.reload} />;
  } else if (capabilities.status !== "ready") {
    body = <div aria-busy="true" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}><SkelBlock height={SPACE[24] * 2} /><SkelBlock height={SPACE[24] * 2} /></div>;
  } else {
    const options = systemOptions(capabilities.data, state.type);
    body = (
      <OptionList ariaLabel="Sistema de amortização" value={state.amortization} onChange={(amortization) => patch({ amortization })}
        options={options.map((o) => ({
          key: o.key, label: SYSTEM_TEXT[o.key].label, hint: o.supported ? SYSTEM_TEXT[o.key].hint : `${SYSTEM_TEXT[o.key].hint}. ${NOT_CALCULATED}`,
          right: o.suggested ? <span style={{ ...TYPE.stateTag, color: T.greenDeep }}>sugerido</span> : null,
        }))} />
    );
  }
  return (
    <div data-spec="CC4" style={stack}>
      {body}
      {error ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{error}</span> : null}
      <span style={{ ...TYPE.support, color: T.inkGhost }}>Opções que o Fincla calcula para contratos do Brasil. A sugestão vem do tipo; pode trocar.</span>
    </div>
  );
}

/** CC5 (+ CC5b): quatro campos do contrato (ou “quantas faltam” e “próximo vencimento” em “A partir de hoje”) e a parcela do contrato. */
export function InstallmentsStep({ state, patch, errors, isMobile, currency, firstPeriod, inferredRate = null }) {
  const rateOmitted = isRateOmitted(state);
  const isSac = state.amortization === "sac";
  const paymentLabel = !rateOmitted
    ? "Parcela do contrato · opcional, para conferir"
    : isSac
      ? state.mode === "balance"
        ? "Valor da próxima parcela"
        : "Valor da 1ª parcela do contrato"
      : "Valor da parcela do contrato";
  const paymentHelp = !rateOmitted
    ? null
    : isSac
      ? state.mode === "balance"
        ? "Usamos a próxima parcela para descobrir a taxa de juros do SAC."
        : "No SAC as parcelas diminuem; usamos a 1ª parcela do contrato para descobrir a taxa."
      : "Usamos o valor da parcela para descobrir a taxa de juros.";
  const paymentPlaceholder = isSac ? "Ex.: R$ 2.324,00" : "Ex.: R$ 1.873,47";
  return (
    <div data-spec="CC5" style={stack}>
      {state.mode === "balance" ? (
        <>
          <Field label="Quantas faltam" htmlFor="debt-remaining" error={errors.remaining}>
            <TextField id="debt-remaining" isMobile={isMobile} inputMode="numeric" maxLength={3} value={state.remainingText} placeholder="Ex.: 36" invalid={Boolean(errors.remaining)} onChange={(v) => patch({ remainingText: digits(v) })} />
          </Field>
          <Field label="Próximo vencimento" htmlFor="debt-next-due" error={errors.nextDue}>
            <DateField id="debt-next-due" ariaLabel="Próximo vencimento" isMobile={isMobile} value={state.nextDue} onChange={(v) => patch({ nextDue: v })} />
          </Field>
        </>
      ) : (
        <>
          <Field label="Data do contrato" htmlFor="debt-origination" error={errors.originationDate}>
            <DateField id="debt-origination" ariaLabel="Data do contrato" isMobile={isMobile} value={state.originationDate} onChange={(v) => patch({ originationDate: v })} />
          </Field>
          <Field label="1ª parcela" htmlFor="debt-first-due" error={errors.firstDue}>
            <DateField id="debt-first-due" ariaLabel="1ª parcela" isMobile={isMobile} value={state.firstDue} onChange={(v) => patch({ firstDue: v })} />
          </Field>
          <Field label="Número de parcelas" htmlFor="debt-number" error={errors.number}>
            <TextField id="debt-number" isMobile={isMobile} inputMode="numeric" maxLength={3} value={state.numberText} placeholder="Ex.: 48" invalid={Boolean(errors.number)} onChange={(v) => patch({ numberText: digits(v) })} />
          </Field>
          <Field label="Quantas você já pagou?" htmlFor="debt-paid-before" error={errors.paidBefore} help="As já pagas ficam como “pagas antes do Fincla”, sem valores.">
            <TextField id="debt-paid-before" isMobile={isMobile} inputMode="numeric" maxLength={3} value={state.paidBeforeText} placeholder="Ex.: 12" invalid={Boolean(errors.paidBefore)} onChange={(v) => patch({ paidBeforeText: digits(v) })} />
          </Field>
        </>
      )}
      <Field label={paymentLabel} help={paymentHelp} htmlFor="debt-contract-payment" error={errors.contractPayment}>
        <MoneyField id="debt-contract-payment" isMobile={isMobile} currency={currency} value={state.contractPaymentText} placeholder={paymentPlaceholder} invalid={Boolean(errors.contractPayment)} onChange={(v) => patch({ contractPaymentText: v, paymentSource: null })} />
      </Field>
      {inferredRate ? (
        <InfoBox dataSpec="CC5-inferred" tone="blue" role="status">
          {Number(inferredRate.monthly.value) === 0
            ? "Taxa descoberta: 0% ao mês (sem juros)."
            : `Taxa descoberta: ${fmtEstimatedRate(inferredRate.monthly)} ao mês${inferredRate.annual ? ` (${fmtRate(inferredRate.annual, { style: "long" })})` : ""}.`}
        </InfoBox>
      ) : null}
      {firstPeriod ? (
        <>
          <span data-spec="CC5b-installment" style={{ ...TYPE.rowName, color: T.ink }}>{`Parcela calculada pelo Fincla: ${fmtMoney(firstPeriod.installment, currency)} por mês`}</span>
          <InfoBox dataSpec="CC5b" tone="amber">{firstPeriod.text}</InfoBox>
        </>
      ) : null}
    </div>
  );
}

/** CC6: tarifas, CET e conta (a conta é o `AccountStep` de B4, chamado por quem monta). */
export function FeesStep({ state, patch, errors, isMobile, currency, account }) {
  return (
    <div data-spec="CC6" style={stack}>
      <span style={{ ...TYPE.support, color: T.inkGhost }}>Tudo opcional, menos a conta.</span>
      <Field label="Tarifas por parcela" htmlFor="debt-fees" error={errors.fees}>
        <MoneyField id="debt-fees" isMobile={isMobile} currency={currency} value={state.feesText} placeholder="Opcional" invalid={Boolean(errors.fees)} onChange={(v) => patch({ feesText: v })} />
      </Field>
      <Field label="CET ao ano" htmlFor="debt-cet" error={errors.cet} help="O CET do contrato inclui IOF e seguros; o Fincla guarda para comparar, não recalcula.">
        <TextField id="debt-cet" isMobile={isMobile} inputMode="decimal" value={state.cetText} placeholder="Ex.: 31,2%" invalid={Boolean(errors.cet)} onChange={(v) => patch({ cetText: v.replace(/[^\d.,]/g, "") })} />
      </Field>
      {account}
    </div>
  );
}

/** Frases do passo “O dinheiro caiu na conta?” (SPEC-consignado §3.5). */
export const DISBURSEMENT_COPY = Object.freeze({
  helper: "Sai da renda e passa a ser o dinheiro do empréstimo. O saldo da conta não muda.",
  notAny: "Não é nenhuma destas, registrar agora",
  now: "Registrar agora",
  later: "Lanço depois",
  searchError: "Não foi possível procurar a entrada.",
  anchor: (dayMonth) => `Já está no saldo que você informou em ${dayMonth}.`,
});

const CANDIDATE_PREFIX = "tx:";
const NOW = "now";
const LATER = "later";
const VENDOR = "vendor";

/** O valor do `OptionList` do passo: a entrada escolhida, “registrar agora” ou “lanço depois”. */
export function disbursementChoice(state) {
  if (state.disbursed === "linked" && state.disbTransactionId) return `${CANDIDATE_PREFIX}${state.disbTransactionId}`;
  if (state.disbursed === "yes") return NOW;
  if (state.disbursed === "no") return VENDOR;
  if (state.disbursed === "later") return LATER;
  return null;
}

/** Linha da candidata: computador numa linha só; celular em duas (descrição, depois “data · valor · conta”). */
export function CandidateLabel({ item, currency, isMobile }) {
  const meta = [fmtDayMonth(item.date), fmtMoney(item.amount, currency), item.account?.name ?? ABSENT];
  if (isMobile) {
    return (
      <>
        <span style={{ display: "block" }}>{item.description}</span>
        <span style={{ display: "block", ...TYPE.rowMeta, color: T.inkLight }}>{meta.join(" · ")}</span>
      </>
    );
  }
  return `${item.description} · ${meta.join(" · ")}`;
}

/**
 * CC7: “O dinheiro caiu na conta?”. Lista “É esta?” com as entradas do E32 (escolher manda `transaction_id`), depois
 * “Não é nenhuma destas, registrar agora” e “Lanço depois”. Com “registrar agora”: conta, data e valor, e a linha da âncora
 * quando o saldo informado da conta é posterior à data. Erro ou espera do E32 nunca travam as duas opções.
 */
export function DisbursementStep({ state, patch, errors, accounts, isMobile, currency, today, debtLine, candidates, onCreateAccount }) {
  const items = candidates?.status === "ready" ? candidates.data?.items ?? [] : [];
  const anchors = candidates?.status === "ready" ? candidates.data?.account_anchors ?? {} : {};
  const sameDay = candidates?.status === "ready" ? candidates.data?.account_anchors_include_same_day ?? {} : {};
  const searching = !candidates || candidates.status === "loading" || candidates.status === "idle";
  const anchor = state.disbAccountId ? anchors[state.disbAccountId] ?? null : null;
  const showAnchor = state.disbursed === "yes" && anchor && state.disbDate && (anchor > state.disbDate || (anchor === state.disbDate && sameDay[state.disbAccountId] === true));
  const accountOptions = accounts.options ?? [];
  const choose = (key) => {
    // O id da transação é um inteiro do BE: guardo o do item (nunca o texto da chave), senão `===` com o item nunca bate.
    const picked = items.find((item) => `${CANDIDATE_PREFIX}${item.id}` === key);
    if (key === NOW) patch({ disbursed: "yes", disbTransactionId: null });
    else if (key === VENDOR) patch({ disbursed: "no", disbTransactionId: null });
    else if (key === LATER) patch({ disbursed: "later", disbTransactionId: null });
    else if (picked) patch({ disbursed: "linked", disbTransactionId: picked.id });
  };
  const options = [
    ...items.map((item) => ({ key: `${CANDIDATE_PREFIX}${item.id}`, label: <CandidateLabel item={item} currency={currency} isMobile={isMobile} />, hint: DISBURSEMENT_COPY.helper })),
    { key: NOW, dataSpec: "K6-REGISTER-NOW", label: items.length ? DISBURSEMENT_COPY.notAny : DISBURSEMENT_COPY.now },
    { key: VENDOR, label: "Não, foi direto para o vendedor", hint: "carro ou imóvel: o banco pagou a loja" },
    { key: LATER, dataSpec: "K6-LATER", label: DISBURSEMENT_COPY.later },
  ];
  return (
    <div data-spec="CC7" style={stack}>
      <span style={{ ...TYPE.support, color: T.inkGhost }}>{debtLine}</span>
      {searching ? <div data-spec="K6-CANDIDATES" aria-busy="true" role="status" aria-label="Procurando a entrada" style={{ display: "flex", flexDirection: "column", gap: SPACE[8] }}><SkelBlock height={SPACE[24] * 2} /></div> : null}
      {candidates?.status === "error" ? <div data-spec="K6-CANDIDATES"><SectionError message={DISBURSEMENT_COPY.searchError} onRetry={candidates.retry} /></div> : null}
      <OptionList dataSpec={items.length ? "K6-CANDIDATES" : undefined} ariaLabel="O dinheiro caiu na conta?" value={disbursementChoice(state)} onChange={choose} options={options} />
      {errors.disbursed ? <span role="alert" style={{ ...TYPE.support, color: T.redDeep }}>{errors.disbursed}</span> : null}
      {state.disbursed === "no" ? <InfoBox>Só a dívida nasce; nenhuma conta muda. Se você deu entrada com dinheiro seu, lance à parte como um gasto comum.</InfoBox> : null}
      {state.disbursed === "yes" ? (
        <>
          <Field label="Conta" error={errors.disbAccount}>
            {accountOptions.length === 0 ? (
              <Btn variant="secondary" size="lg" data-spec="K6-NEW-ACCOUNT" onClick={onCreateAccount}>Criar conta</Btn>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: SPACE[8] }}>
                <OptionList ariaLabel="Conta onde o dinheiro caiu" value={state.disbAccountId} onChange={(id) => patch({ disbAccountId: id })} options={accountOptions.map((a) => ({ key: a.id, label: a.name, hint: a.institution ?? null }))} />
                <Btn variant="ghost" size="lg" data-spec="K6-NEW-ACCOUNT" onClick={onCreateAccount}>Cadastrar outra conta</Btn>
              </div>
            )}
          </Field>
          {showAnchor ? <span data-spec="K6-ANCHOR" style={{ ...TYPE.support, color: T.inkGhost }}>{DISBURSEMENT_COPY.anchor(fmtDayMonth(anchor))}</span> : null}
          <Field label="Data" htmlFor="debt-disb-date" error={errors.disbDate}>
            <DateField id="debt-disb-date" ariaLabel="Data em que o dinheiro caiu" isMobile={isMobile} value={state.disbDate} max={today} onChange={(v) => patch({ disbDate: v })} />
          </Field>
          <Field label="Valor que caiu" htmlFor="debt-disb-amount" error={errors.disbAmount} help="Se o banco descontou IOF ou tarifa, ponha o que caiu de fato.">
            <MoneyField id="debt-disb-amount" isMobile={isMobile} currency={currency} value={state.disbAmountText} invalid={Boolean(errors.disbAmount)} onChange={(v) => patch({ disbAmountText: v })} />
          </Field>
          <InfoBox>O dinheiro do empréstimo aumenta o saldo da conta, mas não é renda: fica fora do “Entrou”, dos relatórios e da saúde financeira.</InfoBox>
        </>
      ) : null}
    </div>
  );
}
