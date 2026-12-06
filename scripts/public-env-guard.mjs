// Trava contra segredos no JavaScript público.
//
// Incidente 2026-12-06: a chave SECRETA do Supabase estava em
// NEXT_PUBLIC_SUPABASE_ANON_KEY no Vercel e foi embutida no bundle do site.
// Tudo que começa com NEXT_PUBLIC_ vai para o navegador de qualquer visitante.
//
// Uso (ligado em package.json como prebuild/postbuild):
//   node scripts/public-env-guard.mjs env                 → falha se NEXT_PUBLIC_* tiver segredo
//   node scripts/public-env-guard.mjs bundle .next/static → falha se o bundle tiver segredo
// Nunca imprime o valor encontrado, só o nome da variável ou o arquivo.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const PREFIXO_PUBLICO = 'NEXT_PUBLIC_';
// Exige corpo de chave para não acusar o prefixo solto em código de biblioteca.
const CHAVE_SECRETA_RE = /sb_secret_[A-Za-z0-9_-]{16,}/;
const JWT_RE = /eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const EXTENSOES_BUNDLE_RE = /\.(m?js|map|json)$/;

/** @param {string} token @returns {string | null} */
function roleDoJwt(token) {
  try {
    const payload = Buffer.from(token.split('.')[1], 'base64url').toString('utf8');
    const role = JSON.parse(payload).role;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

/**
 * Diz por que o valor é um segredo, ou null se não parece segredo.
 * @param {unknown} valor
 * @returns {string | null}
 */
export function motivoSegredo(valor) {
  if (typeof valor !== 'string') return null;
  if (CHAVE_SECRETA_RE.test(valor)) return 'chave secreta do Supabase (sb_secret_)';
  for (const m of valor.matchAll(JWT_RE)) {
    if (roleDoJwt(m[0]) === 'service_role') return 'JWT com role service_role';
  }
  return null;
}

/**
 * Variáveis NEXT_PUBLIC_* cujo valor é segredo (sem expor o valor).
 * @param {Record<string, string | undefined>} env
 * @returns {{ nome: string, motivo: string }[]}
 */
export function encontrarSegredosPublicos(env) {
  return Object.entries(env)
    .filter(([nome]) => nome.startsWith(PREFIXO_PUBLICO))
    .map(([nome, valor]) => ({ nome, motivo: motivoSegredo(valor) }))
    .filter((achado) => achado.motivo !== null);
}

/**
 * Arquivos do bundle (js/map/json) que contêm segredo.
 * @param {string} dir pasta servida ao navegador, ex.: .next/static
 * @returns {{ arquivo: string, motivo: string }[]}
 */
export function encontrarSegredosNoBundle(dir) {
  if (!existsSync(dir)) {
    throw new Error(`Pasta do bundle não encontrada: ${dir}`);
  }
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((arquivo) => EXTENSOES_BUNDLE_RE.test(arquivo))
    .map((arquivo) => ({ arquivo, motivo: motivoSegredo(readFileSync(join(dir, arquivo), 'utf8')) }))
    .filter((achado) => achado.motivo !== null);
}

/** @param {string[]} args @returns {number} código de saída */
function executarCli(args) {
  const [modo, dir] = args;
  if (modo === 'env') {
    const achados = encontrarSegredosPublicos(process.env);
    for (const { nome, motivo } of achados) {
      console.error(`✗ ${nome}: ${motivo}. Variáveis NEXT_PUBLIC_ vão para o navegador — use a chave publicável.`);
    }
    return achados.length ? 1 : 0;
  }
  if (modo === 'bundle' && dir) {
    const achados = encontrarSegredosNoBundle(dir);
    for (const { arquivo, motivo } of achados) {
      console.error(`✗ ${join(dir, arquivo)}: ${motivo} no JavaScript público.`);
    }
    return achados.length ? 1 : 0;
  }
  console.error('Uso: node scripts/public-env-guard.mjs env | bundle <pasta>');
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exit(executarCli(process.argv.slice(2)));
  } catch (erro) {
    console.error(`✗ ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exit(1);
  }
}
