import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Daftar Akun" };

export default function RegisterPage() {
  return (
    <AuthShell
      brandTitle="Selamat datang di SIER-Vault"
      brandText="Daftar akun untuk mengakses arsip fisik dan digital perusahaan. Pendaftaran diperiksa Admin Kearsipan sebelum akun aktif."
    >
      <RegisterForm />
    </AuthShell>
  );
}
