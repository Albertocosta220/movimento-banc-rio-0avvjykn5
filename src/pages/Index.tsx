import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { ArrowRight, FileSpreadsheet, Sparkles, AlertTriangle, ListChecks } from 'lucide-react'
import { processar } from '@/lib/engine'
import { lerPlanilha } from '@/lib/engine/importar'
import { lerEstado, salvarEstado, type EstadoApp } from '@/lib/engine/estado'

export default function Index() {
  const [estado, setEstado] = useState<EstadoApp | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    const salvo = lerEstado()
    if (salvo) setEstado(salvo)
  }, [])

  async function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setCarregando(true)
    setErro(null)
    try {
      const { bd, cliFor, nomeArquivo } = await lerPlanilha(file)
      const resultado = processar(bd, cliFor)
      const novo: EstadoApp = { nomeArquivo, bd, cliFor, resultado }
      salvarEstado(novo)
      setEstado(novo)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível ler a planilha.')
    } finally {
      setCarregando(false)
    }
  }

  const r = estado?.resultado

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10">
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Movimento Bancário</h1>
        <p className="mt-2 text-slate-600">
          Preenchimento dos campos vazios da aba BD em três rotinas: mesmo Complemento planilha,
          razão social com CNPJ e, por último, revisão manual.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Carregar a planilha
          </CardTitle>
          <CardDescription>
            Envie o arquivo .xlsm do Movimento Bancário. As abas BD e Cli-For são lidas no seu
            navegador — nada é enviado para fora.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <input
            type="file"
            accept=".xlsm,.xlsx"
            onChange={aoEscolher}
            disabled={carregando}
            className="block w-full cursor-pointer rounded-md border border-slate-300 bg-white p-2 text-sm file:mr-4 file:rounded-md file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-slate-700"
          />
          {carregando && (
            <div className="space-y-2">
              <Progress value={undefined} className="h-2" />
              <p className="text-sm text-slate-500">Lendo a planilha e rodando as três rotinas…</p>
            </div>
          )}
          {erro && <p className="text-sm font-medium text-red-600">{erro}</p>}
          {estado && (
            <p className="text-sm text-slate-500">
              <span className="font-medium text-slate-700">{estado.nomeArquivo}</span> —{' '}
              {r?.resumo.total} lançamentos carregados.
            </p>
          )}
        </CardContent>
      </Card>

      {r && (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1">
                  <Sparkles className="h-4 w-4" /> Rotinas 1 e 2
                </CardDescription>
                <CardTitle className="text-3xl">{r.resumo.deduzidos}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-slate-500">valores deduzidos e prontos para aplicar</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1">
                  <AlertTriangle className="h-4 w-4" /> Conflitos
                </CardDescription>
                <CardTitle className="text-3xl">{r.resumo.conflitos}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-slate-500">mesma descrição com valores diferentes</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1">
                  <ListChecks className="h-4 w-4" /> Revisão manual
                </CardDescription>
                <CardTitle className="text-3xl">{r.resumo.pendentes}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-slate-500">campos que nunca apareceram preenchidos</p>
              </CardContent>
            </Card>
          </div>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Pendências por campo</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {Object.entries(r.resumo.porCampo).map(([campo, qtd]) => (
                <Badge key={campo} variant="secondary" className="text-sm">
                  {campo}: {qtd}
                </Badge>
              ))}
            </CardContent>
          </Card>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/revisao">
                Revisar pendências <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link to="/lancamentos">Lançamentos contábeis</Link>
            </Button>
            <Button asChild variant="secondary" size="lg">
              <Link to="/exportar">Aplicar na planilha</Link>
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
