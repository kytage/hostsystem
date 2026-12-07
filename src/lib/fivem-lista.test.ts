import { test } from "node:test";
import assert from "node:assert/strict";
import { lerListaFivem, nomeCurtoFivem, redesDoServidor, tipoDoServidor, ehBrasileiro, type ServidorFivem } from "./fivem-lista";

const srv = (p: Partial<ServidorFivem>): ServidorFivem => ({
  codigo: "abc123", nome: "", nomeLimpo: "", descricao: "", jogadores: 10, vagas: 2048, locale: "pt-BR", tags: [], vars: {}, ...p,
});

test("nome curto tira o chamariz", () => {
  assert.equal(nomeCurtoFivem("LIGA DAS TROPAS S1 —> .gg/ligadastropas"), "LIGA DAS TROPAS S1");
  assert.equal(nomeCurtoFivem("CIDADE NOBRE🡺WIPOU HJ 21-OUT🡸"), "CIDADE NOBRE");
  assert.equal(nomeCurtoFivem("^1KUSH PVP » ENDGAME"), "KUSH PVP");
  assert.equal(nomeCurtoFivem("BRAVA"), "BRAVA");
});

test("tropa x cidade e Brasil", () => {
  assert.equal(tipoDoServidor(srv({ nomeLimpo: "LIGA DAS TROPAS S1" })), "tropa");
  assert.equal(tipoDoServidor(srv({ nomeLimpo: "BRAVA", tags: ["rp", "vrp"] })), "cidade");
  assert.equal(ehBrasileiro(srv({ locale: "pt-BR" })), true);
  assert.equal(ehBrasileiro(srv({ locale: "en-US" })), false);
});

test("redes do servidor (vars e descrição)", () => {
  const r = redesDoServidor(
    srv({ nome: "X —> .gg/ligadastropas", vars: { Instagram: "instagram.com/hostrpgg", discord_link: "https://discord.gg/hostrp", banner: "https://x.png" } }),
  ).map((x) => x.url);
  assert.ok(r.includes("https://cfx.re/join/abc123"));
  assert.ok(r.includes("https://instagram.com/hostrpgg"));
  assert.ok(r.includes("https://discord.gg/hostrp"));
  assert.ok(r.includes("https://discord.gg/ligadastropas"));
});

test("lê a lista em protobuf (um servidor)", () => {
  const enc = new TextEncoder();
  const campo = (n: number, bytes: Uint8Array) => [(n << 3) | 2, bytes.length, ...bytes];
  const varint = (n: number, v: number) => [(n << 3) | 0, v];
  const entrada = new Uint8Array([...campo(1, enc.encode("locale")), ...campo(2, enc.encode("pt-BR"))]);
  const dados = new Uint8Array([...varint(1, 100), ...varint(2, 42), ...campo(4, enc.encode("TROPA TESTE")), ...campo(12, entrada)]);
  const msg = new Uint8Array([...campo(1, enc.encode("zz9")), ...campo(2, dados)]);
  const buf = new Uint8Array(4 + msg.length);
  new DataView(buf.buffer).setUint32(0, msg.length, true);
  buf.set(msg, 4);
  const [s] = lerListaFivem(buf);
  assert.equal(s?.codigo, "zz9");
  assert.equal(s?.jogadores, 42);
  assert.equal(s?.nomeLimpo, "TROPA TESTE");
  assert.equal(s?.locale, "pt-BR");
});
