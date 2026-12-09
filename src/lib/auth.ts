import "server-only";
import { redirect } from "next/navigation";
import { getSessionUser, type SessionUser } from "@/lib/session";
import { userCan, type Permission } from "@/lib/permissions";

/** For pages and server actions: not signed in -> login. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/** For pages and server actions: lacking permission -> back home with a notice (or /admin/users for SUPER_ADMIN). */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!userCan(user, permission)) redirect(user.role === "SUPER_ADMIN" ? "/admin/users" : "/?denied=1");
  return user;
}

/** Allowed if the user has at least one of the permissions. */
export async function requireAnyPermission(permissions: Permission[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!permissions.some((p) => userCan(user, p))) redirect(user.role === "SUPER_ADMIN" ? "/admin/users" : "/?denied=1");
  return user;
}

/** For API route handlers: returns a user or a ready 401/403 JSON response. */
export async function apiAuthorize(permission: Permission): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthenticated" }, { status: 401 });
  if (!userCan(user, permission)) return Response.json({ error: "forbidden" }, { status: 403 });
  return user;
}
