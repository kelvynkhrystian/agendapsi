const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID, randomBytes } = require("node:crypto");
const { prisma: db } = require("../src/lib/prisma.ts");
const adminCredentials = { email: "adminpsi@localhost.test", password: "adminpsi" };
const patientCredentials = { email: "paciente.teste@localhost.test", password: "paciente123" };

function inbox() {
  const dir = process.env.PSI_E2E_MAIL;
  return fs.readdirSync(dir).map(file => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")));
}

async function api(client, method, endpoint, data, expected = [200, 201]) {
  const response = await client.fetch("/api/" + endpoint, { method, data, timeout: 90000, maxRedirects: 0 });
  const body = await response.json().catch(() => ({}));
  expect(expected, method + " " + endpoint + " " + (body.error || "")).toContain(response.status());
  return body;
}

async function login(client, credentials) {
  await api(client, "POST", "auth/login", credentials);
}

async function portal(admin, enabled) {
  const result = await api(admin, "PUT", "admin/patient-portal", { enabled });
  expect(result.enabled).toBe(enabled);
}

test.afterAll(async () => db.$disconnect());

test("E-mail | inicialização simultânea preserva os seis provedores", async ({ request }) => {
  await login(request, adminCredentials);
  await Promise.all(Array.from({ length: 5 }, () => api(request, "GET", "admin/integrations/email/providers")));
  const providers = await db.emailProviderConfig.findMany();
  expect(providers.map(row => row.providerKey).sort()).toEqual(["BREVO", "CUSTOM_SMTP", "GMAIL", "MAILGUN", "MAILJET", "RESEND"]);
  expect(new Set(providers.map(row => row.slotNumber)).size).toBe(6);
});

test("Pagamento | inicialização simultânea sem duplicar provedores", async ({ request }) => {
  const results = await Promise.all(Array.from({ length: 5 }, () => api(request, "GET", "payments/options")));
  for (const result of results) {
    expect(result.success).toBe(true);
    expect(result.paymentUnavailable).toBe(false);
  }
  const gateways = await db.gatewayConfiguration.findMany({ orderBy: { slotNumber: "asc" } });
  expect(gateways.map(gateway => gateway.providerKey)).toEqual(["MERCADO_PAGO", "PAGBANK", "INFINITEPAY", "IN_PERSON"]);
});

test("Cadastro por código SMTP, sessão do paciente e recuperação de senha", async ({ request }) => {
  const email = "cadastro@example.test";
  const { challengeId } = await api(request, "POST", "auth/register-patient/code", { email });
  const message = inbox().find(item => item.to.includes(email));
  expect(message?.text).toMatch(/\b\d{6}\b/);
  const code = message.text.match(/\b\d{6}\b/)[0];
  const data = { email, challengeId, code, fullName: "Teste Cadastro", phone: "11990000001", password: "Teste1234!", acceptTerms: true };
  await api(request, "POST", "auth/register-patient", { ...data, isMinor: true }, [400]);
  const account = await api(request, "POST", "auth/register-patient", data, [201]);
  expect(account.user.role).toBe("PATIENT");
  await api(request, "GET", "patient/profile");
  await api(request, "POST", "auth/logout");
  await api(request, "POST", "auth/recover-password", { email });
  const reset = inbox().find(item => item.to.includes(email) && item.html && item.html.includes("Redefinir senha"));
  expect(reset?.html).toContain("Se o botão");
  const links = [...reset.html.matchAll(/href="([^"]+)"/g)].map(match => match[1].replaceAll("&amp;", "&"));
  expect(links).toEqual([links[0], links[0]]);
  expect(reset.text.replaceAll("\r", "")).toContain("\n\n" + links[0] + "\n\n");
  const link = new URL(links[0]);
  expect(link.origin).toBe(process.env.APP_URL);
  const change = { email, token: link.searchParams.get("token"), newPassword: "NovaSenha123!" };
  await api(request, "POST", "auth/reset-password", change);
  await api(request, "POST", "auth/reset-password", change, [400, 410]);
  await login(request, { email, password: change.newPassword });
});

test("Admin acessa o painel e paciente acessa apenas a própria área", async ({ page, request }) => {
  await login(page.request, adminCredentials);
  await page.goto("/admin");
  await expect(page.getByText("Painel Geral", { exact: true }).first()).toBeVisible();
  await login(request, patientCredentials);
  await api(request, "GET", "patient/profile");
  await api(request, "GET", "clinical-records", undefined, [401, 403]);
  await api(request, "GET", "admin/dashboard-stats", undefined, [401, 403]);
});

async function schedule(client, offset, free = false) {
  const services = await api(client, "GET", "services?public=true");
  const service = services.find(item => item.modality === "ONLINE" && item.isFree === free);
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + 3);
  while (day.getUTCDay() !== 1) day.setUTCDate(day.getUTCDate() + 1);
  day.setUTCDate(day.getUTCDate() + offset);
  const date = day.toISOString().slice(0, 10);
  const slots = await api(client, "GET", "availability/slots?date=" + date + "&serviceId=" + service.id);
  const available = slots.filter(item => item.available);
  expect(available.length).toBeGreaterThan(1);
  return { service, date, available };
}

for (const enabled of [true, false]) {
  const mode = enabled ? "ativado" : "desativado";
  test("Portal " + mode + " | solicitação, contador, horário alternativo, aceite e recusa", async ({ page, request }) => {
    const admin = page.request;
    await login(admin, adminCredentials);
    await portal(admin, enabled);
    try {
      const { service, date, available } = await schedule(request, enabled ? 0 : 1);
      const payload = {
        id: randomUUID(), fullName: "Teste Solicitação " + mode, phone: "11991001002",
        date, startAt: available[0].startAt, serviceId: service.id, modality: "ONLINE",
      };
      const count = async () => (await api(admin, "GET", "admin/booking-requests/count")).count;
      const before = await count();
      const { whatsappUrl } = await api(request, "POST", "public/booking-requests", payload, [201]);
      const link = new URL(whatsappUrl);
      expect(link.hostname).toBe("wa.me");
      expect(link.searchParams.get("text")).toContain(service.name);
      await api(request, "POST", "public/booking-requests", payload, [200]);
      expect(await count()).toBe(before + 1);
      await page.goto("/admin/solicitacoes");
      await expect(page.getByText(payload.fullName, { exact: true })).toBeVisible();
      const endpoint = "admin/booking-requests/" + payload.id;
      const startAt = available[1].startAt;
      await api(admin, "PATCH", endpoint, { action: "reschedule", startAt });
      const contact = { fullName: payload.fullName, phone: payload.phone };
      const accepted = await api(admin, "PATCH", endpoint, { action: "confirm", startAt, createPatient: true, newPatient: contact });
      expect(accepted.status).toBe("CONFIRMED");
      const appointment = await db.appointment.findUniqueOrThrow({ where: { id: accepted.appointmentId } });
      expect(appointment.startAt.toISOString()).toBe(startAt);
      expect(await db.patient.findUniqueOrThrow({ where: { id: appointment.patientId } })).toMatchObject({ ...contact, phone: "55" + contact.phone });
      await api(admin, "PATCH", endpoint, { action: "decline" }, [409]);
      const second = { ...payload, id: randomUUID(), startAt: available.at(-1).startAt };
      await api(request, "POST", "public/booking-requests", second, [201]);
      const declined = await api(admin, "PATCH", "admin/booking-requests/" + second.id, { action: "decline" });
      expect(declined.status).toBe("DECLINED");
      expect(await count()).toBe(before);
      for (const [id, action] of [[payload.id, "RECEIVED"], [payload.id, "RESCHEDULED"], [payload.id, "ACCEPTED"], [second.id, "DECLINED"]]) {
        const event = "BOOKING_REQUEST_" + action;
        expect(await db.auditLog.count({ where: { resourceId: id, action: event } }), event).toBe(1);
        expect(await db.notification.count({ where: { relatedEntityId: id, eventType: "ADMIN_" + event } }), event).toBe(1);
      }
      expect(inbox().some(item => item.to.includes(adminCredentials.email) && item.text.includes(payload.fullName))).toBe(true);
    } finally {
      await portal(admin, true);
    }
  });

  test("Portal " + mode + " | publicar formulário, exigir resposta e impedir reenvio", async ({ page, request }) => {
    await login(request, adminCredentials);
    await login(page.request, patientCredentials);
    const { user } = await api(page.request, "GET", "auth/me");
    await portal(request, enabled);
    try {
      const { form } = await api(request, "POST", "admin/forms", {
        title: "Triagem " + mode, status: "PUBLISHED",
        questions: [{ type: "SHORT_TEXT", label: "Qual seu objetivo?", isRequired: true }],
      });
      const assignment = await api(request, "POST", "patients/" + user.id + "/forms", {
        templateId: form.id, shareByLink: !enabled,
      });
      if (enabled) {
        const endpoint = "patient/forms/" + assignment.assignmentId;
        await api(page.request, "PUT", endpoint, { answers: {} }, [400]);
        const answers = { [form.questions[0].id]: "Exemplo de resposta" };
        await api(page.request, "PUT", endpoint, { answers, isDraft: true });
        await api(page.request, "PUT", endpoint, { answers });
        await api(page.request, "PUT", endpoint, { answers }, [400, 409]);
      } else {
        await page.context().clearCookies();
        const endpoint = "public/patient-forms/" + assignment.token;
        await api(page.request, "POST", endpoint, { answers: {} }, [400]);
        await page.goto(assignment.publicLink);
        await page.getByRole("textbox").fill("Exemplo de resposta");
        await page.getByRole("button", { name: "Enviar respostas" }).click();
        await expect(page.getByText("Respostas enviadas.")).toBeVisible();
        await api(page.request, "POST", endpoint, { answers: {} }, [409]);
      }
      const result = await db.patientFormAssignment.findUniqueOrThrow({ where: { id: assignment.assignmentId } });
      expect(result.status).toBe("COMPLETED");
      const pdf = await request.get("/api/admin/forms/assignments/" + assignment.assignmentId + "/pdf");
      expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
    } finally {
      await portal(request, true);
    }
  });
}

test("Portal desativado bloqueia cadastro, login, sessão anterior e checkout", async ({ page, request }) => {
  await login(request, adminCredentials);
  await login(page.request, patientCredentials);
  await portal(request, false);
  try {
    await api(page.request, "GET", "patient/profile", undefined, [401, 403]);
    await api(page.request, "POST", "auth/login", patientCredentials, [401, 403]);
    await api(page.request, "POST", "auth/register-patient/code", { email: "novo@example.test" }, [403]);
    await api(page.request, "POST", "auth/register-patient", {}, [403]);
    await api(page.request, "POST", "booking/confirm", {}, [403]);
    await page.goto("/paciente");
    await expect(page).not.toHaveURL(/\/paciente$/);
  } finally {
    await portal(request, true);
  }
});

async function reserve(client, offset, free = false) {
  const { service, available } = await schedule(client, offset, free);
  const { startAt, endAt } = available[0];
  const holdToken = randomBytes(24).toString("hex");
  const slot = { serviceId: service.id, startAt, endAt };
  const hold = await api(client, "POST", "booking/draft-hold", { ...slot, holdToken });
  expect(hold.holdToken).toBe(holdToken);
  expect(Date.parse(hold.expiresAt) - Date.now()).toBeLessThanOrEqual(900000);
  return { service, slot, holdToken };
}

for (const method of ["IN_PERSON", "ONLINE_SIMULATED"]) {
  test("Pagamento " + method + " | reserva exclusiva, valor, baixa e consulta única", async ({ page, request }) => {
    await login(request, patientCredentials);
    const { service, slot, holdToken } = await reserve(request, method === "IN_PERSON" ? 2 : 3);
    await api(page.request, "POST", "booking/draft-hold", { ...slot, holdToken: randomBytes(24).toString("hex") }, [409]);
    const data = { holdToken, modality: "ONLINE", paymentMethod: method };
    const { appointment, payment } = await api(request, "POST", "booking/confirm", data);
    expect(payment.amountCents).toBe(service.priceCents);
    expect(payment.status).toBe(method === "IN_PERSON" ? "PENDING" : "APPROVED");
    await api(request, "POST", "booking/confirm", data, [409, 410]);
    if (method === "IN_PERSON") {
      await login(page.request, adminCredentials);
      const endpoint = "payments/" + payment.id + "/confirm-manual";
      await api(request, "POST", endpoint, {}, [403]);
      const result = await api(page.request, "POST", endpoint, {});
      expect(result.payment.status).toBe("APPROVED");
    }
    const appointments = await api(request, "GET", "appointments");
    expect(appointments.filter(item => item.startAt === slot.startAt)).toHaveLength(1);
    expect(appointments.find(item => item.id === appointment.id).status).toBe("CONFIRMED");
  });
}

test("Pacote | duas sessões aceitas juntas e proposta indisponível para novo aceite", async ({ page, request }) => {
  await login(request, patientCredentials);
  await login(page.request, adminCredentials);
  const { user } = await api(request, "GET", "auth/me");
  const { service, available } = await schedule(request, 4);
  const slots = [available[0], available.at(-1)].map(({ startAt, endAt }) => ({ startAt, endAt, modality: "ONLINE" }));
  const data = { patientId: user.id, title: "Duas sessões", totalPriceCents: 20000, serviceId: service.id, slots };
  const pkg = await api(page.request, "POST", "packages", data);
  const endpoint = "packages/" + pkg.id + "/accept";
  await api(request, "POST", endpoint, {});
  await api(request, "POST", endpoint, {}, [400, 409]);
  const appointments = await api(request, "GET", "appointments");
  for (const slot of slots) expect(appointments.filter(item => item.startAt === slot.startAt)).toHaveLength(1);
});

test("Vídeo | espera, abertura da sala e mídia bidirecional entre profissional e paciente", async ({ page, browser, request }) => {
  const { PeerServer } = require("peer");
  const peer = await new Promise(resolve => PeerServer({ host: "127.0.0.1", port: 0, path: "/peerjs" }, resolve));
  const doctor = await browser.newPage();
  try {
    await db.systemSettings.update({ where: { id: "default" }, data: {
      peerJsServerHost: "127.0.0.1", peerJsServerPort: peer.address().port,
      peerJsPath: "/peerjs", peerJsSecure: false, peerJsStunServer: "stun:127.0.0.1:3478",
    } });
    await login(page.request, patientCredentials);
    await login(doctor.request, adminCredentials);
    const { holdToken } = await reserve(page.request, 7, true);
    const { appointment, payment } = await api(page.request, "POST", "booking/confirm", { holdToken, modality: "ONLINE" });
    expect(payment).toBeNull();
    const meeting = await db.videoMeeting.findUniqueOrThrow({ where: { appointmentId: appointment.id } });
    const endpoint = "virtual-meeting/" + meeting.psiEntryToken;
    await api(request, "GET", endpoint, undefined, [401]);
    const waiting = await api(page.request, "GET", endpoint);
    expect(waiting).toMatchObject({ canEnter: false, peerJsConfig: null, roomName: "waiting-room" });
    await db.appointment.update({ where: { id: appointment.id }, data: {
      startAt: new Date(Date.now() - 60000), endAt: new Date(Date.now() + 1200000),
    } });
    const opened = await api(page.request, "GET", endpoint);
    expect(opened).toMatchObject({ canEnter: true, provider: "PEERJS", peerJsConfig: { host: "127.0.0.1" } });
    for (const side of [doctor, page]) {
      await side.goto(process.env.APP_URL + "/consulta-virtual/" + meeting.psiEntryToken);
      await side.getByRole("button", { name: "Entrar na Sessão Agora" }).click();
    }
    for (const side of [doctor, page]) {
      const remote = side.locator("video:not([muted])").first();
      await expect(side.locator("video:visible")).toHaveCount(2);
      await expect.poll(() => remote.evaluate(video => !video.muted && video.videoWidth > 0 &&
        video.srcObject?.getAudioTracks().some(track => track.readyState === "live"))).toBe(true);
      await side.getByRole("button", { name: "Silenciar" }).click();
      await expect(side.getByText("Ativar Mic")).toBeVisible();
      await side.getByRole("button", { name: "Desligar Câmera" }).click();
      await expect(side.getByText("Ligar Câmera", { exact: true })).toBeVisible();
    }
  } finally {
    await doctor.close();
    await page.close();
    peer.close();
  }
});

test("Prontuário restrito, documento liberado e revogação imediata", async ({ page, request }) => {
  await login(page.request, adminCredentials);
  await login(request, patientCredentials);
  const { user } = await api(request, "GET", "auth/me");
  const data = { patientId: user.id, sessionDate: new Date().toISOString(), noteRichText: "Evolução fictícia" };
  const record = await api(page.request, "POST", "clinical-records", data);
  const records = await api(page.request, "GET", "clinical-records?patientId=" + user.id);
  expect(records.find(item => item.id === record.id).noteRichText).toContain(data.noteRichText);
  await api(request, "GET", "clinical-records?patientId=" + user.id, undefined, [403]);
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
  const upload = await page.request.post("/api/files/upload", { multipart: {
    patientId: user.id, title: "Termo de teste", shareDays: "1",
    file: { name: "teste.pdf", mimeType: "application/pdf", buffer: pdf },
  } });
  expect(upload.status()).toBe(201);
  const { file, share } = await upload.json();
  const url = "/api/files/" + file.id + "/download";
  expect(await (await request.get(url)).body()).toEqual(pdf);
  await api(page.request, "PATCH", "files/shares/" + share.id, { action: "REVOKE" });
  expect((await request.get(url)).status()).toBe(403);
});

test("Backup | gerar pacote, baixar ZIP verificado e impedir download pelo paciente", async ({ page, request }) => {
  await login(page.request, adminCredentials);
  await login(request, patientCredentials);
  const { backup } = await api(page.request, "POST", "admin/backup", { mode: "sync" });
  const url = "/api/admin/backup/" + backup.id + "/download";
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  const archive = new (require("adm-zip"))(await response.body());
  expect(archive.getEntries().some(entry => entry.entryName.endsWith("manifest.json"))).toBe(true);
  expect((await request.get(url)).status()).toBe(403);
});

for (const enabled of [true, false]) {
  test("Agendamento no navegador | " + (enabled ? "desktop com login e opção WhatsApp" : "celular direto pelo WhatsApp"), async ({ page, request }) => {
    await login(request, adminCredentials);
    await portal(request, enabled);
    try {
      await page.setViewportSize(enabled ? { width: 1440, height: 900 } : { width: 392, height: 729 });
      await page.route("https://wa.me/**", route => route.fulfill({ status: 200, body: "Destino de teste" }));
      await page.goto("/agendar");
      await page.getByRole("button", { name: "Rejeitar Opcionais" }).click();
      await page.getByText("Conversa de Alinhamento Inicial (Gratuita)", { exact: true }).first().click();
      const next = page.getByRole("button", { name: "Continuar", exact: true });
      await next.click();
      await page.getByRole("button", { name: /^\d{2}:\d{2}$/ }).first().click();
      await next.click();
      if (enabled) {
        await expect(page.getByText("Já sou paciente", { exact: true })).toBeVisible();
        await page.getByRole("button", { name: "Continuar via WhatsApp" }).click();
      }
      const name = "Visitante " + (enabled ? "Desktop" : "Mobile");
      await page.getByPlaceholder("Ex.: Maria da Silva").fill(name);
      await page.getByPlaceholder("(11) 99999-9999").fill("11988000001");
      await page.getByRole("button", { name: "Revisar solicitação" }).click();
      await expect(page.getByText(name, { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Confirmar agendamento" }).click();
      await expect(page).toHaveURL(/^https:\/\/wa\.me\//);
      expect(new URL(page.url()).searchParams.get("text")).toContain(name);
      const pending = await db.bookingRequest.findMany({ where: { status: "PENDING" } });
      expect(pending.filter(item => item.fullName === name)).toHaveLength(1);
    } finally {
      await portal(request, true);
    }
  });
}

test("Agenda | bloqueio de dia inteiro, liberação, horário fixo e encerramento", async ({ page, request }) => {
  await login(request, adminCredentials);
  await login(page.request, patientCredentials);
  const { user } = await api(page.request, "GET", "auth/me");
  const { date, service, available } = await schedule(request, 8);
  const url = "availability/slots?date=" + date + "&serviceId=" + service.id;
  const blocked = await api(request, "POST", "availability/exceptions", { date, isBlocked: true, reason: "Teste" });
  expect(await api(request, "GET", url)).toEqual([]);
  await api(request, "DELETE", "availability/exceptions/" + blocked.id);
  const free = async () => (await api(request, "GET", url)).filter(item => item.available);
  expect(await free()).toHaveLength(available.length);
  const fixed = await api(request, "POST", "admin/fixed-schedules", {
    patientId: user.id, serviceId: service.id, startsOn: date, startTime: available[0].formattedTime,
    modality: "ONLINE", billingFrequency: "PER_SESSION",
  });
  expect((await free()).some(item => item.startAt === available[0].startAt)).toBe(false);
  await api(request, "PATCH", "admin/fixed-schedules", { id: fixed.id });
  expect(await free()).toHaveLength(available.length);
});

test("Solicitação vinculada ao paciente, remarcação e cancelamento refletidos na agenda", async ({ request, page }) => {
  await login(request, adminCredentials);
  await login(page.request, patientCredentials);
  const { user } = await api(page.request, "GET", "auth/me");
  const { date, service, available } = await schedule(request, 9, true);
  const payload = {
    id: randomUUID(), fullName: user.fullName, phone: "11991001003", date,
    serviceId: service.id, modality: "ONLINE", startAt: available[0].startAt,
  };
  await api(page.request, "POST", "public/booking-requests", payload);
  const result = await api(request, "PATCH", "admin/booking-requests/" + payload.id, {
    action: "confirm", startAt: payload.startAt, patientId: user.id,
  });
  const endpoint = "appointments/" + result.appointmentId;
  const newTime = available.at(-1).startAt;
  await api(request, "PATCH", endpoint + "/reschedule", { startAt: newTime, reason: "Teste de remarcação" });
  const read = async () => (await api(page.request, "GET", "appointments")).find(item => item.id === result.appointmentId);
  expect((await read()).startAt).toBe(newTime);
  await api(request, "PATCH", endpoint + "/status", { status: "CANCELLED", reason: "Teste" });
  expect((await read()).status).toBe("CANCELLED");
  const slots = await api(request, "GET", "availability/slots?date=" + date + "&serviceId=" + service.id);
  expect(slots.find(slot => slot.startAt === newTime).available).toBe(true);
});

test("Paciente | atualizar contato, consultar documentos e marcar avisos como lidos", async ({ request }) => {
  await login(request, patientCredentials);
  const { patient } = await api(request, "GET", "patient/profile");
  const phone = "11987654321";
  await api(request, "PATCH", "patient/profile", { fullName: patient.fullName, phone });
  const updated = await api(request, "GET", "patient/profile");
  expect(updated.patient.phone.replace(/\D/g, "")).toBe(phone);
  for (const endpoint of ["patient/documents", "patient/forms", "notifications", "payments", "packages", "appointments", "anamnesis"]) {
    await test.step(endpoint, async () => { await api(request, "GET", endpoint); });
  }
  await api(request, "POST", "notifications/mark-all-read", {});
  expect((await api(request, "GET", "notifications")).unreadCount).toBe(0);
});

const modules = {
  "Agenda e atendimento": ["dashboard-stats", "activities", "documents", "forms", "fixed-schedules", "services/settings", "patient-portal"],
  "Site e configuração": ["appearance", "profile", "information-pages", "minisite/media/settings", "security/2fa", "technical/config"],
  "Comunicação": ["message-logs", "bulk-email", "notification-templates", "integrations/email/providers", "video-providers"],
  "Integrações e operação": ["integrations", "integrations/payments", "health-monitor", "backup/settings", "backup", "backup/progress"],
};
for (const [area, endpoints] of Object.entries(modules)) {
  test(area + " | leitura pelo admin e restrição ao paciente", async ({ request, page }) => {
    await login(request, adminCredentials);
    await login(page.request, patientCredentials);
    for (const name of endpoints) {
      await test.step(name, async () => {
        const endpoint = "/api/admin/" + name;
        const response = await request.get(endpoint);
        expect.soft(response.status(), name).toBe(200);
        expect.soft(response.headers()["content-type"], name).toContain("application/json");
        const denied = await page.request.get(endpoint, { maxRedirects: 0 });
        expect.soft([401, 403], name).toContain(denied.status());
      });
    }
  });
}

const pages = {
  "Site público": {
    "/": /Helena Martins|Agend/i,
    "/login": /Acesse sua Conta/i,
    "/cadastro": /Cadastro de Paciente/i,
    "/recuperar-senha": /Recuper|Senha/i,
    "/redefinir-senha": /Link de redefinição incompleto/i,
    "/agendar": /Escolha o serviço/i,
    "/agendar/whatsapp": /serviço|atendimento/i,
    "/politica-de-privacidade": /privacidade/i,
    "/termos-de-uso": /termos/i,
    "/lgpd": /dados|LGPD/i,
    "/etica-profissional": /ética/i,
  },
  "Paciente": {
    "/paciente": /Minhas Consultas/i,
    "/paciente/documentos": /Meus Documentos/i,
    "/paciente/financeiro": /Pagamentos & Pacotes/i,
    "/paciente/formularios": /Formulários/i,
    "/paciente/anamnese": /Anamnese/i,
    "/paciente/notificacoes": /Minhas Notificações/i,
    "/paciente/perfil": /Meu Perfil de Paciente/i,
  },
  "Admin": {
    "/admin": /Painel do Consultório/i,
    "/admin/agenda": /Novo Agendamento/i,
    "/admin/solicitacoes": /Aguardando confirmação/i,
    "/admin/pacientes": /paciente/i,
    "/admin/pacientes/novo": /nome completo/i,
    "/admin/documentos": /documento/i,
    "/admin/formularios": /formulário/i,
    "/admin/formularios/novo": /formulário/i,
    "/admin/formularios/importar": /PDF/i,
    "/admin/servicos": /serviço/i,
    "/admin/financeiro": /receita|financeiro|fatura/i,
    "/admin/pacotes": /pacote/i,
    "/admin/minisite": /site/i,
    "/admin/paginas-informativas": /página/i,
    "/admin/configuracoes": /Configurações do Consultório/i,
    "/admin/lembretes": /mensagens|e-mails|lembretes/i,
    "/admin/lembretes/envios": /envio/i,
    "/admin/lembretes/registros": /registro/i,
    "/admin/integracoes": /integrações/i,
    "/admin/arquivos": /Backup & Armazenamento/i,
    "/admin/notificacoes": /notificações/i,
    "/admin/auditoria": /Histórico de Atividades/i,
  },
};

for (const [area, routes] of Object.entries(pages)) {
  test(area + " | abertura, conteúdo e largura em celular e desktop", async ({ page }) => {
    test.setTimeout(900000);
    if (area === "Admin") await login(page.request, adminCredentials);
    if (area === "Paciente") await login(page.request, patientCredentials);
    const errors = [];
    page.on("pageerror", error => errors.push(new URL(page.url()).pathname + " " + error.message));
    page.on("response", response => {
      if (response.status() >= 500) errors.push(response.status() + " " + new URL(response.url()).pathname);
    });
    for (const [route, pattern] of Object.entries(routes)) {
      await test.step(route, async () => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const response = await page.goto(route, { waitUntil: "domcontentloaded" });
        expect.soft(response.status(), route).toBe(200);
        const content = route.startsWith("/admin") || route.startsWith("/paciente") ? page.locator("main").first() : page.locator("body");
        await expect.soft(content, route).toContainText(pattern);
        expect.soft(new URL(page.url()).pathname, route).toBe(route);
        for (const width of [1440, 392]) {
          await page.setViewportSize({ width, height: width === 392 ? 729 : 900 });
          await expect.soft.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
            { timeout: 3000, message: route + " em " + width + " px" }).toBeLessThanOrEqual(1);
        }
      });
    }
    expect(errors).toEqual([]);
  });
}

test("Cadastro interno sem e-mail | criar contato e impedir envio de redefinição", async ({ request }) => {
  await login(request, adminCredentials);
  const before = inbox().length;
  const { patient } = await api(request, "POST", "patients", {
    fullName: "Paciente sem endereço eletrônico", phone: "11992001234", contactOnly: true, sendAccessEmail: true,
  });
  expect(patient.email).toBe("");
  await api(request, "POST", "patients/" + patient.id + "/send-password-reset", {}, [422]);
  expect(inbox()).toHaveLength(before);
});

test("Anamnese | submissão, bloqueio de duplicata e reabertura pelo profissional", async ({ page, request }) => {
  await login(request, patientCredentials);
  await login(page.request, adminCredentials);
  const { user } = await api(request, "GET", "auth/me");
  const template = await api(request, "GET", "anamnesis");
  const data = { templateId: template.id, answers: { objetivo: "Resposta de teste" } };
  await api(request, "POST", "anamnesis", data);
  expect((await api(request, "GET", "anamnesis")).completed).toBe(true);
  await api(request, "POST", "anamnesis", data, [409]);
  await api(page.request, "POST", "admin/patients/" + user.id + "/anamnesis-reset", {});
  expect((await api(request, "GET", "anamnesis")).completed).toBe(false);
});

test("Serviço | criar, atualizar preço, ocultar da vitrine e remover", async ({ request, page }) => {
  await login(request, adminCredentials);
  const data = { name: "Serviço temporário", priceCents: 12000, durationMinutes: 45, modality: "ONLINE" };
  const service = await api(request, "POST", "services", data);
  const endpoint = "services/" + service.id;
  const visible = async () => (await api(page.request, "GET", "services?public=true")).find(item => item.id === service.id);
  expect((await visible()).priceCents).toBe(12000);
  const updated = await api(request, "PUT", endpoint, { ...data, priceCents: 13500, isActive: false });
  expect(updated.priceCents).toBe(13500);
  expect(await visible()).toBeUndefined();
  await api(request, "DELETE", endpoint);
  await api(request, "GET", endpoint, undefined, [404]);
});

test("Concorrência | duas reservas simultâneas, só uma vigente e liberação da vaga", async ({ request, page }) => {
  const { service, available } = await schedule(request, 10);
  const { startAt, endAt } = available[0];
  const url = "/api/booking/draft-hold";
  const attempts = await Promise.all([request, page.request].map(client => client.post(url, {
    data: { startAt, endAt, serviceId: service.id, holdToken: randomBytes(24).toString("hex") },
  })));
  const accepted = attempts.filter(item => item.ok());
  expect(accepted).toHaveLength(1);
  expect([409, 503]).toContain(attempts.find(item => !item.ok()).status());
  const { holdToken } = await accepted[0].json();
  expect(await db.appointmentHold.count({ where: { startAt: new Date(startAt) } })).toBe(1);
  const released = await request.delete(url, { data: { holdToken } });
  expect(released.ok()).toBe(true);
  const retry = await schedule(request, 10);
  expect(retry.available[0].startAt).toBe(startAt);
});

test("Rotas complementares | conteúdo legal, acesso inicial e verificação sem token", async ({ page }) => {
  const routes = [
    ["/privacidade", /privacidade/i], ["/termos", /termos/i], ["/protecao-de-dados", /LGPD/i],
    ["/cookies", /privacidade/i, "/politica-de-privacidade"], ["/setup", /setup inicial foi bloqueado/i],
  ];
  for (const [route, text, destination] of routes) {
    await page.goto(route);
    await expect.soft(page.locator("body"), route).toContainText(text);
    expect.soft(new URL(page.url()).pathname).toBe(destination || route);
  }
  await login(page.request, patientCredentials);
  await page.goto("/paciente/verificar-email");
  await expect(page.getByText(/Link de verificação inválido/i)).toBeVisible();
});

test("Detalhes | edição no admin, integrações, registro de mensagem e formulário atribuído", async ({ request, page }) => {
  test.setTimeout(420000);
  await login(page.request, adminCredentials);
  await login(request, patientCredentials);
  const { user } = await api(request, "GET", "auth/me");
  const { form } = await api(page.request, "POST", "admin/forms", {
    title: "Ficha de retorno", status: "PUBLISHED",
    questions: [{ type: "SHORT_TEXT", label: "Como foi o retorno?", isRequired: true }],
  });
  const { assignmentId } = await api(page.request, "POST", "patients/" + user.id + "/forms", {
    templateId: form.id, shareByLink: false,
  });
  const [info] = await api(page.request, "GET", "admin/information-pages");
  await api(request, "POST", "auth/recover-password", { email: patientCredentials.email });
  const delivery = await db.notificationDelivery.findFirstOrThrow();
  const profile = "/admin/pacientes/" + user.id;
  for (const [route, text, destination] of [
    [profile, user.fullName], [profile + "/editar", /nome completo/i],
    ["/admin/prontuarios?patientId=" + user.id, /prontuário/i, profile],
    ["/admin/formularios/" + form.id + "/editar", /formulário/i],
    ["/admin/paginas-informativas/" + info.id, /Salvar Alterações/i],
    ["/admin/integracoes/email/smtp", /SMTP/i],
    ["/admin/integracoes/pagamentos/mercadopago", /Mercado Pago/i],
    ["/admin/lembretes/registros/" + delivery.id, /destinatário|mensagem/i],
  ]) {
    await test.step(route, async () => {
      await page.goto(route);
      await expect.soft(page.locator("main").first(), route).toContainText(text);
      expect.soft(new URL(page.url()).pathname, route).toBe(destination || route);
    });
  }
  await page.context().clearCookies();
  await login(page.request, patientCredentials);
  await page.goto("/paciente/formularios/" + assignmentId);
  await expect(page.getByText("Como foi o retorno?", { exact: false }).first()).toBeVisible();
});
