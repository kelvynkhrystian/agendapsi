import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("Menu Admin exibe o perfil do profissional e cabeçalho identifica a seção", () => {
  const adminLayout = readFileSync(
    resolve(process.cwd(), "src/app/admin/layout.tsx"),
    "utf-8"
  );

  assert.equal((adminLayout.match(/<AdminProfileIdentity profile=\{adminMeta\.profile\}/g) || []).length, 1);
  assert.ok(adminLayout.includes("Seja bem-vindo(a)"));
  assert.ok(adminLayout.includes("<AdminSectionHeading section={headerSection}"));
  assert.ok(adminLayout.includes('aria-label="Voltar à seção anterior"'));
  assert.ok(adminLayout.includes("src={avatar.src}"), "Perfil deve exibir a mídia de Sobre Mim");
  const dashboardStats = readFileSync(resolve(process.cwd(), "src/app/api/admin/dashboard-stats/route.ts"), "utf-8");
  assert.match(dashboardStats, /avatarSources:[\s\S]*getAvatarSources\(siteMedia\.aboutMediaType, siteMedia\.aboutMediaUrl/);
  assert.ok(adminLayout.includes("<User aria-hidden"), "Perfil deve usar o ícone de usuário como alternativa");
  assert.ok(adminLayout.includes("5598991054292"), "Menu admin deve conter o número de WhatsApp 5598991054292");
  assert.ok(
    adminLayout.includes("Ol%C3%A1%2C%20vim%20do%20Chamada%20PSI%2C%20preciso%20de%20suporte"),
    "Menu admin deve conter o link com a mensagem exata codificada para o WhatsApp"
  );
});

test("Rebranding: Menu do Paciente exibe a mesma identidade Chamada PSI do Admin", () => {
  const pacienteLayout = readFileSync(
    resolve(process.cwd(), "src/app/paciente/layout.tsx"),
    "utf-8"
  );

  assert.ok(pacienteLayout.includes("Chamada PSI"), "Menu do paciente deve exibir 'Chamada PSI'");
  assert.ok(pacienteLayout.includes("Versão 1.0"), "Menu do paciente deve exibir 'Versão 1.0'");
  assert.ok(pacienteLayout.includes("KagendaLogo"), "Menu do paciente deve utilizar a logo oficial");
});

test("Configurações: Aba 'Info' adicionada com dados do app, desenvolvedor e suporte", () => {
  const settingsPage = readFileSync(
    resolve(process.cwd(), "src/app/admin/configuracoes/page.tsx"),
    "utf-8"
  );

  assert.ok(settingsPage.includes('"info"'), "Configurações deve incluir a aba 'info'");
  assert.ok(settingsPage.includes("Kelvyn Khrystian"), "Aba Info deve exibir 'Kelvyn Khrystian'");
  assert.ok(
    settingsPage.includes("Desenvolvedor FullStack"),
    "Aba Info deve exibir 'Desenvolvedor FullStack'"
  );
  assert.ok(settingsPage.includes("Chamada PSI"), "Aba Info deve exibir 'Chamada PSI'");
  assert.ok(settingsPage.includes("Versão 1.0"), "Aba Info deve exibir 'Versão 1.0'");
  assert.ok(settingsPage.includes("5598991054292"), "Aba Info deve conter o WhatsApp 5598991054292");
  assert.ok(
    settingsPage.includes("Ol%C3%A1%2C%20vim%20do%20Chamada%20PSI%2C%20preciso%20de%20suporte"),
    "Aba Info deve conter o link do botão de suporte com a mensagem correta"
  );
});
