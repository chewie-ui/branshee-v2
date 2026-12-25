"use client";

import { PageError } from "@/components/app/page-error";

export default function AppError({ error }: { error: Error & { digest?: string } }) {
  return <PageError error={error} />;
}
