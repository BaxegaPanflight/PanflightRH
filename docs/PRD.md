# PRD — Plataforma Unificada de RH, Treinamento e EPI com IA

> Caminho de build: **Claude Code + Supabase + Vercel**, conforme definido duas vezes nas respostas ("o desenvolvimento será Claude, Supabase e Vercel"). Há time com acesso direto ao banco atual e capacidade de manter código, por isso não se usa Lovable.

## 1. Contexto
A empresa possui dois sistemas já validados — a *Plataforma de Treinamento para Colaboradores com IA* e a *Gestão completa de RH com IA* — que hoje funcionam separados. A Plataforma Unificada de RH, Treinamento e EPI junta os dois em um único sistema, mantendo todas as funcionalidades, e acrescenta o controle de entrega de EPI aos funcionários. O acesso é feito por TI, Diretoria, Gestor, RH e Funcionário, com uso responsivo no celular. A carga inicial vem de planilhas exportadas do banco atual, e a entrega é dividida em fases menores (Fase 0 a Fase 9).

## 2. Problema
- Dados de pessoas, treinamentos e EPIs estão espalhados em sistemas distintos, sem visão única por colaborador ou por equipe.
- Não existe controle de entrega de EPI com estoque, histórico imutável e aviso de vencimento: hoje o supervisor não é avisado por e-mail para agendar a troca.
- A triagem de currículos e a leitura de turnover, apontadas como prioridades de IA, dependem de trabalho manual do RH.
- Cada perfil precisa ver só o que lhe cabe ("Gestor — apenas dados da sua equipe"), o que os sistemas separados não garantem de forma consistente.

## 3. Objetivos
1. Unificar 100% das funcionalidades dos dois projetos validados em um único sistema até o fim da Fase 4.
2. Migrar a base atual por planilhas com pelo menos 98% das linhas importadas sem erro após reimportação.
3. Garantir que 100% das entregas de EPI tenham data de vencimento calculada e alerta enviado ao gestor com antecedência configurável (padrão 30 dias).
4. Reduzir em pelo menos 50% o tempo do RH na triagem inicial de currículos por vaga.
5. Disponibilizar mensalmente o painel de risco de turnover por colaborador e equipe para Diretoria, RH e Gestores.

## 4. Personas

**Rafael — TI**
- Papel: administra usuários, perfis, configurações e importações.
- Dor: migrar dados de dois sistemas sem perder histórico.
- Objetivo: base real carregada e acessos corretos por perfil.
- Citação: "Eu tenho acesso a todo o banco de dados, então posso fazer planilhas para subir."

**Helena — Diretoria**
- Papel: acesso total para consulta e decisão.
- Dor: não enxerga headcount, turnover, treinamentos e EPIs em um só lugar.
- Objetivo: agir sobre equipes com maior risco de saída.
- Citação: "Quero saber onde estamos perdendo gente antes de perder."

**Marcos — Gestor**
- Papel: líder de equipe, vê apenas seus liderados.
- Dor: só descobre EPI vencido quando já está vencido.
- Objetivo: receber o e-mail a tempo e agendar a troca.
- Citação: "Me avisem antes de vencer, que eu agendo a troca."

**Juliana — RH**
- Papel: recrutamento, admissões, desligamentos, treinamentos e EPI.
- Dor: ler dezenas de currículos por vaga e controlar EPI em planilha.
- Objetivo: ranking de candidatos com justificativa e entrega de EPI com baixa automática de estoque.
- Citação: "A IA me mostra os melhores, mas quem decide sou eu."

**Carlos — Funcionário**
- Papel: colaborador de chão de fábrica, acessa pelo celular.
- Dor: não sabe quais treinamentos estão pendentes nem quando troca o EPI.
- Objetivo: fazer cursos, ver certificados e EPIs recebidos no celular.
- Citação: "Quero abrir no celular e ver o que tenho pra fazer."

## 5. Requisitos funcionais

### Fundação e acesso (Fase 0)
- **RF-01:** O sistema deve permitir que qualquer usuário faça login por e-mail e senha ou magic link e redefina a senha por e-mail.
- **RF-02:** O sistema deve permitir que a TI cadastre setores, equipes e o gestor de cada equipe.
- **RF-03:** O sistema deve permitir que a TI crie usuários, atribua perfis (TI, Diretoria, Gestor, RH, Funcionário) e ative ou desative acessos.
- **RF-04:** O sistema deve permitir que TI e Diretoria vejam todos os dados, que o Gestor veja apenas sua equipe e que o Funcionário veja apenas os próprios dados.
- **RF-05:** O sistema deve permitir que a TI identifique colaboradores com cadastro pendente (sem equipe ou sem gestor).
- **RF-06:** O sistema deve permitir que a TI ajuste configurações gerais, como antecedência e repetição do aviso de EPI e modelos de e-mail.
- **RF-07:** O sistema deve permitir que a TI consulte o registro de auditoria de quem alterou o quê.

### Migração de dados (Fase 1)
- **RF-08:** O sistema deve permitir que a TI baixe modelos e envie planilhas de colaboradores, cargos, equipes, históricos de treinamento, dados de RH e EPIs.
- **RF-09:** O sistema deve permitir que a TI veja o relatório de importação com as linhas rejeitadas, corrija e reimporte.

### RH essencial (Fase 2)
- **RF-10:** O sistema deve permitir que o RH cadastre cargos e mantenha a ficha do colaborador (dados pessoais, cargo, equipe, documentos).
- **RF-11:** O sistema deve permitir que o RH faça admissão manual de colaboradores.
- **RF-12:** O sistema deve permitir que o RH registre movimentações (promoção, transferência, alteração salarial, afastamento) no histórico funcional.
- **RF-13:** O sistema deve permitir que o RH registre desligamentos, sempre com motivo obrigatório, e mantenha o catálogo de motivos.
- **RF-14:** O sistema deve permitir que o Gestor consulte a lista de liderados com cargo, tempo de casa e situação.
- **RF-15:** O sistema deve permitir que o Funcionário consulte e confira seus dados cadastrais.

### Recrutamento e triagem por IA (Fase 3)
- **RF-16:** O sistema deve permitir que o RH abra vagas informando cargo, requisitos e perfil desejado.
- **RF-17:** O sistema deve permitir que o RH cadastre candidatos e envie currículos (individual ou em lote).
- **RF-18:** O sistema deve permitir que o RH acione a triagem por IA, que gera nota, resumo, pontos fortes e lacunas de cada currículo frente à vaga.
- **RF-19:** O sistema deve permitir que o RH revise a lista ranqueada, aprove ou descarte candidatos e avance etapas, sempre com a decisão final humana.
- **RF-20:** O sistema deve permitir que o RH contrate um candidato, transformando-o em colaborador já vinculado a equipe e gestor.

### Treinamentos (Fase 4)
- **RF-21:** O sistema deve permitir que o RH cadastre cursos com módulos (vídeo, PDF, texto, link), avaliação e validade de reciclagem.
- **RF-22:** O sistema deve permitir que o RH monte trilhas de treinamento.
- **RF-23:** O sistema deve permitir que o RH atribua cursos ou trilhas por colaborador, cargo ou setor, incluindo integração automática de recém-admitidos.
- **RF-24:** O sistema deve permitir que o RH acompanhe conclusões e notas e emita certificados.
- **RF-25:** O sistema deve permitir que o Gestor acompanhe treinamentos pendentes, em andamento, concluídos e atrasados da equipe.
- **RF-26:** O sistema deve permitir que o Funcionário veja treinamentos atribuídos e prazos, consuma o conteúdo, faça a avaliação e receba o certificado.
- **RF-27:** O sistema deve permitir que o Funcionário consulte seu histórico de treinamentos (incluindo o importado) e baixe certificados.

### EPI: cadastro e entrega (Fase 5)
- **RF-28:** O sistema deve permitir que o RH cadastre tipos de EPI com CA e prazo de troca obrigatório.
- **RF-29:** O sistema deve permitir que o RH registre entradas de estoque e veja alerta de estoque mínimo.
- **RF-30:** O sistema deve permitir que o RH registre a entrega de EPI (funcionário, item, quantidade, data, responsável), com baixa automática de estoque e bloqueio quando não houver saldo.
- **RF-31:** O sistema deve permitir que o RH corrija uma entrega apenas com motivo registrado e autor, sem nunca apagá-la.
- **RF-32:** O sistema deve permitir que o RH emita a ficha de EPI do colaborador em PDF para assinatura em papel e arquivo.
- **RF-33:** O sistema deve permitir que o Gestor consulte a ficha de EPI de cada liderado.
- **RF-34:** O sistema deve permitir que o Funcionário consulte os EPIs recebidos, datas de entrega e próximas trocas.

### EPI: vencimento e alertas (Fase 6)
- **RF-35:** O sistema deve permitir que o Gestor receba e-mail automático quando um EPI de liderado estiver próximo do vencimento, repetido até a troca.
- **RF-36:** O sistema deve permitir que o Gestor agende a troca do EPI a partir do alerta.
- **RF-37:** O sistema deve permitir que o RH consulte EPIs vencendo e vencidos e registre a troca, encerrando o alerta e iniciando nova contagem.

### Turnover por IA (Fase 7)
- **RF-38:** O sistema deve permitir que TI, Diretoria e RH executem (ou recebam mensalmente) a análise de turnover por IA com risco e fatores explicativos por colaborador e equipe.
- **RF-39:** O sistema deve permitir que o Gestor consulte o risco de turnover restrito à sua equipe, sem que o Funcionário veja a própria pontuação.

### Painéis (Fase 8)
- **RF-40:** O sistema deve permitir que a Diretoria consulte headcount, admissões, desligamentos e turnover por período, setor e equipe.
- **RF-41:** O sistema deve permitir que a Diretoria consulte o índice de conclusão de treinamentos e a situação de EPIs (entregues, vencendo, vencidos).
- **RF-42:** O sistema deve permitir que cada perfil veja um painel inicial próprio (executivo, equipe, operação ou "meus pendentes").

## 6. Requisitos não-funcionais
- **Responsividade:** todas as telas mobile-first, utilizáveis em celular por todos os perfis.
- **Performance:** páginas de lista carregam em até 2 s com até 5.000 colaboradores; triagem de um currículo em até 30 s.
- **Disponibilidade:** Supabase Pro (R$125/mês) com backups diários; frontend na Vercel (Free, ou Pro R$95/mês em uso comercial).
- **Segurança:** RLS em todas as tabelas; perfis em tabela separada; sem cadastro aberto; chaves de IA e e-mail apenas em Supabase Secrets e Edge Functions; buckets privados com URL assinada.
- **Auditoria:** histórico de EPI, desligamentos, perfis e decisões de recrutamento imutáveis e registrados em audit_logs.
- **LGPD:** dados pessoais de colaboradores e candidatos (CPF, salário, currículos) com acesso mínimo por perfil; dados enviados à IA de turnover anonimizados; IA apenas recomenda, nunca decide (sem decisões automatizadas sobre pessoas); possibilidade de exclusão de candidatos não contratados.
- **IA:** Claude Sonnet 4.6 (~US$3/Mtok in, US$15/Mtok out), ~US$0,02 por currículo; Claude Haiku 4.5 como alternativa para alto volume.
- **E-mail:** Resend Free (100/dia) no início; Pro R$95/mês se o volume crescer.

## 7. Métricas de sucesso
1. 100% dos colaboradores ativos migrados e vinculados a uma equipe com gestor até o fim da Fase 1/2.
2. 95% dos EPIs trocados até a data de vencimento após 3 meses da Fase 6.
3. 100% das entregas de EPI com baixa de estoque e zero entregas sem saldo.
4. Tempo médio de triagem inicial por vaga reduzido em 50% e concordância do RH com o top 10 da IA acima de 70%.
5. 90% dos treinamentos obrigatórios concluídos no prazo e 100% dos desligamentos com motivo informado.

## 8. Fora de escopo
- Reconhecimento facial (ponto a ser avaliado durante o desenvolvimento).
- Leitura de QR code ou código de barras para baixa de estoque.
- Assinatura digital do termo de EPI (nesta versão o recibo é em papel).
- Integração com folha de pagamento, ponto eletrônico ou ERP.
- Outras aplicações de IA além de triagem de currículos e análise de turnover.
- Solicitação de EPI pelo próprio funcionário e notificações por WhatsApp.
- Perfil específico de almoxarifado (a entrega é operada pelo RH).