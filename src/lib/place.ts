/** Où se passe un rendez-vous : en ligne (avec le lien de la réunion), ou à une adresse. Pur. */
type Biz = { locationMode: string; address: string | null; postalCode: string | null; city: string | null };
type Svc = { online: boolean | null; location: string | null; meetingUrl: string | null } | null | undefined;
export type Place = { online: boolean; address: string | null; meetingUrl: string | null };

export function placeOf(b: Biz, s: Svc): Place {
  const online = !!s?.online || (!s?.location && b.locationMode === "online");
  if (online) return { online, address: null, meetingUrl: s?.meetingUrl || null };
  return { online, address: s?.location || [b.address, [b.postalCode, b.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null, meetingUrl: null };
}

export const mapsLink = (address: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;

/** Lien de réunion tapé par le pro : « meet.google.com/abc » accepté ; null = vide, false = pas une adresse web. */
export function meetingLink(raw: string): string | null | false {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);
    return u.protocol === "https:" && /\.[a-z]{2,}$/i.test(u.hostname) && !u.username && u.href.length <= 500 ? u.href : false;
  } catch {
    return false;
  }
}
