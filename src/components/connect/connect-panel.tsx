"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Code2, Copy, ExternalLink, KeyRound, Mail, Plus, Send, ShoppingBag, CalendarDays, Trash2, WandSparkles, Webhook } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EditRow, LinkRow, Rows } from "@/components/settings/rows";
import { Field, Input } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { cn } from "@/lib/cn";
import { EVENTS, SCOPES, type Scope, type WebhookEvent } from "@/lib/connect-meta";
import { createApiKey, createWebhook, deleteWebhook, revokeApiKey, testWebhook } from "@/server/actions/connect";
import { useT } from "@/components/app-locale";

type Res = { ok: boolean; message?: string; error?: string; secret?: string };
type Key = { id: string; name: string; prefix: string; scopes: string[]; lastUsedAt: string | null; revokedAt: string | null; createdAt: string };
type Hook = { id: string; url: string; events: string[]; lastStatus: number | null; lastError: string | null; lastAt: string | null };
type Delivery = { id: string; webhookId: string; event: string; status: string; attempts: number; lastError: string | null; createdAt: string };

const resize = `<script>
(function(){
  window.addEventListener('message',function(e){
    if(!e.data)return;
    var fr=document.getElementsByTagName('iframe'),f=null;
    for(var i=0;i<fr.length;i++){if(fr[i].contentWindow===e.source){f=fr[i];break;}}
    if(!f)return;
    if(e.data.type==='branshee-resize'){
      f.style.height=Math.min(e.data.height+24,4000)+'px';
      try{e.source.postMessage({type:'branshee-wheel-ready'},'*');}catch(x){}
      return;
    }
    if(e.data.type==='branshee-wheel'){
      var d=e.data.deltaY;
      if(e.data.deltaMode===1)d*=16;else if(e.data.deltaMode===2)d*=window.innerHeight;
      var L=window.lenis||window.locomotiveScroll||window.smoothScroll;
      if(L&&typeof L.scrollTo==='function'&&typeof L.targetScroll==='number')L.scrollTo(L.targetScroll+d);
      else window.scrollBy(0,d);
    }
  });
})();
</script>`;

function CopyBlock({ code, label }: { code: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="overflow-hidden rounded-2xl bg-zinc-950">
      <div className="flex items-center justify-end border-b border-white/10 px-2 py-1.5">
        <button type="button" onClick={() => { navigator.clipboard?.writeText(code).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => {}); }} className="inline-flex h-8 items-center gap-1 rounded-md bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20" aria-label={`Copier : ${label}`}>
          {done ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}{done ? "Copié" : "Copier"}
        </button>
      </div>
      <pre className="max-h-48 overflow-auto p-3 text-xs leading-relaxed text-zinc-100"><code>{code}</code></pre>
    </div>
  );
}

/** Une seule fois : la clé ou le secret qui vient d'être créé, à copier tout de suite. */
function SecretOnce({ value, onClose }: { value: string; onClose: () => void }) {
  const t = useT();
  return (
    <div className="space-y-2 rounded-lg border border-warning/40 bg-warning-soft p-4" role="status">
      <p className="text-sm font-medium text-warning">{t("À copier maintenant : il ne sera plus jamais affiché.")}</p>
      <CopyBlock code={value} label="secret" />
      <p className="text-xs text-muted">{t("Gardez-le sur le serveur de votre site (variable d'environnement), jamais dans le code de vos pages ni dans un e-mail.")}</p>
      <Button size="sm" variant="secondary" onClick={onClose}>{t("C'est copié")}</Button>
    </div>
  );
}

export function ConnectPanel({ origin, slug, shopEnabled, keys, hooks, deliveries, timezone }: { origin: string; slug: string; shopEnabled: boolean; keys: Key[]; hooks: Hook[]; deliveries: Delivery[]; timezone: string }) {
  const t = useT();
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [secret, setSecret] = useState<{ kind: "key" | "hook"; value: string } | null>(null);
  const [keyName, setKeyName] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["rdv", "contacts", "business"]);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<WebhookEvent[]>(["appointment.created", "appointment.cancelled", "contact.created"]);
  const [revoke, setRevoke] = useState<Key | null>(null);
  const [del, setDel] = useState<Hook | null>(null);
  const [pending, start] = useTransition();
  const fmt = new Intl.DateTimeFormat("fr-BE", { timeZone: timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const run = (fn: () => Promise<Res>, after?: (r: Res) => void) =>
    start(async () => {
      const r: Res = await fn().catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? t("Fait.")) : (r.error ?? t("Action impossible.")) });
      if (r.ok) after?.(r);
      router.refresh();
    });
  const formUrl = `${origin}/formulaire/${slug}`;
  const shopUrl = `${origin}/boutique/${slug}`;
  const active = keys.filter((k) => !k.revokedAt);
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const note = msg ? <p className={cn("rounded-2xl px-4 py-3 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null;
  const how = <p className="text-base text-muted">{t("Copiez le code, puis collez-le dans un bloc « HTML » ou « Code » de votre site (WordPress, Wix, Webador, Squarespace, Shopify…).")}</p>;

  return (
    <div className="space-y-6">
      <Rows title={t("Ajouter Skydev à votre site")}>
        <LinkRow href="/app/page-de-reservation/partager" icon={<CalendarDays />} title={t("Prise de rendez-vous")} value={t("Vos clients réservent sans quitter votre site")} />
        <EditRow wide id="formulaire" icon={<Mail />} title={t("Formulaire de contact")} value={t("Les messages arrivent dans Clients et par e-mail")}>
          <div className="space-y-4">
            {how}
            <CopyBlock label="formulaire de contact" code={`<iframe src="${formUrl}" style="width:100%;height:560px;border:0;" title="${t("Formulaire de contact")}" loading="lazy"></iframe>\n${resize}`} />
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <a href={formUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover">{t("Voir le formulaire")}<ExternalLink className="size-3.5" aria-hidden="true" /></a>
              <span>{t("Couleur : ajoutez")} <code>?couleur=%23e11d48</code> {t("à l'adresse. Protégé contre les robots et le spam.")}</span>
            </p>
          </div>
        </EditRow>
        {shopEnabled ? (
          <EditRow wide id="boutique" icon={<ShoppingBag />} title={t("Boutique en ligne")} value={t("Vos produits, le panier et le paiement")}>
            <div className="space-y-4">
              {how}
                <CopyBlock label="bouton boutique" code={`<a href="${shopUrl}" target="_blank" rel="noopener" style="display:inline-block;padding:13px 22px;border-radius:10px;background:#4f46e5;color:#fff;font-weight:600;text-decoration:none;">${t("Voir la boutique")}</a>`} />
                <CopyBlock label="boutique dans la page" code={`<iframe src="${shopUrl}" style="width:100%;height:900px;border:0;" title="${t("Boutique en ligne")}" loading="lazy" allow="payment"></iframe>`} />
            </div>
          </EditRow>
        ) : <LinkRow href="/app/boutique/reglages" icon={<ShoppingBag />} title={t("Boutique en ligne")} value={t("Ouvrez d'abord votre boutique")} />}
      </Rows>

      <Rows title={t("Pour votre développeur")}>
        <EditRow wide id="cles" icon={<KeyRound />} title={t("Clés API")} value={active.length ? (active.length > 1 ? t("{n} clés actives", { n: active.length }) : t("1 clé active")) : t("Aucune clé")}>
          <div className="space-y-5">
            <p className="text-base text-muted">{t("Une clé par site. Elle s'utilise uniquement côté serveur : Skydev refuse une clé envoyée depuis un navigateur.")}</p>
            {note}
            {secret?.kind === "key" ? <SecretOnce value={secret.value} onClose={() => setSecret(null)} /> : null}
            {active.length ? (
              <ul className="divide-y divide-border rounded-2xl bg-surface-muted px-1">
                {active.map((k) => (
                  <li key={k.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                    <KeyRound className="size-4 text-muted" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{k.name} <code className="ml-1 text-sm text-muted">{k.prefix}…</code></span>
                      <span className="block text-sm text-muted">{k.scopes.map((s) => SCOPES[s as Scope]?.label ?? s).join(" · ")} · {k.lastUsedAt ? `utilisée le ${fmt.format(new Date(k.lastUsedAt))}` : t("jamais utilisée")}</span>
                    </span>
                    <Button size="sm" variant="ghost" className="text-danger" onClick={() => setRevoke(k)}>Révoquer</Button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">{t("Aucune clé pour l'instant.")}</p>}
            <div className="space-y-3 border-t border-border pt-5">
              <Field label={t("Nom de la clé")} htmlFor="key-name"><Input id="key-name" value={keyName} onChange={(e) => setKeyName(e.target.value)} maxLength={60} placeholder={t("Ex. : Site vitrine")} /></Field>
              <fieldset>
                <legend className="text-sm font-medium">{t("Ce que le site peut faire")}</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {(Object.keys(SCOPES) as Scope[]).map((s) => (
                    <label key={s} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm", scopes.includes(s) ? "border-accent bg-accent-soft" : "border-border")}>
                      <input type="checkbox" checked={scopes.includes(s)} onChange={() => setScopes((l) => toggle(l, s))} className="mt-0.5 size-4" />
                      <span><span className="block font-medium">{SCOPES[s].label}</span><span className="block text-sm text-muted">{SCOPES[s].desc}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <Button loading={pending} icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => run(() => createApiKey(keyName, scopes), (r) => { if (r.secret) setSecret({ kind: "key", value: r.secret }); setKeyName(""); })}>{t("Créer la clé")}</Button>
            </div>
          </div>
        </EditRow>
        <EditRow wide id="webhooks" icon={<Webhook />} title="Webhooks" value={hooks.length ? (hooks.length > 1 ? t("{n} adresses prévenues", { n: hooks.length }) : t("1 adresse prévenue")) : t("Prévenir votre site en direct")}>
          <div className="space-y-5">
            <p className="text-base text-muted">{t("Skydev prévient votre site en direct (nouveau rendez-vous, annulation, commande, message). Chaque envoi est signé : votre site vérifie qu'il vient bien de Skydev.")}</p>
            {note}
            {secret?.kind === "hook" ? <SecretOnce value={secret.value} onClose={() => setSecret(null)} /> : null}
            {hooks.length ? (
              <ul className="divide-y divide-border rounded-2xl bg-surface-muted px-1">
                {hooks.map((h) => {
                  const last = deliveries.filter((d) => d.webhookId === h.id).slice(0, 5);
                  return (
                    <li key={h.id} className="space-y-2 px-3 py-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <Webhook className="size-4 text-muted" aria-hidden="true" />
                        <code className="min-w-0 flex-1 truncate text-xs">{h.url}</code>
                        {h.lastAt ? (h.lastError ? <Badge tone="danger">Échec</Badge> : <Badge tone="success">OK</Badge>) : <Badge>{t("Pas encore utilisé")}</Badge>}
                        <Button size="sm" variant="secondary" loading={pending} icon={<Send className="size-4" aria-hidden="true" />} onClick={() => run(() => testWebhook(h.id))}>Tester</Button>
                        <button type="button" onClick={() => setDel(h)} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger" aria-label={t("Supprimer ce webhook")}><Trash2 className="size-4" aria-hidden="true" /></button>
                      </div>
                      <p className="text-sm text-muted">{h.events.map((e) => EVENTS[e as WebhookEvent] ?? e).join(" · ")}{h.lastAt ? ` · dernier envoi ${fmt.format(new Date(h.lastAt))}${h.lastError ? ` : ${h.lastError}` : ""}` : ""}</p>
                      {last.length ? (
                        <ul className="space-y-0.5 text-sm text-muted">
                          {last.map((d) => <li key={d.id}>{fmt.format(new Date(d.createdAt))} · {d.event} · {d.status === "sent" ? "reçu" : d.status === "failed" ? `échec${d.lastError ? ` (${d.lastError})` : ""}` : `nouvel essai prévu (${d.attempts} essai${d.attempts > 1 ? "s" : ""})`}</li>)}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <div className="space-y-3 border-t border-border pt-5">
              <Field label={t("Adresse de votre site qui reçoit les événements")} htmlFor="hook-url" hint="https uniquement, sur votre nom de domaine."><Input id="hook-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={500} placeholder="https://monsite.be/api/skydev" /></Field>
              <fieldset>
                <legend className="text-sm font-medium">Événements</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(Object.keys(EVENTS) as WebhookEvent[]).map((e) => (
                    <label key={e} className={cn("inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm", events.includes(e) ? "border-accent bg-accent-soft" : "border-border")}>
                      <input type="checkbox" checked={events.includes(e)} onChange={() => setEvents((l) => toggle(l, e))} className="size-4" />{EVENTS[e]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Button loading={pending} icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => run(() => createWebhook(url, events), (r) => { if (r.secret) setSecret({ kind: "hook", value: r.secret }); setUrl(""); })}>{t("Ajouter le webhook")}</Button>
            </div>
          </div>
        </EditRow>
        <LinkRow external href="/developpeurs" icon={<Code2 />} title={t("Documentation de l'API")} value={t("Prestations, créneaux, produits et avis avec votre propre design")} />
      </Rows>

      <Rows>
        <LinkRow href="/app/sur-mesure" icon={<WandSparkles />} title={t("Nous le faisons pour vous")} value={t("Pas de site, ou besoin d'un branchement : demandez-nous")} />
      </Rows>

      <ConfirmDialog open={!!revoke} title={`Révoquer « ${revoke?.name ?? ""} » ?`} confirmLabel="Révoquer" danger loading={pending} onCancel={() => setRevoke(null)} onConfirm={() => revoke && run(() => revokeApiKey(revoke.id), () => { setRevoke(null); setSecret(null); })}>
        {t("Le site qui utilise cette clé ne pourra plus rien lire ni envoyer, immédiatement. C'est définitif : il faudra créer une nouvelle clé.")}
      </ConfirmDialog>
      <ConfirmDialog open={!!del} title={t("Supprimer ce webhook ?")} confirmLabel="Supprimer" danger loading={pending} onCancel={() => setDel(null)} onConfirm={() => del && run(() => deleteWebhook(del.id), () => setDel(null))}>
        {t("Votre site ne sera plus prévenu des nouveaux événements.")}
      </ConfirmDialog>
    </div>
  );
}
