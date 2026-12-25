import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Valida remoção da opção 'Serviço gratuito por padrão' e adição do toggle switch de 'Serviço ativo'", () => {
  const filePath = path.join(process.cwd(), "src", "app", "admin", "servicos", "page.tsx");
  const content = fs.readFileSync(filePath, "utf-8");

  // 1. Não deve mais existir a checkbox de 'Serviço gratuito por padrão'
  assert.equal(
    content.includes("Serviço gratuito por padrão"),
    false,
    "A opção de 'Serviço gratuito por padrão' deve ter sido removida do modal"
  );

  // 2. Deve conter o toggle switch acessível com role='switch' e id 'service-active-toggle'
  assert.equal(
    content.includes('role="switch"'),
    true,
    "Deve conter o switch com role='switch' para acessibilidade"
  );
  assert.equal(
    content.includes('id="service-active-toggle"'),
    true,
    "Deve conter o switch com id='service-active-toggle'"
  );
  assert.equal(
    content.includes("Serviço ativo"),
    true,
    "Deve exibir o rótulo 'Serviço ativo'"
  );

  // 3. O input de preço não deve mais estar condicionado a disabled={isFree}
  assert.equal(
    content.includes("disabled={isFree}"),
    false,
    "O input de preço não deve ficar desabilitado por isFree"
  );

  assert.match(
    content,
    /<DropdownItem[^\n]*destructive onClick=\{\(\) => void handleDeleteService\(service\)\}>\s*Apagar serviço\s*<\/DropdownItem>/,
    "O menu do card deve oferecer a ação destrutiva de apagar o serviço"
  );
});
