import { getD1, getDb } from "@/db";
import { and, eq, notExists } from "drizzle-orm";
import { auditEvents, employeeDocumentFolders, storedFiles } from "@/db/schema";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { employeeDocumentFolderSchema } from "@/modules/files/contracts";
import { isUniqueConstraintError } from "@/modules/shared/database-errors";
import { parseJsonRequest } from "@/modules/shared/http";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; folderId: string }> },
) {
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  if (!access.managePeople) {
    return Response.json(
      { error: "People administration access required." },
      { status: 403 },
    );
  }
  const { id, folderId: rawFolderId } = await params;
  const employeeId = Number(id);
  const folderId = Number(rawFolderId);
  if (!Number.isInteger(employeeId) || !Number.isInteger(folderId)) {
    return Response.json({ error: "Invalid folder." }, { status: 400 });
  }
  const parsed = await parseJsonRequest(request, employeeDocumentFolderSchema);
  if (!parsed.ok) return parsed.response;
  const folderOfEmployee = and(
    eq(employeeDocumentFolders.id, folderId),
    eq(employeeDocumentFolders.employeeId, employeeId),
  );
  const [existing] = await getDb()
    .select({ id: employeeDocumentFolders.id })
    .from(employeeDocumentFolders)
    .where(folderOfEmployee)
    .limit(1);
  if (!existing) {
    return Response.json(
      { error: "Document folder not found." },
      { status: 404 },
    );
  }
  const { name, visibility } = parsed.data;
  const d1 = getD1();
  try {
    // One batch: files carry the folder's access level and downloads are
    // checked against it, so the two must never disagree.
    await d1.batch([
      d1
        .prepare(
          "UPDATE employee_document_folders SET name = ?, visibility = ? WHERE id = ? AND employee_id = ?",
        )
        .bind(name, visibility, folderId, employeeId),
      d1
        .prepare("UPDATE stored_files SET visibility = ? WHERE folder_id = ?")
        .bind(visibility, folderId),
      d1
        .prepare(
          "INSERT INTO audit_events(actor_email, impersonator_email, action, entity_type, entity_id, details) VALUES(?, ?, 'employee.document_folder_updated', 'employee', ?, ?)",
        )
        .bind(
          user.email,
          user.previewActorEmail ?? null,
          String(employeeId),
          `${name}: ${visibility}`,
        ),
    ]);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return Response.json(
        { error: "A folder with this name already exists." },
        { status: 409 },
      );
    }
    throw error;
  }
  const [folder] = await getDb()
    .select()
    .from(employeeDocumentFolders)
    .where(folderOfEmployee)
    .limit(1);
  return Response.json({ folder });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; folderId: string }> },
) {
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  if (!access.managePeople) {
    return Response.json(
      { error: "People administration access required." },
      { status: 403 },
    );
  }
  const { id, folderId: rawFolderId } = await params;
  const employeeId = Number(id);
  const folderId = Number(rawFolderId);
  if (!Number.isInteger(employeeId) || !Number.isInteger(folderId)) {
    return Response.json({ error: "Invalid folder." }, { status: 400 });
  }
  // Only empty folders: deleting one must never delete or orphan documents.
  // The emptiness check is part of the DELETE, so an upload cannot slip in.
  const [folder] = await getDb()
    .delete(employeeDocumentFolders)
    .where(
      and(
        eq(employeeDocumentFolders.id, folderId),
        eq(employeeDocumentFolders.employeeId, employeeId),
        notExists(
          getDb()
            .select({ id: storedFiles.id })
            .from(storedFiles)
            .where(eq(storedFiles.folderId, folderId)),
        ),
      ),
    )
    .returning();
  if (!folder) {
    const [exists] = await getDb()
      .select({ id: employeeDocumentFolders.id })
      .from(employeeDocumentFolders)
      .where(
        and(
          eq(employeeDocumentFolders.id, folderId),
          eq(employeeDocumentFolders.employeeId, employeeId),
        ),
      )
      .limit(1);
    return exists
      ? Response.json(
          { error: "Move or delete the documents in this folder first." },
          { status: 409 },
        )
      : Response.json({ error: "Document folder not found." }, { status: 404 });
  }
  await getDb()
    .insert(auditEvents)
    .values({
      actorEmail: user.email,
      impersonatorEmail: user.previewActorEmail ?? null,
      action: "employee.document_folder_deleted",
      entityType: "employee",
      entityId: String(employeeId),
      details: folder.name,
    });
  return Response.json({ ok: true });
}
