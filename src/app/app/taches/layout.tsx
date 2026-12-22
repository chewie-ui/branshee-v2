import type { ReactNode } from "react";
import { TodoLive } from "@/components/todos/todo-live";

export default function Layout({ children }: { children: ReactNode }) {
  return <><TodoLive />{children}</>;
}
