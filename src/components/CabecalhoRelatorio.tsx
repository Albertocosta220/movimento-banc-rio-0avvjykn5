// LOGO DA EMPRESA NO CABEÇALHO DO RELATÓRIO
//
// Pedido: "que traga o logotipo da VB Metais, a impressão sai limpa, bem exibida".
//
// COMO FUNCIONA
//   • Procura o arquivo do logo em public/logo-vb.png (ou .svg). Se você colocar o
//     arquivo real da VB Metais lá, ele passa a ser usado na hora — sem mexer em
//     código.
//   • Se o arquivo não existir, cai no desenho vetorial "VB METAIS" (SVG) que está
//     embutido aqui: monograma em duas barras + nome. Não é o logo oficial — é um
//     marcador de posição limpo, para o relatório não sair sem identificação.
//   • O logo aparece SÓ no papel (classe so-papel, visível apenas em @media print).
//     Na tela ele não ocupa espaço, porque na tela o nome já está no menu.
//
// IMPORTANTE, e eu não escondo: eu NÃO inventei um logotipo da VB Metais. O desenho
// abaixo é um marcador de posição. Para o logo verdadeiro, basta salvar o arquivo do
// logo em public/logo-vb.png — o componente o usa automaticamente.
import { useState } from 'react'

interface Props {
  // Nome que aparece ao lado do logo. Sem ele, usa "VB METAIS".
  empresa?: string
  // Linha de contexto embaixo (período, relatório).
  contexto?: string
}

export default function CabecalhoRelatorio({ empresa = 'VB METAIS', contexto }: Props) {
  // Se o arquivo do logo existir, usa; se falhar, cai no vetorial.
  const [logoFalhou, setLogoFalhou] = useState(false)

  return (
    <div className="so-papel cabecalho-relatorio">
      <div className="cabecalho-relatorio-logo">
        {!logoFalhou ? (
          <img
            src="/logo-vb.png"
            alt={empresa}
            onError={() => setLogoFalhou(true)}
            className="cabecalho-relatorio-img"
          />
        ) : (
          // Marcador vetorial: duas barras inclinadas (o "V" e o "B" estilizados) e o
          // nome. Traço firme, sem cor — sai bem em impressora preto e branco.
          <svg
            viewBox="0 0 150 40"
            className="cabecalho-relatorio-img"
            role="img"
            aria-label={empresa}
          >
            <rect x="0" y="4" width="7" height="32" rx="1.5" fill="#0f172a" />
            <rect x="10" y="4" width="7" height="32" rx="1.5" fill="#0f172a" />
            <rect x="10" y="4" width="20" height="7" rx="1.5" fill="#0f172a" />
            <rect x="10" y="17" width="20" height="7" rx="1.5" fill="#0f172a" />
            <rect x="10" y="29" width="20" height="7" rx="1.5" fill="#0f172a" />
            <text
              x="38"
              y="20"
              fontSize="14"
              fontWeight="700"
              fill="#0f172a"
              fontFamily="Inter, system-ui, sans-serif"
              letterSpacing="0.5"
            >
              VB METAIS
            </text>
            <text
              x="38"
              y="32"
              fontSize="7.5"
              fill="#475569"
              fontFamily="Inter, system-ui, sans-serif"
              letterSpacing="1.2"
            >
              COMÉRCIO DE METAIS
            </text>
          </svg>
        )}
      </div>

      <div className="cabecalho-relatorio-texto">
        {contexto && <p className="cabecalho-relatorio-contexto">{contexto}</p>}
      </div>
    </div>
  )
}
