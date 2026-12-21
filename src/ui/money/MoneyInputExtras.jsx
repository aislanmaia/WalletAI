import { T } from "../tokens.js";
import { toggleMoneySign } from "./moneyMask.js";
import { G } from "../typography";


/**
 * Botão de sinal dos campos de dinheiro que aceitam negativo. O teclado numérico não tem
 * "-", então o sinal vem daqui ("−" quando positivo, "+" quando negativo). Visual de `Btn`
 * (raio 9, borda 1.5px) em tamanho pequeno.
 */
export function MoneySignToggle({ value, onValueChange, disabled }) {
  const negative = String(value ?? "").startsWith("-");
  return (
    <button
      type="button"
      aria-label="Valor negativo"
      aria-pressed={negative}
      disabled={disabled}
      onClick={() => onValueChange(toggleMoneySign(value))}
      style={{
        ...G,
        flexShrink: 0,
        minWidth: 32,
        height: 32,
        marginLeft: 6,
        padding: "0 8px",
        borderRadius: 9,
        border: `1.5px solid ${negative ? T.red : T.border}`,
        background: negative ? T.redLight : T.surface,
        color: negative ? T.red : T.inkMid,
        fontSize: 16,
        fontWeight: 700,
        cursor: disabled ? "not-allowed" : "pointer",
      }}
    >
      {negative ? "+" : "\u2212"}
    </button>
  );
}

/** Aviso curto sob o campo quando o texto colado não foi entendido; some na próxima digitação. */
export function MoneyPasteNote() {
  return (
    <div role="status" data-testid="money-paste-note" style={{ ...G, width: "100%", fontSize: 12, color: T.inkLight, marginTop: 4 }}>
      Não entendi o valor colado
    </div>
  );
}
