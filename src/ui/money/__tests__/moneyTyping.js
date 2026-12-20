import { fireEvent } from "@testing-library/react";

/**
 * Digita num campo de dinheiro mascarado (F53) como a pessoa: um caractere por vez, sempre no
 * fim do texto que o campo mostra. Os dígitos entram pelos centavos: `typeMoney(el, "150000")` →
 * "1.500,00" (R$) ou "1,500.00" (US$).
 */
export function typeMoney(field, keys) {
  for (const key of String(keys)) fireEvent.change(field, { target: { value: `${field.value}${key}` } });
}

/** Apaga `count` caracteres do fim, como Backspace. */
export function backspaceMoney(field, count = 1) {
  for (let i = 0; i < count; i += 1) fireEvent.change(field, { target: { value: field.value.slice(0, -1) } });
}

/** Cola `text` no campo (o evento de colar leva o texto pelo leitor do "inequívoco primeiro"). */
export function pasteMoney(field, text) {
  fireEvent.paste(field, { clipboardData: { getData: () => text } });
}

/** Esvazia o campo e digita `keys` (apagar tudo + digitar: o jeito de trocar um valor mascarado). */
export function setMoney(field, keys) {
  fireEvent.change(field, { target: { value: "" } });
  typeMoney(field, keys);
}
