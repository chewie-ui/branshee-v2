import { TodoPage } from "@/server/todo-page";
import { appMetadata, appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Mes tâches · Tâches");

/** Mes tâches : celles qu'on m'a confiées, et celles que j'ai créées sans les confier à personne. */
export default async function Page({ searchParams }: { searchParams: Promise<{ terminees?: string }> }) {
  const t = await appT();
  return <TodoPage view="mine" title={t("Mes tâches")} showDone={!!(await searchParams).terminees} />;
}
