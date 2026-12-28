const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { randomBytes } = require("node:crypto");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { PrismaClient } = require("@prisma/client");
const { SMTPServer } = require("smtp-server");
const { simpleParser } = require("mailparser");
const net = require("node:net");

// No webpack de desenvolvimento, evite compilar os quase 10 mil ícones.
// Reexporta os componentes originais usados pelo app, incluindo seus aliases.
function limitIcons(tmp) {
  const names = new Set();
  for (const file of fs.readdirSync("src", { recursive: true })) {
    if (!/\.[jt]sx?$/.test(file)) continue;
    const source = fs.readFileSync(path.join("src", file), "utf8");
    for (const match of source.matchAll(/(?:import|export)\s*{([^{}]*)}\s*from\s*["']pulsoicon-react["']/g)) {
      for (const item of match[1].split(",")) names.add(item.trim().split(/\s+/)[0]);
    }
  }
  const index = fs.readFileSync("node_modules/pulsoicon-react/dist/index.js", "utf8");
  const lines = index.split("\n").filter(line => line.includes('from "./icons/') &&
    line.split(/[^\w]+/).some(word => word && names.has(word)));
  fs.writeFileSync(path.join(tmp, "icons.js"), lines.join("\n").replaceAll('"./icons/', '"pulsoicon-react/icons/').replaceAll('.js"', '"'));
  fs.appendFileSync(path.join(tmp, "next.config.mjs"), '\nconst configure = nextConfig.webpack;\nnextConfig.webpack = (...args) => { const config = configure(...args); config.resolve.alias["pulsoicon-react$"] = path.join(__dirname, "icons.js"); return config; };\n');
}

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function run() {
  if (!process.env.DATABASE_URL) process.loadEnvFile();
  const url = new URL(process.env.DATABASE_URL);
  if (url.protocol !== "mysql:" || !["127.0.0.1", "localhost"].includes(url.hostname)) {
    throw new Error("Use uma instância MySQL local para a suíte E2E.");
  }
  const database = "psi_e2e_" + randomBytes(8).toString("hex");
  const owner = new PrismaClient({ datasourceUrl: url.href });
  url.pathname = "/" + database;
  url.search = "";
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "psi-e2e-"));
  const mail = path.join(tmp, "mail");
  fs.mkdirSync(mail);
  const smtp = new SMTPServer({
    disabledCommands: ["STARTTLS", "AUTH"], authOptional: true,
    onData(stream, session, done) {
      simpleParser(stream).then(message => {
        const file = path.join(mail, randomBytes(10).toString("hex") + ".json");
        fs.writeFileSync(file, JSON.stringify({
          to: message.to.text, text: message.text, html: message.html, subject: message.subject,
        }));
        done();
      }).catch(done);
    },
  });
  let created = false;
  let server;
  try {
    const probe = net.createServer();
    const port = await listen(probe);
    probe.close();
    const smtpPort = await listen(smtp.server);
    const env = {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: os.tmpdir(),
      TMP: os.tmpdir(), HOME: os.homedir(), USERPROFILE: os.homedir(),
      NEXT_TELEMETRY_DISABLED: "1", DATABASE_URL: url.href,
      APP_URL: "http://127.0.0.1:" + port, JWT_SECRET: randomBytes(48).toString("hex"),
      PSI_DEFAULT_SMTP_HOST: "127.0.0.1", PSI_DEFAULT_SMTP_PORT: String(smtpPort),
      PSI_DEFAULT_SMTP_ENCRYPTION: "NONE", PSI_DEFAULT_SMTP_FROM: "psi@example.test",
      PSI_E2E_MAIL: mail,
      NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.resolve("e2e/fonts.cjs"),
    };
    for (const file of ["src", "prisma", "scripts", "public", "package.json", "next.config.mjs", "tsconfig.json", "postcss.config.mjs"]) {
      if (fs.existsSync(file)) fs.cpSync(file, path.join(tmp, file), {
        recursive: true, filter: source => source !== path.join("public", "uploads"),
      });
    }
    fs.symlinkSync(path.resolve("node_modules"), path.join(tmp, "node_modules"), "junction");
    limitIcons(tmp);
    await owner.$executeRawUnsafe("CREATE DATABASE `" + database + "` CHARACTER SET utf8mb4");
    created = true;
    const options = { cwd: tmp, env, stdio: "inherit" };
    execFileSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "db", "push", "--skip-generate"], options);
    execFileSync(process.execPath, ["prisma/seed.js"], options);
    const db = new PrismaClient({ datasourceUrl: url.href });
    try {
      await db.adminAccount.updateMany({ data: { mustChangePassword: false } });
      await db.systemSettings.updateMany({ data: {
        smtpEnabled: true, emailMode: "CUSTOM", smtpHost: "127.0.0.1", smtpPort,
        smtpFrom: "psi@example.test", smtpEncryption: "NONE", defaultModality: "BOTH",
        holdExpiryMinutes: 15, activeVideoProvider: "PEERJS", preferredVideoProvider: "PEERJS",
      } });
    } finally {
      await db.$disconnect();
    }
    server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "--webpack", "-H", "127.0.0.1", "-p", String(port)], options);
    for (let attempt = 0; attempt < 90; attempt++) {
      if (server.exitCode !== null) throw new Error("Servidor encerrou antes dos testes");
      const response = await fetch(env.APP_URL + "/api/services").catch(() => null);
      if (response?.ok) break;
      if (attempt === 89) throw new Error("Servidor indisponível");
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    const suite = spawn(process.execPath, [require.resolve("@playwright/test/cli"), "test", "--config=e2e/playwright.config.cjs", ...process.argv.slice(2)], {
      env: { ...env, PSI_CAPTURE_PANELS: process.env.PSI_CAPTURE_PANELS, PSI_E2E_BROWSER: process.env.PSI_E2E_BROWSER,
        LOCALAPPDATA: process.env.LOCALAPPDATA, PROGRAMFILES: process.env.PROGRAMFILES,
        "PROGRAMFILES(X86)": process.env["PROGRAMFILES(X86)"],
        PSI_ENCRYPTION_KEY: env.JWT_SECRET }, stdio: "inherit",
    });
    const [code] = await once(suite, "exit");
    process.exitCode = code ?? 1;
  } finally {
    if (server && server.exitCode === null) {
      if (process.platform === "win32") {
        spawn("taskkill", ["/PID", String(server.pid), "/T", "/F"], { windowsHide: true });
      } else {
        server.kill("SIGTERM");
      }
      await Promise.race([once(server, "exit"), new Promise(resolve => setTimeout(resolve, 5000))]);
    }
    smtp.close();
    if (created) await owner.$executeRawUnsafe("DROP DATABASE `" + database + "`");
    await owner.$disconnect();
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
