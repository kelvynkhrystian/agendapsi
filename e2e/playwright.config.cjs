const path = require("node:path");
const url = new URL(process.env.DATABASE_URL || "mysql://invalid");
if (!/^\/psi_e2e_[\da-f]{16}$/.test(url.pathname) || !["localhost", "127.0.0.1"].includes(url.hostname)
  || !process.env.PSI_E2E_MAIL || !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.APP_URL)) {
  throw new Error("Execute npm run test:e2e para criar o ambiente temporário.");
}
module.exports = {
  workers: 1,
  reporter: "list",
  timeout: 240000,
  expect: { timeout: 20000 },
  outputDir: path.join(process.env.PSI_E2E_MAIL, "..", "results"),
  use: {
    baseURL: process.env.APP_URL,
    channel: process.env.PSI_E2E_BROWSER || "chrome",
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    navigationTimeout: 180000,
    actionTimeout: 30000,
  },
};
