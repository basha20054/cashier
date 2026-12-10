import { getLang } from "@/lib/i18n-server";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  const lang = await getLang();
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex justify-center">
        <LanguageSwitcher lang={lang} compact />
      </div>
      <LoginForm lang={lang} />
    </main>
  );
}
