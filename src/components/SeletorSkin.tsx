// SELETOR DE SKIN — escolhe a identidade visual do sistema.
//
// Pedido: "criar várias opções de skins personalizados para sistema de movimentação
// bancária".
//
// Fica no rodapé do menu lateral: um botão discreto com a cor atual e uma lista das
// skins. Ao escolher, a cor muda NA HORA (sem recarregar) porque o CSS lê variáveis
// do atributo data-skin no <html>.
//
// O que muda com a skin: cor de destaque (botão principal, item ativo do menu,
// gráficos, selos), o fundo e os halos. O que NÃO muda: a estrutura, os campos e os
// relatórios — e no papel todas saem iguais (preto sobre branco).
import { useEffect, useState } from 'react'
import { Check, Palette } from 'lucide-react'
import { SKINS, aplicarSkin, lerSkin } from '@/lib/skins'

export default function SeletorSkin() {
  const [aberto, setAberto] = useState(false)
  const [atual, setAtual] = useState<string>(() => lerSkin())

  // Se outra aba (ou outra tela) mudar a skin, este seletor acompanha.
  useEffect(() => {
    const ouvir = (e: Event) => {
      const id = (e as CustomEvent<string>).detail
      if (typeof id === 'string') setAtual(id)
    }
    window.addEventListener('skin-mudou', ouvir)
    return () => window.removeEventListener('skin-mudou', ouvir)
  }, [])

  const skin = SKINS.find((s) => s.id === atual) ?? SKINS[0]

  function escolher(id: string): void {
    aplicarSkin(id)
    setAtual(id)
    setAberto(false)
  }

  return (
    <div className="no-print mx-2 mb-2 hidden lg:block">
      <button
        type="button"
        onClick={() => setAberto((s) => !s)}
        className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-[11px] text-slate-600 transition hover:border-slate-300 hover:bg-slate-100"
        title="Trocar a aparência do sistema"
      >
        <Palette className="h-3 w-3 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          Skin: <strong className="font-semibold text-slate-800">{skin.nome}</strong>
        </span>
        <span className="flex shrink-0 overflow-hidden rounded-full">
          <span className="h-3 w-3" style={{ background: skin.amostra[0] }} />
          <span className="h-3 w-3" style={{ background: skin.amostra[1] }} />
        </span>
      </button>

      {aberto && (
        <div className="mt-1 overflow-hidden rounded-lg border border-white/[0.08] bg-[#141417] shadow-xl">
          {SKINS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => escolher(s.id)}
              className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition hover:bg-white/[0.06]"
              title={s.descricao}
            >
              <span className="flex shrink-0 overflow-hidden rounded">
                <span className="h-4 w-2.5" style={{ background: s.amostra[0] }} />
                <span className="h-4 w-2.5" style={{ background: s.amostra[1] }} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] font-medium text-slate-200">
                  {s.nome}
                </span>
                <span className="block truncate text-[9px] text-slate-500">{s.descricao}</span>
              </span>
              {s.id === atual && <Check className="h-3 w-3 shrink-0 text-emerald-400" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
