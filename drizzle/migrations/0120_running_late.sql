-- Retard annoncé aux clients. Valable seulement si « late_for » est encore l'heure du rendez-vous (déplacé = effacé).
ALTER TABLE "appointments" ADD COLUMN "late_minutes" integer;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "late_for" timestamp with time zone;
