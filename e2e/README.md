# Testes do PSI

## Executar na raiz do projeto

Use Node 22 atualizado, Chrome e MySQL ou MariaDB local. Configure DATABASE_URL em .env com localhost ou 127.0.0.1 e permissão de criar e remover bancos temporários. Prepare com `npm ci` e `npx prisma generate`.

| Comando | O que verifica |
| --- | --- |
| `npm test` | Runner nativo do Node. Regras, regressões, contratos de código e integrações locais. Inclui verificações estruturais que não abrem telas. |
| `npm run test:e2e` | Playwright com Chrome, APIs HTTP, Prisma e servidor SMTP de teste. Um trabalhador por execução. |
| `npm run test:e2e -- --grep "Pagamento|Vídeo"` | Repete somente os cenários indicados em um ambiente novo. |
| `npx tsc --noEmit --incremental false` | Tipagem TypeScript. |
| `npm run docs:db:check` e `npm run theme:check` | Dicionário de dados e regras de tema. |

O runner E2E cria um banco psi_e2e_ aleatório, carrega dados fictícios, inicia Next.js em porta local livre e descarta o banco, os arquivos e o correio ao terminar. A cópia exclui uploads. Para reduzir o custo de compilação, usa Arial local e importa só os ícones utilizados, diretamente do pacote original. Rode uma suíte por vez. Falhas encerram o comando com código diferente de zero. Use o título do teste e a etapa da rota para reproduzir.

## Critérios por fluxo

| Área | Evidência esperada |
| --- | --- |
| Cadastro e acesso | Código recebido no SMTP, menor sem responsável recusado, sessão criada, botão e link de recuperação equivalentes, senha alterada e token usado rejeitado. |
| Painel ligado | Identificação oferece login e WhatsApp. Paciente responde formulário pela conta, salva rascunho e conclui. |
| Painel desligado | Site permite solicitar pelo WhatsApp. Cadastro, sessão de paciente e checkout ficam bloqueados. Formulário público pode ser respondido por link. |
| Ambos os modos | Solicitação sem duplicação, contador, troca de horário, criação de paciente, aceite e recusa com registros de auditoria, notificações e e-mail local. Campo obrigatório e envio único de formulário, PDF disponível. |
| Agenda | Bloquear e liberar data, criar e encerrar horário fixo, vincular paciente, remarcar e cancelar. Duas tentativas simultâneas devem gerar só uma reserva. |
| Financeiro | Valor em centavos, confirmação manual exclusiva do admin, aprovação online simulada, reserva sem reuso e pacote de duas sessões. |
| Vídeo | Sala de espera, entrada autorizada, imagem e áudio remotos em dois contextos do Chrome, botões de câmera e microfone. PeerJS local e dispositivos simulados. |
| Consultório | Prontuário restrito, download e revogação de documento, anamnese, perfil, avisos, serviço e backup ZIP com manifesto. |
| Navegação | Conteúdo e largura em 1440 e 392 px, erros de página e respostas 5xx. Leitura de 24 APIs administrativas e bloqueio para paciente. |

## O que ainda exige homologação

A varredura de páginas não clica em cada controle nem compara imagens. Confira em aparelhos reais e Safari, com a tipografia da publicação. Para testar provedores, use contas de homologação e destinatários autorizados. Verifique aprovação, recusa, estorno e retorno de eventos do gateway, entrega externa de e-mail, envio do WhatsApp e chamadas entre redes diferentes com câmera e microfone físicos. O teste de vídeo local não valida Meet, Jitsi ou conectividade externa. O teste do ZIP não restaura um servidor de produção.
