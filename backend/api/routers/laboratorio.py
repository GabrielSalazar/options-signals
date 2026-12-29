"""Endpoints HTTP do Laboratório de Ações (Seção 5 do plano).

Rotas:
- GET  /laboratorio/status
- GET  /laboratorio/mercado
- GET  /laboratorio/estrategias
- POST /laboratorio/execucoes          -> 202 { id } (limite: 5/min/IP, fila máx. 20)
- GET  /laboratorio/execucoes/{id}     -> estado e resultado (métricas em fração decimal)
"""
from __future__ import annotations

from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, model_validator

from backend.api.limiter import limiter
from backend.services import laboratorio_service as lab

router = APIRouter(prefix="/laboratorio", tags=["Laboratório de Ações"])


class CustosInput(BaseModel):
    taxas_b3: float = Field(default=0.0003, ge=0.0, le=0.05)
    corretagem: float = Field(default=0.0, ge=0.0, le=0.05)
    slippage: float = Field(default=0.0005, ge=0.0, le=0.05)
    participacao_max: float = Field(default=0.05, gt=0.0, le=1.0)


class CriarExecucaoRequest(BaseModel):
    tipo: Literal["backtest", "robustez"] = "backtest"
    estrategia: str
    parametros: dict[str, Any] = Field(default_factory=dict)
    inicio: date
    fim: date
    capital: float = Field(default=100_000.0, ge=1_000.0, le=1_000_000_000.0)
    custos: CustosInput = Field(default_factory=CustosInput)

    @model_validator(mode="after")
    def validar_regra_negocio(self) -> "CriarExecucaoRequest":
        if self.fim <= self.inicio:
            raise ValueError("A data final deve ser posterior à data inicial.")
        # Valida nome e faixa dos parâmetros da estratégia (422 em português)
        self.parametros = lab.validar_parametros_estrategia(self.estrategia, self.parametros)
        return self


@router.get("/status")
def laboratorio_status():
    return lab.obter_status()


@router.get("/mercado")
def laboratorio_mercado():
    return lab.obter_leitura_mercado()


@router.get("/estrategias")
def laboratorio_estrategias():
    return lab.listar_estrategias()


@router.post("/execucoes", status_code=202)
@limiter.limit("5/minute")
def laboratorio_criar_execucao(request: Request, payload: CriarExecucaoRequest):
    try:
        res = lab.criar_execucao(
            tipo=payload.tipo,
            estrategia=payload.estrategia,
            parametros=payload.parametros,
            inicio=payload.inicio.isoformat(),
            fim=payload.fim.isoformat(),
            capital=payload.capital,
            custos=payload.custos.model_dump(),
        )
        return {"id": res["id"]}
    except lab.FilaCheiaError as e:
        raise HTTPException(status_code=429, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))


@router.get("/execucoes/{exec_id}")
def laboratorio_obter_execucao(exec_id: str):
    try:
        return lab.obter_execucao(exec_id)
    except lab.ExecucaoNaoEncontradaError as e:
        raise HTTPException(status_code=404, detail=str(e))
