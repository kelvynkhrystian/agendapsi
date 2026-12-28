# PSI — Arquitetura de Banco de Dados e Modelagem Relacional (DATABASE.md)

Este documento especifica o modelo relacional de dados do **PSI — Sistema de Gestão de Consultórios**, seus relacionamentos, índices, regras de integridade e invariantes de domínio.

---

## 1. Princípios de Modelagem

1. **Separação de Ciclos de Vida:**
   - O status do agendamento (`AppointmentStatus`: `PENDING_CONFIRMATION`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, `LATE_CANCELLED`, `NO_SHOW`) **não** é sobrecarregado com status financeiro ou de teleconsulta.
   - A cobrança individual de valor positivo precisa estar aprovada para a consulta passar a `CONFIRMED`. A migração de conciliação registra os agendamentos legados corrigidos em `AuditLog` com a ação `APPOINTMENT_PAYMENT_STATUS_RECONCILED`.
   - `AppointmentHold` usa uma transação serializável para gravar a pré-reserva pública de 15 minutos. Novas tentativas com o mesmo token e intervalo recuperam o registro ativo com a expiração original.
   - O status do pagamento (`PaymentStatus`: `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`, `REFUNDED`) possui seu próprio ciclo de vida e histórico de tentativas (`PaymentAttempt`) e estornos (`Refund`).
   - A aceitação de pacotes (`PackageAcceptanceStatus`: `PROPOSED`, `ACCEPTED`, `REJECTED`, `EXPIRED`) e a presença do paciente são entidades distintas.

2. **Precisão Monetária e Temporal:**
   - Todos os valores financeiros são armazenados como **inteiros em centavos de Real (`Int` representando BRL cents)**. Ex: R$ 150,00 = `15000`.
   - Todas as datas e horas são armazenadas em UTC (`DateTime`). O fuso horário operacional do profissional é lido da configuração do sistema (`timezone`, ex: `America/Sao_Paulo`) para cálculo de regras de disponibilidade e exibição.

3. **Prevenção de Colisões e Concorrência:**
   - `AppointmentHold`: Tabela de pré-reservas atômicas com `expiresAt` e `holdToken` único para evitar colisões entre agendamentos online simultâneos e propostas de pacotes.
   - Verificação em nível de transação no banco de dados (`$transaction`) comparando intervalos abertos `(startAt < existingEndAt AND endAt > existingStartAt)`.

---

## 2. Entidades Principais e Relacionamentos

```mermaid
erDiagram
    AdminAccount ||--o{ Session : "possui"
    AdminAccount ||--o{ AuditLog : "registra"
    
    Patient ||--o{ Guardian : "possui (se menor)"
    Patient ||--o{ ConsentAcceptance : "aceita"
    Patient ||--o{ PatientProfileChangeRequest : "solicita"
    Patient ||--o{ Appointment : "agenda"
    Patient ||--o{ AppointmentPackage : "contrata"
    Patient ||--o{ AnamnesisSubmission : "preenche"
    Patient ||--o{ ClinicalRecord : "recebe histórico"
    Patient ||--o{ StoredFileShare : "acessa"
    
    Service ||--o{ Appointment : "define regras"
    Service ||--o{ AppointmentPackage : "integra"
    
    Appointment ||--o| VideoMeeting : "possui sala"
    Appointment ||--o| Payment : "vincula pagamento"
    Appointment ||--o| ClinicalRecord : "gera prontuario"
    
    AppointmentPackage ||--o{ Appointment : "composto por"
    AppointmentPackage ||--o| Payment : "vincula pagamento"
    
    Payment ||--o{ PaymentAttempt : "tentativas"
    Payment ||--o{ Refund : "estornos"
    
    AnamnesisTemplate ||--o{ AnamnesisSubmission : "baseia"
    StoredFile ||--o{ StoredFileShare : "concede acesso"
```

---

## 3. Descrição Detalhada dos Modelos

### 3.1 Autenticação e Administrador

O token e o cookie de acesso do profissional e do paciente têm validade de sete dias.
- `AdminAccount`: Dados do profissional titular (`id`, `name`, `email`, `passwordHash`, `phone`, `crpCrm`, `mustChangePassword`, `twoFactorEnabled`, `twoFactorSecret`, `twoFactorRecoveryCodes`, `twoFactorEnabledAt`, `failedLogins`, `lockedUntil`, `createdAt`, `updatedAt`).
- `Session`: Sessões ativas autenticadas (`id`, `token`, `userId`, `userRole`, `expiresAt`, `ipAddress`, `userAgent`).

### 3.2 Pacientes e Responsáveis
- `Patient`: Cadastro completo do paciente (`id`, `fullName`, `email`, `passwordHash`, `phone`, `cpf`, `birthDate`, `isMinor`, `gender`, `address`, `emergencyContact`, `smsOptIn`, `smsOptInAt`, `isActive`, `createdAt`, `updatedAt`).
- `Guardian`: Dados do responsável legal caso o paciente seja menor (`id`, `patientId`, `fullName`, `cpf`, `phone`, `email`, `relationship`).
- O cadastro administrativo, inclusive o iniciado na agenda, exige nome, CPF de 11 dígitos e telefone para criar o vínculo `Guardian` de pacientes menores.
- `PatientProfileChangeRequest`: Histórico de solicitações de alteração de dados sensíveis (`id`, `patientId`, `field`, `oldValue`, `newValue`, `status`, `reviewedAt`, `reviewedBy`).
- `PatientEmailChangeToken`: Tokens temporários e criptografados (SHA-256) para validação autônoma e segura de troca de e-mail (`id`, `patientId`, `oldEmail`, `newEmail`, `tokenHash`, `expiresAt`, `usedAt`, `ipAddress`, `createdAt`).
- `PatientRegistrationChallenge`: Desafio temporário do cadastro público por endereço normalizado, indexado pelo HMAC do e-mail. Armazena o HMAC do código, vencimento, limites e tentativas. O consumo e a criação do paciente são atômicos.
- `PatientRegistrationQuota`: Contadores temporários por IP e instalação para limitar o envio de códigos. As chaves usam HMAC. Desafios e quotas são excluídos da exportação, e a restauração invalida desafios pendentes no destino.
- `ConsentAcceptance`: Aceite formal de termos e políticas LGPD (`id`, `patientId`, `policyType`, `policyVersion`, `ipAddress`, `acceptedAt`).

### 3.3 Serviços e Disponibilidade
- `Service`: Catálogo de procedimentos (`id`, `name`, `description`, `priceCents`, `isFree`, `durationMinutes`, `bufferMinutes`, `modality` [PRESENTIAL/ONLINE/BOTH], `confirmationPolicy`, `cancellationNoticeDays`, `isActive`).
- `WeeklyAvailability`: Grade padrão de funcionamento (`id`, `dayOfWeek` [0-6], `startTime` [HH:mm], `endTime` [HH:mm], `isActive`).
- `AvailabilityException`: Bloqueios e aberturas de horário por data (`id`, `date`, `startTime`, `endTime`, `isBlocked`, `reason`). Aberturas exigem início e fim e respeitam bloqueios existentes.

### 3.4 Agendamentos e Reservas
- `Appointment`: Consultas registradas (`id`, `patientId`, `serviceId`, `packageId`, `startAt`, `endAt`, `modality`, `status`, `isAdminOverride`, `cancellationReason`, `cancelledAt`, `cancelledBy`, `isLateCancellation`, `noShowRecordedAt`, `meetingUrlSnapshot`, `createdAt`, `updatedAt`).
- `AppointmentHold`: Bloqueios temporários de horários durante processo de checkout ou proposta de pacote (`id`, `holdToken`, `startAt`, `endAt`, `serviceId`, `patientId`, `packageId`, `expiresAt`, `createdAt`).

### 3.5 Pacotes e Recorrências
- `AppointmentPackage`: Pacotes fechados de consultas (`id`, `patientId`, `title`, `description`, `totalPriceCents`, `status` [PROPOSED/ACCEPTED/REJECTED/EXPIRED], `expiresAt`, `acceptedAt`, `createdAt`).
- `FixedSchedule`: Horário semanal de um paciente em um serviço, com data inicial, horário local, fuso e frequência de pagamento. `groupId` reúne vários dias da mesma rotina semanal. O cursor `nextOn` indica a próxima ocorrência a processar. As sessões em `Appointment` podem referenciar a regra por `fixedScheduleId`.
  O cadastro semanal no painel revalida cada vaga da série inicial na mesma transação que grava as regras e suas primeiras sessões.

### 3.6 Financeiro e Pagamentos
- `Payment`: Registro da cobrança (`id`, `appointmentId`, `packageId`, `patientId`, `amountCents`, `status` [PENDING/APPROVED/REJECTED/CANCELLED/REFUNDED], `method` [ONLINE_SIMULATED/IN_PERSON/WHATSAPP_ARRANGED/MERCADO_PAGO/ASAAS/PAGBANK/INFINITEPAY/PIX_DIRECT], `isSimulated`, `keepsAppointmentReserved`, `externalReference`, `gatewayProvider`, `gatewayPaymentId`, `gatewayStatus`, `pixQrCode`, `pixQrCodeBase64`, `checkoutUrl`, `confirmedAt`, `confirmedBy`). `keepsAppointmentReserved` exclui a cobrança da rotina que libera reservas temporárias após 30 minutos. A migração marca cobranças de fixos já existentes e cria lançamentos pendentes para as sessões futuras elegíveis com cobrança por sessão.
- `PaymentAttempt`: Histórico de tentativas do gateway simulado ou real (`id`, `paymentId`, `amountCents`, `rawStatus`, `rawResponse`, `createdAt`).
- `Refund`: Registro de estornos totais ou parciais (`id`, `paymentId`, `amountCents`, `reason`, `refundedAt`, `refundedBy`).
- `GatewayConfiguration`: Configurações independentes de provedores de pagamento criptografadas em repouso (`MERCADO_PAGO`, `ASAAS`, `PAGBANK` / PagSeguro, `INFINITEPAY`, `PIX_DIRECT` Taxa 0% via BR Code EMVCo e `IN_PERSON`).
- `PaymentWebhookEvent`: Registro idempotente de eventos de webhooks recebidos dos gateways (`provider`, `eventId`, `eventType`, `paymentId`, `processedStatus`).

### 3.7 Módulo Clínico
- `AnamnesisTemplate`: Formulários de anamnese configuráveis (`id`, `title`, `description`, `version`, `fieldsJson`, `isActive`).
- `AnamnesisSubmission`: Respostas preenchidas pelo paciente (`id`, `templateId`, `patientId`, `answersJson`, `status` [PENDING_REVIEW/APPROVED/REVISION_REQUESTED], `reviewedAt`, `notes`).
- `ClinicalRecord`: Prontuário eletrônico da sessão. `archivedAt` retira a evolução da lista ativa de forma reversível. A nota, os anexos e as revisões continuam armazenados e entram no backup.
- `ClinicalRecordRevision`: Histórico de revisões e auditoria do prontuário (`id`, `recordId`, `contentSnapshot`, `revisedAt`, `revisedBy`).
- `StoredFile`: Arquivos privados armazenados em disco (`id`, `title`, `description`, `originalName`, `storedFileName`, `mimeType`, `sizeBytes`, `category`, `uploadedBy`, `createdAt`).
- `StoredFileShare`: Permissões de visualização/download pelo paciente com expiração e revogação (`id`, `fileId`, `patientId`, `canDownload`, `expiresAt`, `revokedAt`, `sharedAt`).

### 3.8 Comunicação, Configuração e Auditoria

As referências de mídia pública guardam o caminho da versão publicada. Salvar uma imagem nova troca a referência para o arquivo correspondente àquela posição.
- `VideoMeeting`: Dados da sala de vídeo (`id`, `appointmentId`, `provider`, `roomName`, `psiEntryToken`, `conferenceUrl`, `calendarEventId`, `createdAt`).
- `NotificationTemplate`: Modelos de mensagens legados (`id`, `type`, `channel` [EMAIL/WHATSAPP/SMS], `subject`, `bodyTemplate`).
- `NotificationDelivery`: Registro de disparos, tentativas e auditoria de entrega de mensagens externas via SMTP, SMS (TextBee) ou WhatsApp (Meta Cloud API / OpenWA) (`id`, `recipient`, `maskedRecipient`, `channel`, `templateType`, `messageType`, `subjectOrCategory`, `provider`, `providerMessageId`, `attemptCount`, `attemptedAt`, `acceptedAt`, `deliveredAt`, `failedAt`, `status`, `simulated`, `errorCode`, `sanitizedErrorMessage`, `relatedAppointmentId`, `metadataJson`, `createdAt`, `updatedAt`).
- `Notification`: Notificações internas persistentes no aplicativo para Admin e Paciente (`id`, `recipientId`, `recipientRole`, `eventType`, `title`, `message`, `targetUrl`, `isRead`, `readAt`, `relatedEntityType`, `relatedEntityId`, `createdAt`).
- `SharedNotificationTemplate`: Mensagens padrão unificadas por tipo de evento (`id`, `eventType`, `title`, `body`, `deliveryMode`, `updatedAt`).
- `SiteSettings`: Configurações visuais, textos e seções configuráveis do Site (`sectionsConfigJson`), logos (padrão e horizontal), favicon, tema global (`themeName`), paleta de cores customizável (primária, secundária, destaque, botões, fundo, texto), 3 áreas de mídia com reconhecimento automático de formato (Hero Desktop em `storage/minisite/top/`, Hero Mobile em `storage/minisite/top-mobile/` com fallback para o Hero Desktop, e Sobre Mim único compartilhado em `storage/minisite/sobre/`), controle simplificado de velocidade (`0.5x`, `1x`, `2x` via `heroPlaybackSpeed`, `heroMobilePlaybackSpeed`, `aboutPlaybackSpeed`), uma cor de fundo para a capa e os fluxos públicos, com detecção automática e fallback para a cor detectada na mídia móvel (`heroBgMode`, `heroBgDetectedColor`, `heroBgCustomColor`, `heroBgStatus`, `heroBgMediaRef`, `heroMobileBgDetectedColor`, `heroMobileBgStatus`, `heroMobileBgMediaRef`), benefícios e ícones do Hero, dados de localização física com Google Maps (com opção de desativação para profissionais 100% online), integração com WhatsApp e configurações de rodapé.
  - O array `sectionsConfigJson.diferenciais.items` guarda a ordem e a configuração de cada card. `sectionsConfigJson.atendimentos.cardMedia` guarda a mídia por ID de serviço e pode ser alterado no editor do site ou no catálogo de Serviços. Em ambos, `mediaMode` escolhe foto ou ícone. Fotos enviadas ficam em `storage/minisite/diferenciais/` e são referenciadas por `portraitUrl`, incluído na coleta de mídias para backup e limpeza.
  - O array `sectionsConfigJson.siteServiceOrder` guarda a ordem dos IDs de `Service` para a seção de Atendimentos do site. Os serviços ativos sem posição salva são exibidos depois dos serviços ordenados, do menor para o maior preço.
  - `sectionsConfigJson.atendimentos.ctaLabel` define o texto do botão inferior. A leitura converte os rótulos anteriores “Agendar” e “Ver todas as demandas & agendar” para “Agende aqui!”.
  - `sectionsConfigJson.loadingLogoUrl` aponta para a imagem enviada em Site → Carregamento. O backup usa a mesma coleta de referências de mídia do site. Registros sem a referência usam a logo provisória incluída no app.
- `ProfessionalProfile`: Dados do profissional (nome, biografia, foto, CRP/CRM).
- `LegalPage`: Conteúdo dos termos legais (Privacidade, Termos, Cookies, LGPD).
- `SystemSettings`: Preferências globais (fuso horário, prazos, provedor de vídeo ativo [Jitsi/PeerJS/Meet], sinalização PeerJS WebRTC com suporte STUN/TURN, integração Google Meet OAuth com Google Calendar API, monitor automático de disponibilidade a cada 12h com failover em cascata de vídeo `GOOGLE_MEET -> JITSI -> PEERJS` e desativação automática de gateways de pagamento offline, agendamento automático de backups [`autoBackupEnabled`, `autoBackupFrequency` (`DAILY`/`WEEKLY`/`MONTHLY`), `maxBackupsRetained`, `autoBackupLastRunAt`], canais independentes de E-mail [Padrão `.env` ou SMTP Personalizado com health status real e estratégia de fallback], SMS via TextBee [Cloud/Self-Hosted, dispositivo Android, API Key criptografada AES-256-GCM], WhatsApp exclusivo [Meta Official Cloud API ou OpenWA com saúde real], flags de pagamento).
- O monitor de disponibilidade fica ativo mesmo com `SystemSettings.autoHealthMonitorEnabled = false` em registros antigos. A API conserva `autoHealthCheckIntervalHours` e grava o indicador como ativo ao atualizar o intervalo.
- `EmailProviderConfig`: Configuração individual de múltiplos provedores de e-mail para roteamento gratuito (`GMAIL`, `BREVO`, `MAILJET`, `RESEND`, `MAILGUN`, `CUSTOM_SMTP`) com toggle de ativação, toggle de limite diário (`enforceDailyLimit`), cota configurável (`dailyLimit`), contador diário com reset automático em `America/Sao_Paulo` (`sentTodayCount`, `sentTodayDate`), credenciais SMTP criptografadas em repouso (`smtpPassEncrypted`) e failover automático entre provedores ativos.
- `SupportMonitoringConfig`: Tabela dedicada de suporte técnico (`id`, `contactName`, `contactPhone`, `contactEmail` em texto puro e `apiPasswordHash` criptografado/hasheado via `bcrypt` como único campo protegido) utilizada para autenticar e alimentar o contato de suporte no endpoint `GET /api/technical/status`.
- `AuditLog`: Log de segurança de operações sensíveis (`id`, `userId`, `userRole`, `action`, `resource`, `resourceId`, `details`, `ipAddress`, `createdAt`).
- `TechnicalAccessLog`: Log de acessos ao endpoint `/api/technical/status`.
- `NotificationDelivery.historyHiddenAt`: Indica que o registro de e-mail saiu do histórico administrativo. As agregações técnicas incluem esse registro. O backup preserva o campo ao restaurar os dados.
- Os comunicados de **Envios em massa** usam `NotificationDelivery.templateType = BULK_EMAIL` e `idempotencyKey` única por profissional, lote e paciente.
- As preferências e os registros legados de mensageria permanecem no banco. O fluxo atual de lembretes usa aplicativo e e-mail, e a recuperação de senha usa e-mail ou atendimento assistido.
- Logos, favicons e ícones enviados usam `PUBLIC_UPLOADS_DIR` quando configurado. O mesmo diretório participa do backup e da restauração.
- `BackupJob`: Registro de backups gerados e integridade (`id`, `filename`, `sizeBytes`, `checksumSha256`, `status`, `details`, `createdAt`).

---

## 4. Criptografia Transparente em Repouso (`AES-256-GCM`)
- Todos os campos de dados textuais e JSON de todas as tabelas (exceto os 3 campos de contato de `SupportMonitoringConfig`) são criptografados automaticamente em repouso pela extensão Prisma em `src/lib/db-encryption.ts` (`enc:v1:...` aleatório, `enc:d1:...` determinístico para chaves únicas/índices e wrapper `{"__psi_enc__":"enc:v1:..."}` para colunas `Json`).

A criação de agendamentos e serviços e as alterações de modelos de formulário inserem eventos em `AuditLog` na mesma transação da operação. O Painel Geral e o histórico administrativo usam uma projeção dos campos permitidos. Nomes atuais podem completar registros antigos quando o vínculo ainda existe. Senhas, IP, motivos livres e conteúdo clínico não são enviados nessa projeção.

### Modo interno e formulários por link

`SystemSettings.patientPortalEnabled` tem padrão `true` para manter as instalações existentes. Pacientes sem e-mail de contato no modo interno usam um identificador reservado em `Patient.email` com domínio `paciente.invalid`, sem senha e sem envio a esse domínio.

`PatientFormAssignment.publicTokenHash` é opcional e único. O registro reaproveita o snapshot, a data de expiração e o status. A resposta é gravada junto com a conclusão e a auditoria em uma transação. As respostas continuam na coluna JSON protegida pela camada de dados.

### Solicitações pelo WhatsApp

`BookingRequest` é criada pela migração `20261226120000_booking_requests`. A migração `20261226200000_booking_request_contact_email` acrescenta o e-mail opcional. Nome, telefone e e-mail ficam protegidos pela camada de dados. A confirmação revalida o horário em uma transação serializável, grava a consulta e fecha o pedido. Quando há cadastro novo, a transação grava o paciente com os dados revisados pelo profissional e o lembrete administrativo. O backup completo inclui `bookingRequests` e preserva pedidos sem e-mail.

A migração `20261226210000_booking_request_summary` acrescenta a duração em minutos e o valor em centavos do pedido. Ambos são carregados a partir do serviço na gravação do pedido e ficam nulos em registros anteriores. O backup completo inclui os campos quando preenchidos.

Os eventos `BOOKING_REQUEST_RECEIVED`, `BOOKING_REQUEST_ACCEPTED`, `BOOKING_REQUEST_DECLINED` e `BOOKING_REQUEST_RESCHEDULED` mantêm a referência ao pedido em `AuditLog`. O histórico consulta o pedido para compor o resumo. Os textos e canais dos avisos ao profissional usam `SharedNotificationTemplate`. A notificação interna inclui modalidade, duração, valor e código quando disponíveis.

### Inicialização dos meios de pagamento

O monitor e o checkout podem solicitar a criação dos mesmos registros de `GatewayConfiguration`. Em caso de chave duplicada, a aplicação relê o provedor e verifica a posição antes de continuar. Um conflito com outro provedor continua sendo erro.

### Inicialização dos provedores de e-mail

Ao criar os padrões de `EmailProviderConfig`, acessos concorrentes podem encontrar um registro já criado. O sistema mantém as configurações existentes e confere a chave do provedor e a posição quando a inserção é ignorada. Outras falhas são propagadas.


### Fundo das páginas públicas

SiteSettings.sectionsConfigJson aceita pageBackground com mode (pattern, color, image), color (#RRGGBB) e image (URL local ou null), além do booleano customHero. Sem migração de tabela. A referência da imagem participa da coleta de mídias em uso.
