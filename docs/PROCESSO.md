# Processo do Aplicativo — Plataforma Unificada de RH, Treinamento e EPI com IA

## 1. Visão geral

A **Plataforma Unificada de RH, Treinamento e EPI** junta em um único sistema dois projetos já validados — a *Plataforma de Treinamento para Colaboradores com IA* e a *Gestão completa de RH com IA* — com todas as funcionalidades de ambos, e acrescenta um novo módulo de **controle de entrega de EPI aos funcionários**. Hoje esses dados estão espalhados em sistemas separados; como você indicou, há acesso a todo o banco de dados atual, que será exportado em planilhas para carga inicial. A inteligência artificial atua, nesta primeira etapa, em dois pontos considerados prioritários: **triagem de currículos** e **análise de turnover**. O sistema atende TI, Diretoria, Gestores, RH e Funcionários, com acesso responsivo pelo celular, e avisa o supervisor por e-mail quando um EPI estiver perto de vencer para agendar a troca.

### Divisão em fases (proposta mais granular)

| Fase | Entrega | Objetivo |
|---|---|---|
| **Fase 0 — Fundação** | Login, perfis de acesso (TI, Diretoria, Gestor, RH, Funcionário), estrutura de empresa/setores/equipes | Garantir que cada pessoa veja só o que pode |
| **Fase 1 — Migração de dados** | Importação por planilhas de colaboradores, cargos, equipes, históricos de treinamento e dados de RH | Começar com a base real já carregada |
| **Fase 2 — RH essencial** | Cadastro e ficha do colaborador, admissão, desligamento, histórico funcional | Núcleo de pessoas funcionando |
| **Fase 3 — Recrutamento + IA de triagem** | Vagas, recebimento de currículos, triagem e ranqueamento por IA | Primeira entrega de IA prioritária |
| **Fase 4 — Treinamentos** | Catálogo de cursos, trilhas, atribuição, conclusão, avaliações e certificados (todas as funcionalidades do projeto validado) | Plataforma de treinamento ativa |
| **Fase 5 — EPI: cadastro e entrega** | Catálogo de EPIs, estoque, registro de entrega ao funcionário, ficha de EPI por colaborador | Controle legal de entrega |
| **Fase 6 — EPI: vencimento e alertas** | Controle de validade/troca e e-mail automático ao supervisor | Troca no prazo |
| **Fase 7 — IA de turnover** | Painel de risco de saída por colaborador/equipe com fatores explicativos | Segunda entrega de IA prioritária |
| **Fase 8 — Painéis gerenciais** | Indicadores consolidados para Diretoria, RH e Gestores | Visão executiva |
| **Fase 9 — Futuro (a avaliar)** | Reconhecimento facial, leitura de QR code/código de barras, assinatura digital do termo de EPI, integração com folha/ponto/ERP, outras IAs | Itens deixados explicitamente para depois |

## 2. Papéis de usuário

- **TI:** acesso total, administra usuários, perfis, configurações e importações de dados.
- **Diretoria:** acesso total para consulta e decisão, com foco em indicadores consolidados e análise de turnover.
- **Gestor:** acompanha apenas os dados da sua equipe — treinamentos, EPIs, colaboradores e risco de turnover dos seus liderados — e recebe os avisos de vencimento de EPI para agendar a troca.
- **RH:** opera os processos de pessoas — recrutamento com triagem por IA, admissões, desligamentos, treinamentos e controle de EPI.
- **Funcionário:** acessa pelo celular ou computador seus treinamentos, seus dados e o histórico de EPIs recebidos.

## 3. Processo passo a passo por papel

### TI
1. Acessa a plataforma com acesso total.
2. Cadastra a estrutura da empresa: setores, equipes e quem é o gestor de cada equipe.
3. Cria os usuários e atribui o perfil de cada um (TI, Diretoria, Gestor, RH, Funcionário).
4. Recebe as planilhas exportadas dos sistemas atuais e faz a importação inicial (colaboradores, cargos, equipes, históricos de treinamento, dados de RH, EPIs).
5. Revisa o relatório de importação, corrige linhas rejeitadas e reimporta.
6. Ajusta configurações gerais (ex.: antecedência do aviso de vencimento de EPI, modelos de e-mail).
7. Acompanha o registro de ações importantes (quem alterou o quê) e dá suporte aos demais perfis.

### Diretoria
1. Acessa o painel executivo pelo computador ou celular.
2. Consulta indicadores de headcount, admissões, desligamentos e turnover por período, setor e equipe.
3. Abre a análise de turnover com IA e vê os colaboradores e equipes com maior risco de saída, com os fatores que pesaram.
4. Acompanha o índice de conclusão de treinamentos da empresa.
5. Consulta a situação de EPIs: entregues, vencendo e vencidos.
6. Pode navegar em qualquer dado de qualquer equipe para apoiar decisões.

### Gestor
1. Acessa a plataforma e vê apenas a sua equipe.
2. Consulta a lista dos seus liderados com cargo, tempo de casa e situação.
3. Acompanha os treinamentos da equipe: pendentes, em andamento, concluídos e atrasados.
4. Consulta a ficha de EPI de cada liderado: o que foi entregue, quando e quando vence.
5. Recebe e-mail quando um EPI de um liderado está para vencer.
6. Agenda a troca do EPI com o colaborador e com o RH/responsável pela entrega.
7. Após a troca registrada, o alerta daquele item é encerrado.
8. Consulta o painel de risco de turnover restrito à sua equipe para agir preventivamente.

### RH
**Recrutamento e seleção**
1. Abre uma vaga informando cargo, requisitos e perfil desejado.
2. Recebe ou cadastra os currículos dos candidatos.
3. A IA faz a triagem: lê cada currículo, compara com os requisitos e gera uma classificação com justificativa.
4. O RH revisa a lista ranqueada, aprova ou descarta candidatos e avança os selecionados nas etapas do processo.
5. Ao contratar, transforma o candidato em colaborador, já vinculado ao setor e ao gestor.

**Gestão de pessoas**
6. Mantém a ficha do colaborador atualizada (dados pessoais, cargo, equipe, histórico funcional).
7. Registra movimentações e desligamentos, incluindo o motivo da saída, que alimenta a análise de turnover.

**Treinamentos**
8. Cadastra cursos e trilhas, com conteúdos e avaliações.
9. Atribui treinamentos por colaborador, cargo ou setor (ex.: integração de novos admitidos).
10. Acompanha conclusões, notas e emite certificados.

**EPI**
11. Cadastra os tipos de EPI com sua validade/período de troca e mantém o estoque.
12. Registra cada entrega: funcionário, EPI, quantidade, data e responsável pela entrega; o estoque é baixado.
13. Consulta EPIs vencendo/vencidos e registra as trocas agendadas pelos gestores.
14. Emite a ficha de EPI do colaborador para conferência e arquivo.

### Funcionário
1. Acessa a plataforma pelo celular ou computador com seu login.
2. Vê seus treinamentos atribuídos e prazos.
3. Realiza o conteúdo, faz a avaliação e recebe o certificado ao concluir.
4. Consulta seu histórico de treinamentos.
5. Consulta os EPIs que recebeu, datas de entrega e próximas trocas.
6. Consulta e confere seus dados cadastrais.

## 4. Regras de negócio

- Perfil TI tem acesso total: pode ver, criar, editar e configurar tudo.
- Perfil Diretoria tem acesso total: vê todos os dados de todas as equipes.
- Perfil Gestor vê apenas dados da sua equipe: colaboradores de outras equipes ficam invisíveis para ele.
- Perfil Funcionário vê apenas os próprios dados: não acessa informações de colegas.
- Todo colaborador deve estar vinculado a uma equipe com um gestor: sem isso, o aviso de vencimento de EPI não tem destinatário e o cadastro fica pendente.
- Todo EPI cadastrado deve ter prazo de validade/troca: é a base para calcular o vencimento.
- Quando um EPI entregue estiver próximo do vencimento: o gestor/supervisor do funcionário recebe e-mail para agendar a troca.
- Entrega de EPI só pode ser registrada se houver estoque: entrega sem saldo é bloqueada.
- Cada entrega de EPI baixa o estoque e entra no histórico do funcionário: o histórico não pode ser apagado, apenas corrigido com registro de quem corrigiu.
- Troca de EPI registrada encerra o alerta do item anterior: e inicia nova contagem de validade.
- Triagem de currículos por IA é uma recomendação: a decisão de aprovar ou reprovar o candidato é sempre do RH.
- Análise de turnover por IA é indicativa: serve para ação preventiva, não para decisões automáticas sobre o colaborador.
- Desligamentos devem ter motivo informado: sem motivo a análise de turnover fica incompleta.
- Toda tela deve funcionar no celular: o acesso é responsivo para todos os perfis.
- A carga inicial de dados é feita por planilhas: linhas com erro são rejeitadas e reportadas para correção.
- Reconhecimento facial, leitura de QR code/código de barras, assinatura digital e integração com folha/ponto/ERP ficam fora desta etapa: serão avaliados durante o desenvolvimento ou em fases futuras.
- Outras aplicações de IA além de triagem de currículos e turnover ficam para depois: não entram no escopo inicial.

## 5. Suposições assumidas

- SUPOSIÇÃO: o perfil RH tem acesso a todos os colaboradores da empresa (não só a uma equipe), já que a resposta não detalhou o escopo do RH.
- SUPOSIÇÃO: o "supervisor" que recebe o e-mail de vencimento de EPI é o mesmo usuário do perfil Gestor da equipe do funcionário.
- SUPOSIÇÃO: o registro de entrega e o estoque de EPI são operados pelo RH, pois não foi citado um perfil de almoxarifado.
- SUPOSIÇÃO: o aviso de vencimento é enviado com 30 dias de antecedência e repetido semanalmente até a troca; o prazo exato deve ser definido pela empresa.
- SUPOSIÇÃO: enquanto não houver assinatura digital, o comprovante de recebimento de EPI continua sendo assinado em papel, e o sistema apenas registra a entrega e gera a ficha.
- SUPOSIÇÃO: o Funcionário não solicita EPI pelo sistema; apenas consulta o que recebeu.
- SUPOSIÇÃO: as funcionalidades detalhadas dos dois projetos validados (cursos, trilhas, avaliações, certificados, ficha funcional, recrutamento etc.) serão mantidas integralmente conforme os documentos originais, e a lista acima resume apenas as principais.
- SUPOSIÇÃO: a ordem das fases proposta pode ser ajustada pela empresa conforme prioridade operacional (ex.: antecipar o módulo de EPI se houver urgência de fiscalização).
- SUPOSIÇÃO: o Funcionário não acessa sua própria pontuação de risco de turnover.