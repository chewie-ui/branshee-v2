#!/usr/bin/env bash
# Version de TEST seulement : une fiche Formation (vidéo dessinée) et des routines d'exemple. Relançable sans doublon.
set -euo pipefail
DIR=/var/www/skydev-essai; HERE="$DIR/deploy/essai-formation"; set -a; . "$DIR/.env.production"; set +a
V=11111111-aaaa-4aaa-8aaa-000000000001; P=11111111-aaaa-4aaa-8aaa-000000000002; G=11111111-aaaa-4aaa-8aaa-000000000003
mkdir -p "$STORAGE_DIR/formation"; cp "$HERE/maki.mp4" "$STORAGE_DIR/formation/$V"; cp "$HERE/maki.jpg" "$STORAGE_DIR/formation/$P"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -v v=$V -v p=$P -v g=$G -v vs="$(stat -c%s "$HERE/maki.mp4")" -v ps="$(stat -c%s "$HERE/maki.jpg")" <<'SQL'
update businesses set onboarding=jsonb_set(onboarding,'{hiddenApps}',coalesce(onboarding->'hiddenApps','[]'::jsonb)-'formation'-'taches') where slug='cabinet-horizon';
insert into training_guides(id,business_id,title,category,yield_qty,yield_unit,items,steps,tips,video_id,poster_id,video_seconds,published)
select :'g',id,'Maki saumon avocat','Makis',8,'pièce',
 '[{"name":"Riz vinaigré","qty":80,"unit":"g"},{"name":"Saumon","qty":20,"unit":"g"},{"name":"Avocat","qty":15,"unit":"g"},{"name":"Feuille de nori","qty":0.5,"unit":"feuille"}]',
 '[{"text":"Posez la feuille de nori, côté brillant vers le bas.","photo":null},{"text":"Étalez le riz sans appuyer. Laissez 1 cm libre en haut.","photo":null},{"text":"Posez le saumon puis l''avocat au milieu.","photo":null},{"text":"Roulez serré, puis coupez en 8 avec un couteau humide.","photo":null}]',
 'Gants obligatoires. Le saumon reste au froid jusqu''au dernier moment.',:'v',:'p',13,true from businesses where slug='cabinet-horizon' on conflict do nothing;
insert into training_files(id,business_id,guide_id,kind,mime,size,received,ready)
select x.i::uuid,b.id,:'g',x.k,x.m,x.s,x.s,true from businesses b,(values (:'v','video','video/mp4',:vs),(:'p','photo','image/jpeg',:ps)) x(i,k,m,s) where b.slug='cabinet-horizon'
on conflict (id) do update set size=excluded.size,received=excluded.received;
insert into routines(business_id,title,note,moment,repeat,weekdays,every_days,starts_on,guide_id)
select b.id,r.t,r.n,r.m,r.r,r.w::int[],r.e,(now() at time zone 'Europe/Brussels')::date-r.d,case when r.f then :'g'::uuid end from businesses b,(values
 ('Allumer le cuiseur à riz',null,'open','daily','{}',null::int,3,false),
 ('Vérifier la température des frigos','Entre 0 et 4 °C. Au-dessus, prévenez le gérant.','open','daily','{}',null,3,false),
 ('Préparer les makis saumon avocat',null,'day','daily','{}',null,3,true),
 ('Nettoyer la hotte',null,'day','days','{2}',null,3,false),
 ('Dégivrer le congélateur',null,'day','every','{}',14,0,false),
 ('Sortir les poubelles','Le verre va dans le conteneur vert, derrière.','close','daily','{}',null,3,false)) r(t,n,m,r,w,e,d,f)
where b.slug='cabinet-horizon' and not exists (select 1 from routines x where x.business_id=b.id);
insert into board_notes(business_id,body,author) select id,'Attention, n''oubliez pas les poubelles !','Claire Dumont' from businesses b where slug='cabinet-horizon' and not exists (select 1 from board_notes x where x.business_id=b.id);
SQL
echo POSÉ
