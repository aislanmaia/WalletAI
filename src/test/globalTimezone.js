/**
 * Fixa o fuso do APARELHO dos testes em UTC (vitest `globalSetup`, roda antes dos trabalhadores nascerem, que herdam o ambiente).
 *
 * Por quê: o app não pode ler o dia do aparelho para nada que seja dinheiro (SPEC-telas §3.3, a trava F-H5), e os testes de fuso
 * simulam "a organização em São Paulo às 22:00, o aparelho já no dia seguinte" (T22 = 13/12 01:00 UTC). Com o aparelho em
 * São Paulo (UTC-3) o dia dele é o da organização e nenhum teste distingue um do outro: a mutação "usar o dia do aparelho"
 * sobrevive. Em UTC ela morre. A suíte inteira passa em UTC (medido em 13/12, ver o PR do F-2).
 */
export default function setup() {
  process.env.TZ = "UTC";
}
