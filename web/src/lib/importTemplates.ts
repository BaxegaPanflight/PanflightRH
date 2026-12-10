// Modelos de planilha da Fase 1. As colunas precisam bater com a Edge Function process-data-import.
export type ImportEntity =
  | 'job_positions' | 'teams' | 'employees' | 'training_history' | 'hr_history' | 'epi_items' | 'epi_deliveries'

type Col = { name: string; required?: boolean; hint: string; example: string }
export type Template = { entity: ImportEntity; label: string; order: number; note: string; columns: Col[] }

const EMPRESA: Col = { name: 'empresa_cnpj', hint: 'Só se houver mais de uma empresa cadastrada', example: '' }

export const TEMPLATES: Template[] = [
  {
    entity: 'job_positions', label: 'Cargos', order: 1, note: 'Atualiza o cargo se o nome já existir.',
    columns: [
      { name: 'cargo', required: true, hint: 'Nome do cargo', example: 'Auxiliar de Produção' },
      { name: 'cbo', hint: 'Código CBO', example: '7842-05' },
      { name: 'descricao', hint: 'Descrição', example: 'Atua na linha de produção' },
      EMPRESA,
    ],
  },
  {
    entity: 'teams', label: 'Equipes', order: 2,
    note: 'Cria o setor se não existir. Importe de novo depois dos colaboradores para preencher o gestor.',
    columns: [
      { name: 'setor', required: true, hint: 'Nome do setor', example: 'Produção' },
      { name: 'equipe', required: true, hint: 'Nome da equipe', example: 'Turno A' },
      { name: 'gestor_cpf', hint: 'CPF do gestor (já importado como colaborador)', example: '' },
      EMPRESA,
    ],
  },
  {
    entity: 'employees', label: 'Colaboradores', order: 3,
    note: 'O CPF identifica o colaborador: reimportar atualiza em vez de duplicar. Colunas ausentes não são alteradas.',
    columns: [
      { name: 'nome', required: true, hint: 'Nome completo', example: 'Maria da Silva' },
      { name: 'cpf', required: true, hint: 'Com ou sem pontuação', example: '529.982.247-25' },
      { name: 'data_admissao', required: true, hint: 'DD/MM/AAAA', example: '15/03/2021' },
      { name: 'matricula', hint: 'Única por colaborador', example: '1001' },
      { name: 'data_nascimento', hint: 'DD/MM/AAAA', example: '20/07/1990' },
      { name: 'email', hint: '', example: 'maria@empresa.com.br' },
      { name: 'telefone', hint: '', example: '(11) 99999-0000' },
      { name: 'cargo', hint: 'Igual ao nome importado em Cargos', example: 'Auxiliar de Produção' },
      { name: 'setor', hint: 'Ajuda a achar a equipe', example: 'Produção' },
      { name: 'equipe', hint: 'Igual ao nome importado em Equipes', example: 'Turno A' },
      { name: 'salario', hint: 'Ex.: 2500,00', example: '2500,00' },
      { name: 'situacao', hint: 'ativo, afastado ou desligado', example: 'ativo' },
      { name: 'data_desligamento', hint: 'DD/MM/AAAA', example: '' },
      EMPRESA,
    ],
  },
  {
    entity: 'training_history', label: 'Histórico de treinamentos', order: 4,
    note: 'Treinamentos feitos no sistema antigo. Mesmo colaborador + curso + data não duplica.',
    columns: [
      { name: 'cpf', required: true, hint: 'CPF do colaborador', example: '529.982.247-25' },
      { name: 'curso', required: true, hint: 'Nome do curso', example: 'NR-12 Segurança em Máquinas' },
      { name: 'data_conclusao', hint: 'DD/MM/AAAA', example: '10/05/2023' },
      { name: 'nota', hint: '0 a 100', example: '85' },
      { name: 'carga_horaria', hint: 'Horas', example: '8' },
    ],
  },
  {
    entity: 'hr_history', label: 'Histórico de RH', order: 5,
    note: 'Promoções, transferências, reajustes, afastamentos. Mesmo colaborador + tipo + data não duplica.',
    columns: [
      { name: 'cpf', required: true, hint: 'CPF do colaborador', example: '529.982.247-25' },
      { name: 'tipo', required: true, hint: 'admissao, promocao, transferencia, alteracao_salarial, afastamento, retorno', example: 'promocao' },
      { name: 'data', required: true, hint: 'DD/MM/AAAA', example: '01/02/2024' },
      { name: 'de', hint: 'Valor anterior', example: 'Auxiliar de Produção' },
      { name: 'para', hint: 'Valor novo', example: 'Operador de Máquinas' },
      { name: 'observacoes', hint: '', example: '' },
    ],
  },
  {
    entity: 'epi_items', label: 'EPIs (catálogo e estoque)', order: 6,
    note: 'Identificado pelo CA (ou pelo nome, sem CA). estoque_inicial define o saldo atual.',
    columns: [
      { name: 'nome', required: true, hint: 'Nome do EPI', example: 'Luva de vaqueta' },
      { name: 'ca', hint: 'Certificado de Aprovação', example: '12345' },
      { name: 'validade_ca', hint: 'DD/MM/AAAA', example: '31/12/2027' },
      { name: 'categoria', hint: '', example: 'Proteção das mãos' },
      { name: 'prazo_troca_dias', required: true, hint: 'Dias até a troca obrigatória', example: '90' },
      { name: 'unidade', hint: 'un, par, cx…', example: 'par' },
      { name: 'estoque_minimo', hint: '', example: '20' },
      { name: 'estoque_inicial', hint: 'Saldo atual', example: '150' },
    ],
  },
  {
    entity: 'epi_deliveries', label: 'Entregas de EPI', order: 7,
    note: 'Histórico de entregas. Não baixa estoque. Sem data_vencimento, calcula pelo prazo de troca do EPI.',
    columns: [
      { name: 'cpf', required: true, hint: 'CPF do colaborador', example: '529.982.247-25' },
      { name: 'epi_ca', hint: 'CA do EPI (ou use epi_nome)', example: '12345' },
      { name: 'epi_nome', hint: 'Nome do EPI', example: '' },
      { name: 'quantidade', hint: 'Padrão 1', example: '1' },
      { name: 'data_entrega', required: true, hint: 'DD/MM/AAAA', example: '05/09/2025' },
      { name: 'data_vencimento', hint: 'DD/MM/AAAA', example: '' },
      { name: 'ficha_assinada', hint: 'sim ou nao', example: 'sim' },
      { name: 'observacoes', hint: '', example: '' },
    ],
  },
]

export const TEMPLATE_BY_ENTITY = Object.fromEntries(TEMPLATES.map((t) => [t.entity, t])) as Record<ImportEntity, Template>

// CSV com ";" e BOM para o Excel em português abrir com acentos e colunas certas.
export function downloadTemplate(t: Template) {
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const lines = [t.columns.map((c) => c.name), t.columns.map((c) => c.example)].map((r) => r.map(esc).join(';'))
  const blob = new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `modelo_${t.entity}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
