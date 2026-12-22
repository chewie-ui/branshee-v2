-- Données 100 % fictives
update businesses set brand='skydev', onboarding='{"appsSetupAt":"2026-12-01T00:00:00Z","rdvSetupAt":"2026-12-01T00:00:00Z","rdvGuideClosedAt":"2026-12-01T00:00:00Z","rdvShareClosedAt":"2026-12-01T00:00:00Z"}' where slug='cabinet-horizon';
insert into business_plans(business_id,plan,status) select id,'pro_plus','active' from businesses where slug='cabinet-horizon' on conflict (business_id) do update set plan='pro_plus',status='active';
insert into sales_documents(business_id,doc_type,status,year,seq,number,client,issue_date,due_date,comm,lines,ht_cents,vat_cents,ttc_cents,issued_at)
select b.id,'invoice',v.st::sales_doc_status,2026,v.n,'2026-000'||v.n,jsonb_build_object('name',v.c),current_date-v.d,current_date-v.d+14,null,
 jsonb_build_array(jsonb_build_object('id','l1','unit','','desc',v.l,'qty',1,'price',v.ht/100.0,'vat',21)),v.ht,round(v.ht*0.21),v.ht+round(v.ht*0.21),now()
from businesses b, (values (1,'paid','Boulangerie Exemple',50,'Séance en entreprise',30000),(2,'sent','Studio Fictif',30,'Atelier prévention du dos',45000),(3,'sent','Club Démo',5,'Suivi sportif',20000)) v(n,st,c,d,l,ht) where b.slug='cabinet-horizon';
update sales_documents set paid_date=issue_date+7 where status='paid';
insert into expenses(business_id,date,category,amount_cents,vat_cents,supplier,description)
select b.id,current_date-v.d,v.cat,v.a,v.t,v.s,v.x from businesses b,(values (3,'Matériel et équipement',12100,2100,'Magasin Exemple','Tapis de sol'),(12,'Téléphone et internet',3500,607,'Opérateur Démo','Abonnement téléphone')) v(d,cat,a,t,s,x) where b.slug='cabinet-horizon';
insert into todo_tasks(business_id,title,due_date,assignee_member_id,created_by_member_id,position)
select m.business_id,v.t,current_date+v.d,m.id,m.id,v.p from members m join users u on u.id=m.user_id,(values ('Rappeler la salle de sport',0,1),('Envoyer le devis du club',0,2),('Commander du papier',3,3),('Préparer la déclaration TVA',7,4)) v(t,d,p) where u.email='claire@cabinet-horizon.example';
insert into invoice_settings(business_id,legal_name,trade_name,street,zip,city,bce,vat_number,email,iban,vat_regime)
select id,'Claire Dumont','Cabinet Horizon','Rue de l''Exemple 1','1300','Wavre','0123456789','BE0123456789','contact@cabinet-horizon.example','BE68539007547034','assujetti' from businesses where slug='cabinet-horizon'
on conflict (business_id) do nothing;
update customers set street=coalesce(nullif(street,''),'Rue du Test 12'), postal_code=coalesce(nullif(postal_code,''),'1300'), city=coalesce(nullif(city,''),'Wavre') where business_id=(select id from businesses where slug='cabinet-horizon');
