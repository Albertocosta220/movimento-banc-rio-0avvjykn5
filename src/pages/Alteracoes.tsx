// TELA: LANÇAMENTOS ALTERADOS NA IMPORTAÇÃO
//
// Pedido: "se no sistema tiver alteração e na planilha não, pedir ao usuário autorizar
// a importar por cima ou manter o registro do sistema; e destes lançamentos gerar uma
// tela de lançamentos movidos ou alterados com a possibilidade de restaurar as
// modificações no sistema ou da planilha, aí o usuário vai decidir o que está correto."
//
// O que esta tela mostra: cada campo em que o SISTEMA e a PLANILHA discordam, com os
// dois valores lado a lado. Ele escolhe qual vale — por linha ou tudo de uma vez — e
// a escolha pode ser desfeita a qualquer momento.
//
// Por que a escolha é reversível: eu guardo os DOIS valores. Assim "restaurar" não
// precisa de backup nem de nova importação: basta trocar o lado que está valendo.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeftRight, Check, Download, FileSpreadsheet, RefreshCw, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Cabecalho, Indicador } from '@/components/Padrao'
import BotaoPdf from '@/components/BotaoPdf'
import {
  lerAlteracoes,
  definirEscolha,
  definirEscolhaTodos,
  limparAlteracoes,
  aplicarEscolhasNoBanco,
  type Alteracao,
} from '@/lib/engine/alteracoes'
import { baixarExcel, nomeComData, type AbaExcel } from '@/lib/excel'

function dataBR(iso: string | null): string {
  if (!iso) return '—'
  const d = iso.slice(0, 10)
  const [a, m, dd] = d.split('-')
  return dd && m && a ? `${dd}/${m}/${a}` : d
}

function horaBR(iso: string | null): string {
  if (!iso) return ''
  const t = iso.slice(11, 16)
  return t ? ` ${t}` : ''
}

export default function Alteracoes() {
  const navegar = useNavigate()
  const [lista, setLista] = useState<Alteracao[]>(() => lerAlteracoes())
  const [busca, setBusca] = useState('')
  const [soPendentes, setSoPendentes] = useState(false)

  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase()
    return lista.filter((a) => {
      if (soPendentes && a.escolha !== 'sistema') return false
      if (!t) return true
      return (
        a.seq.toLowerCase().includes(t) ||
        a.campo.toLowerCase().includes(t) ||
        a.valorSistema.toLowerCase().includes(t) ||
        (a.valorPlanilha ?? '').toLowerCase().includes(t)
      )
    })
  }, [lista, busca, soPendentes])

  const doSistema = lista.filter((a) => a.escolha === 'sistema').length
  const daPlanilha = lista.length - doSistema
  const arquivo = lista[0]?.arquivo ?? ''
  const quando = lista[0]?.detectadaEm ?? ''

  async function escolher(a: Alteracao, lado: 'sistema' | 'planilha'): Promise<void> {
    const nova = definirEscolha(lista, a.seq, a.campo, lado)
    setLista(nova)
    // GRAVA NO BANCO: sem isto a tela diria "vale a planilha" e o razão continuaria
    // mostrando o valor do sistema. Aqui a escolha vira (ou deixa de ser) decisão.
    await aplicarEscolhasNoBanco(nova.filter((x) => x.seq === a.seq && x.campo === a.campo))
    toast.success(
      `Lançamento ${a.seq} · ${a.campo}: passou a valer o valor ${
        lado === 'sistema' ? 'do SISTEMA' : 'da PLANILHA'
      }`,
    )
  }

  async function todos(lado: 'sistema' | 'planilha'): Promise<void> {
    const nova = definirEscolhaTodos(lista, lado)
    setLista(nova)
    await aplicarEscolhasNoBanco(nova)
    toast.success(
      lado === 'sistema'
        ? `Todos os ${nova.length} lançamentos ficaram com o valor do SISTEMA`
        : `Todos os ${nova.length} lançamentos ficaram com o valor da PLANILHA`,
    )
  }

  function limpar(): void {
    limparAlteracoes()
    setLista([])
    toast.success('Lista de alterações limpa. A próxima importação gera outra.')
  }

  function exportarExcel(): void {
    const abas: AbaExcel[] = [
      {
        nome: 'Alterados',
        titulo: 'Lançamentos alterados na importação',
        subtitulo: arquivo ? `Arquivo: ${arquivo} · detectado em ${dataBR(quando)}` : '',
        colunas: [
          { titulo: 'Seq', largura: 12 },
          { titulo: 'Linha', largura: 9, tipo: 'inteiro' },
          { titulo: 'Campo', largura: 16 },
          { titulo: 'Valor do sistema', largura: 32 },
          { titulo: 'Valor da planilha', largura: 32 },
          { titulo: 'Alterado no sistema em', largura: 24 },
          { titulo: 'Vale', largura: 12 },
        ],
        linhas: filtradas.map((a) => [
          a.seq,
          a.linha,
          a.campo,
          a.valorSistema,
          a.valorPlanilha ?? '',
          `${dataBR(a.quandoSistema)}${horaBR(a.quandoSistema)}`,
          a.escolha === 'sistema' ? 'Sistema' : 'Planilha',
        ]),
      },
    ]
    baixarExcel(abas, nomeComData('Lancamentos alterados na importacao'))
    toast.success('Lista exportada em Excel')
  }

  return (
    <div className="w-full px-3 py-3">
      <Cabecalho
        titulo="Alterados na Importação"
        descricao="Campos em que o sistema e a planilha divergem — escolha qual valor está correto"
        icone={ArrowLeftRight}
        cor="ambar"
        acoes={
          <span className="no-print flex items-center gap-1">
            <BotaoPdf titulo="Lancamentos Alterados na Importacao" />
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[10px]"
              onClick={exportarExcel}
              disabled={filtradas.length === 0}
            >
              <FileSpreadsheet className="mr-1 h-3 w-3" /> Excel
            </Button>
          </span>
        }
      />

      {lista.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-sm text-slate-600">
              Nenhuma divergência registrada. Isso significa que, na última importação, a planilha e
              o sistema estavam de acordo — ou que você ainda não importou depois de alterar algo
              aqui.
            </p>
            <p className="mt-2 text-[11px] text-slate-500">
              A lista aparece quando a planilha traz um valor diferente daquele que você já tinha
              decidido no sistema.
            </p>
            <Button className="mt-4" variant="outline" onClick={() => navegar('/')}>
              Ir para a importação
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mb-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
            <Indicador
              rotulo="Divergências"
              valor={String(lista.length)}
              detalhe={arquivo ? arquivo.slice(0, 26) : 'importação'}
              cor="cinza"
            />
            <Indicador
              rotulo="Vale o SISTEMA"
              valor={String(doSistema)}
              detalhe="valor decidido por você"
              cor="indigo"
            />
            <Indicador
              rotulo="Vale a PLANILHA"
              valor={String(daPlanilha)}
              detalhe="valor do arquivo importado"
              cor="ambar"
            />
            <Indicador
              rotulo="Detectado em"
              valor={dataBR(quando)}
              detalhe={quando ? horaBR(quando).trim() : ''}
              cor="verde"
            />
          </div>

          <Card className="mb-2 border-amber-200 bg-amber-50/60">
            <CardContent className="flex flex-wrap items-center gap-2 py-2">
              <p className="flex-1 text-[10.5px] leading-snug text-amber-900">
                <strong>Regra atual:</strong> o valor do <strong>sistema</strong> fica por cima
                quando você alterou aqui e a planilha trouxe outra coisa. Se preferir a planilha em
                algum caso, escolha abaixo — a troca é imediata e reversível, porque eu guardei{' '}
                <strong>os dois valores</strong>.
              </p>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[10px]"
                  onClick={() => todos('sistema')}
                >
                  <Undo2 className="mr-1 h-3 w-3" /> Restaurar tudo do sistema
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[10px]"
                  onClick={() => todos('planilha')}
                >
                  <RefreshCw className="mr-1 h-3 w-3" /> Aceitar tudo da planilha
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[10px] text-slate-500"
                  onClick={limpar}
                  title="Limpar a lista (a próxima importação gera outra)"
                >
                  Limpar lista
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="mb-2">
            <CardContent className="flex flex-wrap items-end gap-2 py-2">
              <div className="min-w-[220px] flex-1">
                <Input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="buscar por seq, campo ou valor"
                  className="h-7 text-[11px]"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 pb-1 text-[10px] text-slate-600">
                <input
                  type="checkbox"
                  checked={soPendentes}
                  onChange={(e) => setSoPendentes(e.target.checked)}
                  className="h-3.5 w-3.5"
                />
                só onde o sistema está valendo
              </label>
              <span className="pb-1 text-[10px] text-slate-500">
                mostrando {filtradas.length} de {lista.length}
              </span>
            </CardContent>
          </Card>

          <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="max-h-[62vh] overflow-auto">
              <table className="tabela-sistema w-full min-w-[900px] text-[10px]">
                <thead className="sticky top-0 z-10">
                  <tr>
                    <th className="text-left">Seq</th>
                    <th className="text-left">Campo</th>
                    <th className="text-left">Valor do SISTEMA</th>
                    <th className="text-left">Valor da PLANILHA</th>
                    <th className="text-center">Alterado em</th>
                    <th className="text-center">Qual vale</th>
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((a) => (
                    <tr key={`${a.seq}-${a.campo}`}>
                      <td className="valor-nowrap whitespace-nowrap font-mono font-semibold">
                        {a.seq}
                      </td>
                      <td className="valor-nowrap whitespace-nowrap text-slate-600">{a.campo}</td>
                      <td
                        className={`whitespace-normal break-words ${
                          a.escolha === 'sistema'
                            ? 'bg-sky-50 font-semibold text-sky-900'
                            : 'text-slate-500'
                        }`}
                      >
                        {a.valorSistema || '—'}
                      </td>
                      <td
                        className={`whitespace-normal break-words ${
                          a.escolha === 'planilha'
                            ? 'bg-amber-50 font-semibold text-amber-900'
                            : 'text-slate-500'
                        }`}
                      >
                        {a.valorPlanilha ?? '—'}
                      </td>
                      <td className="valor-nowrap whitespace-nowrap text-center text-[9px] text-slate-500">
                        {dataBR(a.quandoSistema)}
                        {horaBR(a.quandoSistema)}
                      </td>
                      <td className="valor-nowrap whitespace-nowrap">
                        <span className="flex justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => escolher(a, 'sistema')}
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                              a.escolha === 'sistema'
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            Sistema
                          </button>
                          <button
                            type="button"
                            onClick={() => escolher(a, 'planilha')}
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                              a.escolha === 'planilha'
                                ? 'bg-amber-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            Planilha
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filtradas.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[11px] text-slate-500">
                        Nada encontrado com este filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <p className="mt-2 flex items-center justify-center gap-1 text-center text-[9px] text-slate-400">
            <Check className="h-2.5 w-2.5" />
            A escolha é gravada na hora e vale em Pendentes, Lançamento, Balancete, DRE e Razão.
            Pode trocar de lado quantas vezes quiser — os dois valores ficam guardados.
          </p>
        </>
      )}
    </div>
  )
}
