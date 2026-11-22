// Exportação das decisões para aplicar na planilha original.
//
// Por que uma macro + arquivo de dados, e não um .xlsm reescrito:
// reescrever o arquivo no navegador (SheetJS) pode perder VBA, formatação condicional,
// validações e parte das 149 mil fórmulas da BD. E embutir 5 mil registros dentro do
// código VBA estoura o limite de módulo (~64 KB por procedimento com segurança).
// Então a macro é pequena e fixa: ela lê um arquivo .csv ao lado e aplica.
//
// TODOS os valores deduzidos são gravados, cada um com a cor da sua origem, para o
// Alberto avaliar depois e alterar o que estiver errado (regra dele).
import type { Campo } from './types'
import type { EstadoApp, Decisao } from './estado'
import { mapaAplicacoes, CORES_ORIGEM, type Origem } from './aplicar'

export interface Aplicacao {
  linha: number
  campo: Campo
  valor: string
  origem: Origem
  probabilidade: number
}

export const COLUNA: Record<Campo, string> = {
  'TP Movimentos': 'L',
  Destino: 'M',
  'CNPJ/CPF': 'N',
  'Registro cc': 'O',
}

// Cores na planilha, por origem (as mesmas da tela).
export const RGB_ORIGEM: Record<Origem, [number, number, number]> = {
  contrapartida: [5, 150, 105],
  texto: [101, 163, 13],
  clifor: [2, 132, 199],
  historico: [13, 148, 136],
  rotina1: [79, 70, 229],
  rotina2: [124, 58, 237],
  manual: [217, 119, 6],
}

// ============================================================================
// CAMPOS GRAVADOS NA PLANILHA — decisão do Alberto (2026-11-22)
// ============================================================================
//
// O campos "Registro cc" (coluna O) NÃO é gravado na planilha. Motivo, nas palavras
// dele:
//
//   "Deixar com #N/A porque a planilha está sendo atualizada com outros bancos e aí, na
//    importação e atualização da planilha, estes erros serão sanados."
//
// E o raciocínio da coluna O, que ele explicou e que eu não vou contrariar:
//   O (Registro cc) pega o CPF/CNPJ do Cli-For quando é cliente ou fornecedor;
//   quando não tem CPF/CNPJ, ele preenche à mão o que é o lançamento no
//   "Complemento planilha"; e o Registro cc indica o Plano de Contas, que por sua vez
//   alimenta Partida e Contra — que conferem com o Registro cc.
//
// Ou seja: O é o começo de uma cadeia viva (O → R → AD/AE). Gravar um valor fixo ali
// mata a fórmula que faz a cadeia se recalcular sozinha quando o cadastro for
// completado. O #N/A que ele vê hoje é a cadeia esperando o dado que ainda vem.
//
// ENTÃO: a macro grava só L (TP Movimentos), M (Destino) e N (CNPJ/CPF) — os campos
// que NÃO têm fórmula. O Registro cc continua decidido no sistema (aparece em todas as
// telas e relatórios), mas a planilha fica dona dele.
export const CAMPOS_GRAVADOS: Campo[] = ['TP Movimentos', 'Destino', 'CNPJ/CPF']

// Tudo o que deve ser gravado: as quatro regras + as sugestões de menor confiança
// + as decisões do Alberto, que sempre prevalecem.
export function montarAplicacoes(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  incluirAutomaticas = true,
  // Quais campos entram na exportação. Sem ele, usa CAMPOS_GRAVADOS (sem Registro cc).
  somenteCampos?: Campo[],
): Aplicacao[] {
  const out: Aplicacao[] = []
  const campos = somenteCampos ?? CAMPOS_GRAVADOS
  const apps = mapaAplicacoes(estado, decisoes)
  for (const [chave, a] of apps) {
    if (!incluirAutomaticas && a.origem !== 'manual') continue
    const [linha, campo] = chave.split('|')
    // O Registro cc fica na planilha: aqui ele é só lido, nunca gravado.
    if (!campos.includes(campo as Campo)) continue
    const valor = a.valor === null || a.valor === undefined ? '' : String(a.valor)
    if (valor.trim() === '') continue
    out.push({
      linha: Number(linha),
      campo: campo as Campo,
      valor,
      origem: a.origem,
      probabilidade: a.probabilidade,
    })
  }
  return out.sort((a, b) => a.linha - b.linha || a.campo.localeCompare(b.campo))
}

// ---------- arquivo de dados ----------
// Cada caractere acima de 127 vira %XXXX (code point hex). O arquivo fica ASCII puro,
// então não há dúvida de encoding, e a macro devolve o acento com ChrW.
// O separador de campo é TAB (não aparece em textos de planilha).
const TAB = '\t'

function escapar(s: string): string {
  let out = ''
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0
    if (code > 127 || ch === '%') out += `%${code.toString(16).toUpperCase().padStart(4, '0')}`
    else if (ch === TAB) out += ' '
    else out += ch
  }
  return out
}

// Arquivo lido pela macro: linha<TAB>coluna<TAB>origem<TAB>valor escapado
export function gerarDados(apps: Aplicacao[]): string {
  return apps
    .map((a) => `${a.linha}${TAB}${COLUNA[a.campo]}${TAB}${a.origem}${TAB}${escapar(a.valor)}`)
    .join('\r\n')
}

// CSV para conferência humana (Excel abre direto, com BOM UTF-8).
export function gerarCSV(apps: Aplicacao[]): string {
  const cabecalho = ['Linha BD', 'Coluna', 'Celula', 'Campo', 'Valor', 'Origem', 'Probabilidade']
  const linhas = apps.map((a) => [
    a.linha,
    COLUNA[a.campo],
    `${COLUNA[a.campo]}${a.linha}`,
    a.campo,
    `"${a.valor.replace(/"/g, '""')}"`,
    a.origem,
    `${Math.round(a.probabilidade * 100)}%`,
  ])
  return ['\ufeff' + cabecalho.join(';'), ...linhas.map((l) => l.join(';'))].join('\r\n')
}

// ---------- macro ----------
export function gerarVBA(apps: Aplicacao[]): string {
  const agora = new Date().toLocaleString('pt-BR')
  const porOrigem = apps.reduce<Record<string, number>>((acc, a) => {
    acc[a.origem] = (acc[a.origem] ?? 0) + 1
    return acc
  }, {})

  const casos = (Object.keys(CORES_ORIGEM) as Origem[])
    .map((o) => {
      const [r, g, b] = RGB_ORIGEM[o]
      return `                            Case "${o}": celula.Font.Color = RGB(${r}, ${g}, ${b})`
    })
    .join('\n')

  const legenda = (Object.keys(CORES_ORIGEM) as Origem[])
    .map(
      (o) =>
        `'    ${o.padEnd(14)} ${String(porOrigem[o] ?? 0).padStart(6)}   ${CORES_ORIGEM[o].rotulo}`,
    )
    .join('\n')

  return `Attribute VB_Name = "AplicarBD"
Option Explicit

' ===========================================================================
'  Movimento Bancario - aplicacao das decisoes na aba BD
'  Gerado em ${agora} | registros: ${apps.length}
'
'  LEGENDA DAS CORES (fonte colorida por origem do valor)
${legenda}
'
'  COMO USAR
'  1. Salve o arquivo de dados (movimento_dados.txt) na MESMA PASTA da planilha.
'  2. Abra a planilha ORIGINAL (a que tem as formulas).
'  3. Alt+F11 > File > Import File... > este arquivo .bas
'  4. F5 e escolha o movimento_dados.txt quando ele pedir.
'  5. Confira a mensagem: quantos aplicou e quantos pulou.
'
'  O QUE ESTA MACRO FAZ
'  - Grava SOMENTE celulas vazias e que NAO tenham formula (nunca quebra vinculo).
'  - Colore a fonte por origem, conforme a legenda acima.
'  - Nao altera nenhuma outra celula, formato, aba ou formula.
'
'  O QUE ESTA MACRO NAO GRAVA (decisao de 22/11/2026)
'  - A coluna O (Registro cc) NAO e gravada. Ela continua com a formula que busca o
'    CPF/CNPJ no Cli-For e alimenta o Plano de Contas (R) e dai Partida/Contra.
'    Os lancamentos com #N/A em O ficam como estao: a planilha esta sendo completada
'    com outros bancos e a propria atualizacao resolve esses erros.
'  - Se mesmo assim um registro de O chegar no arquivo, ele e IGNORADO aqui.
' ===========================================================================

Public Sub AplicarDecisoesBD()
    Dim caminho As String
    Dim ff As Integer
    Dim linhaTexto As String
    Dim partes() As String
    Dim linha As Long, coluna As Long
    Dim origem As String, valor As String
    Dim aplicados As Long, pulados As Long, invalidos As Long
    Dim ws As Worksheet
    Dim celula As Range

    On Error GoTo Erro

    If Not AbaExiste("BD") Then
        MsgBox "Nao encontrei a aba BD nesta pasta de trabalho.", vbExclamation, "Movimento Bancario"
        Exit Sub
    End If

    caminho = Application.GetOpenFilename("Arquivo de dados (*.txt),*.txt", , _
              "Escolha o movimento_dados.txt")
    If caminho = "False" Then Exit Sub
    If caminho = "" Then Exit Sub

    Set ws = ThisWorkbook.Worksheets("BD")

    ff = FreeFile
    Open caminho For Input As #ff

    Do Until EOF(ff)
        Line Input #ff, linhaTexto
        If Len(linhaTexto) > 0 Then
            partes = Split(linhaTexto, vbTab)
            If UBound(partes) >= 3 Then
                linha = CLng(partes(0))
                coluna = ColunaDe(partes(1))
                origem = partes(2)
                valor = Decodifica(partes(3))

                If coluna > 0 And linha >= 32 And linha <= 100000 Then
                    Set celula = ws.Cells(linha, coluna)

                    ' TRAVA DO REGISTRO CC: a coluna O nunca e gravada.
                    ' Ela carrega a formula que busca o CNPJ/CPF no Cli-For e alimenta
                    ' R -> Partida/Contra. Gravar aqui mataria a cadeia; e o #N/A que
                    ' aparece hoje e a cadeia esperando o dado que ainda vai chegar.
                    If coluna = 15 Then
                        pulados = pulados + 1
                    ' So grava se estiver vazio E sem formula.
                    ElseIf Len(celula.Formula) = 0 And Len(Trim$(celula.Value & "")) = 0 Then
                        If coluna = 14 Then
                            celula.NumberFormat = "@"
                            celula.Value = valor
                        Else
                            celula.Value = valor
                        End If

                        Select Case origem
${casos}
                            Case Else:      celula.Font.Color = RGB(0, 0, 204)
                        End Select
                        celula.Font.Bold = True
                        aplicados = aplicados + 1
                    Else
                        pulados = pulados + 1
                    End If
                Else
                    invalidos = invalidos + 1
                End If
            Else
                invalidos = invalidos + 1
            End If
        End If
    Loop

    Close #ff
    Application.CalculateFull
    ThisWorkbook.Save

    MsgBox "Aplicados: " & aplicados & vbCrLf & _
           "Pulados (ja preenchidos ou com formula): " & pulados & vbCrLf & _
           "Invalidos: " & invalidos, vbInformation, "Movimento Bancario"
    Exit Sub

Erro:
    On Error Resume Next
    Close #ff
    MsgBox "Erro no registro " & (aplicados + pulados + invalidos + 1) & _
           " (linha " & linha & "): " & Err.Description, vbCritical, "Movimento Bancario"
End Sub

Private Function ColunaDe(ByVal letra As String) As Long
    Select Case UCase$(Trim$(letra))
        Case "L": ColunaDe = 12
        Case "M": ColunaDe = 13
        Case "N": ColunaDe = 14
        Case "O": ColunaDe = 15
        Case Else: ColunaDe = 0
    End Select
End Function

Private Function AbaExiste(ByVal nome As String) As Boolean
    Dim ws As Worksheet
    For Each ws In ThisWorkbook.Worksheets
        If StrComp(ws.Name, nome, vbTextCompare) = 0 Then
            AbaExiste = True
            Exit Function
        End If
    Next ws
End Function

' Decodifica %XXXX (code point em hexadecimal) para o caractere correspondente.
Private Function Decodifica(ByVal s As String) As String
    Dim i As Long, res As String, ch As String
    i = 1
    Do While i <= Len(s)
        ch = Mid$(s, i, 1)
        If ch = "%" And i + 4 <= Len(s) Then
            res = res & ChrW$(CLng("&H" & Mid$(s, i + 1, 4)))
            i = i + 5
        Else
            res = res & ch
            i = i + 1
        End If
    Loop
    Decodifica = res
End Function
`
}

export function baixar(nome: string, conteudo: string, mime: string): void {
  const blob = new Blob([conteudo], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  URL.revokeObjectURL(url)
}
