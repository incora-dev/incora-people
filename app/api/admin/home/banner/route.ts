import { getDb } from "@/db";
import { auditEvents } from "@/db/schema";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import {
  canManageHomeBanner,
  getHomeBannerFileIds,
} from "@/modules/dashboard/banner";
import {
  deleteStoredFile,
  storePrivateFile,
  validatePrivateImage,
} from "@/modules/files/storage";
import { applicationErrorResponse } from "@/modules/shared/application-error";

async function getManager() {
  const user = await getCurrentUser();
  if (!canManageHomeBanner(user)) {
    return {
      response: Response.json(
        { error: "Super Admin or HR Admin access required." },
        { status: 403 },
      ),
    } as const;
  }
  return { user } as const;
}

async function audit(user: CurrentUser, action: string, details: string) {
  await getDb()
    .insert(auditEvents)
    .values({
      actorEmail: user.email,
      impersonatorEmail: user.previewActorEmail ?? null,
      action,
      entityType: "home_banner",
      entityId: "home_banner",
      details,
    });
}

export async function POST(request: Request) {
  const context = await getManager();
  if ("response" in context) return context.response;
  const { user } = context;
  if (!user.employeeId) {
    return Response.json(
      { error: "Employee account required." },
      { status: 400 },
    );
  }
  const previous = await getHomeBannerFileIds();
  let stored: Awaited<ReturnType<typeof storePrivateFile>>;
  try {
    const file = validatePrivateImage((await request.formData()).get("image"));
    stored = await storePrivateFile({
      file,
      kind: "home_banner",
      category: "company",
      ownerEmployeeId: user.employeeId,
      user,
    });
  } catch (error) {
    return applicationErrorResponse(error);
  }
  // The new banner is saved first, so a failed upload keeps the old one.
  for (const id of previous) {
    await deleteStoredFile(id, user).catch(() => undefined);
  }
  await audit(user, "home_banner.updated", stored.originalName);
  return Response.json({
    banner: { id: stored.id, url: `/api/files/${stored.id}?preview=1` },
  });
}

export async function DELETE() {
  const context = await getManager();
  if ("response" in context) return context.response;
  const ids = await getHomeBannerFileIds();
  for (const id of ids) await deleteStoredFile(id, context.user);
  if (ids.length) await audit(context.user, "home_banner.removed", "");
  return Response.json({ ok: true });
}
