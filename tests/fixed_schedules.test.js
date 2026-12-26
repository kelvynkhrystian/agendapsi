const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function loadSource(file, dependencies = {}) {
  const source = fs.readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, (id) => dependencies[id] ?? require(id));
  return exports;
}

const { generateFixedAppointments, assertWeeklyFixedScheduleAvailable, FixedScheduleConflict, firstFixedDate, getFixedScheduleTimes } = loadSource("src/lib/schedule.ts", {
  "./prisma": {},
  "./payments/expiration": {},
  "./video-provider": {},
  "./appointment-payment": loadSource("src/lib/appointment-payment.ts"),
  "./utils": loadSource("src/lib/utils.ts", { "./translations": loadSource("src/lib/translations.ts") }),
});

const rule = {
  id: "fixed",
  patientId: "patient",
  serviceId: "service",
  startsOn: "2027-02-24",
  nextOn: "2027-02-24",
  startTime: "09:00",
  timezone: "America/Sao_Paulo",
  durationMinutes: 45,
  modality: "PRESENTIAL",
  billingFrequency: "MONTHLY",
  service: { bufferMinutes: 10 },
};

function scheduleTransaction({ holds = [], rules = [] } = {}) {
  const appointments = [];
  const audit = [];
  const cursor = [];
  function overlapsWindow(rows, window) {
    return rows.filter((row) => row.startAt < window.startAt.lt && row.endAt > window.endAt.gt);
  }
  const tx = {
    systemSettings: { findUnique: async () => ({ defaultBufferMinutes: 10 }) },
    service: { aggregate: async () => ({ _max: { bufferMinutes: 10 } }) },
    appointment: {
      findMany: async ({ where }) => overlapsWindow(appointments, where),
      create: async ({ data }) => appointments.push({ ...data, service: rule.service }),
    },
    appointmentHold: { findMany: async ({ where }) => overlapsWindow(holds, where) },
    auditLog: { create: async ({ data }) => audit.push(data) },
    fixedSchedule: {
      findMany: async () => rules,
      update: async ({ data }) => cursor.push(data.nextOn),
    },
  };
  return { tx, appointments, audit, cursor };
}

test("Horário fixo preserva a hora local e avança o cursor mesmo ao cruzar o mês", async () => {
  const { tx, appointments, cursor } = scheduleTransaction();
  await generateFixedAppointments(tx, rule, "2027-03-03", new Date("2027-02-20T12:00:00Z"));
  assert.deepEqual(appointments.map((item) => item.startAt.toISOString()), [
    "2027-02-24T12:00:00.000Z",
    "2027-03-03T12:00:00.000Z",
  ]);
  assert.ok(appointments.every((item) => item.fixedScheduleId === rule.id && !item.payment));
  assert.deepEqual(cursor, ["2027-03-10"]);
});

test("Fixo pago por sessão abre cobrança pendente com o horário reservado", async () => {
  const { tx, appointments } = scheduleTransaction();
  await generateFixedAppointments(tx, {
    ...rule,
    billingFrequency: "PER_SESSION",
    service: { ...rule.service, priceCents: 18000, isFree: false },
  }, rule.startsOn, new Date("2027-02-20T12:00:00Z"));

  assert.equal(appointments.length, 1);
  assert.equal(appointments[0].status, "CONFIRMED");
  assert.deepEqual(appointments[0].payment.create, {
    patientId: rule.patientId,
    amountCents: 18000,
    status: "PENDING",
    method: "IN_PERSON",
    isSimulated: false,
    keepsAppointmentReserved: true,
  });
});

test("Horário fixo respeita o buffer da reserva e registra conflito na projeção", async () => {
  const holds = [{
    startAt: new Date("2027-02-24T11:00:00Z"),
    endAt: new Date("2027-02-24T11:55:00Z"),
    service: { bufferMinutes: 10 },
  }];
  const scenario = scheduleTransaction({ holds });
  const now = new Date("2027-02-20T12:00:00Z");
  await assert.rejects(generateFixedAppointments(scenario.tx, rule, rule.startsOn, now, true), FixedScheduleConflict);
  assert.equal(scenario.cursor.length, 0);
  await generateFixedAppointments(scenario.tx, rule, "2027-03-03", now);
  assert.equal(scenario.appointments.length, 1);
  assert.equal(scenario.audit[0].action, "FIXED_APPOINTMENT_SKIPPED");
});

test("Dois horários fixos com sobreposição semanal conflitam mesmo com inícios distantes", async () => {
  const { tx } = scheduleTransaction({ rules: [{ ...rule, startsOn: "2027-06-16", startTime: "09:45" }] });
  await assert.rejects(assertWeeklyFixedScheduleAvailable(tx, rule), FixedScheduleConflict);
});

test("Monte dias e horários independentes na primeira semana de um fixo", () => {
  const now = new Date("2027-02-24T19:00:00Z");
  assert.equal(firstFixedDate("2027-02-24", 3, "15:00", rule.timezone, now), "2027-03-03");
  assert.equal(firstFixedDate("2027-02-24", 5, "16:00", rule.timezone, now), "2027-02-26");
});

test("Horários fixos exibem apenas vagas livres em todas as semanas, com bloqueios e buffers", async () => {
  const now = new Date("2027-02-20T12:00:00Z");
  const db = {
    service: { findUnique: async () => ({ isActive: true, durationMinutes: 45, bufferMinutes: 15 }) },
    systemSettings: { findUnique: async () => ({ defaultBufferMinutes: 10, maxBookingHorizonDays: 7 }) },
    weeklyAvailability: { findMany: async () => [{ startTime: "09:00", endTime: "12:00" }] },
    availabilityException: { findMany: async () => [{
      date: new Date("2027-03-24T00:00:00Z"), endDate: null, startTime: "11:00", endTime: "12:00", isBlocked: true,
    }] },
    appointment: { findMany: async ({ where }) => {
      const appointment = {
        startAt: new Date("2027-03-10T12:00:00Z"), endAt: new Date("2027-03-10T12:45:00Z"), service: { bufferMinutes: 20 },
      };
      return appointment.startAt < where.startAt.lt && appointment.endAt > where.endAt.gt ? [appointment] : [];
    } },
    appointmentHold: { findMany: async () => [] },
  };
  const request = { db, startsOn: rule.startsOn, serviceId: rule.serviceId, timezone: rule.timezone, now };
  assert.deepEqual(await getFixedScheduleTimes(request), { times: [], blockedOn: "2027-03-24" });
  await assert.rejects(getFixedScheduleTimes({ ...request, requiredTime: "10:00" }), {
    name: "Error", date: "2027-03-10",
  });
  db.appointment.findMany = async () => [];
  assert.deepEqual(await getFixedScheduleTimes(request), { times: ["09:00", "10:00"] });
});
