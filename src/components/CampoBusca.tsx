// Campo de escolha com busca de verdade.
//
// Em vez de um <Select> com 400 itens sem contexto, isto abre um painel que:
//  - mostra primeiro as referências (de onde o valor pode vir, com o motivo);
//  - deixa pesquisar livremente no Plano de Contas ou no Cli-For;
//  - avisa antes de gravar se o valor não confere (CNPJ com dígitos a menos, conta fora do plano).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Check, Database, FileSearch, Link2, Search, Sparkles, X } from 'lucide-react'
import {
  buscarCliFor,
  buscarPlanoContas,
  candidatosPara,
  conferirEscolha,
  indiceDe,
  type Candidato,
  type EstadoApp,
  type LinhaBD,
  type Campo,
} from '@/lib/engine'

const COR_FONTE: Record<Candidato['fonte'], string> = {
  contrapartida: 'bg-emerald-100 text-emerald-800',
  clifor: 'bg-blue-100 text-blue-800',
  historico: 'bg-green-100 text-green-800',
  cnpj: 'bg-purple-100 text-purple-800',
  plano: 'bg-amber-100 text-amber-800',
  lista: 'bg-slate-100 text-slate-700',
}

const NOME_FONTE: Record<Candidato['fonte'], string> = {
  contrapartida: 'Partida/Contra',
  clifor: 'Cli-For',
  historico: 'Histórico',
  cnpj: 'CNPJ',
  plano: 'Plano',
  lista: 'Usados',
}

interface Props {
  estado: EstadoApp
  linha: LinhaBD
  campo: Campo
  aoEscolher: (valor: string) => void
}

export default function CampoBusca({ estado, linha, campo, aoEscolher }: Props) {
  const [aberto, setAberto] = useState(false)
  const [termo, setTermo] = useState('')
  const caixa = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const indice = useMemo(() => indiceDe(estado), [estado])
  const candidatos = useMemo(
    () => (aberto ? candidatosPara(estado, linha, campo) : []),
    [aberto, estado, linha, campo],
  )

  // Busca livre: no Registro cc procura conta; nos outros, no Cli-For.
  const resultadosBusca = useMemo(() => {
    if (!termo.trim() || termo.trim().length < 2)
      return [] as Array<{ valor: string; rotulo: string; detalhe: string }>
    if (campo === 'Registro cc') {
      return buscarPlanoContas(indice, termo, 25)
        .filter((c) => c.reduzida !== null && Number(c.reduzida) > 0)
        .map((c) => ({
          valor: String(c.reduzida ?? ''),
          // Formato que o Alberto lê: "419-CC- REFEIÇÃO"
          rotulo: `${c.reduzida ?? '—'}-${c.descricao ?? c.conta ?? '—'}`,
          detalhe: c.grupo ?? '',
        }))
    }
    if (campo === 'CNPJ/CPF' || campo === 'Destino') {
      return buscarCliFor(indice, termo, 25).map((c) => ({
        valor: campo === 'CNPJ/CPF' ? c.cnpj : c.nome,
        rotulo: c.nome,
        detalhe: `${c.cnpj} · cliente ${c.cli ?? '—'} · forn ${c.forn ?? '—'}`,
      }))
    }
    // TP Movimentos: os valores usados que casam com o termo
    const t = termo.trim().toUpperCase()
    return candidatos
      .filter((c) => c.fonte === 'lista' || c.fonte === 'historico')
      .filter((c) => c.valor.toUpperCase().includes(t))
      .slice(0, 25)
      .map((c) => ({ valor: c.valor, rotulo: c.valor, detalhe: c.motivo }))
  }, [termo, campo, indice, candidatos])

  const conferencia = termo.trim() ? conferirEscolha(indice, campo, termo.trim()) : null

  useEffect(() => {
    function fora(e: MouseEvent): void {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false)
    }
    if (aberto) document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aberto])

  useEffect(() => {
    if (aberto) inputRef.current?.focus()
  }, [aberto])

  function escolher(v: string): void {
    if (!v.trim()) return
    aoEscolher(v.trim())
    setAberto(false)
    setTermo('')
  }

  return (
    <div className="relative" ref={caixa}>
      <Button
        type="button"
        variant="outline"
        onClick={() => setAberto((a) => !a)}
        className="h-9 w-full justify-between border-amber-300 bg-amber-50 font-normal text-amber-900 hover:bg-amber-100"
      >
        <span className="flex items-center gap-1 truncate">
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Buscar ou escolher</span>
        </span>
        <span className="text-xs text-amber-700">▾</span>
      </Button>

      {aberto && (
        <div className="absolute left-0 z-50 mt-1 w-[min(560px,92vw)] rounded-lg border bg-white p-3 shadow-xl">
          <div className="mb-2 flex items-center gap-2">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <Input
              ref={inputRef}
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const primeiro = resultadosBusca[0]
                  if (primeiro) {
                    escolher(primeiro.valor)
                    return
                  }
                  // Sem resultado na lista: aceita o texto digitado.
                  // No Registro cc vale qualquer número de conta (o Alberto digita a
                  // reduzida direto); nos outros campos, o que ele escreveu.
                  const digitado = termo.trim()
                  if (digitado) escolher(digitado)
                }
                if (e.key === 'Escape') setAberto(false)
              }}
              placeholder={
                campo === 'Registro cc'
                  ? 'Buscar conta por número ou descrição no Plano de Contas…'
                  : campo === 'TP Movimentos'
                    ? 'Buscar em TP Movimentos…'
                    : 'Buscar por nome ou CNPJ no Cli-For…'
              }
              className="h-8 text-sm"
            />
            <button
              type="button"
              onClick={() => setAberto(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100"
              aria-label="Fechar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {conferencia && (
            <p
              className={`mb-2 rounded px-2 py-1.5 text-xs ${
                conferencia.ok ? 'bg-blue-50 text-blue-800' : 'bg-red-50 text-red-700'
              }`}
            >
              {conferencia.ok ? '⟶ ' : '⚠ '}
              {conferencia.aviso}
              {termo.trim() && (
                <button
                  type="button"
                  onClick={() => escolher(termo.trim())}
                  className="ml-2 font-semibold underline"
                >
                  {conferencia.ok ? 'usar este' : 'usar assim mesmo'}
                </button>
              )}
            </p>
          )}

          <div className="max-h-[320px] overflow-y-auto">
            {resultadosBusca.length > 0 && (
              <div className="mb-2">
                <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Resultado da busca
                </p>
                {resultadosBusca.map((r) => (
                  <button
                    key={`b-${r.valor}`}
                    type="button"
                    onClick={() => escolher(r.valor)}
                    className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100"
                  >
                    <FileSearch className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-800">{r.rotulo}</span>
                      {r.detalhe && (
                        <span className="block truncate text-xs text-slate-500">{r.detalhe}</span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {candidatos.length > 0 && (
              <>
                <p className="mb-1 flex items-center gap-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <Sparkles className="h-3 w-3" /> Referências para este lançamento
                </p>
                {candidatos.slice(0, 30).map((c) => (
                  <button
                    key={`c-${c.valor}`}
                    type="button"
                    onClick={() => escolher(c.valor)}
                    className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100"
                  >
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-600" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-slate-800">{c.valor}</span>
                        <Badge className={`shrink-0 ${COR_FONTE[c.fonte]} px-1 py-0 text-[10px]`}>
                          {NOME_FONTE[c.fonte]}
                        </Badge>
                      </span>
                      <span className="block truncate text-xs text-slate-500">{c.motivo}</span>
                      {c.extra && (
                        <span className="flex items-center gap-1 truncate text-xs text-slate-400">
                          <Link2 className="h-3 w-3" /> {c.extra}
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </>
            )}

            {resultadosBusca.length === 0 && candidatos.length === 0 && (
              <p className="flex items-center gap-2 px-2 py-6 text-sm text-slate-500">
                <Database className="h-4 w-4" /> Nada encontrado. Digite ao menos 2 letras.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
