import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { announcements, auditEvents } from "@/db/schema";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { canEditAnnouncement } from "@/modules/announcements/managers";
import { parseJsonRequest } from "@/modules/shared/http";

/** Pins or unpins an announcement without touching its other fields. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json(
      { error: "Invalid announcement id." },
      { status: 400 },
    );
  }
  if (!(await canEditAnnouncement(user, access, id))) {
    return Response.json(
      { error: "You can edit only your own announcements." },
      { status: 403 },
    );
  }
  const parsed = await parseJsonRequest(
    request,
    z.object({ pinned: z.boolean() }),
  );
  if (!parsed.ok) return parsed.response;
  const db = getDb();
  const [announcement] = await db
    .update(announcements)
    .set({ pinned: parsed.data.pinned })
    // Archived announcements stay as they are and read as not found.
    .where(and(eq(announcements.id, id), eq(announcements.active, true)))
    .returning({ id: announcements.id, pinned: announcements.pinned });
  if (!announcement) {
    return Response.json({ error: "Announcement not found." }, { status: 404 });
  }
  await db.insert(auditEvents).values({
    actorEmail: user.email,
    impersonatorEmail: user.previewActorEmail ?? null,
    action: parsed.data.pinned ? "pin" : "unpin",
    entityType: "announcement",
    entityId: String(id),
  });
  return Response.json({ announcement });
}
