"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { COMMENT_MAX, KINDS, TemplateTasks, type TemplateTask } from "@/modules/checklists/rules";
import {
  cancelChecklist,
  setTask,
  startChecklist,
  type ChecklistError,
} from "@/modules/checklists/service";
import { saveTemplate } from "@/modules/checklists/templates";
import { requireActionAccess } from "@/modules/platform/auth/current";
import type { ActionKey } from "@/modules/platform/rbac/access";
import { getRequestInfo } from "@/server/request-info";

export interface ChecklistFormState {
  error?: string;
  values?: Record<string, string>;
}

const ERRORS: Record<ChecklistError, string> = {
  feature_off: "Checklists are not available in your organisation.",
  not_found: "This is not yours to change any more. Reload the page.",
  employee_left: "This employee has left. Only a leaving checklist can be used.",
  already_open: "This employee already has an open checklist of this kind.",
  date_out_of_range: "Choose a date within a year from today.",
  cancelled: "This checklist was cancelled. Reload the page.",
  ended: "This checklist has already ended. Reload the page.",
  own_checklist: "Somebody else must do this: the checklist is about you.",
  changed_meanwhile: "Somebody changed this task in the meantime. Reload the page to see it.",
  comment_required: "Write a short reason: it is needed for this.",
};

/** Re-check the caller's tenant and permissions inside every action. */
async function actor(action: Extract<ActionKey, `checklists.${string}`>) {
  const user = await requireActionAccess(action);
  const { ipAddress } = await getRequestInfo();
  return { tenantId: user.tenant.id, who: { actorUserId: user.userId, ipAddress } };
}

const Comment = z
  .string()
  .trim()
  .max(COMMENT_MAX, `Use at most ${COMMENT_MAX} characters.`)
  .transform((s) => s || null);

/** Start a checklist from an employee's page (US-219). */
export async function startChecklistAction(
  _prev: ChecklistFormState,
  formData: FormData,
): Promise<ChecklistFormState> {
  const { tenantId, who } = await actor("checklists.start");
  const values = {
    kind: String(formData.get("kind") ?? ""),
    date: String(formData.get("date") ?? ""),
  };
  const parsed = z
    .object({
      employeeId: z.uuid(),
      kind: z.enum(KINDS, "Choose a checklist."),
      date: z.iso.date("Choose a date."),
    })
    .safeParse({ employeeId: formData.get("employeeId"), ...values });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const result = await startChecklist(tenantId, parsed.data, who);
  if (!result.ok) return { error: ERRORS[result.error], values };
  redirect(`/app/employees/checklists/${result.id}?done=started`);
}

/** Mark a task as done or not needed, or open it again (US-220). */
export async function setTaskAction(
  _prev: ChecklistFormState,
  formData: FormData,
): Promise<ChecklistFormState> {
  const { tenantId, who } = await actor("checklists.setTask");
  const values = { comment: String(formData.get("comment") ?? "") };
  const State = z.enum(["OPEN", "DONE", "NOT_NEEDED"]);
  const parsed = z
    .object({ taskId: z.uuid(), seen: State, state: State, comment: Comment })
    .safeParse({
      taskId: formData.get("taskId"),
      seen: formData.get("seen"),
      state: formData.get("state"),
      ...values,
    });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const result = await setTask(tenantId, parsed.data, who);
  if (!result.ok) return { error: ERRORS[result.error], values };
  const done = result.completed ? "completed" : "saved";
  redirect(`/app/employees/checklists/${result.checklistId}?done=${done}`);
}

/** Cancel a checklist (US-219). */
export async function cancelChecklistAction(
  _prev: ChecklistFormState,
  formData: FormData,
): Promise<ChecklistFormState> {
  const { tenantId, who } = await actor("checklists.cancel");
  const values = { reason: String(formData.get("reason") ?? "") };
  const parsed = z
    .object({ id: z.uuid(), reason: Comment })
    .safeParse({ id: formData.get("id"), ...values });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const result = await cancelChecklist(tenantId, parsed.data, who);
  if (!result.ok) return { error: ERRORS[result.error], values };
  redirect(`/app/employees/checklists/${parsed.data.id}?done=cancelled`);
}

/** Save the organisation's own tasks, or go back to the ready-made ones (US-221). */
export async function saveTemplateAction(
  _prev: ChecklistFormState,
  formData: FormData,
): Promise<ChecklistFormState> {
  const { tenantId, who } = await actor("checklists.saveTemplate");
  const kind = z.enum(KINDS).safeParse(formData.get("kind"));
  if (!kind.success) return { error: "Choose a checklist." };
  let tasks: TemplateTask[] | null = null;
  if (formData.get("reset") !== "yes") {
    let input: unknown;
    try {
      input = JSON.parse(String(formData.get("tasks") ?? ""));
    } catch {
      return { error: "Invalid request." };
    }
    const parsed = TemplateTasks.safeParse(input);
    if (!parsed.success) {
      const { path, message } = parsed.error.issues[0];
      return { error: typeof path[0] === "number" ? `Task ${path[0] + 1}: ${message}` : message };
    }
    tasks = parsed.data;
  }
  const result = await saveTemplate(tenantId, kind.data, tasks, who);
  if (!result.ok) return { error: "Changing the tasks is not available in your organisation." };
  redirect(`/app/employees/checklists/tasks?kind=${kind.data}&done=${tasks ? "saved" : "reset"}`);
}
