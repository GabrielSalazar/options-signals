"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu, X } from "lucide-react"

const navLinks = [
    { href: "/",              label: "Dashboard"      },
    { href: "/scanner",       label: "Scanner"        },
    { href: "/signals",       label: "Sinais"         },
    { href: "/signals/sobre", label: "Metodologia"    },
    { href: "/estrategias",   label: "Estratégias"    },
    { href: "/montagem",      label: "Montagem"       },
    { href: "/laboratorio",   label: "Laboratório"    },
    { href: "/calendario",    label: "Calendário"     },
    { href: "/portfolio",     label: "Portfólio"      },
]

export default function SiteNav() {
    const pathname = usePathname()
    const [mobileOpen, setMobileOpen] = useState(false)

    useEffect(() => {
        if (!mobileOpen) return
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setMobileOpen(false)
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [mobileOpen])

    return (
        <nav className="site-nav" aria-label="Navegação principal">
            {/* Logo */}
            <div className="flex items-center gap-3 shrink-0">
                <Link href="/" className="flex items-center gap-2.5" onClick={() => setMobileOpen(false)}>
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-white font-bold text-sm bg-gradient-to-br from-dw-blue to-cyan-500 shadow-sm flex-shrink-0">
                        B3
                    </div>
                    <span className="font-sans font-extrabold tracking-tight text-base sm:text-lg text-dw-ink">
                        Option Signals
                    </span>
                </Link>
                <span className="ml-0.5 px-2 py-0.5 bg-dw-blue-soft border border-dw-rule-soft rounded text-[10px] font-bold text-dw-blue uppercase tracking-wider hidden xl:inline-block">
                    Real-time
                </span>
            </div>

            {/* Desktop Nav links */}
            <div className="site-nav-links hidden lg:flex">
                {navLinks.map(({ href, label }) => (
                    <Link
                        key={href}
                        href={href}
                        className={`nav-link ${pathname === href ? "active" : ""}`}
                    >
                        {label}
                    </Link>
                ))}
            </div>

            {/* Mobile Hamburger Button */}
            <button
                type="button"
                aria-label={mobileOpen ? "Fechar menu de navegação" : "Abrir menu de navegação"}
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpen((v) => !v)}
                className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-300 bg-white text-dw-ink hover:bg-slate-50 transition"
            >
                {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            {/* Mobile Drawer */}
            {mobileOpen && (
                <div className="lg:hidden absolute top-[70px] inset-x-0 bg-white border-b border-slate-200 shadow-lg z-[1001] px-4 py-3">
                    <div className="grid grid-cols-2 gap-1.5">
                        {navLinks.map(({ href, label }) => {
                            const active = pathname === href
                            return (
                                <Link
                                    key={href}
                                    href={href}
                                    onClick={() => setMobileOpen(false)}
                                    className={`px-3 py-2.5 rounded-lg text-xs font-bold transition ${
                                        active
                                            ? "bg-[#0F2440] text-white"
                                            : "bg-slate-50 text-dw-ink hover:bg-slate-100"
                                    }`}
                                >
                                    {label}
                                </Link>
                            )
                        })}
                    </div>
                </div>
            )}
        </nav>
    )
}
