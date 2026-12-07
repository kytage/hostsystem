import { test } from "node:test";
import assert from "node:assert/strict";
import { itemDoDetalhe, lerComando, resumoDoLote, separarPessoa } from "./registros-leitura";

const log = (canal: string, mensagem: string) => ({ id: 1, canal, mensagem, criado_em: "2026-12-06T22:58:54Z" });

test("item VIP: separa responsável, usuário e item", () => {
  const c = lerComando(
    log(
      "infos-players/itemadm-vip",
      "ITEM ESPECIAL\n\nResponsável: #10 - Jinx Profeta\nUsuário: #457 - Medepiloh Nodente\nItem: 1x novoslot\n05/12/2026 19:44:52",
    ),
  );
  assert.ok(c);
  assert.equal(c.tipo, "vip");
  assert.equal(c.responsavelId, "10");
  assert.equal(c.responsavelNome, "Jinx Profeta");
  assert.equal(c.usuario, "#457 - Medepiloh Nodente");
  assert.equal(c.detalhe, "1x novoslot");
  assert.equal(itemDoDetalhe(c.detalhe), "novoslot");
});

test("addcar: veículo e tempo no detalhe", () => {
  const c = lerComando(
    log(
      "staffs/addcar",
      "ADDCAR\n\nResponsável: #8 - Julia Pocoto\nUsuário: #879 - Silva Kodiak\nVeículo: UPFLADRAGONBLUE\nTempo: 30 dia(s)\n06/12/2026 19:58:53",
    ),
  );
  assert.ok(c);
  assert.equal(c.responsavelId, "8");
  assert.equal(c.detalhe, "UPFLADRAGONBLUE · 30 dia(s)");
});

test("ADDCAR (MANAGER) fica fora dos registros", () => {
  assert.equal(lerComando(log("staffs/addcar", "ADDCAR (MANAGER)\n\nVeículo: annis34\nUsuário: #1779 - Astro Soares\nTempo: 30 dia(s)")), null);
  assert.equal(lerComando(log("staffs/addcar", "**ADDCAR (MANAGER)**\n\nVeículo: x")), null);
});

test("ADDCAR (MANAGER) com Responsável entra", () => {
  const c = lerComando(log("staffs/addcar", "ADDCAR (MANAGER)\n\nResponsável: #7 - Max Carai\nVeículo: annis34\nUsuário: #1779 - Astro Soares\nTempo: 30 dia(s)"));
  assert.ok(c);
  assert.equal(c.responsavelId, "7");
  assert.equal(c.detalhe, "annis34 · 30 dia(s)");
});

test("addcar sem tempo (Max)", () => {
  const c = lerComando(log("staffs/addcar", "ADDCAR\n\nResponsável: #7 - Max Carai\nUsuário: #7 - Max Carai\nVeículo: tfm140i"));
  assert.ok(c);
  assert.equal(c.responsavelId, "7");
  assert.equal(c.detalhe, "tfm140i");
});

test("canal fora da lista é ignorado", () => {
  assert.equal(lerComando(log("staffs/itemadm", "ITEMADM")), null);
});

test("separarPessoa e resumo do lote", () => {
  assert.deepEqual(separarPessoa("#7 - Max Zakon"), { id: "7", nome: "Max Zakon" });
  assert.deepEqual(separarPessoa("Fulano"), { id: "", nome: "Fulano" });
  const tipos = [...Array(10).fill({ tipo: "addcar" }), ...Array(3).fill({ tipo: "voucher" })];
  assert.equal(resumoDoLote(tipos), "10 Addcar + 3 Voucher do site");
});
