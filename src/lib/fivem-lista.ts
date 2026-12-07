/**
 * Lista pública de servidores do FiveM (servers.fivem.net), lida direto da fonte que o próprio
 * site usa: um arquivo grande com todos os servidores, em formato protobuf, um após o outro
 * (cada um com 4 bytes de tamanho na frente). Aqui só lemos os campos que interessam.
 * Sem banco: roda no navegador (botão de puxar) e no robô das 8h (scripts/captacao-fivem.mjs).
 */

export const ENDERECO_LISTA_FIVEM = "https://frontend.cfx-services.net/api/servers/streamRedir/";

export interface ServidorFivem {
  /** código do cfx.re/join/xxxxx */
  codigo: string;
  nome: string;
  /** nome sem as cores ^1 ^2 do FiveM */
  nomeLimpo: string;
  descricao: string;
  jogadores: number;
  vagas: number;
  locale: string;
  tags: string[];
  vars: Record<string, string>;
}

class Leitor {
  pos = 0;
  constructor(
    readonly buf: Uint8Array,
    readonly fim = buf.length,
  ) {}
  varint(): number {
    let r = 0;
    let mult = 1;
    for (;;) {
      const b = this.buf[this.pos++]!;
      r += (b & 0x7f) * mult;
      if (b < 0x80) return r;
      mult *= 128;
      if (mult > 2 ** 63) throw new Error("varint inválido");
    }
  }
  pedaco(): Uint8Array {
    const n = this.varint();
    const p = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return p;
  }
  pular(tipo: number) {
    if (tipo === 0) this.varint();
    else if (tipo === 1) this.pos += 8;
    else if (tipo === 2) {
      // o tamanho vem antes: lê primeiro, depois anda (this.pos += this.varint() perderia os bytes do tamanho)
      const n = this.varint();
      this.pos += n;
    }
    else if (tipo === 5) this.pos += 4;
    else throw new Error(`tipo protobuf ${tipo}`);
  }
}

const texto = new TextDecoder();

/** Tira os códigos de cor do FiveM (^0 a ^9) e espaços repetidos. */
export function limparNomeFivem(nome: string): string {
  return nome
    .replace(/\^\d/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function lerDados(bytes: Uint8Array, codigo: string): ServidorFivem {
  const l = new Leitor(bytes);
  const s: ServidorFivem = { codigo, nome: "", nomeLimpo: "", descricao: "", jogadores: 0, vagas: 0, locale: "", tags: [], vars: {} };
  while (l.pos < l.fim) {
    const chave = l.varint();
    const campo = chave >>> 3;
    const tipo = chave & 7;
    if (campo === 1 && tipo === 0) s.vagas = l.varint();
    else if (campo === 2 && tipo === 0) s.jogadores = l.varint();
    else if (campo === 4 && tipo === 2) s.nome = texto.decode(l.pedaco());
    else if (campo === 12 && tipo === 2) {
      const e = new Leitor(l.pedaco());
      let k = "";
      let v = "";
      while (e.pos < e.fim) {
        const ch = e.varint();
        if (ch >>> 3 === 1 && (ch & 7) === 2) k = texto.decode(e.pedaco());
        else if (ch >>> 3 === 2 && (ch & 7) === 2) v = texto.decode(e.pedaco());
        else e.pular(ch & 7);
      }
      if (k) s.vars[k] = v;
    } else l.pular(tipo);
  }
  s.nomeLimpo = limparNomeFivem(s.vars["sv_projectName"] || s.nome);
  s.descricao = limparNomeFivem(s.vars["sv_projectDesc"] ?? "");
  s.locale = s.vars["locale"] ?? "";
  s.tags = (s.vars["tags"] ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  return s;
}

/**
 * Nome curto: só o nome, sem o chamariz que vem depois ("LIGA DAS TROPAS S1 —> .gg/x" → "LIGA DAS TROPAS S1",
 * "CIDADE NOBRE🡺WIPOU HJ" → "CIDADE NOBRE"). Se sobrar pouco, fica o nome inteiro.
 */
export function nomeCurtoFivem(nome: string): string {
  const limpo = limparNomeFivem(nome);
  const corte = limpo.split(/\s*(?:»|«|—>|->|=>|➜|→|🡺|🡸|\||>|<|\[|#|•|·|—|–|\s-\s)\s*/u)[0]?.trim() ?? "";
  return corte.length >= 3 ? corte : limpo;
}

/** Lê o arquivo inteiro da lista e devolve todos os servidores. */
export function lerListaFivem(buf: Uint8Array): ServidorFivem[] {
  const lista: ServidorFivem[] = [];
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let pos = 0;
  while (pos + 4 <= buf.length) {
    const n = dv.getUint32(pos, true);
    pos += 4;
    if (n <= 0 || pos + n > buf.length) break;
    const msg = new Leitor(buf.subarray(pos, pos + n));
    pos += n;
    let codigo = "";
    let dados: Uint8Array | null = null;
    try {
      while (msg.pos < msg.fim) {
        const chave = msg.varint();
        if (chave >>> 3 === 1 && (chave & 7) === 2) codigo = texto.decode(msg.pedaco());
        else if (chave >>> 3 === 2 && (chave & 7) === 2) dados = msg.pedaco();
        else msg.pular(chave & 7);
      }
      if (codigo && dados) lista.push(lerDados(dados, codigo));
    } catch {
      // um servidor com dado estranho não derruba a lista inteira
    }
  }
  return lista;
}

/** Servidor brasileiro: o idioma do servidor é pt-BR (o mesmo filtro da bandeira do Brasil no site do FiveM). */
export const ehBrasileiro = (s: ServidorFivem) => /^pt[-_]br$/i.test(s.locale.trim());

export type TipoServidorFivem = "tropa" | "cidade";

/** Tropa/PvP (liga, x1, treino, guerra) ou cidade de RP. */
export function tipoDoServidor(s: ServidorFivem): TipoServidorFivem {
  const t = `${s.nomeLimpo} ${s.descricao} ${s.tags.join(" ")}`.toLowerCase();
  if (/\btropas?\b|\bpvp\b|\bx1\b|\bliga\b|\btreino\b|\bguerra\b|\bcsgo\b|\b5v5\b|\bbattle ?royale\b/.test(t)) return "tropa";
  return "cidade";
}

/** Redes sociais que o servidor divulga nas variáveis públicas e na descrição. */
export function redesDoServidor(s: ServidorFivem): { url: string; rotulo: string }[] {
  const achados = new Map<string, string>();
  const add = (url: string, rotulo: string) => {
    let u = url.trim().replace(/[).,;]+$/, "");
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    const chave = u.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "");
    if (!achados.has(chave)) achados.set(chave, rotulo);
  };
  add(`https://cfx.re/join/${s.codigo}`, "Servidor no FiveM");
  for (const [k, v] of Object.entries(s.vars)) {
    const valor = (v ?? "").trim();
    if (!valor || valor.length > 300) continue;
    const kl = k.toLowerCase();
    if (/discord/.test(kl) && /discord(app)?\.(gg|com)/i.test(valor)) add(valor, "Discord");
    else if (/discord/.test(kl) && /^[\w-]{2,32}$/.test(valor)) add(`https://discord.gg/${valor}`, "Discord");
    else if (/insta/.test(kl) && /instagram\.com/i.test(valor)) add(valor, "Instagram");
    else if (/insta/.test(kl) && /^@?[\w.]{2,30}$/.test(valor)) add(`https://instagram.com/${valor.replace(/^@/, "")}`, "Instagram");
    else if (/tiktok/.test(kl) && /tiktok\.com/i.test(valor)) add(valor, "TikTok");
    else if (/youtube|yt/.test(kl) && /youtu/i.test(valor)) add(valor, "YouTube");
    else if (/twitch/.test(kl) && /twitch\.tv/i.test(valor)) add(valor, "Twitch");
    else if (/(site|web|loja|store|url)/.test(kl) && /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(valor) && !/cfx-services|\.(png|jpe?g|gif|webp)$/i.test(valor))
      add(valor, "Site");
  }
  // links soltos no nome/descrição (ex.: ".gg/ligadastropas", "discord.gg/xxx")
  const solto = `${s.nome} ${s.descricao}`;
  for (const m of solto.matchAll(/(?:discord(?:app)?\.(?:gg|com\/invite)\/|(?<![\w.])\.gg\/)([\w-]{2,32})/gi)) add(`https://discord.gg/${m[1]}`, "Discord");
  for (const m of solto.matchAll(/instagram\.com\/([\w.]{2,30})/gi)) add(`https://instagram.com/${m[1]}`, "Instagram");
  return [...achados.entries()].map(([chave, rotulo]) => ({ url: `https://${chave}`, rotulo }));
}

/** Dono/desenvolvedor que o servidor divulga (vars "Owner", "Dono"...). */
export function donoDoServidor(s: ServidorFivem): string {
  for (const [k, v] of Object.entries(s.vars)) {
    if (/^(owner|dono|fundador|ceo|criador)$/i.test(k) && v && v.length <= 80) return limparNomeFivem(v);
  }
  return "";
}
