import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getD1, getDb } from "@/db";
import {
  employeePrivateDetails,
  employeeProfileRecords,
  employmentHistory,
  employees,
  referenceValues,
  storedFiles,
  users,
} from "@/db/schema";
import { deleteStoredFile } from "@/modules/files/storage";
import { getAccessPolicy, getCurrentUser, type CurrentUser } from "@/lib/auth";
import {
  contactsEditEmployeeSchema,
  employmentChangeEmployeeSchema,
  employmentCorrectionEmployeeSchema,
  updateEmployeeSchema,
} from "@/modules/people/contracts";
import { parseJsonRequest } from "@/modules/shared/http";
import {
  assertTechnologyReferences,
  resolveEmployeeReferences,
} from "@/modules/people/reference-data";
import { getDateContext } from "@/modules/shared/date";
import {
  employmentChangeConflict,
  genericProfileStartDateChanged,
  hasEmploymentStateChanged,
  latestEmploymentStateChangeDate,
} from "@/modules/people/employment-profile";
import { sensitiveEmployeeMutationResponse } from "@/modules/people/privacy";
import {
  deleteErroneousEmployeeSchema,
  employeeDeletionBlocker,
  employeeDeletionError,
} from "@/modules/people/deletion-policy";
import { assessEmployeeDeletion } from "@/modules/people/deletion-assessment";
import {
  employeeDeletionAuditKey,
  employeeDeletionAuditStatement,
  employeeDeletionCleanupStatements,
} from "@/modules/people/deletion-plan";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  if (!access.managePeople) {
    return Response.json(
      { error: "HR administrator access required." },
      { status: 403 },
    );
  }

  const { id } = await params;
  const employeeId = Number(id);
  if (!Number.isInteger(employeeId)) {
    return Response.json({ error: "Invalid employee id." }, { status: 400 });
  }

  const payload = await request
    .clone()
    .json()
    .catch(() => null);
  const employmentMode =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? "employmentChange" in payload && payload.employmentChange === true
        ? "change"
        : "employmentEdit" in payload && payload.employmentEdit === true
          ? "correction"
          : "contactsEdit" in payload && payload.contactsEdit === true
            ? "contacts"
            : "profile"
      : "profile";
  const sensitiveAccessDenied = sensitiveEmployeeMutationResponse(
    payload,
    access.viewSensitiveData,
  );
  if (sensitiveAccessDenied) return sensitiveAccessDenied;
  if (employmentMode === "change") {
    const parsedChange = await parseJsonRequest(
      request,
      employmentChangeEmployeeSchema,
    );
    if (!parsedChange.ok) return parsedChange.response;
    return updateEmploymentFields(
      Number(id),
      parsedChange.data,
      user.email,
      user.previewActorEmail ?? null,
    );
  }
  if (employmentMode === "contacts") {
    const parsedContacts = await parseJsonRequest(
      request,
      contactsEditEmployeeSchema,
    );
    if (!parsedContacts.ok) return parsedContacts.response;
    return updateContacts(
      employeeId,
      parsedContacts.data,
      user.email,
      user.previewActorEmail ?? null,
    );
  }
  if (employmentMode === "correction") {
    const parsedCorrection = await parseJsonRequest(
      request,
      employmentCorrectionEmployeeSchema,
    );
    if (!parsedCorrection.ok) return parsedCorrection.response;
    return updateEmploymentFields(
      Number(id),
      parsedCorrection.data,
      user.email,
      user.previewActorEmail ?? null,
    );
  }

  const parsed = await parseJsonRequest(request, updateEmployeeSchema);
  if (!parsed.ok) return parsed.response;
  const privateFields = [
    parsed.data.taxCode,
    parsed.data.contractEndDate,
    parsed.data.passportNumber,
    parsed.data.passportDate,
    parsed.data.passportAuthority,
    parsed.data.legalEntityValueId,
  ];
  const updatePrivateDetails = privateFields.some(
    (value) => value !== undefined,
  );
  const {
    firstName,
    lastName,
    email,
    jobTitle,
    department,
    employmentType,
    status,
    startDate,
    managerId,
    employeeCode,
    ukrainianName,
    personalEmail,
    phone,
    workPhone,
    birthDate,
    gender,
    address,
    division,
    team,
    level,
    probationEnd,
    changeReason,
    technologies,
    effectiveDate,
    employmentChange,
  } = parsed.data;
  if (managerId === employeeId) {
    return Response.json(
      { error: "A person cannot manage themselves." },
      { status: 400 },
    );
  }

  const db = getDb();
  const [current] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  if (!current)
    return Response.json({ error: "Employee not found." }, { status: 404 });
  if (genericProfileStartDateChanged(current.startDate, startDate)) {
    return Response.json(
      {
        error:
          "Start date cannot be changed in the generic profile editor. Use a dedicated lifecycle correction flow.",
      },
      { status: 409 },
    );
  }
  const normalizedEmail = email.trim().toLowerCase();
  const [duplicateEmployee] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(
      and(
        sql`lower(trim(${employees.email})) = ${normalizedEmail}`,
        ne(employees.id, employeeId),
      ),
    )
    .limit(1);
  const [duplicateAccount] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        sql`lower(trim(${users.email})) = ${normalizedEmail}`,
        or(isNull(users.employeeId), ne(users.employeeId, employeeId)),
      ),
    )
    .limit(1);
  if (duplicateEmployee || duplicateAccount) {
    return Response.json(
      { error: "This email is already in use." },
      { status: 409 },
    );
  }
  const { today } = getDateContext();
  const location = parsed.data.location ?? current.location;
  const stateEffectiveDate = effectiveDate || today;
  const [existingPrivateDetails] = updatePrivateDetails
    ? await db
        .select()
        .from(employeePrivateDetails)
        .where(eq(employeePrivateDetails.employeeId, employeeId))
        .limit(1)
    : [];
  const legalEntityValueId =
    parsed.data.legalEntityValueId === undefined
      ? (existingPrivateDetails?.legalEntityValueId ?? null)
      : parsed.data.legalEntityValueId;
  if (updatePrivateDetails && legalEntityValueId !== null) {
    const [legalEntity] = await db
      .select({ id: referenceValues.id })
      .from(referenceValues)
      .where(
        and(
          eq(referenceValues.id, legalEntityValueId),
          eq(referenceValues.kind, "legal_entity"),
          eq(referenceValues.active, true),
        ),
      )
      .limit(1);
    if (!legalEntity)
      return Response.json(
        { error: "Select a legal entity from the managed profile dictionary." },
        { status: 400 },
      );
  }
  if (status === "inactive" && current.status !== "inactive") {
    return Response.json(
      { error: "Use the termination workflow to deactivate an employee." },
      { status: 409 },
    );
  }
  if (current.status === "inactive" && status !== "inactive") {
    return Response.json(
      {
        error:
          "Inactive employees cannot be reactivated through generic profile updates.",
      },
      { status: 409 },
    );
  }
  let references;
  let allowedTechnologies;
  try {
    [references, allowedTechnologies] = await Promise.all([
      resolveEmployeeReferences({
        division,
        department,
        team,
        divisionUnitId: parsed.data.divisionUnitId,
        departmentUnitId: parsed.data.departmentUnitId,
        teamUnitId: parsed.data.teamUnitId,
        jobTitle,
        level,
        employmentType: employmentType || current.employmentType,
      }),
      assertTechnologyReferences(technologies),
    ]);
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "Invalid profile data.",
      },
      { status: 400 },
    );
  }
  if (employmentChange) {
    if (!changeReason.trim()) {
      return Response.json(
        { error: "Add a reason for the employment change." },
        { status: 400 },
      );
    }
    if (
      !effectiveDate ||
      effectiveDate < current.startDate ||
      effectiveDate > today
    ) {
      return Response.json(
        { error: "Choose an effective date between the start date and today." },
        { status: 400 },
      );
    }
    const changed =
      current.jobTitle !== references.canonical.jobTitle ||
      current.department !== references.canonical.department ||
      current.division !== references.canonical.division ||
      current.team !== references.canonical.team ||
      current.level !== references.canonical.level ||
      current.location !== location ||
      current.managerId !== managerId ||
      current.employmentType !== references.canonical.employmentType ||
      current.status !== status;
    if (!changed) {
      return Response.json(
        { error: "Change at least one employment field before saving." },
        { status: 409 },
      );
    }
  }
  const [manager] = managerId
    ? await db
        .select()
        .from(employees)
        .where(eq(employees.id, managerId))
        .limit(1)
    : [];
  const employmentStateChanged = hasEmploymentStateChanged(current, {
    jobTitle: references.canonical.jobTitle,
    department: references.canonical.department,
    division: references.canonical.division,
    team: references.canonical.team,
    level: references.canonical.level,
    location,
    managerId,
    employmentType: references.canonical.employmentType,
    status,
  });

  const keptTechnologyIds = allowedTechnologies.map(({ id }) => id);
  // Skill rows this save removes; their attachments are deleted after it.
  const removedSkillIds = (
    await db
      .select({
        id: employeeProfileRecords.id,
        referenceValueId: employeeProfileRecords.referenceValueId,
      })
      .from(employeeProfileRecords)
      .where(
        and(
          eq(employeeProfileRecords.employeeId, employeeId),
          eq(employeeProfileRecords.kind, "skill"),
        ),
      )
  )
    .filter(
      (row) =>
        row.referenceValueId === null ||
        !keptTechnologyIds.includes(row.referenceValueId),
    )
    .map((row) => row.id);

  try {
    const d1 = getD1();
    const now = new Date().toISOString();
    const emailChanged =
      current.email.trim().toLowerCase() !== email.trim().toLowerCase();
    const statements = [
      d1
        .prepare(
          "UPDATE employees SET first_name=?,last_name=?,email=?,job_title=?,department=?,employment_type=?,status=?,start_date=?,manager_id=?,manager_name=?,employee_code=?,ukrainian_name=?,personal_email=?,phone=?,work_phone=?,birth_date=?,gender=?,address=?,division=?,team=?,level=?,location=?,probation_end=?,division_unit_id=?,department_unit_id=?,team_unit_id=?,position_value_id=?,level_value_id=?,employment_type_id=? WHERE id=?",
        )
        .bind(
          firstName,
          lastName,
          email,
          references.canonical.jobTitle,
          references.canonical.department,
          references.canonical.employmentType,
          status,
          current.startDate,
          managerId,
          manager ? `${manager.firstName} ${manager.lastName}` : null,
          employeeCode || null,
          ukrainianName || null,
          personalEmail === undefined
            ? current.personalEmail
            : personalEmail || null,
          phone === undefined ? current.phone : phone || null,
          workPhone === undefined ? current.workPhone : workPhone || null,
          birthDate === undefined ? current.birthDate : birthDate || null,
          gender === undefined ? current.gender : gender || null,
          address === undefined ? current.address : address || null,
          references.canonical.division,
          references.canonical.team,
          references.canonical.level,
          location,
          probationEnd || null,
          references.division.id,
          references.department.id,
          references.team?.id ?? null,
          references.position.id,
          references.level?.id ?? null,
          references.employmentType.id,
          employeeId,
        ),
      d1
        .prepare("UPDATE users SET email=? WHERE employee_id=?")
        .bind(email, employeeId),
      // Sync skills in place: a kept technology keeps its row, details and
      // attachment (employees fill these in themselves); only unchecked
      // ones go and only new ones are added.
      d1
        .prepare(
          "DELETE FROM employee_profile_records WHERE employee_id=? AND kind='skill' AND (reference_value_id IS NULL OR reference_value_id NOT IN (SELECT value FROM json_each(?)))",
        )
        .bind(employeeId, JSON.stringify(keptTechnologyIds)),
      ...allowedTechnologies.map(({ id, label }) =>
        d1
          .prepare(
            "INSERT INTO employee_profile_records (employee_id,kind,title,reference_value_id) SELECT ?,'skill',?,? WHERE NOT EXISTS (SELECT 1 FROM employee_profile_records WHERE employee_id=? AND kind='skill' AND reference_value_id=?)",
          )
          .bind(employeeId, label, id, employeeId, id),
      ),
      d1
        .prepare(
          "INSERT INTO audit_events (actor_email, impersonator_email,action,entity_type,entity_id,details) VALUES (?, ?,'employee.updated','employee',?,?)",
        )
        .bind(
          user.email,
          user.previewActorEmail ?? null,
          String(employeeId),
          `Updated ${firstName} ${lastName}`,
        ),
    ];
    if (employmentStateChanged) {
      statements.push(
        d1
          .prepare(
            "INSERT INTO employment_history (employee_id,effective_date,job_title,department,division,team,level,location,manager_id,employment_type,status,change_reason) SELECT id,?,?,?,?,?,?,?,?,?,?,? FROM employees WHERE id=?",
          )
          .bind(
            stateEffectiveDate,
            references.canonical.jobTitle,
            references.canonical.department,
            references.canonical.division,
            references.canonical.team,
            references.canonical.level,
            location,
            managerId,
            references.canonical.employmentType,
            status,
            changeReason || "Employment details changed",
            employeeId,
          ),
      );
    }
    if (updatePrivateDetails) {
      statements.push(
        d1
          .prepare(
            "INSERT INTO employee_private_details (employee_id,tax_code,contract_end_date,passport_number,passport_date,passport_authority,legal_entity_value_id,updated_by_email,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(employee_id) DO UPDATE SET tax_code=excluded.tax_code,contract_end_date=excluded.contract_end_date,passport_number=excluded.passport_number,passport_date=excluded.passport_date,passport_authority=excluded.passport_authority,legal_entity_value_id=excluded.legal_entity_value_id,updated_by_email=excluded.updated_by_email,updated_at=excluded.updated_at",
          )
          .bind(
            employeeId,
            parsed.data.taxCode === undefined
              ? (existingPrivateDetails?.taxCode ?? null)
              : parsed.data.taxCode || null,
            parsed.data.contractEndDate === undefined
              ? (existingPrivateDetails?.contractEndDate ?? null)
              : parsed.data.contractEndDate || null,
            parsed.data.passportNumber === undefined
              ? (existingPrivateDetails?.passportNumber ?? null)
              : parsed.data.passportNumber || null,
            parsed.data.passportDate === undefined
              ? (existingPrivateDetails?.passportDate ?? null)
              : parsed.data.passportDate || null,
            parsed.data.passportAuthority === undefined
              ? (existingPrivateDetails?.passportAuthority ?? null)
              : parsed.data.passportAuthority || null,
            legalEntityValueId,
            user.email,
            now,
          ),
        d1
          .prepare(
            "INSERT INTO audit_events (actor_email, impersonator_email,action,entity_type,entity_id,details) VALUES (?, ?,'employee.private_details_updated','employee',?,'Sensitive employment details updated')",
          )
          .bind(user.email, user.previewActorEmail ?? null, String(employeeId)),
      );
    }
    if (emailChanged) {
      statements.push(
        // Migrate mutable email-owned records in the same D1 transaction.
        // Historical actor/audit fields intentionally remain immutable.
        d1
          .prepare(
            "UPDATE notifications SET user_email=? WHERE user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(user_email)=lower(?)",
          )
          .bind(email, employeeId, current.email),
        d1
          .prepare(
            "UPDATE notification_outbox SET user_email=? WHERE user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(user_email)=lower(?)",
          )
          .bind(email, employeeId, current.email),
        d1
          .prepare(
            "UPDATE mobile_push_tokens SET user_email=? WHERE user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(user_email)=lower(?)",
          )
          .bind(email, employeeId, current.email),
        d1
          .prepare(
            "UPDATE game_scores SET user_email=? WHERE lower(user_email)=lower(?)",
          )
          .bind(email, current.email),
        d1
          .prepare(
            "UPDATE bug_reports SET reporter_email=? WHERE reporter_user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(reporter_email)=lower(?)",
          )
          .bind(email, employeeId, current.email),
        d1
          .prepare(
            "UPDATE announcement_dismissals SET user_email=? WHERE user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(user_email)=lower(?)",
          )
          .bind(email, employeeId, current.email),
        d1
          .prepare(
            "UPDATE announcement_comments SET user_email=? WHERE user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(user_email)=lower(?)",
          )
          .bind(email, employeeId, current.email),
        d1
          .prepare(
            "UPDATE announcement_reactions SET user_email=? WHERE user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(user_email)=lower(?)",
          )
          .bind(email, employeeId, current.email),
        d1
          .prepare(
            "UPDATE announcement_poll_responses SET user_email=? WHERE user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(user_email)=lower(?)",
          )
          .bind(email, employeeId, current.email),
        d1
          .prepare(
            "UPDATE one_on_one_plans SET facilitator_email=? WHERE lower(facilitator_email)=lower(?)",
          )
          .bind(email, current.email),
        d1
          .prepare(
            "UPDATE one_on_one_meetings SET facilitator_email=? WHERE lower(facilitator_email)=lower(?)",
          )
          .bind(email, current.email),
        d1
          .prepare(
            "UPDATE web_sessions SET revoked_at=? WHERE user_id=(SELECT id FROM users WHERE employee_id=?) AND revoked_at IS NULL",
          )
          .bind(now, employeeId),
        d1
          .prepare(
            "UPDATE client_sessions SET revoked_at=? WHERE (user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(user_email)=lower(?)) AND revoked_at IS NULL",
          )
          .bind(now, employeeId, current.email),
        d1
          .prepare(
            "DELETE FROM oauth_authorization_codes WHERE user_id=(SELECT id FROM users WHERE employee_id=?) OR lower(user_email)=lower(?)",
          )
          .bind(employeeId, current.email),
      );
    }
    await d1.batch(statements);
    await deleteRemovedSkillAttachments(removedSkillIds, user);
    const [employee] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId))
      .limit(1);

    return Response.json({ employee });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("UNIQUE")) {
      return Response.json(
        { error: "This email is already in use." },
        { status: 409 },
      );
    }
    if (message.includes("protected super administrator email cannot change")) {
      return Response.json(
        { error: "A protected super administrator email cannot be changed." },
        { status: 409 },
      );
    }
    return Response.json(
      { error: "Could not update the employee." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentUser();
  if (
    actor.isPreview ||
    actor.role !== "super_admin" ||
    actor.userId === null
  ) {
    return Response.json(
      { error: "Only a Super Admin can permanently remove an employee." },
      { status: 403 },
    );
  }
  const employeeId = Number((await params).id);
  if (!Number.isSafeInteger(employeeId) || employeeId <= 0) {
    return Response.json({ error: "Invalid employee id." }, { status: 400 });
  }
  const parsed = await parseJsonRequest(request, deleteErroneousEmployeeSchema);
  if (!parsed.ok) return parsed.response;

  const d1 = getD1();
  // The audit key ties the request to this profile, so a reused request id
  // can neither replay nor unlock the deletion of a different employee.
  const auditKey = employeeDeletionAuditKey(employeeId, parsed.data.requestId);
  const alreadyDeleted = async () =>
    Boolean(
      await d1
        .prepare(
          "SELECT 1 AS found FROM audit_events WHERE action='employee.permanently_deleted' AND entity_type='employee_deletion' AND entity_id=? AND actor_email=? AND NOT EXISTS (SELECT 1 FROM employees WHERE id=?) LIMIT 1",
        )
        .bind(auditKey, actor.email, employeeId)
        .first<{ found: number }>(),
    );
  if (await alreadyDeleted()) {
    return Response.json({ ok: true, replayed: true });
  }

  let assessment: Awaited<ReturnType<typeof assessEmployeeDeletion>>;
  try {
    assessment = await assessEmployeeDeletion(d1, employeeId);
  } catch {
    return Response.json(
      { error: "Could not verify employee dependencies. No data was changed." },
      { status: 500 },
    );
  }
  if (!assessment) {
    return Response.json({ error: "Employee not found." }, { status: 404 });
  }
  const { employee, employeeName, accounts } = assessment;
  const blocker = employeeDeletionBlocker({
    actorUserId: actor.userId,
    targetUserIds: accounts.map((account) => account.id),
    targetRoles: accounts.map((account) => account.role),
    protectedIdentity: assessment.protectedTarget,
    blockedReferenceCount: assessment.blockedReferenceCount,
    confirmationName: parsed.data.confirmationName,
    employeeName,
    confirmsErroneousTestRecord:
      parsed.data.confirmsErroneousTestRecord === true,
  });
  if (blocker) {
    return Response.json(
      {
        error: employeeDeletionError(blocker),
        ...(blocker === "linked_records"
          ? { blockingRecords: assessment.blockingRecords }
          : {}),
      },
      { status: blocker === "confirmation" ? 400 : 409 },
    );
  }

  // ?1 employee id, ?2 email, ?3 audit key, ?4 actor email; the audit
  // statement also takes the guard values ?5..?11.
  const shared = [employeeId, employee.email, auditKey, actor.email];
  try {
    const results = await d1.batch([
      d1
        .prepare(employeeDeletionAuditStatement(assessment.blockingReferences))
        .bind(
          ...shared,
          actor.userId,
          employee.employeeCode,
          employee.firstName,
          employee.lastName,
          accounts.length,
          JSON.stringify({
            employeeId,
            employeeCreatedAt: employee.createdAt,
            employeeStatus: employee.status,
            accountRoles: accounts.map((account) => account.role),
          }),
          new Date().toISOString(),
        ),
      ...employeeDeletionCleanupStatements.map((sqlText) =>
        d1.prepare(sqlText).bind(...shared),
      ),
    ]);
    if (Number(results.at(-1)?.meta?.changes ?? 0) !== 1) {
      // A concurrent identical request may have completed the deletion.
      if (await alreadyDeleted()) {
        return Response.json({ ok: true, replayed: true });
      }
      return Response.json(
        {
          error:
            "The employee record could not be safely removed. No data was changed.",
        },
        { status: 409 },
      );
    }
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    // Only foreign keys and deletion guards mean a record appeared meanwhile;
    // anything else is a defect and must not look like a business blocker.
    if (
      /FOREIGN KEY constraint failed|protected super administrator|append-only|are retained/i.test(
        message,
      )
    ) {
      return Response.json(
        {
          error:
            "This employee has linked HR, financial, document, asset, or shared business records and cannot be permanently deleted.",
        },
        { status: 409 },
      );
    }
    console.error("Employee deletion failed", {
      employeeId,
      message,
    });
    return Response.json(
      { error: "Could not safely remove the employee. No data was changed." },
      { status: 500 },
    );
  }
}

type EmploymentMutationInput =
  | ReturnType<typeof employmentChangeEmployeeSchema.parse>
  | ReturnType<typeof employmentCorrectionEmployeeSchema.parse>;

// Only the Contacts card fields; the rest of the row stays as it is.
async function updateContacts(
  employeeId: number,
  input: { workPhone?: string; phone?: string; address?: string },
  actorEmail: string,
  impersonatorEmail: string | null,
) {
  const db = getDb();
  const [current] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  if (!current)
    return Response.json({ error: "Employee not found." }, { status: 404 });
  const keep = (value: string | undefined, stored: string | null) =>
    value === undefined ? stored : value || null;
  const d1 = getD1();
  try {
    await d1.batch([
      d1
        .prepare(
          "UPDATE employees SET work_phone=?,phone=?,address=? WHERE id=?",
        )
        .bind(
          keep(input.workPhone, current.workPhone),
          keep(input.phone, current.phone),
          keep(input.address, current.address),
          employeeId,
        ),
      d1
        .prepare(
          "INSERT INTO audit_events (actor_email, impersonator_email,action,entity_type,entity_id,details) VALUES (?, ?,'employee.updated','employee',?,?)",
        )
        .bind(
          actorEmail,
          impersonatorEmail,
          String(employeeId),
          `Updated contacts of ${current.firstName} ${current.lastName}`,
        ),
    ]);
  } catch {
    return Response.json(
      { error: "Could not update the employee." },
      { status: 500 },
    );
  }
  return Response.json({ ok: true });
}

async function updateEmploymentFields(
  employeeId: number,
  input: EmploymentMutationInput,
  actorEmail: string,
  impersonatorEmail: string | null,
) {
  if (!Number.isInteger(employeeId) || employeeId <= 0)
    return Response.json({ error: "Invalid employee id." }, { status: 400 });

  const db = getDb();
  const [current] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  if (!current)
    return Response.json({ error: "Employee not found." }, { status: 404 });
  if (current.status === "inactive") {
    return Response.json(
      {
        error:
          "Inactive employees cannot be reactivated through generic profile updates.",
      },
      { status: 409 },
    );
  }
  if (input.managerId === employeeId) {
    return Response.json(
      { error: "A person cannot manage themselves." },
      { status: 400 },
    );
  }

  if ("employmentChange" in input) {
    const effectiveDate = input.effectiveDate;
    const { today } = getDateContext();
    if (effectiveDate < current.startDate || effectiveDate > today) {
      return Response.json(
        { error: "Choose an effective date between the start date and today." },
        { status: 400 },
      );
    }
    const history = await db
      .select()
      .from(employmentHistory)
      .where(eq(employmentHistory.employeeId, employeeId));
    const latestStateDate = latestEmploymentStateChangeDate(
      history,
      current.startDate,
    );
    const conflict = employmentChangeConflict({
      status: current.status,
      effectiveDate,
      latestStateChangeDate: latestStateDate,
    });
    if (conflict === "backdated") {
      return Response.json(
        {
          error:
            "The effective date cannot be earlier than the latest employment change.",
        },
        { status: 409 },
      );
    }
  }

  let references;
  try {
    references = await resolveEmployeeReferences({
      division: input.division,
      department: input.department,
      team: input.team,
      divisionUnitId: input.divisionUnitId,
      departmentUnitId: input.departmentUnitId,
      teamUnitId: input.teamUnitId,
      jobTitle: input.jobTitle,
      level: input.level,
      employmentType: input.employmentType || current.employmentType,
    });
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "Invalid profile data.",
      },
      { status: 400 },
    );
  }

  const changed = hasEmploymentStateChanged(current, {
    jobTitle: references.canonical.jobTitle,
    department: references.canonical.department,
    division: references.canonical.division,
    team: references.canonical.team,
    level: references.canonical.level,
    location: input.location,
    managerId: input.managerId,
    employmentType: references.canonical.employmentType,
    status: current.status,
  });
  if ("employmentChange" in input && !changed) {
    return Response.json(
      { error: "Change at least one employment field before saving." },
      { status: 409 },
    );
  }
  const [manager] = input.managerId
    ? await db
        .select({
          firstName: employees.firstName,
          lastName: employees.lastName,
        })
        .from(employees)
        .where(eq(employees.id, input.managerId))
        .limit(1)
    : [];
  const d1 = getD1();
  const statements = [
    d1
      .prepare(
        "UPDATE employees SET job_title=?,department=?,employment_type=?,manager_id=?,manager_name=?,division=?,team=?,level=?,location=?,division_unit_id=?,department_unit_id=?,team_unit_id=?,position_value_id=?,level_value_id=?,employment_type_id=? WHERE id=? AND status<>'inactive'",
      )
      .bind(
        references.canonical.jobTitle,
        references.canonical.department,
        references.canonical.employmentType,
        input.managerId,
        manager ? `${manager.firstName} ${manager.lastName}` : null,
        references.canonical.division,
        references.canonical.team,
        references.canonical.level,
        input.location,
        references.division.id,
        references.department.id,
        references.team?.id ?? null,
        references.position.id,
        references.level?.id ?? null,
        references.employmentType.id,
        employeeId,
      ),
  ];
  if ("employmentChange" in input) {
    statements.push(
      d1
        .prepare(
          "INSERT INTO employment_history (employee_id,effective_date,job_title,department,division,team,level,location,manager_id,employment_type,status,change_reason) SELECT id,?,?,?,?,?,?,?,?,?,?,? FROM employees WHERE id=? AND status<>'inactive'",
        )
        .bind(
          input.effectiveDate,
          references.canonical.jobTitle,
          references.canonical.department,
          references.canonical.division,
          references.canonical.team,
          references.canonical.level,
          input.location,
          input.managerId,
          references.canonical.employmentType,
          current.status,
          input.changeReason,
          employeeId,
        ),
    );
  }
  statements.push(
    d1
      .prepare(
        "INSERT INTO audit_events (actor_email,impersonator_email,action,entity_type,entity_id,details) VALUES (?,?,?,'employee',?,?)",
      )
      .bind(
        actorEmail,
        impersonatorEmail,
        "employmentChange" in input
          ? "employee.employment_changed"
          : "employee.employment_corrected",
        String(employeeId),
        "employmentChange" in input
          ? "Employment change recorded"
          : "Current employment details corrected",
      ),
  );

  try {
    const result = await d1.batch(statements);
    if (!result[0]?.meta?.changes) {
      return Response.json(
        {
          error:
            "Inactive employees cannot be reactivated through generic profile updates.",
        },
        { status: 409 },
      );
    }
    const [employee] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, employeeId))
      .limit(1);
    return Response.json({ employee });
  } catch {
    return Response.json(
      { error: "Could not update the employee's employment details." },
      { status: 500 },
    );
  }
}

// Attachments of skill rows the profile save removed. Only rows that are
// really gone: a row kept by a concurrent change keeps its file.
async function deleteRemovedSkillAttachments(
  recordIds: number[],
  user: CurrentUser,
) {
  if (!recordIds.length) return;
  const db = getDb();
  const remaining = new Set(
    (
      await db
        .select({ id: employeeProfileRecords.id })
        .from(employeeProfileRecords)
        .where(inArray(employeeProfileRecords.id, recordIds))
    ).map((row) => row.id),
  );
  const gone = recordIds.filter((id) => !remaining.has(id)).map(String);
  if (!gone.length) return;
  const files = await db
    .select({ id: storedFiles.id })
    .from(storedFiles)
    .where(
      and(
        eq(storedFiles.relatedEntityType, "employee_profile_record"),
        inArray(storedFiles.relatedEntityId, gone),
      ),
    );
  for (const file of files)
    await deleteStoredFile(file.id, user).catch(() => {});
}
