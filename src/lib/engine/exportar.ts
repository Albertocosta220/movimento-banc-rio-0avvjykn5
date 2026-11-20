// Exportação das decisões para aplicar na planilha original.
//
// Por que uma macro + arquivo de dados, e não um .xlsm reescrito:
// reescrever o arquivo no navegador (SheetJS) pode perder VBA, formatação condicional,
// validações e parte das 149 mil fórmulas da BD. E embutir 5 mil registros dentro do
// código VBA estoura o limite de módulo (~64 KB por procedimento com segurança).
// Então a macro é pequena e fixa: ela lê um arquivo .csv ao lado e aplica.
import type { Campo } from './types'
import type { EstadoApp, Decisao } from './estado'

export type OrigemAplicacao = 'rotina1' | 'rotina2' | 'manual'

export interface Aplicacao {
  linha: number
  campo: Campo
  valor: string
  origem: OrigemAplicacao
}

export const COLUNA: Record<Campo, string> = {
  'TP Movimentos': 'L',
  Destino: 'M',
  'CNPJ/CPF': 'N',
  'Registro cc': 'O',
}

// Reúne o que deve ser gravado: deduções das rotinas 1 e 2 (nunca os conflitos)
// mais as decisões manuais, que sempre prevalecem sobre a automática.
export function montarAplicacoes(
  estado: EstadoApp,
  decisoes: Record<string, Decisao>,
  incluirAutomaticas = true,
): Aplicacao[] {
  const out = new Map<string, Aplicacao>()

  if (incluirAutomaticas) {
    for (const s of estado.resultado.rotina1) {
      if (s.status !== 'deduzido') continue
      const valor = s.valor === null || s.valor === undefined ? '' : String(s.valor)
      if (valor.trim() === '') continue
      out.set(`${s.linha}|${s.campo}`, { linha: s.linha, campo: s.campo, valor, origem: 'rotina1' })
    }
    for (const s of estado.resultado.rotina2) {
      const valor = s.valor === null || s.valor === undefined ? '' : String(s.valor)
      if (valor.trim() === '') continue
      out.set(`${s.linha}|${s.campo}`, { linha: s.linha, campo: s.campo, valor, origem: 'rotina2' })
    }
  }

  for (const d of Object.values(decisoes)) {
    if (!d.valor || d.valor.trim() === '') continue
    out.set(`${d.linha}|${d.campo}`, {
      linha: d.linha,
      campo: d.campo,
      valor: d.valor,
      origem: 'manual',
    })
  }

  return [...out.values()].sort((a, b) => a.linha - b.linha || a.campo.localeCompare(b.campo))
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
  const cabecalho = ['Linha BD', 'Coluna', 'Celula', 'Campo', 'Valor', 'Origem']
  const linhas = apps.map((a) => [
    a.linha,
    COLUNA[a.campo],
    `${COLUNA[a.campo]}${a.linha}`,
    a.campo,
    `"${a.valor.replace(/"/g, '""')}"`,
    a.origem,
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

  return `Attribute VB_Name = "AplicarBD"
Option Explicit

' ===========================================================================
'  Movimento Bancario - aplicacao das decisoes na aba BD
'  Gerado em ${agora} | registros: ${apps.length}
'    rotina 1 (azul):   ${porOrigem.rotina1 ?? 0}
'    rotina 2 (verde):  ${porOrigem.rotina2 ?? 0}
'    manual   (roxo):   ${porOrigem.manual ?? 0}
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
'  - Colore a fonte por origem: azul rotina 1, verde rotina 2, roxo manual.
'  - Nao altera nenhuma outra celula, formato, aba ou formula.
'  - Roda em segundos, mesmo com milhares de registros.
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

                    ' So grava se estiver vazio E sem formula.
                    If Len(celula.Formula) = 0 And Len(Trim$(celula.Value & "")) = 0 Then
                        If coluna = 15 Then
                            celula.Value = CDbl(Replace(valor, ",", "."))
                            celula.NumberFormat = "0"
                        ElseIf coluna = 14 Then
                            celula.NumberFormat = "@"
                            celula.Value = valor
                        Else
                            celula.Value = valor
                        End If

                        Select Case origem
                            Case "rotina1": celula.Font.Color = RGB(0, 0, 204)
                            Case "rotina2": celula.Font.Color = RGB(0, 128, 0)
                            Case Else:      celula.Font.Color = RGB(112, 48, 160)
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
