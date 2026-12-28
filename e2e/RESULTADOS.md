# Verificação local do PSI em 27/12/2026

Passaram os 474 testes do Node, sem falhas ou testes pulados, e os 33 cenários do Playwright em uma execução completa (9.3m). TypeScript, tema e documentação do banco também passaram.

As durações incluem compilação do servidor local. Os cenários incluem verificações de interface, API e persistência. A varredura de largura usa Chrome com 392 e 1440 px em 40 rotas. As demais páginas foram exercitadas por fluxos específicos. Veja o [guia de execução e os limites](README.md) antes de interpretar o resultado como homologação de qualquer serviço externo.

## Cenários aprovados

| Nº | Cenário | Duração |
| --- | --- | --- |
| 1 | [E-mail — inicialização simultânea preserva os seis provedores](flows.spec.cjs#L32) | 2.0s |
| 2 | [Pagamento — inicialização simultânea sem duplicar provedores](flows.spec.cjs#L40) | 550ms |
| 3 | [Cadastro por código SMTP, sessão do paciente e recuperação de senha](flows.spec.cjs#L50) | 3.3s |
| 4 | [Admin acessa o painel e paciente acessa apenas a própria área](flows.spec.cjs#L76) | 21.8s |
| 5 | [Portal ativado — solicitação, contador, horário alternativo, aceite e recusa](flows.spec.cjs#L102) | 10.4s |
| 6 | [Portal ativado — publicar formulário, exigir resposta e impedir reenvio](flows.spec.cjs#L148) | 6.4s |
| 7 | [Portal desativado — solicitação, contador, horário alternativo, aceite e recusa](flows.spec.cjs#L102) | 4.3s |
| 8 | [Portal desativado — publicar formulário, exigir resposta e impedir reenvio](flows.spec.cjs#L148) | 6.0s |
| 9 | [Portal desativado bloqueia cadastro, login, sessão anterior e checkout](flows.spec.cjs#L188) | 6.1s |
| 10 | [Pagamento IN_PERSON — reserva exclusiva, valor, baixa e consulta única](flows.spec.cjs#L217) | 6.8s |
| 11 | [Pagamento ONLINE_SIMULATED — reserva exclusiva, valor, baixa e consulta única](flows.spec.cjs#L217) | 1.5s |
| 12 | [Pacote — duas sessões aceitas juntas e proposta indisponível para novo aceite](flows.spec.cjs#L239) | 5.1s |
| 13 | [Vídeo — espera, abertura da sala e mídia bidirecional entre profissional e paciente](flows.spec.cjs#L254) | 10.6s |
| 14 | [Prontuário restrito, documento liberado e revogação imediata](flows.spec.cjs#L299) | 6.7s |
| 15 | [Backup — gerar pacote, baixar ZIP verificado e impedir download pelo paciente](flows.spec.cjs#L321) | 10.0s |
| 16 | [Agendamento no navegador — desktop com login e opção WhatsApp](flows.spec.cjs#L334) | 11.1s |
| 17 | [Agendamento no navegador — celular direto pelo WhatsApp](flows.spec.cjs#L334) | 5.4s |
| 18 | [Agenda — bloqueio de dia inteiro, liberação, horário fixo e encerramento](flows.spec.cjs#L367) | 5.8s |
| 19 | [Solicitação vinculada ao paciente, remarcação e cancelamento refletidos na agenda](flows.spec.cjs#L387) | 8.9s |
| 20 | [Paciente — atualizar contato, consultar documentos e marcar avisos como lidos](flows.spec.cjs#L411) | 7.7s |
| 21 | [Agenda e atendimento — leitura pelo admin e restrição ao paciente](flows.spec.cjs#L432) | 6.1s |
| 22 | [Site e configuração — leitura pelo admin e restrição ao paciente](flows.spec.cjs#L432) | 8.5s |
| 23 | [Comunicação — leitura pelo admin e restrição ao paciente](flows.spec.cjs#L432) | 6.7s |
| 24 | [Integrações e operação — leitura pelo admin e restrição ao paciente](flows.spec.cjs#L432) | 8.9s |
| 25 | [Site público — abertura, conteúdo e largura em celular e desktop](flows.spec.cjs#L498) | 37.5s |
| 26 | [Paciente — abertura, conteúdo e largura em celular e desktop](flows.spec.cjs#L498) | 45.4s |
| 27 | [Admin — abertura, conteúdo e largura em celular e desktop](flows.spec.cjs#L498) | 2.5m |
| 28 | [Cadastro interno sem e-mail — criar contato e impedir envio de redefinição](flows.spec.cjs#L526) | 9.4s |
| 29 | [Anamnese — submissão, bloqueio de duplicata e reabertura pelo profissional](flows.spec.cjs#L537) | 6.3s |
| 30 | [Serviço — criar, atualizar preço, ocultar da vitrine e remover](flows.spec.cjs#L550) | 5.7s |
| 31 | [Concorrência — duas reservas simultâneas, só uma vigente e liberação da vaga](flows.spec.cjs#L564) | 3.8s |
| 32 | [Rotas complementares — conteúdo legal, acesso inicial e verificação sem token](flows.spec.cjs#L582) | 26.9s |
| 33 | [Detalhes — edição no admin, integrações, registro de mensagem e formulário atribuído](flows.spec.cjs#L597) | 1.7m |
