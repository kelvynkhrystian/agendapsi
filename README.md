# Chamada PSI — Sistema de Gestão de Consultórios (v1.0)

> **Chamada PSI** é uma aplicação web completa, segura e dedicada (*single-tenant*) desenvolvida sob medida para a rotina clínica de **psicólogos e psiquiatras**. Cada profissional possui sua própria instalação isolada, banco de dados criptografado em repouso e área privada de arquivos — reunindo **Site Público personalizável**, **Agendamento Online Inteligente**, **Prontuário Eletrônico Sigiloso**, **Teleconsulta**, **Formulários Clínicos**, **Financeiro com Pacotes** e **Backup & Monitoramento**.

---

## 🧭 Índice Rápido da Documentação

Escolha o guia certo para o que você precisa fazer agora:

| Guia | Para quem é | Conteúdo |
|---|---|---|
| **[Manual do Administrador (`docs/MANUAL_DO_ADMINISTRADOR.md`)](docs/MANUAL_DO_ADMINISTRADOR.md)** | **Psicólogo / Psiquiatra (não-programador)** | Passo a passo em linguagem simples de como usar cada tela do sistema no dia a dia |
| **[Guia Completo para Devs e IAs (`docs/GUIA_COMPLETO_DEV_E_IA.md`)](docs/GUIA_COMPLETO_DEV_E_IA.md)** | **Desenvolvedores e Agentes de IA** | Mapa completo da arquitetura, pastas, criptografia, padrões, armadilhas e regras do código |
| **[Catálogo Completo de Rotas e APIs (`docs/ROUTES.md`)](docs/ROUTES.md)** | **Devs, Integrações e QA** | Todas as **52 páginas** e **142 endpoints `/api/*`** com métodos HTTP, permissões e finalidades |
| **[Arquitetura do Sistema (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)** | **Engenharia** | Diagramas de camadas, fluxo de agendamento atômico e modelo de segurança |
| **[Dicionário de Dados (`docs/DICIONARIO_DADOS.md`)](docs/DICIONARIO_DADOS.md)** | **Engenharia e DBA** | Todos os **42 modelos** e **13 enums** do Prisma detalhados campo a campo |
| **[Guia do Banco (`docs/GUIA_BANCO.md`)](docs/GUIA_BANCO.md)** e **[Database (`docs/DATABASE.md`)](docs/DATABASE.md)** | **Engenharia e DBA** | Migrações, relacionamentos, criptografia e consultas |
| **[Regras de Negócio (`docs/BUSINESS_RULES.md`)](docs/BUSINESS_RULES.md)** | **Produto e Engenharia** | Regras clínicas, financeiras, concorrência e ética CFP/LGPD |
| **[Segurança e LGPD (`docs/SECURITY.md`)](docs/SECURITY.md)** e **[Backup (`docs/BACKUP_SEGURANCA.md`)](docs/BACKUP_SEGURANCA.md)** | **Segurança e Operações** | Sigilo, AES-256-GCM, 2FA, auditoria e restauração segura |
| **[Deploy e Operações (`docs/DEPLOYMENT.md`)](docs/DEPLOYMENT.md)** | **Infraestrutura / Hostinger** | Variáveis de ambiente, build, cron jobs e hospedagem |
| **[Instruções Contínuas (`AGENTS.md`)](AGENTS.md)** | **Agentes de Engenharia** | Regras permanentes e *Definition of Done* do repositório |

---

## ✨ Principais Recursos

### 🌐 Site Público & Presença Digital
- **Landing Page completa (`/` e `/site`)** organizada em 9 seções configuráveis em **Admin → Site** (Início/Hero, Atendimentos, Sobre Mim, Diferenciais, Como Funciona, Depoimentos com consentimento CFP, Localização & Contato, Chamada Final e Rodapé).
- **Mídias Dinâmicas & Detector Visual de Cor do Hero:** suporte a imagem (JPG/PNG/WebP), vídeo (MP4/WebM) com reprodução única e animação ZIP, além de painel visual para detectar e ajustar a cor de fundo do Hero (Desktop e Mobile independentes ou cor manual fixa).
- **Agendamento Guiado em 3 Etapas (`/agendar`):** seleção de serviço → data/horário livre com reserva temporária (*Draft Hold* de 15 min) → identificação e confirmação.
- **Identidade Visual & Acessibilidade WCAG 2.1 AA:** presets de temas, cores com cálculo automático de contraste acessível e uploads de **Logo**, **Logo Horizontal** e **Favicon** salvos com nomes fixos (`logo.<ext>`, `logoHorizontal.<ext>`, `favicon.<ext>`).

### 🩺 Prática Clínica, Prontuário e Formulários
- **Prontuário Eletrônico Exclusivo do Admin (`ClinicalRecord`):** inacessível por qualquer rota de paciente, com escala visual de humor e histórico versionado de revisões (`ClinicalRecordRevision`).
- **Construtor de Formulários Clínicos & Anamnese:** criação de questionários customizados, importação inteligente a partir de PDF, envio ao paciente, acompanhamento de respostas e exportação em PDF.
- **Documentos Privados:** arquivos salvos fora da pasta pública (`storage/uploads/`) e servidos somente via `/api/files/[id]/download` com controle de titularidade, revogação e prazo de validade.

### 📅 Agenda, Serviços e Pacotes
- **Prevenção Matemática de Colisões:** verifica intervalos `[startAt, endAt)`, buffers de atendimento, grade semanal, exceções/férias e reservas temporárias.
- **Gestão Completa de Serviços:** criação, edição, ativação/desativação rápida e exclusão permanente segura (impede exclusão física se houver consultas no histórico, oferecendo desativação).
- **Pacotes de Sessões Atômicos ("Tudo ou Nada"):** todos os horários são confirmados em conjunto no aceite ou liberados imediatamente na recusa/expiração.

### 💰 Financeiro, Teleconsulta e Comunicações
- **Financeiro em Centavos (`Int`):** integração multi-gateway (**Mercado Pago**, **PagBank**, **InfinitePay**, **PIX Direto** e **Presencial**), confirmação manual, estorno e webhooks idempotentes.
- **Teleconsulta Integrada (`/consulta-virtual/[token]`):** suporte a **PeerJS** (sala própria), **Google Meet** (via OAuth) e **Jitsi Meet**, com sala de espera e liberação automática 15 minutos antes da consulta para o paciente.
- **Lembretes e Notificações:** templates editáveis para E-mail (SMTP / provedores), WhatsApp e SMS, com log detalhado de envios e reenvio manual.

### 🛡️ Segurança, 2FA, Backup e Experiência UI
- **Criptografia em Repouso Transparente (AES-256-GCM):** todas as tabelas sensíveis criptografadas via extensão Prisma (`src/lib/db-encryption.ts`), com fallback seguro no login para contas legadas e transição de chaves (`src/lib/auth-lookup.ts`).
- **Autenticação Segura:** JWT `HS256` em cookie `HttpOnly` (`psi_auth_token`), proteção contra força bruta, **2FA (TOTP)** para o administrador e **redefinição emergencial do titular via `ADMIN_SETUP_CODE`** em `/recuperar-senha`.
- **Backup & Monitoramento:** backups manuais e automáticos com retenção, checksum SHA-256, restauração segura com lock de manutenção, monitor de saúde a cada 12h e endpoint técnico `/api/technical/status` (*pull-only* via Bearer Token).
- **Feedback Moderno Global:** sistema unificado de **Toasts** flutuantes (~3,5s) e **Modais de Confirmação** (`src/components/ui/feedback-provider.tsx`) substituindo 100% dos `alert()` e `confirm()` nativos do navegador.

---

## 🛠️ Stack Tecnológica

| Camada | Tecnologia |
|---|---|
| **Framework Fullstack** | Next.js `16.4.6` (App Router & Route Handlers, build `--webpack`) |
| **Biblioteca de UI** | React `19.3.0` + TypeScript `5.7` (Strict Mode) |
| **Estilização e Ícones** | Tailwind CSS `v4` + Pulso Icons (`pulsoicon-react`) + GSAP |
| **Banco de Dados & ORM** | MySQL / MariaDB via Prisma ORM `6.19.3` (42 modelos, 13 enums) |
| **Autenticação & Segurança** | `jose` (JWT HS256), `bcryptjs`, AES-256-GCM nativo (`node:crypto`), TOTP 2FA |
| **Validação** | Zod `3.24.2` |
| **PDF e Arquivos** | `pdfkit`, `pdf-parse`, `adm-zip`, `qrcode` |
| **Comunicação & Vídeo** | `nodemailer`, `peerjs` / `peer`, Google Calendar/Meet OAuth, Jitsi |

---

## 🚀 Instalação e Execução Local

### Pré-requisitos
- **Node.js** v20+ ou v22+
- **MySQL** ou **MariaDB** rodando localmente (ex.: XAMPP na porta `3306` ou Docker)

### Passo a passo

1. **Clone e instale as dependências:**
   ```bash
   git clone <URL_DO_REPOSITORIO>
   cd agendapsi
   npm install
   ```

2. **Configure o arquivo `.env`:**
   ```bash
   cp .env.example .env
   ```
   Ajuste `DATABASE_URL` e defina chaves fixas para `JWT_SECRET`, `PSI_ENCRYPTION_KEY` e `ADMIN_SETUP_CODE`.
   > ⚠️ **Importante em produção:** nunca altere `PSI_ENCRYPTION_KEY` ou `JWT_SECRET` após criar dados no banco, pois elas protegem a criptografia em repouso.

3. **Aplique as migrações do banco:**
   ```bash
   npx prisma migrate deploy
   ```
   *(Em desenvolvimento ao alterar o schema, use `npx prisma migrate dev`.)*

4. **Provisionamento inicial:**
   - **Produção / Instalação limpa:** acesse `http://localhost:3000/setup` e informe o `ADMIN_SETUP_CODE` da `.env` para criar sua conta administrativa real.
   - **Desenvolvimento local com dados de exemplo:**
     ```bash
     npm run prisma:seed
     ```
     *(Cria conta de teste `adminpsi@localhost.test` / senha `adminpsi` apenas se o banco ainda não possuir administrador.)*

5. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```
   Acesse `http://localhost:3000`.

---

## ⚙️ Scripts Disponíveis (`package.json`)

| Comando | Descrição |
|---|---|
| `npm run dev` | Inicia o servidor Next.js em modo desenvolvimento |
| `npm run build` | Executa `prisma generate && prisma migrate deploy && next build --webpack` |
| `npm start` | Inicia o servidor de produção compilado |
| `npm test` | Executa toda a suíte de testes automatizados (`node --test tests/**/*.test.js`, 96 arquivos) |
| `npm run prisma:migrate` | Cria e aplica nova migração em desenvolvimento |
| `npm run prisma:seed` | Popula dados iniciais de desenvolvimento (idempotente) |
| `npm run db:encrypt` | Criptografa registros legados em texto puro no MySQL (idempotente) |
| `npm run docs:db:check` | Valida se todos os modelos/campos do `schema.prisma` estão documentados no Dicionário de Dados |
| `npm run theme:check` | Valida tokens e integridade do sistema de temas |
| `npm run peer:server` | Inicia servidor local de sinalização PeerJS para teleconsultas |
