import { FILE_ACCEPT } from "@/lib/chat";

/** Fichiers joints à une tâche : règles communes à l'écran et au serveur. */
export type TaskKind = "todo" | "project";
export type TaskFile = { id: string; name: string; mime: string; size: number; by: string | null; canDelete: boolean };
export const MAX_TASK_FILES = 20;
export const TASK_ACCEPT = `image/*,${FILE_ACCEPT}`;
export const isImage = (mime: string) => mime.startsWith("image/");
export const isPdfMime = (mime: string) => mime === "application/pdf";
