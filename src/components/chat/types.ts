import type { ChatMessage } from "@/server/actions/chat";

export type { ChatMessage };
export type Channel = { id: string; kind: string; name: string | null; directKey: string | null; lastMessageAt: string | null; unread: number };
export type Member = { id: string; name: string };
export const fileUrl = (id: string, dl = false) => `/api/chat/fichier/${id}${dl ? "?dl=1" : ""}`;
