import React, { useEffect, useState } from "react";
import { T } from "../../tokens";
import { G } from "../../typography";
import { Btn } from "../../components/primitives";
import { ModalShell } from "./ModalShell.jsx";
import { useUserToday } from "../../time/useUserToday.js";
import { accountMeta, formatDay, formatMoney, isPortfolioAccountType } from "./accountMeta.js";
import { TransferDoneStep } from "./TransferDoneStep.jsx";
import { moneyInputStatus, parseMoneyInputFor } from "../../money/moneyInput.js";
import { MoneyInput } from "../../money/MoneyInput.jsx";
import { formatMoneyValue } from "../../money/moneyMask.js";
import { currencyInfo } from "../../money/currencyRegistry.js";
import { convertAmountExact } from "../../money/convertAmount.js";

const inputStyle = {
  ...G,
  width: "100%",
  fontSize: 14,
  color: T.ink,
  background: T.surface,
  border: `1.5px solid ${T.border}`,
  borderRadius: 10,
  padding: "11px 12px",
  outline: "none",
  boxSizing: "border-box",
};
const labelStyle = { ...G, fontSize: 12, fontWeight: 600, color: T.inkMid, marginBottom: 6, display: "block" };


/**
 * Modal de transferência entre contas próprias da org. Quando a conta Para é da carteira (`investment`/`crypto`) e a
 * gravação dá certo, o MESMO modal vira “Transferência feita” (B9): `onSubmit` devolve a transferência gravada
 * (com `investment_effect`) ou lança/devolve `null` em caso de erro. Entre contas comuns quem fecha é quem chamou, como hoje.
 * `initialFromId`/`initialToId` pré-preenchem as pontas (arrastar a conta no celular); `shortNameOf(accountId)` = nome curto
 * da instituição; `onDeclare({accountId, amount})` abre “O que tem aqui?” (R-TR5).
 */
export function TransferModal({ accounts, onClose, onSubmit, onQuote, isSaving, error, initialFromId = null, initialToId = null, isMobile = false, shortNameOf = null, onDeclare = null }) {
  // F36-4: com só o destino escolhido, a origem é outra conta (de preferência de dinheiro), nunca a mesma.
  const originFor = (destinationId) => {
    const others = accounts.filter((a) => a.account_id !== destinationId);
    return (others.find((a) => !isPortfolioAccountType(a.type)) ?? others[0])?.account_id;
  };
  const [fromId, setFromId] = useState(initialFromId || (initialToId ? originFor(initialToId) : null) || accounts[0]?.account_id || "");
  const [toId, setToId] = useState(initialToId || (initialFromId ? accounts.find((a) => a.account_id !== initialFromId)?.account_id : null) || accounts[1]?.account_id || accounts[0]?.account_id || "");
  const [done, setDone] = useState(null);
  const [amount, setAmount] = useState("");
  // Data sugerida de um lançamento novo = hoje do USUÁRIO (F-H3), nunca o relógio/fuso do aparelho.
  const userToday = useUserToday();
  const [date, setDate] = useState(userToday);
  const [note, setNote] = useState("");

  const [toAmount, setToAmount] = useState("");
  // Com a máscara, apagar o último dígito deixa o campo vazio: "vazio" sozinho já não quer dizer "não digitou".
  const [toTouched, setToTouched] = useState(false);
  const [quotation, setQuotation] = useState(null);
  const [quotationError, setQuotationError] = useState("");

  const byId = Object.fromEntries(accounts.map((a) => [a.account_id, a]));
  const fromCurrency = byId[fromId]?.currency || "BRL";
  const toCurrency = byId[toId]?.currency || "BRL";
  const crossCurrency = !!fromId && !!toId && fromCurrency !== toCurrency;

  const sameAccount = !!fromId && fromId === toId;
  // Cada campo lido na moeda da SUA conta (#284): em US$, "1,500" é 1500.
  const amountNum = parseMoneyInputFor(amount, fromCurrency) ?? 0;
  const toAmountNum = parseMoneyInputFor(toAmount, toCurrency) ?? 0;
  const amountInvalid = moneyInputStatus(amount, fromCurrency) === "invalid";
  const toAmountInvalid = crossCurrency && moneyInputStatus(toAmount, toCurrency) === "invalid";
  // Entre moedas, o valor que ENTROU é obrigatório: o backend não calcula, porque
  // gravar a taxa de mercado deixaria o saldo errado para sempre.
  const canSave =
    !!fromId && !!toId && !sameAccount && amountNum > 0 && !isSaving &&
    (!crossCurrency || toAmountNum > 0);

  // A cotação SUGERE. Busca só quando as moedas diferem, e o valor sugerido é
  // sobrescrevível — quem confirma é quem viu o extrato do banco.
  useEffect(() => {
    if (!crossCurrency || !onQuote) {
      setQuotation(null);
      setQuotationError("");
      return;
    }
    let cancelled = false;
    setQuotationError("");
    onQuote(fromCurrency, toCurrency)
      .then((q) => {
        if (!cancelled) setQuotation(q);
      })
      .catch(() => {
        if (!cancelled) {
          setQuotation(null);
          // Sem taxa a tela não trava: o usuário digita o valor que caiu na conta,
          // que é o número que vale de qualquer forma.
          setQuotationError("Não consegui buscar a cotação agora — informe o valor que entrou.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [crossCurrency, fromCurrency, toCurrency, onQuote]);

  // Um par de moedas novo recomeça: o valor de destino (que era na moeda antiga) sai e a
  // sugestão volta a valer até a pessoa digitar de novo.
  useEffect(() => {
    setToTouched(false);
    setToAmount("");
  }, [fromCurrency, toCurrency]);

  // Sugere o valor de destino a cada mudança do valor de origem, até a pessoa digitar no destino.
  useEffect(() => {
    if (!crossCurrency || !quotation || toTouched) return;
    // Conversão exata (HALF_UP em inteiros), a mesma do Editar e do backend.
    const sugerido = convertAmountExact(Number(amountNum).toFixed(2), quotation.rate);
    setToAmount(sugerido != null && Number(sugerido) > 0 ? formatMoneyValue(sugerido, toCurrency) : "");
  }, [crossCurrency, quotation, amountNum, toTouched, toCurrency]);

  async function handleSubmit() {
    if (!canSave) return;
    const toPortfolio = isPortfolioAccountType(byId[toId]?.type);
    const created = await onSubmit({
      from_account_id: fromId,
      to_account_id: toId,
      amount: amountNum,
      ...(crossCurrency ? { to_amount: toAmountNum } : {}),
      date: `${date}T12:00:00`,
      note: note.trim() || null,
    });
    // R-TR1: só vira “Transferência feita” quando a Para é da carteira E a gravação deu certo.
    if (created && toPortfolio) setDone({ created, fromId, toId });
  }

  function optionLabel(a) {
    const m = accountMeta(a.type);
    // Na moeda da conta: no seletor de transferência, unidade errada é o que
    // faz alguém mandar 100 achando que são reais.
    return `${m.emoji}  ${a.name} — ${formatMoney(a.balance, a.currency) ?? "—"}`;
  }

  if (done) {
    return (
      <TransferDoneStep
        created={done.created}
        fromName={byId[done.fromId]?.name ?? ""}
        toName={byId[done.toId]?.name ?? ""}
        shortName={shortNameOf?.(done.toId) ?? null}
        today={userToday}
        isMobile={isMobile}
        onClose={onClose}
        onDeclare={(target) => { onClose(); onDeclare?.(target); }}
      />
    );
  }

  return (
    <ModalShell
      titleSans="Nova"
      titleSerif="transferência"
      onClose={onClose}
      footer={
        <>
          <Btn variant="outGray" onClick={onClose}>Cancelar</Btn>
          <Btn variant="dark" onClick={handleSubmit}>{isSaving ? "Transferindo…" : "Transferir"}</Btn>
        </>
      }
    >
      {error ? (
        <div style={{ ...G, fontSize: 12, color: T.red, background: T.redLight, borderRadius: 9, padding: "8px 10px", marginBottom: 12 }}>
          {error}
        </div>
      ) : null}

      <div style={{ marginTop: 8 }}>
        <label style={labelStyle}>De</label>
        <select style={inputStyle} value={fromId} onChange={(e) => setFromId(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.account_id} value={a.account_id}>{optionLabel(a)}</option>
          ))}
        </select>
      </div>

      <div style={{ display: "grid", placeItems: "center", color: T.inkGhost, fontSize: 15, margin: "6px 0" }}>↓</div>

      <div>
        <label style={labelStyle}>Para</label>
        <select style={inputStyle} value={toId} onChange={(e) => setToId(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.account_id} value={a.account_id}>{optionLabel(a)}</option>
          ))}
        </select>
        {sameAccount ? (
          <div style={{ ...G, fontSize: 11, color: T.amber, marginTop: 6 }}>Escolha contas diferentes para a transferência.</div>
        ) : null}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 14 }}>
        <div>
          <label style={labelStyle}>{crossCurrency ? "Valor que sai" : "Valor"}</label>
          <MoneyInput
            style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }}
            value={amount}
            currency={fromCurrency}
            onValueChange={setAmount}
            placeholder={`${currencyInfo(fromCurrency).symbol} 0,00`}
            aria-label={crossCurrency ? "Valor que sai" : "Valor"}
            aria-invalid={amountInvalid || undefined}
          />
          {amountInvalid ? <div role="alert" style={{ ...G, fontSize: 11, color: T.red, marginTop: 4 }}>Valor inválido</div> : null}
        </div>
        <div>
          <label style={labelStyle}>Data</label>
          <input style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>

      {crossCurrency ? (
        <div style={{ marginTop: 14 }}>
          <label style={labelStyle}>Valor que entrou</label>
          <MoneyInput
            style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }}
            value={toAmount}
            currency={toCurrency}
            onValueChange={(text) => { setToTouched(true); setToAmount(text); }}
            onNormalize={setToAmount}
            placeholder={`${toCurrency ? currencyInfo(toCurrency).symbol : ""} 0,00`}
            aria-label="Valor que entrou"
            aria-invalid={toAmountInvalid || undefined}
          />
          {toAmountInvalid ? <div role="alert" style={{ ...G, fontSize: 11, color: T.red, marginTop: 4 }}>Valor inválido</div> : null}
          <div style={{ ...G, fontSize: 11, color: T.inkGhost, marginTop: 6, lineHeight: 1.45 }}>
            {quotationError ? (
              <span style={{ color: T.amber }}>{quotationError}</span>
            ) : quotation ? (
              <>
                {/* A data junto do número. Sem ela, uma taxa de sexta parece de hoje. */}
                Sugerido pela cotação de {formatDay(quotation.quoted_on)} (1 {quotation.base} ={" "}
                {formatMoney(quotation.rate, quotation.quote)}). <strong>Confira no extrato</strong> —
                o banco cobra spread e IOF, e o que vale é o que entrou de verdade.
              </>
            ) : (
              <>Informe o valor que de fato caiu na conta em {toCurrency}.</>
            )}
          </div>
        </div>
      ) : null}

      <div style={{ marginTop: 14 }}>
        <label style={labelStyle}>
          Nota <span style={{ color: T.inkGhost, fontWeight: 500 }}>(opcional)</span>
        </label>
        <input style={inputStyle} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: reserva do mês" />
      </div>

      <div style={{ ...G, display: "flex", alignItems: "center", gap: 7, fontSize: 11, color: T.inkGhost, marginTop: 14 }}>
        <span style={{ width: 7, height: 7, borderRadius: 9999, background: T.inkFaint, flex: "0 0 7px" }} />
        Não conta como receita ou despesa — só move o saldo.
      </div>
    </ModalShell>
  );
}
