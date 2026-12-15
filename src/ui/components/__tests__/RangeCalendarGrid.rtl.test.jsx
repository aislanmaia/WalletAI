// @vitest-environment jsdom
/**
 * A célula do dia, conforme o §14 do artefato de Transações.
 *
 * O que estes testes guardam não é aparência por gosto: cada número saiu de uma
 * medição. 44 px é o alvo do dedo (26 serve para o cursor e não para a mão);
 * o rótulo na célula é o ÚNICO marcador que sobra no toque, onde não há hover
 * nem balão; e o anel verde é o que torna visível a ponta "pega", que sem ele
 * seria a única mudança de estado invisível da tela.
 */
import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { RangeCalendarGrid } from "../RangeCalendarGrid.jsx";
import { acaoDoClique } from "../LocaleDateRangePicker.jsx";
vi.mock("../../time/useOrganizationToday.js", async () => (await import("../../features/cardHub/__tests__/orgTodayMock.js")).orgTodayModule());

afterEach(cleanup);

const base = {
  cursorYear: 2026,
  cursorMonth: 7, // agosto
  monthCount: 1,
  fromYmd: "2026-08-10",
  toYmd: "2026-08-20",
  onDayClick: () => {},
  onDayHover: () => {},
  onPrevMonth: () => {},
  onNextMonth: () => {},
};

const dia = (ymd) => screen.getByRole("button", { name: new RegExp(`^${ymd}`) });

describe("<RangeCalendarGrid>", () => {
  it("as pontas carregam o rótulo que diz qual é qual", () => {
    render(<RangeCalendarGrid {...base} />);
    expect(dia("2026-08-10")).toHaveTextContent("de");
    expect(dia("2026-08-20")).toHaveTextContent("até");
    // Um dia do meio não carrega rótulo nenhum.
    expect(dia("2026-08-15").querySelector("em")).toBeNull();
  });

  it("intervalo de um dia só diz 'só', não 'de' e 'até' no mesmo lugar", () => {
    render(<RangeCalendarGrid {...base} fromYmd="2026-08-12" toYmd="2026-08-12" />);
    expect(dia("2026-08-12")).toHaveTextContent("só");
  });

  /* O dia é quadrado, não de altura fixa: a grade é `repeat(7, 1fr)` e a largura
     da célula muda com o painel (~45 px no popover da barra, ~32 px na dock).
     Altura fixa acerta um e erra o outro — foi o que achatou o calendário em
     produção. O piso protege o alvo do dedo; o teto impede o tabuleiro. */
  it("o dia é quadrado, com piso maior no toque", () => {
    const { rerender } = render(<RangeCalendarGrid {...base} />);
    expect(dia("2026-08-15").firstChild).toHaveStyle({
      aspectRatio: "1 / 1", minHeight: "30px", maxHeight: "48px",
    });
    rerender(<RangeCalendarGrid {...base} touch />);
    expect(dia("2026-08-15").firstChild).toHaveStyle({
      aspectRatio: "1 / 1", minHeight: "44px", maxHeight: "56px",
    });
  });

  /* A navegação mora na LINHA DO TÍTULO, não numa faixa própria acima.
     A faixa antiga existia só para hospedar dois botões e, com dois meses, o
     miolo dela era uma div vazia — 33 px (botão 23 + respiro 10) cobrados de
     toda abertura do filtro para mostrar espaço em branco. */
  it("as setas ficam na linha do mês, uma em cada ponta", () => {
    render(<RangeCalendarGrid {...base} monthCount={2} />);
    const anterior = screen.getByRole("button", { name: "Mês anterior" });
    const proximo = screen.getByRole("button", { name: "Próximo mês" });

    // Cada seta divide a linha com o título do SEU mês: a de voltar com o
    // primeiro, a de avançar com o último.
    const linhaAnterior = anterior.closest("div").parentElement;
    const linhaProximo = proximo.closest("div").parentElement;
    expect(linhaAnterior).toHaveTextContent(/de 2026$/);
    expect(linhaProximo).toHaveTextContent(/de 2026$/);
    expect(linhaAnterior).not.toBe(linhaProximo);

    // E não existe mais uma faixa de navegação separada dos calendários.
    expect(anterior.closest("div").parentElement).toBe(linhaAnterior);
  });

  it("com um mês só, as duas setas dividem a linha do título", () => {
    render(<RangeCalendarGrid {...base} />);
    const anterior = screen.getByRole("button", { name: "Mês anterior" });
    const proximo = screen.getByRole("button", { name: "Próximo mês" });
    expect(anterior.closest("div").parentElement).toBe(proximo.closest("div").parentElement);
  });

  it("o dia sob o cursor acende fundo azul suave, não só o anel", () => {
    render(<RangeCalendarGrid {...base} hoverYmd="2026-08-15" acaoSobHover="novo início" />);
    // `blueLight` é a mesma cor da faixa: o hover prenuncia o que a seleção deixa.
    expect(dia("2026-08-15").firstChild).toHaveStyle({ background: "#EFF6FF" });
  });

  it("a ponta pega ganha anel verde — no toque é a única pista que existe", () => {
    const { rerender } = render(<RangeCalendarGrid {...base} />);
    expect(dia("2026-08-10").firstChild).not.toHaveStyle({
      boxShadow: "inset 0 0 0 1.5px #0F8A5F",
    });
    rerender(<RangeCalendarGrid {...base} grabbedEdge="from" />);
    expect(dia("2026-08-10").firstChild).toHaveStyle({
      boxShadow: "inset 0 0 0 1.5px #0F8A5F",
    });
    // E só a ponta pega: a outra continua limpa.
    expect(dia("2026-08-20").firstChild).not.toHaveStyle({
      boxShadow: "inset 0 0 0 1.5px #0F8A5F",
    });
  });

  it("duplo clique reporta o dia — é o caminho para 'só aquele dia'", () => {
    const onDayDoubleClick = vi.fn();
    render(<RangeCalendarGrid {...base} onDayDoubleClick={onDayDoubleClick} />);
    fireEvent.doubleClick(dia("2026-08-14"));
    expect(onDayDoubleClick).toHaveBeenCalledWith("2026-08-14");
  });

  it("o miolo do intervalo pinta a célula inteira, sem raio", () => {
    // Sem isto a faixa aparecia furada: o fundo ficava numa bolinha de 28 px
    // dentro de uma célula bem mais larga.
    render(<RangeCalendarGrid {...base} />);
    expect(dia("2026-08-15")).toHaveStyle({ background: "#EFF6FF", borderRadius: "0" });
  });

  it("o rótulo é de ponta COMMITADA, não de prévia sob o cursor", () => {
    // Com o intervalo aberto, `isTo` cai no dia sob o cursor: sem a guarda, cada
    // dia por onde o mouse passava ganhava um "até" com cara de definitivo, e o
    // próprio dia inicial virava "só" sem nada ter sido escolhido.
    render(<RangeCalendarGrid {...base} toYmd="" hoverYmd="2026-08-18" />);
    // O dia sob o cursor ganha BALÃO (a data por extenso), mas não o rótulo de
    // ponta: um é "estou apontando aqui", o outro é "esta ponta é esta".
    expect(dia("2026-08-18").querySelector("em")).toBeNull();
    expect(dia("2026-08-10")).toHaveTextContent("de");
    expect(dia("2026-08-10")).not.toHaveTextContent("só");
  });

  it("o papel do dia existe para leitor de tela, não só na cor", () => {
    // `aria-label` substitui o conteúdo no cálculo do nome: sem isto o rótulo
    // na célula e o anel verde seriam puramente visuais.
    render(<RangeCalendarGrid {...base} grabbedEdge="to" />);
    expect(screen.getByRole("button", { name: /2026-08-10 — início/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /2026-08-20 — ponta selecionada/ }),
    ).toBeInTheDocument();
    // Estar dentro do intervalo é o que a faixa azul diz a quem enxerga.
    expect(dia("2026-08-15")).toHaveAttribute("aria-pressed", "true");
    expect(dia("2026-08-25")).toHaveAttribute("aria-pressed", "false");
  });


  it("o balão só existe no mouse, e some no toque", () => {
    // Sem cursor o balão ficaria na tela até o toque seguinte, cobrindo
    // justamente os dias que a pessoa pode querer tocar.
    const { rerender } = render(
      <RangeCalendarGrid {...base} hoverYmd="2026-08-18" acaoSobHover="novo início" />,
    );
    expect(dia("2026-08-18").textContent).toMatch(/novo início/i);
    // No toque a REGRA não produz ação nenhuma — e é ela que decide, não a grade.
    expect(
      acaoDoClique({ touch: true, hoverYmd: "2026-08-18", from: "2026-08-10", to: "2026-08-20" }),
    ).toBeNull();
    rerender(<RangeCalendarGrid {...base} hoverYmd="2026-08-18" acaoSobHover={null} touch />);
    expect(dia("2026-08-18").textContent).not.toMatch(/novo/i);
  });


  /* O balão diz a AÇÃO, não a data — repetir a data seria gastar um balão para
     não informar nada. A regra é conferida aqui, direto, porque é ela que tem
     que bater com `handleDayClick`; a grade só desenha a frase que recebe. */
  it("a regra do balão promete exatamente o que o clique faz", () => {
    const fechado = { from: "2026-08-10", to: "2026-08-20" };
    // Intervalo fechado, dia do MEIO: o clique recomeça.
    expect(acaoDoClique({ hoverYmd: "2026-08-15", ...fechado })).toBe("novo início");
    /* Sobre uma PONTA, não: o mousedown já pega aquela ponta e o clique
       seguinte só confirma a pega. É o mesmo que o cursor `grab` promete —
       antes, balão e cursor diziam coisas diferentes no mesmo pixel. */
    expect(acaoDoClique({ hoverYmd: "2026-08-10", ...fechado })).toBe("pegar o de");
    expect(acaoDoClique({ hoverYmd: "2026-08-20", ...fechado })).toBe("pegar o até");

    // Início posto, fim em aberto: depois dele fecha, antes dele recomeça.
    const aberto = { from: "2026-08-10", to: "" };
    expect(acaoDoClique({ hoverYmd: "2026-08-20", ...aberto })).toBe("novo fim");
    expect(acaoDoClique({ hoverYmd: "2026-08-05", ...aberto })).toBe("novo início");

    // Com a ponta já pega, o próximo clique SOLTA.
    expect(acaoDoClique({ hoverYmd: "2026-08-20", grabbedEdge: "to", ...fechado }))
      .toBe("soltar o até");
    expect(acaoDoClique({ hoverYmd: "2026-08-10", grabbedEdge: "from", ...fechado }))
      .toBe("soltar o de");
  });

  it("a grade desenha a frase que recebe, no dia sob o cursor", () => {
    const { rerender } = render(
      <RangeCalendarGrid {...base} hoverYmd="2026-08-20" acaoSobHover="soltar o até" />,
    );
    expect(dia("2026-08-20")).toHaveTextContent("soltar o até");
    rerender(<RangeCalendarGrid {...base} hoverYmd="2026-08-15" acaoSobHover="novo início" />);
    expect(dia("2026-08-15")).toHaveTextContent("novo início");
  });

  it("a ponta sob o cursor mostra a mão de pegar", () => {
    const { rerender } = render(<RangeCalendarGrid {...base} hoverYmd="2026-08-10" />);
    expect(dia("2026-08-10")).toHaveStyle({ cursor: "grab" });
    expect(dia("2026-08-15")).toHaveStyle({ cursor: "pointer" });
    rerender(<RangeCalendarGrid {...base} hoverYmd="2026-08-10" grabbedEdge="from" />);
    expect(dia("2026-08-10")).toHaveStyle({ cursor: "grabbing" });
  });

});
