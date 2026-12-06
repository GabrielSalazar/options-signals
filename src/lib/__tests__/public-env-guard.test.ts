// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  encontrarSegredosNoBundle,
  encontrarSegredosPublicos,
  motivoSegredo,
} from '../../../scripts/public-env-guard.mjs';

// Chaves falsas montadas em tempo de execução para não acionar secret scanning.
const CHAVE_SECRETA = ['sb', 'secret', 'Ab3dE6gH9jK2mN5pQ8sT1vW4yZ7'].join('_');
const CHAVE_PUBLICAVEL = ['sb', 'publishable', 'Ab3dE6gH9jK2mN5pQ8sT1vW4yZ7'].join('_');

function jwtFalso(payload: Record<string, unknown>): string {
  const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.assinatura-falsa`;
}

const SCRIPT = resolve(__dirname, '../../../scripts/public-env-guard.mjs');
const dirsTemporarios: string[] = [];

function bundleTemporario(arquivos: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-'));
  dirsTemporarios.push(dir);
  for (const [caminho, conteudo] of Object.entries(arquivos)) {
    const completo = join(dir, caminho);
    mkdirSync(join(completo, '..'), { recursive: true });
    writeFileSync(completo, conteudo);
  }
  return dir;
}

afterEach(() => {
  for (const dir of dirsTemporarios.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('motivoSegredo', () => {
  it('detecta chave secreta do Supabase', () => {
    expect(motivoSegredo(CHAVE_SECRETA)).toMatch(/sb_secret_/);
  });

  it('aceita a chave publicável', () => {
    expect(motivoSegredo(CHAVE_PUBLICAVEL)).toBeNull();
  });

  it('ignora o prefixo solto sem corpo de chave (texto de biblioteca)', () => {
    expect(motivoSegredo('if (k.startsWith("sb_secret_")) throw new Error()')).toBeNull();
  });

  it('detecta JWT com role service_role e aceita JWT anon', () => {
    expect(motivoSegredo(jwtFalso({ role: 'service_role' }))).toMatch(/service_role/);
    expect(motivoSegredo(jwtFalso({ role: 'anon' }))).toBeNull();
  });

  it('não quebra com valores não string ou JWT malformado', () => {
    expect(motivoSegredo(undefined)).toBeNull();
    expect(motivoSegredo('eyJxx.eyJyy.zz')).toBeNull();
  });
});

describe('encontrarSegredosPublicos', () => {
  it('só considera variáveis NEXT_PUBLIC_ e não expõe o valor', () => {
    const achados = encontrarSegredosPublicos({
      NEXT_PUBLIC_SUPABASE_ANON_KEY: CHAVE_SECRETA,
      NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: CHAVE_SECRETA,
    });
    expect(achados).toEqual([
      { nome: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', motivo: expect.stringMatching(/sb_secret_/) },
    ]);
    expect(JSON.stringify(achados)).not.toContain(CHAVE_SECRETA);
  });

  it('retorna vazio com a chave publicável', () => {
    expect(encontrarSegredosPublicos({ NEXT_PUBLIC_SUPABASE_ANON_KEY: CHAVE_PUBLICAVEL })).toEqual([]);
  });
});

describe('encontrarSegredosNoBundle', () => {
  it('aponta o arquivo do bundle que contém segredo', () => {
    const dir = bundleTemporario({
      'chunks/app.js': `const k="${CHAVE_PUBLICAVEL}";`,
      'chunks/sub/vaza.js': `let rz="${CHAVE_SECRETA}";`,
      'chunks/vaza.js.map': `{"sourcesContent":["${jwtFalso({ role: 'service_role' })}"]}`,
      'media/fonte.woff2': CHAVE_SECRETA,
    });
    const achados = encontrarSegredosNoBundle(dir).map((a) => a.arquivo.replace(/\\/g, '/')).sort();
    expect(achados).toEqual(['chunks/sub/vaza.js', 'chunks/vaza.js.map']);
  });

  it('retorna vazio para bundle limpo', () => {
    const dir = bundleTemporario({ 'chunks/app.js': `const k="${CHAVE_PUBLICAVEL}";` });
    expect(encontrarSegredosNoBundle(dir)).toEqual([]);
  });

  it('falha com mensagem clara se a pasta do bundle não existe', () => {
    expect(() => encontrarSegredosNoBundle(join(tmpdir(), 'nao-existe-xyz-123'))).toThrow(/não encontrad/);
  });
});

describe('CLI', () => {
  it('modo env sai com 1 e não imprime o valor do segredo', () => {
    const r = spawnSync(process.execPath, [SCRIPT, 'env'], {
      env: { PATH: process.env.PATH, NEXT_PUBLIC_SUPABASE_ANON_KEY: CHAVE_SECRETA },
      encoding: 'utf8',
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY');
    expect(r.stdout + r.stderr).not.toContain(CHAVE_SECRETA);
  });

  it('modo env sai com 0 sem segredos públicos', () => {
    const r = spawnSync(process.execPath, [SCRIPT, 'env'], {
      env: { PATH: process.env.PATH, NEXT_PUBLIC_SUPABASE_ANON_KEY: CHAVE_PUBLICAVEL },
      encoding: 'utf8',
    });
    expect(r.status).toBe(0);
  });

  it('modo bundle sai com 1 quando acha segredo', () => {
    const dir = bundleTemporario({ 'chunks/vaza.js': `x="${CHAVE_SECRETA}"` });
    const r = spawnSync(process.execPath, [SCRIPT, 'bundle', dir], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/vaza\.js/);
    expect(r.stdout + r.stderr).not.toContain(CHAVE_SECRETA);
  });
});
