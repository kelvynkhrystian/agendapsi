import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("Rebranding: Menu Admin possui Kagenda, Versão PSI 1.0, logo K e botão de suporte", () => {
  const adminLayout = readFileSync(
    resolve(process.cwd(), "src/app/admin/layout.tsx"),
    "utf-8"
  );

  assert.ok(adminLayout.includes("Kagenda"), "Menu admin deve exibir 'Kagenda'");
  assert.ok(adminLayout.includes("Versão PSI 1.0"), "Menu admin deve exibir 'Versão PSI 1.0'");
  assert.ok(adminLayout.includes("KagendaLogo"), "Menu admin deve utilizar o componente KagendaLogo (logo K)");
  assert.ok(adminLayout.includes("5598991054292"), "Menu admin deve conter o número de WhatsApp 5598991054292");
  assert.ok(
    adminLayout.includes("Ol%C3%A1%2C%20vim%20do%20Kagenda%2C%20vers%C3%A3o%20PSI%2C%20preciso%20de%20suporte"),
    "Menu admin deve conter o link com a mensagem exata codificada para o WhatsApp"
  );
});

test("Rebranding: Menu do Paciente exibe a mesma identidade Kagenda do Admin", () => {
  const pacienteLayout = readFileSync(
    resolve(process.cwd(), "src/app/paciente/layout.tsx"),
    "utf-8"
  );

  assert.ok(pacienteLayout.includes("Kagenda"), "Menu do paciente deve exibir 'Kagenda'");
  assert.ok(pacienteLayout.includes("Versão PSI 1.0"), "Menu do paciente deve exibir 'Versão PSI 1.0'");
  assert.ok(pacienteLayout.includes("KagendaLogo"), "Menu do paciente deve utilizar a logo K");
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
  assert.ok(settingsPage.includes("Versão PSI 1.0"), "Aba Info deve exibir 'Versão PSI 1.0'");
  assert.ok(settingsPage.includes("5598991054292"), "Aba Info deve conter o WhatsApp 5598991054292");
  assert.ok(
    settingsPage.includes("Ol%C3%A1%2C%20vim%20do%20Kagenda%2C%20vers%C3%A3o%20PSI%2C%20preciso%20de%20suporte"),
    "Aba Info deve conter o link do botão de suporte com a mensagem correta"
  );
});
