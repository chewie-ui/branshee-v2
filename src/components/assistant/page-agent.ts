"use client";

/**
 * Outils d'écran de l'assistant (mode « Piloter ») : ils agissent dans la page affichée, sous les yeux de la
 * personne. Lire, remplir et naviguer sont libres ; enregistrer / envoyer / supprimer passent par sa validation ;
 * paiements, remboursements et mots de passe sont refusés.
 */

const MAX_FIELDS = 70;
const MAX_BUTTONS = 70;
const MAX_TEXT = 2500;

const visible = (el: Element) => {
  const h = el as HTMLElement;
  if (h.closest("[data-ai-ignore]")) return false;
  if (h.closest("[hidden],[aria-hidden='true']")) return false;
  const st = getComputedStyle(h);
  if (st.visibility === "hidden" || st.display === "none") return false;
  return h.getClientRects().length > 0;
};
const clean = (t: string | null | undefined, max = 80) => (t ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Zone de travail : la fenêtre (dialogue) ouverte s'il y en a une, sinon le contenu principal. */
function root(): HTMLElement {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>("[role=dialog],dialog[open]")).filter((d) => visible(d));
  return dialogs[dialogs.length - 1] ?? document.querySelector<HTMLElement>("main") ?? document.body;
}

function labelOf(el: HTMLElement): string {
  const aria = el.getAttribute("aria-label");
  if (aria) return clean(aria);
  const by = el.getAttribute("aria-labelledby");
  if (by) {
    const t = by.split(/\s+/).map((id) => document.getElementById(id)?.innerText ?? "").join(" ");
    if (clean(t)) return clean(t);
  }
  if (el.id) {
    const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (l && clean((l as HTMLElement).innerText)) return clean((l as HTMLElement).innerText);
  }
  const wrap = el.closest("label");
  if (wrap && clean(wrap.innerText)) return clean(wrap.innerText);
  const ph = el.getAttribute("placeholder");
  if (ph) return clean(ph);
  // Texte juste avant le champ (ligne d'un tableau, intitulé voisin).
  const row = el.closest("tr,li,[class*='grid'],[class*='flex']");
  if (row) {
    const t = clean((row as HTMLElement).innerText, 60);
    if (t) return t;
  }
  return clean(el.getAttribute("name")) || "(sans libellé)";
}

let refs = new Map<string, HTMLElement>();

export type PageSnapshot = {
  page: string;
  titre: string;
  fenetre: boolean;
  texte: string;
  champs: { repere: string; type: string; libelle: string; valeur: string; choix?: string[]; desactive?: boolean }[];
  boutons: { repere: string; libelle: string; lien?: string }[];
};

/** lire_page : ce que la personne voit, avec des repères stables jusqu'à la prochaine lecture. */
export function readPage(): PageSnapshot {
  document.querySelectorAll("[data-ai-ref]").forEach((e) => e.removeAttribute("data-ai-ref"));
  refs = new Map();
  const r = root();
  const champs: PageSnapshot["champs"] = [];
  const boutons: PageSnapshot["boutons"] = [];
  let n = 0;
  const fields = r.querySelectorAll<HTMLElement>("input,textarea,select,[role=switch],[role=checkbox]:not(input)");
  for (const el of Array.from(fields)) {
    if (champs.length >= MAX_FIELDS) break;
    const input = el as HTMLInputElement;
    const type = el.tagName === "SELECT" ? "liste" : el.tagName === "TEXTAREA" ? "texte long" : el.getAttribute("role") === "switch" ? "interrupteur" : el.getAttribute("role") === "checkbox" ? "case" : input.type || "text";
    if (["hidden", "submit", "button", "reset", "image", "file"].includes(type) || !visible(el)) continue;
    const ref = `c${++n}`;
    el.setAttribute("data-ai-ref", ref);
    refs.set(ref, el);
    let valeur = "";
    if (type === "password") valeur = "(masqué)";
    else if (type === "checkbox" || type === "radio") valeur = input.checked ? "oui" : "non";
    else if (type === "interrupteur" || type === "case") valeur = el.getAttribute("aria-checked") === "true" ? "oui" : "non";
    else if (el.tagName === "SELECT") valeur = clean((el as HTMLSelectElement).selectedOptions[0]?.text);
    else valeur = clean(input.value, 200);
    champs.push({
      repere: ref,
      type: type === "checkbox" ? "case" : type,
      libelle: labelOf(el),
      valeur,
      ...(el.tagName === "SELECT" ? { choix: Array.from((el as HTMLSelectElement).options).slice(0, 30).map((o) => clean(o.text, 40)) } : {}),
      ...(input.disabled || el.getAttribute("aria-disabled") === "true" ? { desactive: true } : {}),
    });
  }
  const clickables = r.querySelectorAll<HTMLElement>("button,a[href],[role=button],[role=tab],[role=menuitem],[role=combobox]");
  for (const el of Array.from(clickables)) {
    if (boutons.length >= MAX_BUTTONS) break;
    if (!visible(el) || el.matches("[role=switch],[role=checkbox]")) continue;
    const libelle = clean(el.getAttribute("aria-label") || el.innerText || el.getAttribute("title"), 60);
    if (!libelle) continue;
    const ref = `b${++n}`;
    el.setAttribute("data-ai-ref", ref);
    refs.set(ref, el);
    const href = el.tagName === "A" ? (el as HTMLAnchorElement).getAttribute("href") ?? undefined : undefined;
    boutons.push({ repere: ref, libelle, ...(href ? { lien: href } : {}) });
  }
  const h1 = r.querySelector("h1,h2");
  return {
    page: location.pathname + location.search,
    titre: clean((h1 as HTMLElement | null)?.innerText ?? document.title, 100),
    fenetre: r !== document.querySelector("main") && r !== document.body,
    texte: clean(r.innerText, MAX_TEXT),
    champs,
    boutons,
  };
}

const flash = (el: HTMLElement) => {
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  const prev = el.style.outline;
  const prevOff = el.style.outlineOffset;
  el.style.outline = "3px solid var(--color-accent, #4f46e5)";
  el.style.outlineOffset = "2px";
  setTimeout(() => { el.style.outline = prev; el.style.outlineOffset = prevOff; }, 1600);
};
const yes = (v: string) => /^(oui|yes|true|1|on|activ|coch)/i.test(v.trim());

/** Valeur posée « comme au clavier » pour que React voie le changement. */
function setNative(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, v: string) {
  const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export type FillResult = { ok: true; champ: string; avant: string; apres: string } | { erreur: string };

/** Interrupteurs et cases : souvent enregistrés dès le clic dans Skydev, donc validés par la personne. */
export function isToggle(ref: string) {
  const el = refs.get(ref);
  if (!el) return null;
  const input = el as HTMLInputElement;
  return input.type === "checkbox" || input.type === "radio" || el.matches("[role=switch],[role=checkbox]") ? { label: labelOf(el), now: input.type === "checkbox" || input.type === "radio" ? input.checked : el.getAttribute("aria-checked") === "true" } : null;
}

/** remplir : change un champ (rien n'est enregistré). */
export function fillField(ref: string, value: string): FillResult {
  const el = refs.get(ref);
  if (!el || !el.isConnected) return { erreur: "Repère inconnu : relisez la page (lire_page)." };
  const label = labelOf(el);
  const input = el as HTMLInputElement;
  if (input.type === "password" || /mot de passe|password/i.test(label)) return { erreur: "Les mots de passe se changent par la personne elle-même." };
  if (input.disabled || el.getAttribute("aria-disabled") === "true") return { erreur: "Ce champ est désactivé." };
  flash(el);
  const v = String(value ?? "").slice(0, 4000);
  if (input.type === "checkbox" || input.type === "radio" || el.matches("[role=switch],[role=checkbox]")) {
    const now = input.type === "checkbox" || input.type === "radio" ? input.checked : el.getAttribute("aria-checked") === "true";
    if (now !== yes(v)) el.click();
    return { ok: true, champ: label, avant: now ? "oui" : "non", apres: yes(v) ? "oui" : "non" };
  }
  if (el.tagName === "SELECT") {
    const s = el as HTMLSelectElement;
    const before = clean(s.selectedOptions[0]?.text);
    const opt = Array.from(s.options).find((o) => o.value === v || clean(o.text).toLowerCase() === v.toLowerCase()) ?? Array.from(s.options).find((o) => clean(o.text).toLowerCase().includes(v.toLowerCase()));
    if (!opt) return { erreur: `Choix introuvable. Choix possibles : ${Array.from(s.options).map((o) => clean(o.text, 30)).join(", ")}` };
    setNative(s, opt.value);
    return { ok: true, champ: label, avant: before, apres: clean(opt.text) };
  }
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    const before = clean(input.value, 200);
    input.focus();
    setNative(input, v);
    return { ok: true, champ: label, avant: before, apres: clean(input.value, 200) };
  }
  return { erreur: "Ce champ ne peut pas être rempli automatiquement." };
}

const FORBIDDEN = /pay(er|ez|ement)|paie|rembours|encaiss|virement|pr[ée]l[èe]vement|carte bancaire|mot de passe|password|stripe|abonnez|souscri/i;
const CONFIRM = /enregistr|sauvegard|valid|confirm|cr[ée]er|envoy|publi|supprim|effac|retir|archiv|d[ée]sactiv|activer|bloqu|r[ée]sili|annuler l|[ée]mettre|import|invit|termin|appliqu|mettre [àa] jour|marquer|cl[ôo]tur|signer|r[ée]initialis|vider|fusionn|mettre en ligne|hors ligne/i;
const DANGER = /supprim|effac|r[ée]sili|retir|bloqu|d[ée]sactiv|envoy|[ée]mettre|invit|vider|fusionn|cl[ôo]tur|r[ée]voqu|webhook|cl[ée] api/i;
/** Boutons qui ne font que naviguer ou afficher (jamais d'écriture) : libres. */
const FREE = /^(fermer|annuler|retour|pr[ée]c[ée]dent|suivant|voir( plus| tout| moins)?|afficher|masquer|plus|moins|ouvrir|d[ée]plier|replier|aujourd'hui|semaine|mois|jour|liste|rechercher|filtrer|trier|menu|aide)\b/i;

export type ClickPlan = { el: HTMLElement; label: string; mode: "free" | "confirm" | "forbidden"; danger: boolean } | { erreur: string };

/** cliquer : ce que le clic demande (libre, validation, interdit). */
export function planClick(ref: string): ClickPlan {
  const el = refs.get(ref);
  if (!el || !el.isConnected) return { erreur: "Repère inconnu : relisez la page (lire_page)." };
  const label = clean(el.getAttribute("aria-label") || el.innerText || el.getAttribute("title"), 60) || "bouton";
  if (el.tagName === "A") {
    const href = (el as HTMLAnchorElement).getAttribute("href") ?? "";
    if (!href.startsWith("/") || href.startsWith("//")) return { erreur: "Lien externe : la personne l'ouvre elle-même." };
  }
  if (FORBIDDEN.test(label)) return { el, label, mode: "forbidden", danger: true };
  const submit = el.tagName === "BUTTON" && ((el as HTMLButtonElement).type === "submit" || (!el.getAttribute("type") && !!el.closest("form")));
  // Par défaut, un bouton peut écrire (« Ajouter le webhook », « Révoquer », « Accepter »…) : il demande la validation.
  // Restent libres : les liens internes, les onglets, les menus qui s'ouvrent, et les boutons de navigation connus.
  const navigates = el.tagName === "A" || el.getAttribute("role") === "tab" || el.hasAttribute("aria-expanded") || el.hasAttribute("aria-haspopup") || FREE.test(label);
  const confirm = CONFIRM.test(label) || submit || !navigates;
  return { el, label, mode: confirm ? "confirm" : "free", danger: DANGER.test(label) };
}

export async function doClick(el: HTMLElement) {
  flash(el);
  await new Promise((r) => setTimeout(r, 350));
  el.click();
  await new Promise((r) => setTimeout(r, 1200));
  return { ok: true, page: location.pathname + location.search };
}

/** Attend qu'une navigation interne soit affichée. */
export async function waitForPath(path: string) {
  const target = path.split("?")[0];
  for (let i = 0; i < 40 && location.pathname !== target; i++) await new Promise((r) => setTimeout(r, 200));
  await new Promise((r) => setTimeout(r, 900));
  return location.pathname === target;
}
