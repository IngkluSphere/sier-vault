import Link from "next/link";
import {
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCheck,
  CircleAlert,
  FileCheck2,
  FileClock,
  FileWarning,
  Handshake,
  MailCheck,
  ScanText,
  Undo2,
  UserCheck,
} from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  markAllNotificationsRead,
  markNotificationRead,
  openNotificationAction,
} from "@/lib/actions/notifications";
import { notificationTarget } from "@/lib/notifications";
import { formatDateTime, formatRelative } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = { title: "Notifikasi" };
export const dynamic = "force-dynamic";

const ICONS = {
  DOCUMENT_EXPIRING: CalendarClock,
  CONTRACT_OVERDUE: CircleAlert,
  BORROW_SUBMITTED: Handshake,
  BORROW_APPROVED: CheckCheck,
  BORROW_DUE_REMINDER: FileClock,
  BORROW_RETURNED: Undo2,
  OCR_SUCCESS: ScanText,
  OCR_FAILED: FileWarning,
  DOCUMENT_PENDING_VERIFICATION: FileCheck2,
  DOCUMENT_CHANGED: MailCheck,
  USER_REGISTRATION: UserCheck,
} as const;

function iconFor(type: string) {
  return ICONS[type as keyof typeof ICONS] ?? Bell;
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const onlyUnread = params.filter === "unread";

  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id, ...(onlyUnread ? { isRead: false } : {}) },
      orderBy: [{ isRead: "asc" }, { createdAt: "desc" }],
      take: 60,
    }),
    prisma.notification.count({ where: { userId: user.id, isRead: false } }),
  ]);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Notifikasi"
        description="Pengingat masa berlaku, status peminjaman, dan perubahan dokumen yang terkait dengan akun Anda."
        actions={
          unreadCount > 0 ? (
            <form action={markAllNotificationsRead}>
              <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
                <CheckCheck /> Tandai semua dibaca
              </button>
            </form>
          ) : undefined
        }
      />

      <div className="mb-4 flex items-center gap-1 rounded-lg border border-line bg-surface p-1 text-[12.5px] sm:w-fit">
        <Link
          href="/notifications"
          className={cn(
            "rounded-md px-3 py-1.5 font-medium transition-colors",
            !onlyUnread ? "bg-navy-900 text-white" : "text-muted hover:bg-navy-50",
          )}
        >
          Semua
        </Link>
        <Link
          href="/notifications?filter=unread"
          className={cn(
            "rounded-md px-3 py-1.5 font-medium transition-colors",
            onlyUnread ? "bg-navy-900 text-white" : "text-muted hover:bg-navy-50",
          )}
        >
          Belum dibaca
          {unreadCount > 0 ? (
            <span className="ml-1.5 rounded-full bg-danger/10 px-1.5 py-0.5 text-[10px] font-semibold text-danger">
              {unreadCount}
            </span>
          ) : null}
        </Link>
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={onlyUnread ? "Tidak ada notifikasi belum dibaca" : "Belum ada notifikasi"}
          description="Notifikasi dibuat otomatis ketika ada kontrak mendekati kedaluwarsa, pengajuan peminjaman, atau perubahan status dokumen."
        />
      ) : (
        <ul className="space-y-2">
          {notifications.map((notification) => {
            const Icon = iconFor(notification.type);
            const target = notificationTarget(
              notification.entityType,
              notification.entityId,
              user.role,
            );

            return (
              <li key={notification.id}>
                <Card
                  className={cn(
                    "animate-fade-up transition-colors",
                    !notification.isRead
                      ? "border-navy-200 bg-white"
                      : "bg-surface/70",
                  )}
                >
                  <CardContent className="flex gap-3 p-4">
                    <span
                      className={cn(
                        "mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg",
                        notification.isRead
                          ? "bg-slate-50 text-slate-500"
                          : "bg-sky-50 text-sky-700",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[13px] font-semibold text-navy-900">
                          {notification.title}
                        </p>
                        {!notification.isRead ? (
                          <Badge variant="info" className="px-1.5 text-[10px]">
                            Baru
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                        {notification.message}
                      </p>
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        {formatDateTime(notification.createdAt)} ·{" "}
                        {formatRelative(notification.createdAt)}
                      </p>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {target ? (
                          <form action={openNotificationAction}>
                            <input type="hidden" name="id" value={notification.id} />
                            <button
                              type="submit"
                              className={buttonVariants({ size: "sm" })}
                            >
                              {target.label} <ArrowRight className="size-3.5" />
                            </button>
                          </form>
                        ) : null}

                        {!notification.isRead ? (
                          <form action={markNotificationRead}>
                            <input type="hidden" name="id" value={notification.id} />
                            <button
                              type="submit"
                              className={buttonVariants({ variant: "outline", size: "sm" })}
                            >
                              Tandai dibaca
                            </button>
                          </form>
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
