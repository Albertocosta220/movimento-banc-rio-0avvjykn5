// SELETOR DE TEMA — troca entre os três modelos
//
// Substitui o antigo seletor de skins. Três opções, com amostra das cores e descrição:
//   Modern Slate · Nordic Daylight · Midnight Comfort
//
// Fica no rodapé do menu lateral, discreto, abaixo da navegação.
import { useEffect, useState } from 'react'
import { Check, Palette } from 'lucide-react'
import { TEMAS, lerTema, SystemThemeManager, type ChaveTema } from '@/lib/themeManager'

export default function SeletorTema() {
  const [aberto, setAberto] = useState(false)
  const [atual, setAtual] = useState<ChaveTema>(() => lerTema())

  // Se o tema mudar por outra via (console, outra aba), o seletor acompanha.
  useEffect(() => {
    const ouvir = (e: Event) => {
      const chave = (e as CustomEvent<ChaveTema>).detail
      if (chave) setAtual(chave)
    }
    window.addEventListener('tema-mudou', ouvir)
    return () => window.removeEventListener('tema-mudou', ouvir)
  }, [])

  const tema = TEMAS[atual]

  function escolher(chave: ChaveTema): void {
    SystemThemeManager.loadTheme(chave)
    setAtual(chave)
    setAberto(false)
  }

  return (
    <div className="no-print mx-2 mb-2 hidden lg:block">
      <button
        type="button"
        onClick={() => setAberto((s) => !s)}
        className="menu-tema flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] transition"
        title="Trocar o tema do sistema"
      >
        <Palette className="h-3 w-3 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          Tema: <strong className="font-semibold">{tema.nome}</strong>
        </span>
        <span className="flex shrink-0 overflow-hidden rounded-full">
          <span className="h-3 w-3" style={{ background: tema.amostra[0] }} />
          <span className="h-3 w-3" style={{ background: tema.amostra[1] }} />
        </span>
      </button>

      {aberto && (
        <div className="mt-1 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xl">
          {(Object.keys(TEMAS) as ChaveTema[]).map((chave) => {
            const t = TEMAS[chave]
            return (
              <button
                key={chave}
                type="button"
                onClick={() => escolher(chave)}
                className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                title={t.descricao}
              >
                <span className="flex shrink-0 overflow-hidden rounded">
                  <span className="h-4 w-2.5" style={{ background: t.amostra[0] }} />
                  <span className="h-4 w-2.5" style={{ background: t.amostra[1] }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-medium text-slate-800">
                    {t.nome}
                  </span>
                  <span className="block truncate text-[9px] text-slate-500">{t.descricao}</span>
                </span>
                {chave === atual && <Check className="h-3 w-3 shrink-0 text-emerald-600" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
