// Normaliza erros de chamadas HTTP em uma string segura para renderizar no React.
// O FastAPI devolve `detail` como string (HTTPException) ou como array de
// { type, loc, msg, input, ctx } (422 de validação). Renderizar o array direto
// em JSX derruba a página ("Objects are not valid as a React child").

export const MENSAGEM_ERRO_PADRAO = 'Falha ao escanear.';

function comoTextoNaoVazio(valor: unknown): string | null {
    return typeof valor === 'string' && valor.trim() !== '' ? valor : null;
}

// Item do array `detail` do FastAPI: string solta ou { loc, msg }. A msg ganha o
// nome do campo (último elemento textual de loc, ex.: "ticker") quando existir.
function mensagemDeItem(item: unknown): string | null {
    const texto = comoTextoNaoVazio(item);
    if (texto) return texto;
    if (item === null || typeof item !== 'object') return null;

    const { msg, loc } = item as { msg?: unknown; loc?: unknown };
    const mensagem = comoTextoNaoVazio(msg);
    if (!mensagem) return null;

    const campo = Array.isArray(loc)
        ? loc.filter((parte): parte is string => comoTextoNaoVazio(parte) !== null).at(-1)
        : undefined;
    return campo ? `${campo}: ${mensagem}` : mensagem;
}

/** Extrai texto legível do campo `detail` do FastAPI; null se não houver nada utilizável. */
export function mensagemDeDetail(detail: unknown): string | null {
    const texto = comoTextoNaoVazio(detail);
    if (texto) return texto;

    if (Array.isArray(detail)) {
        const mensagens = detail
            .map(mensagemDeItem)
            .filter((msg): msg is string => msg !== null);
        return mensagens.length > 0 ? mensagens.join('; ') : null;
    }

    if (detail !== null && typeof detail === 'object') {
        const { msg, message } = detail as { msg?: unknown; message?: unknown };
        return comoTextoNaoVazio(msg) ?? comoTextoNaoVazio(message);
    }

    return null;
}

/** Converte qualquer erro (axios, Error, valor desconhecido) em string. */
export function mensagemDeErro(err: unknown, fallback: string = MENSAGEM_ERRO_PADRAO): string {
    if (err !== null && typeof err === 'object') {
        const { response, message } = err as {
            response?: { data?: { detail?: unknown } | null } | null;
            message?: unknown;
        };
        return mensagemDeDetail(response?.data?.detail) ?? comoTextoNaoVazio(message) ?? fallback;
    }
    return fallback;
}
