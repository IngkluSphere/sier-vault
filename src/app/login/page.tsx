import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "./login-form";

export const metadata = { title: "Masuk" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; loggedOut?: string; registered?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  const params = await searchParams;

  return (
    <AuthShell
      brandTitle="Selamat datang kembali"
      brandText="Masuk untuk mengelola arsip, memantau masa berlaku kontrak, dan menindaklanjuti peminjaman dokumen asli."
    >
      <LoginForm
        nextPath={params.next ?? "/dashboard"}
        loggedOut={params.loggedOut === "1"}
        registered={params.registered === "1"}
      />
    </AuthShell>
  );
}
