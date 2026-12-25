/** Checklists for joining, moving and leaving (US-219 to US-221). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getChecklist, listChecklists, myTasks } from "@/modules/checklists/queries";
import {
  READY_MADE,
  addDays,
  toDay,
  type ChecklistKind,
  type TaskState,
} from "@/modules/checklists/rules";
import { cancelChecklist, setTask, startChecklist } from "@/modules/checklists/service";
import { getTemplate, saveTemplate } from "@/modules/checklists/templates";
import { createEmployee, updateEmployee, type EmployeeInput } from "@/modules/employees/service";
import { ALL_SWITCHES, effectiveSwitches } from "@/modules/platform/features/catalogue";
import { createTenant, setTenantFeatures } from "@/modules/platform/tenants/service";
import { withTenant } from "@/server/db";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const as = (userId: string) => ({ actorUserId: userId, ipAddress: null });
const TODAY = toDay(new Date());

type Name = "worker" | "boss" | "other" | "it" | "access" | "hr" | "auditor";
const ROLE: Record<Name, string> = {
  worker: "employee",
  boss: "manager",
  other: "manager",
  it: "it_admin",
  access: "iam_admin",
  hr: "org_admin",
  auditor: "auditor",
};

let tenantId: string;
let otherTenantId: string;
let organisationId: string;
let platformId: string;
const user = {} as Record<Name, string>;
const employee = {} as Record<Name, string>;

async function makeTenant(name: string) {
  const r = await createTenant(
    {
      name: `${name} ${RUN}`,
      slug: `${name}-${RUN}`,
      organisationName: `${name} ${RUN}`,
      adminName: `${name} Admin`,
      adminEmail: email(`${name}-admin`),
    },
    as(platformId),
  );
  if (!r.ok) throw new Error("tenant not created");
  return r.tenantId;
}

async function makePerson(name: Name, managerId: string | null) {
  const role = await db.role.findUniqueOrThrow({
    where: { tenantId_key: { tenantId, key: ROLE[name] } },
  });
  const u = await db.user.create({
    data: { email: email(name), displayName: name, status: "ACTIVE", passwordHash: "x" },
  });
  const m = await db.membership.create({
    data: { tenantId, userId: u.id, status: "ACTIVE", roles: { create: { roleId: role.id } } },
  });
  const e = await db.employee.create({
    data: {
      tenantId,
      organisationId,
      employeeNumber: `E-${name}`,
      firstName: name,
      lastName: "Test",
      startDate: new Date("2024-01-15"),
      managerId,
      membershipId: m.id,
    },
  });
  user[name] = u.id;
  employee[name] = e.id;
}

const start = (kind: ChecklistKind, who: Name = "worker", date = TODAY, by: Name = "hr") =>
  startChecklist(tenantId, { employeeId: employee[who], kind, date }, as(user[by]));
async function started(kind: ChecklistKind, who: Name = "worker", date = TODAY) {
  const r = await start(kind, who, date);
  if (!r.ok) throw new Error(r.error);
  return r.id;
}
const see = (who: Name, id: string) => getChecklist(tenantId, { id, userId: user[who] });
const mine = async (who: Name) => (await myTasks(tenantId, user[who])).map((t) => t.title);
const taskId = async (checklistId: string, title: string) =>
  (await db.checklistTask.findFirstOrThrow({ where: { checklistId, title: { contains: title } } }))
    .id;
const set = (
  who: Name,
  id: string,
  state: TaskState,
  seen: TaskState = "OPEN",
  comment: string | null = null,
) => setTask(tenantId, { taskId: id, state, seen, comment }, as(user[who]));
const kindOf = (tasks: { team: string }[], team: string) =>
  tasks.filter((t) => t.team === team).length;
const input = (over: Partial<EmployeeInput> = {}): EmployeeInput => ({
  employeeNumber: "E-worker",
  firstName: "worker",
  lastName: "Test",
  workEmail: null,
  jobTitle: null,
  employmentType: "FULL_TIME",
  status: "ACTIVE",
  startDate: "2024-01-15",
  exitDate: null,
  departmentId: null,
  locationId: null,
  managerId: employee.boss,
  ...over,
});
const update = (over: Partial<EmployeeInput>) =>
  updateEmployee(tenantId, employee.worker, input(over), as(user.hr));
const statuses = async () =>
  (
    await db.checklist.findMany({
      where: { tenantId, employeeId: employee.worker },
      orderBy: { createdAt: "asc" },
    })
  ).map((c) => [c.kind, c.status]);
const without = (off: string) =>
  setTenantFeatures(
    { tenantId, keys: [...effectiveSwitches(ALL_SWITCHES.filter((k) => k !== off))] },
    as(platformId),
  );

beforeAll(async () => {
  const p = await db.user.create({
    data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
  });
  platformId = p.id;
  tenantId = await makeTenant("chk");
  otherTenantId = await makeTenant("chk-other");
  organisationId = (await db.organisation.findFirstOrThrow({ where: { tenantId } })).id;
  await makePerson("boss", null);
  for (const n of ["other", "it", "access", "hr", "auditor"] as const) await makePerson(n, null);
  await makePerson("worker", employee.boss);
}, 60_000);

beforeEach(async () => {
  await db.checklist.deleteMany({ where: { tenantId } });
  await db.checklistTemplate.deleteMany({ where: { tenantId } });
  await db.notification.deleteMany({ where: { tenantId } });
  await db.accessRequest.deleteMany({ where: { tenantId } });
  await db.employee.update({
    where: { id: employee.worker },
    data: { status: "ACTIVE", exitDate: null, managerId: employee.boss, jobTitle: null },
  });
  await purgeAuditEvents({ tenantId });
  await setTenantFeatures({ tenantId, keys: [...ALL_SWITCHES] }, as(platformId));
});

afterAll(async () => {
  const tenantIds = [tenantId, otherTenantId].filter(Boolean);
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  await purgeAuditEvents({
    OR: [{ tenantId: { in: tenantIds } }, { actorUserId: { in: users.map((u) => u.id) } }],
  });
  await db.tenant.deleteMany({ where: { id: { in: tenantIds } } });
  await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  await disconnect();
});

describe("starting checklists (US-219)", () => {
  it("copies the tasks with due dates and tells each person once", async () => {
    const date = toDay(addDays(new Date(), 30));
    const id = await started("LEAVE", "worker", date);
    const c = await see("hr", id);
    expect(c).toMatchObject({ status: "OPEN", tasks: 7, ready: 0, startedBy: "hr" });
    expect(c!.items.map((t) => toDay(t.dueDate)).slice(0, 2)).toEqual(
      Array(2).fill(toDay(addDays(new Date(`${date}T00:00:00Z`), -5))),
    );
    const told = await db.notification.findMany({
      where: { tenantId, type: "checklist.started" },
    });
    // The person who started it is not told; the leaver never is.
    const people = told.map((n) => n.recipientUserId);
    expect(new Set(people).size).toBe(people.length);
    for (const n of ["boss", "it", "access"] as const) expect(people).toContain(user[n]);
    for (const n of ["hr", "worker", "other", "auditor"] as const)
      expect(people).not.toContain(user[n]);
    expect(told.find((n) => n.recipientUserId === user.boss)?.body).toBe(
      "There is 1 task for you.",
    );
    expect(await db.auditEvent.count({ where: { tenantId, action: "checklist.started" } })).toBe(1);
  });

  it("refuses a second open one, bad dates and unknown or departed employees", async () => {
    await started("JOIN");
    expect(await start("JOIN")).toEqual({ ok: false, error: "already_open" });
    expect((await start("MOVE")).ok).toBe(true);
    expect(await start("LEAVE", "worker", "2062-01-01")).toEqual({
      ok: false,
      error: "date_out_of_range",
    });
    expect(
      await startChecklist(
        otherTenantId,
        { employeeId: employee.worker, kind: "JOIN", date: TODAY },
        as(user.hr),
      ),
    ).toEqual({ ok: false, error: "not_found" });
    await db.employee.update({
      where: { id: employee.worker },
      data: { status: "EXITED", exitDate: new Date() },
    });
    expect(await start("MOVE")).toEqual({ ok: false, error: "employee_left" });
  });

  it("starts with a new employee only when asked", async () => {
    const add = async (n: string, startChecklistToo: boolean) => {
      const r = await createEmployee(
        tenantId,
        input({ employeeNumber: `N-${n}`, startDate: TODAY }),
        as(user.hr),
        { startChecklist: startChecklistToo },
      );
      if (!r.ok) throw new Error(r.error);
      return db.checklist.findMany({ where: { employeeId: r.id } });
    };
    expect(await add("1", true)).toMatchObject([{ kind: "JOIN", status: "OPEN" }]);
    expect(await add("2", false)).toEqual([]);
    await without("employees.checklists");
    expect(await add("3", true)).toEqual([]);
    await db.employee.deleteMany({ where: { tenantId, employeeNumber: { startsWith: "N-" } } });
  });

  it("starts leaving on exit and cancels what no longer applies, both ways", async () => {
    await started("JOIN");
    expect((await update({ status: "EXITED", exitDate: TODAY })).ok).toBe(true);
    expect(await statuses()).toEqual([
      ["JOIN", "CANCELLED"],
      ["LEAVE", "OPEN"],
    ]);
    expect((await update({})).ok).toBe(true);
    expect((await statuses())[1]).toEqual(["LEAVE", "CANCELLED"]);
  });

  it("does not start leaving again when it was prepared or just completed", async () => {
    const id = await started("LEAVE");
    await update({ status: "EXITED", exitDate: TODAY });
    expect(await statuses()).toEqual([["LEAVE", "OPEN"]]);
    for (const t of await db.checklistTask.findMany({ where: { checklistId: id } }))
      expect((await set("hr", t.id, "DONE")).ok).toBe(true);
    await update({});
    await update({ status: "EXITED", exitDate: TODAY });
    expect(await statuses()).toEqual([["LEAVE", "DONE"]]);
    await db.checklist.update({
      where: { id },
      data: { closedAt: addDays(new Date(), -91) },
    });
    await update({});
    await update({ status: "EXITED", exitDate: TODAY });
    expect((await statuses()).at(-1)).toEqual(["LEAVE", "OPEN"]);
  });

  it("notices a possible new job", async () => {
    expect(await update({ jobTitle: "Engineer" })).toMatchObject({ changed: true, moved: false });
    expect(await update({ jobTitle: "Lead" })).toMatchObject({ moved: true });
    expect(await update({ jobTitle: "Lead", lastName: "New" })).toMatchObject({ moved: false });
  });

  it("does nothing when the option is off", async () => {
    await without("employees.checklists");
    expect(await start("JOIN")).toEqual({ ok: false, error: "feature_off" });
    await update({ status: "EXITED", exitDate: TODAY });
    expect(await statuses()).toEqual([]);
  });
});

describe("doing tasks (US-220)", () => {
  it("shows everyone only their own tasks", async () => {
    await started("LEAVE");
    expect(await mine("boss")).toEqual(["Plan the handover of work and files"]);
    expect(await mine("it")).toEqual(["Collect the laptop and other equipment"]);
    expect(await mine("access")).toEqual(["Remove access to all applications"]);
    expect(await mine("hr")).toHaveLength(
      // The organisation administrator holds every permission, so is in every team.
      READY_MADE.LEAVE.length - kindOf([...READY_MADE.LEAVE], "MANAGER"),
    );
    for (const n of ["worker", "other", "auditor"] as const) expect(await mine(n)).toEqual([]);
    expect(await myTasks(otherTenantId, user.hr)).toEqual([]);
  });

  it("gives the manager's tasks to a new manager, or to administrators without one", async () => {
    const id = await started("LEAVE");
    await db.employee.update({
      where: { id: employee.worker },
      data: { managerId: employee.other },
    });
    expect(await mine("other")).toHaveLength(1);
    expect(await mine("boss")).toEqual([]);
    expect(await see("boss", id)).toBeNull();
    await without("employees.reporting_lines");
    expect(await mine("other")).toEqual([]);
    expect(await mine("hr")).toContain("Plan the handover of work and files");
  });

  it("opens only for people with a task and administrators", async () => {
    const id = await started("LEAVE");
    for (const n of ["boss", "it", "access", "hr"] as const)
      expect(await see(n, id)).not.toBeNull();
    for (const n of ["worker", "other", "auditor"] as const) expect(await see(n, id)).toBeNull();
    expect(await getChecklist(otherTenantId, { id, userId: user.hr })).toBeNull();
    const boss = await see("boss", id);
    expect(boss!.items.filter((t) => t.canChange).map((t) => t.team)).toEqual(["MANAGER"]);
  });

  it("records done, not needed and open again; a stale click changes nothing", async () => {
    const checklist = await started("LEAVE");
    const laptop = await taskId(checklist, "laptop");
    expect(await set("boss", laptop, "DONE")).toEqual({ ok: false, error: "not_found" });
    expect(await set("it", laptop, "NOT_NEEDED")).toEqual({ ok: false, error: "comment_required" });
    expect((await set("it", laptop, "NOT_NEEDED", "OPEN", "Never had one")).ok).toBe(true);
    expect(await set("hr", laptop, "DONE")).toEqual({ ok: false, error: "changed_meanwhile" });
    expect((await see("hr", checklist))!.items.find((t) => t.id === laptop)).toMatchObject({
      state: "NOT_NEEDED",
      by: "it",
      comment: "Never had one",
    });
    expect((await set("hr", laptop, "OPEN", "NOT_NEEDED")).ok).toBe(true);
    expect(await db.checklistTask.findUniqueOrThrow({ where: { id: laptop } })).toMatchObject({
      state: "OPEN",
      comment: null,
      decidedById: null,
      decidedAt: null,
    });
    const actions = await db.auditEvent.findMany({
      where: { tenantId, action: { startsWith: "checklist.task" } },
      orderBy: { createdAt: "asc" },
    });
    expect(actions.map((a) => a.action)).toEqual([
      "checklist.task_not_needed",
      "checklist.task_reopened",
    ]);
  });

  it("ends with the last task, tells who started it, and can be opened again", async () => {
    await saveTemplate(
      tenantId,
      "MOVE",
      [{ title: "New badge", details: null, team: "IT", days: 0 }],
      as(user.hr),
    );
    const id = await started("MOVE");
    const badge = await taskId(id, "badge");
    expect(await set("it", badge, "DONE")).toMatchObject({ ok: true, completed: true });
    expect(await see("hr", id)).toMatchObject({ status: "DONE" });
    expect(
      await db.notification.findMany({ where: { tenantId, type: "checklist.completed" } }),
    ).toMatchObject([{ recipientUserId: user.hr }]);

    const second = await started("MOVE");
    expect(await set("it", badge, "OPEN", "DONE")).toEqual({ ok: false, error: "already_open" });
    expect(await db.checklistTask.findUniqueOrThrow({ where: { id: badge } })).toMatchObject({
      state: "DONE",
    });
    await cancelChecklist(tenantId, { id: second, reason: "Twice" }, as(user.hr));
    expect((await set("it", badge, "OPEN", "DONE")).ok).toBe(true);
    expect(await see("hr", id)).toMatchObject({ status: "OPEN", closedAt: null });
  });

  it("lets nobody do or cancel tasks about themselves", async () => {
    const id = await started("LEAVE", "it");
    expect(await mine("it")).toEqual([]);
    expect(await see("it", id)).toBeNull();
    const laptop = await taskId(id, "laptop");
    expect(await set("it", laptop, "DONE")).toEqual({ ok: false, error: "not_found" });

    const own = await started("LEAVE", "hr");
    expect((await myTasks(tenantId, user.hr)).some((t) => t.checklistId === own)).toBe(false);
    expect(await see("hr", own)).toMatchObject({ own: true });
    expect((await see("hr", own))!.items.some((t) => t.canChange)).toBe(false);
    expect(await set("hr", await taskId(own, "Suspend"), "DONE")).toEqual({
      ok: false,
      error: "own_checklist",
    });
    expect(await cancelChecklist(tenantId, { id: own, reason: "No" }, as(user.hr))).toEqual({
      ok: false,
      error: "own_checklist",
    });
  });

  it("shows what is still open for a leaver", async () => {
    const app = await db.application.create({
      data: { tenantId, organisationId, name: "Payroll" },
    });
    await db.accessRequest.create({
      data: {
        tenantId,
        applicationId: app.id,
        employeeId: employee.worker,
        reason: "Work",
        status: "APPROVED",
        provisioning: "PROVIDED",
        providedAt: new Date(),
      },
    });
    const id = await started("LEAVE");
    expect((await see("access", id))!.stillOpen).toEqual({
      applications: ["Payroll"],
      canSignIn: true,
      equipment: [],
      licences: [],
      reports: 0,
    });
  });

  it("cancels with a reason, after which nothing changes", async () => {
    const id = await started("JOIN");
    const cancel = (reason: string | null) =>
      cancelChecklist(tenantId, { id, reason }, as(user.hr));
    expect(await cancel(null)).toEqual({ ok: false, error: "comment_required" });
    expect((await cancel("Declined the offer")).ok).toBe(true);
    expect(await cancel("Again")).toEqual({ ok: false, error: "ended" });
    expect(await set("it", await taskId(id, "laptop"), "DONE")).toEqual({
      ok: false,
      error: "cancelled",
    });
    expect(await mine("it")).toEqual([]);
    expect(await listChecklists(tenantId, { ended: true })).toMatchObject({
      total: 1,
      checklists: [{ status: "CANCELLED", employee: { name: "worker Test" } }],
    });
    expect((await listChecklists(tenantId, { ended: false })).total).toBe(0);
  });
});

describe("our own tasks (US-221)", () => {
  const own = [{ title: "Order a plant", details: "Green", team: "HR" as const, days: 1 }];

  it("uses them for new checklists only, and can go back", async () => {
    const before = await started("JOIN");
    expect(await saveTemplate(tenantId, "JOIN", own, as(user.hr))).toEqual({ ok: true });
    expect(await getTemplate(tenantId, "JOIN")).toEqual({ tasks: own, own: true });
    expect((await getTemplate(tenantId, "LEAVE")).own).toBe(false);
    expect((await getTemplate(otherTenantId, "JOIN")).own).toBe(false);
    expect((await see("hr", before))!.tasks).toBe(READY_MADE.JOIN.length);
    expect((await see("hr", await started("JOIN", "other")))!.tasks).toBe(1);

    // Saving the same again is not a change.
    await saveTemplate(tenantId, "JOIN", own, as(user.hr));
    expect(
      await db.auditEvent.count({ where: { tenantId, action: "checklist.template_changed" } }),
    ).toBe(1);
    await saveTemplate(tenantId, "JOIN", null, as(user.hr));
    expect((await getTemplate(tenantId, "JOIN")).own).toBe(false);
  });

  it("falls back to the ready-made tasks when the option is off", async () => {
    await saveTemplate(tenantId, "JOIN", own, as(user.hr));
    await without("employees.own_checklists");
    expect(await saveTemplate(tenantId, "JOIN", null, as(user.hr))).toEqual({ ok: false });
    expect((await see("hr", await started("JOIN")))!.tasks).toBe(READY_MADE.JOIN.length);
  });
});

it("keeps each organisation's checklists apart in the database", async () => {
  await started("JOIN");
  await saveTemplate(tenantId, "JOIN", [...READY_MADE.MOVE], as(user.hr));
  const counts = await withTenant(otherTenantId, async (tx) => [
    await tx.checklist.count(),
    await tx.checklistTask.count(),
    await tx.checklistTemplate.count(),
  ]);
  expect(counts).toEqual([0, 0, 0]);
});
