/** Lien remplacé ou borne éteinte : un message clair plutôt qu'une page d'erreur. */
export function KioskOff() {
  return (
    <main data-look="sky" data-shop className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 text-center">
      <h1 className="text-3xl font-bold tracking-tight">Cette borne est éteinte</h1>
      <p className="mt-3 max-w-md text-lg text-muted">Commandez au comptoir. Le responsable retrouve le lien de la borne dans Skydev, application Commandes.</p>
    </main>
  );
}
