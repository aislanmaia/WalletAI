import React, { useState } from "react";
import { T } from "../../tokens";
import { G } from "../../typography";
import { Btn } from "../../components/primitives";
import { ModalShell } from "./ModalShell.jsx";
import { ACCOUNT_TYPES, ACCOUNT_COLORS, ACCOUNT_ICONS, isPortfolioAccountType } from "./accountMeta.js";
import {
  moneyInputPlaceholder,
  moneyInputStatus,
  parseMoneyInputFor,
} from "../../money/moneyInput.js";
import { MoneyInput } from "../../money/MoneyInput.jsx";
import { rewriteMoneyInputForCurrency } from "../../money/moneyMask.js";
import { useCurrencyOptions } from "../../money/useCurrencyRegistry.js";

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

/** Modal de criar/editar conta. `account` preenchido => modo edição (sem saldo inicial). */
export function AccountFormModal({ account, onClose, onSubmit, isSaving, error, initialCurrency = null }) {
  const editing = !!account;
  const [name, setName] = useState(account?.name || "");
  const [type, setType] = useState(account?.type || "checking");
  const [currency, setCurrency] = useState(account?.currency || initialCurrency || "BRL");
  // O registro é a autoridade sobre o que oferecer. `currency` é o fallback: sem
  // ele, um registro que não respondeu deixaria o seletor VAZIO e a pessoa
  // perderia de vista a moeda da própria conta.
  const { moedas } = useCurrencyOptions(currency);
  // `currency_locked` vem do backend: `true` = a conta já tem lançamento e a moeda
  // não muda mais. **`null` não é "destravado"** — é "ninguém perguntou", e nesse
  // caso a tela mostra o seletor e deixa o backend recusar, como sempre fez.
  const travada = account?.currency_locked === true;
  const [initial, setInitial] = useState("");
  const [initialNotice, setInitialNotice] = useState("");
  const [institution, setInstitution] = useState(account?.institution || "");
  const [color, setColor] = useState(account?.color || ACCOUNT_COLORS[0]);
  const [iconKey, setIconKey] = useState(account?.icon_key || ACCOUNT_ICONS[0]);
  const [includeInTotal, setIncludeInTotal] = useState(account?.include_in_total ?? true);
  // R-MC15 / P2: investimento (e cripto) nunca entra no saldo disponível. A chave some e `include_in_total` grava sempre
  // `false`, também ao trocar o tipo de uma conta existente para investimento (Q-B3-17).
  const portfolioType = isPortfolioAccountType(type);

  // Saldo inicial lido na moeda escolhida (#284): em US$, "1,500" é 1500.
  const initialInvalid = !editing && moneyInputStatus(initial, currency) === "invalid";
  // Aviso de conferência ativo (#290): o número no campo pode não ser o que a
  // pessoa quis — não salva até ela mexer nele.
  const canSave = name.trim().length > 0 && !initialInvalid && !initialNotice && !isSaving;

  /* Trocar a moeda com o saldo inicial já digitado (#290): o texto é relido na
     moeda ANTIGA e reescrito na nova com o mesmo número — "1,500" em R$ (1,5) vira
     "1,50", não 1.500 em US$. O que fica no campo é o que será salvo. */
  function changeCurrency(next) {
    if (next === currency) return;
    // Com o aviso ativo o texto fica parado: reescrever agora levaria para a moeda
    // nova um número que a pessoa ainda não conferiu. O aviso só sai quando ela
    // mexe no campo.
    if (!editing && !initialNotice) {
      const rewritten = rewriteMoneyInputForCurrency(initial, currency, next);
      if (rewritten == null) {
        // Ilegível na moeda antiga, ou com mais casas do que a nova guarda: não há
        // número para levar sem mudá-lo. O texto fica (nunca vira 0) e a tela pede
        // para conferir; salvar fica travado até lá.
        setInitialNotice("Confira o saldo inicial: o valor digitado não pôde ser levado para a moeda escolhida.");
      } else {
        setInitial(rewritten);
      }
    }
    setCurrency(next);
  }

  function handleSubmit() {
    if (!canSave) return;
    const base = {
      name: name.trim(),
      type,
      currency,
      institution: institution.trim() || null,
      color,
      icon_key: iconKey,
      include_in_total: portfolioType ? false : includeInTotal,
    };
    onSubmit(editing ? base : { ...base, initial_balance: parseMoneyInputFor(initial, currency) ?? 0 });
  }

  return (
    <ModalShell
      titleSans={editing ? "Editar" : "Nova"}
      titleSerif="conta"
      onClose={onClose}
      footer={
        <>
          <Btn variant="outGray" onClick={onClose}>Cancelar</Btn>
          <Btn variant="dark" onClick={handleSubmit} disabled={!!initialNotice}>{isSaving ? "Salvando…" : "Salvar conta"}</Btn>
        </>
      }
    >
      {error ? (
        <div style={{ ...G, fontSize: 12, color: T.red, background: T.redLight, borderRadius: 9, padding: "8px 10px", marginBottom: 12 }}>
          {error}
        </div>
      ) : null}

      <div style={{ marginTop: 8 }}>
        <label style={labelStyle}>Nome</label>
        <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Conta corrente" autoFocus />
      </div>

      <div style={{ marginTop: 14 }}>
        <label style={labelStyle}>Tipo</label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, background: T.grayLight, borderRadius: 11, padding: 5 }}>
          {ACCOUNT_TYPES.map((t) => {
            const active = type === t.value;
            return (
              <button
                key={t.value}
                onClick={() => setType(t.value)}
                style={{
                  ...G,
                  textAlign: "center",
                  fontSize: 12.5,
                  fontWeight: 600,
                  padding: "9px 6px",
                  borderRadius: 8,
                  border: "none",
                  background: active ? T.surface : "transparent",
                  color: active ? T.ink : T.inkLight,
                  boxShadow: active ? T.sm : "none",
                  // Travada: a moeda em uso continua legível e as outras somem de
                  // vista. Esconder o campo inteiro faria a pessoa não saber em que
                  // moeda a conta está — que é a informação que ela veio buscar.
                  ...(travada
                    ? { cursor: "not-allowed", opacity: active ? 1 : 0.35 }
                    : { cursor: "pointer" }),
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ marginTop: 14 }}>
        <label style={labelStyle}>Moeda</label>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${moedas.length}, 1fr)`, gap: 5, background: T.grayLight, borderRadius: 11, padding: 5 }}>
          {moedas.map((c) => {
            const active = currency === c.code;
            return (
              <button
                key={c.code}
                onClick={() => !travada && changeCurrency(c.code)}
                aria-pressed={active}
                disabled={travada}
                style={{
                  ...G,
                  textAlign: "center",
                  fontSize: 12.5,
                  fontWeight: 600,
                  padding: "9px 6px",
                  borderRadius: 8,
                  border: "none",
                  background: active ? T.surface : "transparent",
                  color: active ? T.ink : T.inkLight,
                  boxShadow: active ? T.sm : "none",
                  // Travada: a moeda em uso continua legível e as outras somem de
                  // vista. Esconder o campo inteiro faria a pessoa não saber em que
                  // moeda a conta está — que é a informação que ela veio buscar.
                  ...(travada
                    ? { cursor: "not-allowed", opacity: active ? 1 : 0.35 }
                    : { cursor: "pointer" }),
                }}
              >
                {c.symbol} {c.label}
              </button>
            );
          })}
        </div>
        {travada ? (
          <div style={{ ...G, fontSize: 11, color: T.inkGhost, marginTop: 6, lineHeight: 1.45 }}>
            {/* O campo NÃO some: a pessoa precisa continuar vendo em que moeda a
                conta está — é a informação que ela veio buscar. O que sai é a
                possibilidade de trocar, e o motivo fica escrito ao lado. */}
            Esta conta já tem lançamento, e a moeda é a unidade de tudo que está
            gravado nela. Para mudar de moeda, abra outra conta na moeda certa e
            transfira o saldo — a transferência registra os dois valores reais, o que
            saiu e o que entrou.
          </div>
        ) : editing ? (
          <div style={{ ...G, fontSize: 11, color: T.inkGhost, marginTop: 6, lineHeight: 1.45 }}>
            Dá para trocar enquanto a conta não tiver nenhum lançamento — depois disso
            a moeda é a unidade de tudo que já foi registrado nela.
          </div>
        ) : null}
      </div>

      {!editing ? (
        <div style={{ marginTop: 14 }}>
          <label style={labelStyle}>Saldo inicial</label>
          <MoneyInput
            style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }}
            value={initial}
            currency={currency}
            allowNegative
            onValueChange={(text) => { setInitial(text); setInitialNotice(""); }}
            placeholder={moneyInputPlaceholder(currency)}
            aria-label="Saldo inicial"
            aria-invalid={initialInvalid || undefined}
          />
          {initialInvalid ? <div role="alert" style={{ ...G, fontSize: 11, color: T.red, marginTop: 4 }}>Valor inválido</div> : null}
          {initialNotice ? <div role="status" style={{ ...G, fontSize: 11, color: T.amber, marginTop: 4 }}>{initialNotice}</div> : null}
        </div>
      ) : null}

      <div style={{ marginTop: 14 }}>
        <label style={labelStyle}>
          Instituição <span style={{ color: T.inkGhost, fontWeight: 500 }}>(opcional)</span>
        </label>
        <input style={inputStyle} value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Ex.: Nubank, Itaú…" />
      </div>

      <div style={{ marginTop: 14 }}>
        <label style={labelStyle}>Cor &amp; ícone</label>
        <div style={{ display: "flex", gap: 9, marginBottom: 10, flexWrap: "wrap" }}>
          {ACCOUNT_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              aria-label={`cor ${c}`}
              style={{
                width: 26,
                height: 26,
                borderRadius: 9999,
                background: c,
                border: "none",
                cursor: "pointer",
                boxShadow: color === c ? `0 0 0 2px ${T.surface}, 0 0 0 4px ${T.ink}` : "none",
              }}
            />
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {ACCOUNT_ICONS.map((ic) => (
            <button
              key={ic}
              onClick={() => setIconKey(ic)}
              style={{ width: 32, height: 32, borderRadius: 9, border: `1.5px solid ${iconKey === ic ? T.ink : T.border}`, background: T.surface, cursor: "pointer", fontSize: 16 }}
            >
              {ic}
            </button>
          ))}
        </div>
      </div>

      {portfolioType ? null : (
      <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <div style={{ ...G, fontSize: 12, fontWeight: 600, color: T.inkMid }}>Incluir no saldo disponível</div>
          <div style={{ ...G, fontSize: 11, color: T.inkGhost, marginTop: 3 }}>Investimentos normalmente ficam fora.</div>
        </div>
        <button
          onClick={() => setIncludeInTotal((v) => !v)}
          aria-pressed={includeInTotal}
          aria-label="Incluir no saldo disponível"
          style={{ width: 42, height: 24, borderRadius: 9999, background: includeInTotal ? T.green : T.border, position: "relative", border: "none", cursor: "pointer", flex: "0 0 42px" }}
        >
          <span style={{ position: "absolute", top: 2, left: includeInTotal ? 20 : 2, width: 20, height: 20, borderRadius: 9999, background: "#fff", boxShadow: T.sm, transition: "left .15s" }} />
        </button>
      </div>
      )}
    </ModalShell>
  );
}
