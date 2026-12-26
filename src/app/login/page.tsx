import { getLang } from "@/lib/i18n-server";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  const lang = await getLang();
  return (
    <main className="ck-auth flex min-h-dvh flex-col items-center justify-center p-5">
      <div className="ck-stack w-full max-w-sm" style={{ gap: 16 }}>
      <div className="flex justify-center">
        <LanguageSwitcher lang={lang} compact />
      </div>
      <LoginForm lang={lang} />
      </div>
    </main>
  );
}
