-- Synthetic, disposable only. No human question set or real accounts.
insert into auth.users(id,email,email_confirmed_at) select ('f2000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'retail-'||n||'@example.invalid',now() from generate_series(1,12)n;
update retail_private.controls set enabled=true;
insert into retail_private.accounts select ('f2000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,true from generate_series(1,12)n;
insert into public.practice_questions(id,data)
 select 'retail-synthetic-'||lpad(n::text,3,'0'),jsonb_build_object('exam','WAEC','subject','Economics','question','Synthetic bank item '||n||': choose two.','options',jsonb_build_object('A','2','B','3','C','4','D','5'),'correctAnswer','A','explanation','Synthetic fixture: 1 + 1 = 2.','publicationStatus','approved','source','Synthetic integration fixture; no real examination content') from generate_series(1,230)n;
insert into public.practice_questions(id,data) values('retail-draft','{"exam":"WAEC","subject":"Mathematics","question":"Synthetic DRAFT not for learners","options":{"A":"1","B":"2","C":"3","D":"4"},"correctAnswer":"A","publicationStatus":"draft"}');
insert into public.lessons(id,data) values
 ('retail-sample','{"subject":"Economics","classLevel":"SS 3","topicTitle":"Synthetic approved sample","content":"Synthetic teaching fixture.","publicationStatus":"approved"}'),
 ('retail-full','{"subject":"Economics","classLevel":"SS 3","topicTitle":"Synthetic full lesson","content":"Synthetic full teaching fixture.","publicationStatus":"approved"}'),
 ('retail-uncurated','{"subject":"Economics","classLevel":"SS 3","topicTitle":"Unreviewed fixture","content":"Not published in preview."}');
insert into retail_private.lesson_publications(lesson_id,sample) values('retail-sample',true),('retail-full',false);
insert into retail_private.core_grants(user_id,plan_id,starts_at,expires_at,source)
 values('f2000000-0000-4000-8000-000000000002','monthly',now()-interval '1 day',now()+interval '30 days','synthetic_preview');
update public.users set data=data||'{"subscription":"lifetime","proExpiresAt":null}' where id='f2000000-0000-4000-8000-000000000003';
