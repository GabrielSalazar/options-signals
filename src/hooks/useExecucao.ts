'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { mensagemDeErro } from '@/lib/api-error';
import {
  criarExecucaoLaboratorio,
  fetchExecucaoLaboratorio,
} from '@/lib/laboratorio-api';
import type {
  CriarExecucaoPayload,
  ExecucaoResposta,
  ResultadoBacktest,
  ResultadoBacktestLote,
  ResultadoRobustez,
  ResultadoTriagem,
} from '@/types/laboratorio';

interface UseExecucaoOptions {
  pollIntervalMs?: number;
}

export function useExecucao<
  T = ResultadoBacktest | ResultadoBacktestLote | ResultadoRobustez | ResultadoTriagem,
>(
  options: UseExecucaoOptions = {}
) {
  const pollIntervalMs = options.pollIntervalMs ?? 2000;

  const [execucao, setExecucao] = useState<ExecucaoResposta<T> | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ativaRef = useRef<number>(0);

  const limparTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      ativaRef.current += 1;
      limparTimer();
    };
  }, [limparTimer]);

  const iniciar = useCallback(
    async (payload: CriarExecucaoPayload) => {
      limparTimer();
      ativaRef.current += 1;
      const geracao = ativaRef.current;

      setEnviando(true);
      setErro(null);
      setExecucao(null);

      async function consultar(execId: string, falhasRede = 0) {
        if (ativaRef.current !== geracao) return;
        try {
          const resp = await fetchExecucaoLaboratorio<T>(execId);
          if (ativaRef.current !== geracao) return;
          setExecucao(resp);

          if (resp.status === 'falhou') {
            setErro(resp.erro || 'A simulação falhou durante a execução.');
            limparTimer();
            return;
          }
          if (resp.status === 'concluida') {
            limparTimer();
            return;
          }
          timerRef.current = setTimeout(() => {
            void consultar(execId, 0);
          }, pollIntervalMs);
        } catch (err: unknown) {
          if (ativaRef.current !== geracao) return;
          if (falhasRede < 2) {
            timerRef.current = setTimeout(() => {
              void consultar(execId, falhasRede + 1);
            }, pollIntervalMs);
            return;
          }
          const bruto = mensagemDeErro(err, 'Falha ao consultar o andamento da simulação.');
          const msg =
            bruto === 'Network Error'
              ? 'Conexão interrompida com o servidor durante a simulação (o servidor pode estar reiniciando ou sobrecarregado). Tente novamente ou reduza o período.'
              : bruto;
          setErro(msg);
          setExecucao((atual) => (atual ? { ...atual, status: 'falhou', erro: msg } : atual));
          limparTimer();
        }
      }

      try {
        const { id } = await criarExecucaoLaboratorio(payload);
        if (ativaRef.current !== geracao) return;

        setExecucao({
          id,
          tipo: payload.tipo,
          estrategia: payload.estrategia,
          status: 'na_fila',
          progresso: 0,
          erro: null,
          resultado: null,
          criada_em: new Date().toISOString(),
          iniciada_em: null,
          concluida_em: null,
        });
        setEnviando(false);
        void consultar(id);
      } catch (err: unknown) {
        if (ativaRef.current !== geracao) return;
        setEnviando(false);
        setErro(mensagemDeErro(err, 'Não foi possível enviar a simulação para a fila.'));
      }
    },
    [limparTimer, pollIntervalMs]
  );

  const cancelar = useCallback(() => {
    ativaRef.current += 1;
    limparTimer();
    setEnviando(false);
    setExecucao((atual) =>
      atual && (atual.status === 'na_fila' || atual.status === 'rodando') ? null : atual
    );
  }, [limparTimer]);

  const resetar = useCallback(() => {
    ativaRef.current += 1;
    limparTimer();
    setEnviando(false);
    setErro(null);
    setExecucao(null);
  }, [limparTimer]);

  const emAndamento =
    enviando || execucao?.status === 'na_fila' || execucao?.status === 'rodando';

  return {
    execucao,
    enviando,
    emAndamento,
    erro,
    iniciar,
    cancelar,
    resetar,
  };
}
