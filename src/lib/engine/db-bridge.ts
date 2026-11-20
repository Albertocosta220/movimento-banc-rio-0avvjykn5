// Ponte para as telas: banco local + sincronização num só lugar.
export {
  todosLancamentos,
  contarLancamentos,
  contarHistorico,
  historicoRecente,
  historicoPorLote,
  limparBanco,
} from './db'
export type { RegistroHistorico } from './db'
export { sincronizar, ultimaSincronizacao } from './sync'
export type { ResumoSync } from './sync'
