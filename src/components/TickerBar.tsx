"use client"

import { useCallback, useEffect, useState } from "react"

interface TickerItem {
    name: string
    price: string
    change: string
    positive: boolean
}

const FALLBACK: TickerItem[] = [
    { name: "IBOV",   price: "131.420",  change: "+0,84%", positive: true  },
    { name: "PETR4",  price: "36,88",    change: "+1,12%", positive: true  },
    { name: "VALE3",  price: "58,12",    change: "-0,43%", positive: false },
    { name: "ITUB4",  price: "33,45",    change: "+0,30%", positive: true  },
    { name: "WEGE3",  price: "52,70",    change: "-0,19%", positive: false },
    { name: "ABEV3",  price: "11,94",    change: "+0,59%", positive: true  },
    { name: "BBAS3",  price: "28,72",    change: "-0,28%", positive: false },
    { name: "MGLU3",  price: "9,85",     change: "+2,11%", positive: true  },
    { name: "RENT3",  price: "42,10",    change: "+0,45%", positive: true  },
]

interface MarketQuote {
    ticker?: string
    price?: number | string | null
    chg_pct?: number | null
}

const REFRESH_MS = 5 * 60 * 1000

export default function TickerBar() {
    const [items, setItems] = useState<TickerItem[]>(FALLBACK)
    const [isOffline, setIsOffline] = useState(true)

    const fetchQuotes = useCallback(async () => {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 14000)

        try {
            const res = await fetch("/api/market", {
                signal: controller.signal,
                cache: "no-store",
            })
            if (!res.ok) {
                setIsOffline(true)
                return
            }
            const data = await res.json()
            const list: TickerItem[] = []

            const pushQuote = (q: MarketQuote, isIndex: boolean) => {
                if (!q || !q.ticker || q.price == null) return
                const chg = typeof q.chg_pct === "number" && Number.isFinite(q.chg_pct) ? q.chg_pct : null
                if (chg == null) return

                const numPrice = typeof q.price === "number" ? q.price : Number(q.price)
                const formattedPrice = Number.isFinite(numPrice)
                    ? numPrice.toLocaleString("pt-BR", {
                          minimumFractionDigits: isIndex ? 0 : 2,
                          maximumFractionDigits: isIndex ? 0 : 2,
                      })
                    : String(q.price)

                list.push({
                    name: String(q.ticker),
                    price: formattedPrice,
                    change: `${chg >= 0 ? "+" : ""}${chg.toFixed(2).replace(".", ",")}%`,
                    positive: chg >= 0,
                })
            }

            if (Array.isArray(data?.indices)) {
                data.indices.forEach((ind: MarketQuote) => pushQuote(ind, true))
            }
            if (Array.isArray(data?.acoes)) {
                data.acoes.forEach((ac: MarketQuote) => pushQuote(ac, false))
            }

            if (list.length > 0) {
                setItems(list)
                setIsOffline(false)
            } else {
                setIsOffline(true)
            }
        } catch {
            setIsOffline(true)
        } finally {
            clearTimeout(timer)
        }
    }, [])

    useEffect(() => {
        const initialTimer = setTimeout(() => {
            void fetchQuotes()
        }, 0)
        const interval = setInterval(() => {
            void fetchQuotes()
        }, REFRESH_MS)
        return () => {
            clearTimeout(initialTimer)
            clearInterval(interval)
        }
    }, [fetchQuotes])

    return (
        <div className="ticker-bar" aria-label="Dados de mercado">
            <span
                className="ticker-bar-label"
                title={
                    isOffline
                        ? "Sem resposta do backend B3 no momento — exibindo cotações de referência"
                        : "Cotações reais sincronizadas com a B3"
                }
            >
                <span
                    style={{
                        display: "inline-block",
                        width: "6px",
                        height: "6px",
                        borderRadius: "9999px",
                        marginRight: "6px",
                        verticalAlign: "middle",
                        backgroundColor: isOffline ? "#D97706" : "#059669",
                    }}
                />
                {isOffline ? "Referência (Offline)" : "Mercado B3"}
            </span>
            <div className="ticker-track-wrap">
                <div className="ticker-track">
                    {items.map((item, i) => (
                        <div key={`a-${item.name}-${i}`} className="ticker-pill">
                            <span className="ticker-pill-name">{item.name}</span>
                            <span className="ticker-pill-price">{item.price}</span>
                            <span className={`ticker-pill-change ${item.positive ? "pos" : "neg"}`}>
                                {item.change}
                            </span>
                        </div>
                    ))}
                    {items.map((item, i) => (
                        <div key={`b-${item.name}-${i}`} aria-hidden="true" className="ticker-pill">
                            <span className="ticker-pill-name">{item.name}</span>
                            <span className="ticker-pill-price">{item.price}</span>
                            <span className={`ticker-pill-change ${item.positive ? "pos" : "neg"}`}>
                                {item.change}
                            </span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    )
}
