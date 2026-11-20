import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { ArrowLeft, Download, FileCode2, FileText } from 'lucide-react'
import { lerEstado, lerDecisoes } from '@/lib/engine/estado'
import { montarAplicacoes, gerarVBA, gerarDados, gerarCSV, baixar } from '@/lib/engine/exportar'

export default function Exportar() {
  const estado = lerEstado()
  const [incluirAutomaticas, setIncluirAutomaticas] = useState(true)

  const decisoes = useMemo(() => lerDecisoes(), [])

  const apps = useMemo(
    () => (estado ? montarAplicacoes(estado, decisoes, incluirAutomaticas) : []),
    [estado, decisoes, incluirAutomaticas],
  )

  const porOrigem = useMemo(
    () =>
      apps.reduce<Record<string, number>>((acc, a) => {
        acc[a.origem] = (acc[a.origem] ?? 0) + 1
        return acc
      }, {}),
    [apps],
  )

  if (!estado) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-slate-600">Carregue a planilha primeiro.</p>
        <Button asChild className="mt-4">
          <Link to="/">Voltar</Link>
        </Button>
      </div>
    )
  }

  function baixarTudo() {
    baixar('AplicarBD.bas', gerarVBA(apps), 'text/plain')
    // pequeno atraso para o navegador não bloquear o segundo download
    setTimeout(() => baixar('movimento_dados.txt', gerarDados(apps), 'text/plain'), 400)
    toast.success('Baixados: AplicarBD.bas e movimento_dados.txt')
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8">
      <Link to="/" className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> Voltar
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">Aplicar na planilha</h1>
      <p className="mt-1 text-sm text-slate-600">
        Gera uma macro que grava as decisões direto na sua planilha original — sem reescrever o
        arquivo e sem tocar em nenhuma fórmula.
      </p>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">O que será gravado</CardTitle>
          <CardDescription>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={incluirAutomaticas}
                onChange={(e) => setIncluirAutomaticas(e.target.checked)}
                className="h-4 w-4"
              />
              Incluir as deduções automáticas das rotinas 1 e 2 (recomendado)
            </label>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary" className="text-sm">
              Total: {apps.length}
            </Badge>
            <Badge className="bg-blue-100 text-sm text-blue-800">
              Rotina 1: {porOrigem.rotina1 ?? 0}
            </Badge>
            <Badge className="bg-green-100 text-sm text-green-800">
              Rotina 2: {porOrigem.rotina2 ?? 0}
            </Badge>
            <Badge className="bg-purple-100 text-sm text-purple-800">
              Manual: {porOrigem.manual ?? 0}
            </Badge>
          </div>
          <p className="mt-3 text-sm text-slate-500">
            Os conflitos nunca entram automaticamente — só o que você decidir na revisão.
          </p>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <FileCode2 className="h-4 w-4" /> Passo a passo
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-slate-700">
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Clique em <strong>Baixar macro + dados</strong>. Você recebe dois arquivos:{' '}
              <code className="rounded bg-slate-100 px-1">AplicarBD.bas</code> e{' '}
              <code className="rounded bg-slate-100 px-1">movimento_dados.txt</code>.
            </li>
            <li>
              Coloque o <code className="rounded bg-slate-100 px-1">movimento_dados.txt</code> na{' '}
              <strong>mesma pasta da planilha</strong>.
            </li>
            <li>Feche a planilha antes de importar, se ela estiver aberta em outra janela.</li>
            <li>
              Abra a planilha original, pressione <kbd className="rounded border px-1">Alt</kbd>+
              <kbd className="rounded border px-1">F11</kbd>, vá em{' '}
              <strong>File › Import File…</strong> e escolha o{' '}
              <code className="rounded bg-slate-100 px-1">AplicarBD.bas</code>.
            </li>
            <li>
              Pressione <kbd className="rounded border px-1">F5</kbd> e selecione o{' '}
              <code className="rounded bg-slate-100 px-1">movimento_dados.txt</code>.
            </li>
            <li>
              Aparece uma mensagem com quantos aplicou e quantos pulou. Salve e confira as cores na
              aba BD.
            </li>
          </ol>
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
            <strong>A macro só grava célula vazia e sem fórmula.</strong> Se a célula já tiver valor
            ou fórmula — inclusive o VLOOKUP do Registro cc — ela é pulada e contada em “pulados”. É
            por isso que nenhum vínculo da planilha se perde.
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 flex flex-wrap gap-3">
        <Button size="lg" onClick={baixarTudo} disabled={apps.length === 0}>
          <Download className="mr-2 h-4 w-4" /> Baixar macro + dados
        </Button>
        <Button
          size="lg"
          variant="outline"
          onClick={() => baixar('aplicacoes_conferencia.csv', gerarCSV(apps), 'text/csv')}
          disabled={apps.length === 0}
        >
          <FileText className="mr-2 h-4 w-4" /> Baixar CSV para conferir
        </Button>
      </div>

      {apps.length === 0 && (
        <p className="mt-3 text-sm text-slate-500">
          Nada para aplicar: nenhuma dedução nem decisão manual encontrada.
        </p>
      )}
    </div>
  )
}
