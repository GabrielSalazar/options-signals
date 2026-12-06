import { describe, it, expect } from 'vitest';
import { mensagemDeErro } from '../api-error';

const axiosErro = (data: unknown, message = 'Request failed with status code 422') => ({
    response: { data },
    message,
});

describe('mensagemDeErro', () => {
    it('devolve detail quando é string', () => {
        expect(mensagemDeErro(axiosErro({ detail: 'Ticker não encontrado' }))).toBe('Ticker não encontrado');
    });

    it('junta as msg quando detail é array (422 do FastAPI)', () => {
        const detail = [
            { type: 'string_pattern_mismatch', loc: ['path', 'ticker'], msg: 'String should match pattern', input: 'ABC' },
            { type: 'x', loc: ['query', 'y'], msg: 'Outra falha', input: 1 },
        ];
        expect(mensagemDeErro(axiosErro({ detail }))).toBe('ticker: String should match pattern; y: Outra falha');
    });

    it('ignora itens do array sem msg', () => {
        const detail = [{ type: 'x' }, null, { msg: 'Só esta' }];
        expect(mensagemDeErro(axiosErro({ detail }))).toBe('Só esta');
    });

    it('aceita itens string dentro do array de detail', () => {
        expect(mensagemDeErro(axiosErro({ detail: ['falha x'] }))).toBe('falha x');
        expect(mensagemDeErro(axiosErro({ detail: ['falha x', { msg: 'falha y' }, ''] }))).toBe('falha x; falha y');
    });

    it('prefixa a msg com o último elemento de loc quando presente', () => {
        const detail = [
            { type: 'string_pattern_mismatch', loc: ['path', 'ticker'], msg: 'String should match pattern', input: 'ABC' },
        ];
        expect(mensagemDeErro(axiosErro({ detail }))).toBe('ticker: String should match pattern');
    });

    it('usa o último nome de campo de loc (pula índices numéricos) e ignora loc vazio', () => {
        const detail = [
            { loc: ['body', 'tickers', 2], msg: 'Campo inválido' },
            { loc: [], msg: 'Sem local' },
        ];
        expect(mensagemDeErro(axiosErro({ detail }))).toBe('tickers: Campo inválido; Sem local');
    });

    it('usa err.message quando detail é array vazio', () => {
        expect(mensagemDeErro(axiosErro({ detail: [] }, 'Request failed with status code 422'))).toBe(
            'Request failed with status code 422'
        );
    });

    it('usa o fallback quando detail é array vazio e não há message', () => {
        expect(mensagemDeErro({ response: { data: { detail: [] } } }, 'Falha X')).toBe('Falha X');
    });

    it('lê msg ou message quando detail é objeto', () => {
        expect(mensagemDeErro(axiosErro({ detail: { msg: 'Objeto com msg' } }))).toBe('Objeto com msg');
        expect(mensagemDeErro(axiosErro({ detail: { message: 'Objeto com message' } }))).toBe('Objeto com message');
    });

    it('usa err.message de um Error simples', () => {
        expect(mensagemDeErro(new Error('Network Error'))).toBe('Network Error');
    });

    it('usa o fallback padrão para valores desconhecidos', () => {
        expect(mensagemDeErro(null)).toBe('Falha ao escanear.');
        expect(mensagemDeErro(undefined)).toBe('Falha ao escanear.');
        expect(mensagemDeErro(42)).toBe('Falha ao escanear.');
        expect(mensagemDeErro({})).toBe('Falha ao escanear.');
    });

    it('respeita o fallback customizado', () => {
        expect(mensagemDeErro(null, 'Erro de conexão.')).toBe('Erro de conexão.');
    });

    it('sempre devolve string, mesmo com detail de tipo inesperado', () => {
        expect(typeof mensagemDeErro(axiosErro({ detail: 123 }))).toBe('string');
        expect(typeof mensagemDeErro(axiosErro({ detail: { foo: 'bar' } }))).toBe('string');
    });
});
