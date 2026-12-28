import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import fs from 'fs';
const db = new PGlite({ extensions: { btree_gist } });
await db.exec(`create schema auth; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
 create function gen_random_uuid_stub() returns int language sql as 'select 1';`);
for (const f of fs.readdirSync(new URL('./migrations/', import.meta.url)).sort()) await db.exec(fs.readFileSync(new URL('./migrations/'+f, import.meta.url),'utf8'));
let pass=0, fail=0;
const t = async (name, fn, expectErr) => {
  try { await fn(); if (expectErr) {fail++; console.log('FAIL (no error):',name);} else {pass++; console.log('ok  ',name);} }
  catch(e){ if (expectErr && (!expectErr.test || expectErr.test(e.message))) {pass++; console.log('ok  ',name,'->',e.message.slice(0,60));} else {fail++; console.log('FAIL',name,e.message);} }
};
const U='00000000-0000-0000-0000-0000000000a1';
await db.exec(`insert into auth.users values ('${U}');
 insert into profiles(id,username,display_name,role,provider,email,auth_user_id) values ('${U}','mara','Mara','super','google','mara@gmail.com','${U}');
 insert into rooms(id,name,capacity) values ('twin','Twin',2),('family','Family',4);
 insert into price_versions(body) values ('{}'); insert into price_live values (1,1);`);
const mk = async (ref,key,ci,co,rooms)=>{
  const r = await db.query(`insert into inquiries(ref_code,idempotency_key,check_in,check_out,adults,price_version,total_pesos,quote) values ($1,$2,$3,$4,2,1,5000,'{}') returning id`,[ref,key,ci,co]);
  for (const rm of rooms) await db.query('insert into inquiry_rooms values ($1,$2,2)',[r.rows[0].id,rm]);
  return r.rows[0].id;
};
const a = await mk('BQ-AAAA','k1','2026-12-20','2026-12-23',['twin']);
const b = await mk('BQ-BBBB','k2','2026-12-22','2026-12-25',['twin']);
const c = await mk('BQ-CCCC','k3','2026-12-23','2026-12-26',['twin']);
await t('book first inquiry closes nights', async()=>{ await db.query("update inquiries set status='booked' where id=$1",[a]);
  const r=await db.query("select count(*)::int n from availability_blocks where inquiry_id=$1",[a]); if(r.rows[0].n!==1) throw new Error('no block'); });
await t('overlapping second Booked is refused', ()=>db.query("update inquiries set status='booked' where id=$1",[b]), /already booked/);
await t('cancelling a Booked inquiry reopens its nights', async()=>{ const x=await mk('BQ-EEEE','k5','2027-01-10','2027-01-12',['family']); await db.query("update inquiries set status='booked' where id=$1",[x]); await db.query("update inquiries set status='cancelled' where id=$1",[x]); const r=await db.query('select count(*)::int n from availability_blocks where inquiry_id=$1',[x]); if(r.rows[0].n!==0) throw new Error('block remains'); });
await t('back-to-back stay (check-out = next check-in) allowed', ()=>db.query("update inquiries set status='booked' where id=$1",[c]));
await t('un-booking frees the nights', async()=>{ await db.query("update inquiries set status='lost' where id=$1",[a]);
  const r=await db.query("select count(*)::int n from availability_blocks where inquiry_id=$1",[a]); if(r.rows[0].n!==0) throw new Error('block remains'); });
await t('a stay that overlaps another Booked stay stays refused', ()=>db.query("update inquiries set status='booked' where id=$1",[b]), /already booked/); // c still overlaps b on 23..25
await t('duplicate sheet block refused', async()=>{
  await db.query("insert into availability_blocks(room_id,check_in,check_out,source) values ('family','2026-12-01','2026-12-05','sheet')");
  await db.query("insert into availability_blocks(room_id,check_in,check_out,source) values ('family','2026-12-04','2026-12-06','sheet')"); }, /conflicting|exclusion/);
await t('adjacent sheet blocks allowed', ()=>db.query("insert into availability_blocks(room_id,check_in,check_out,source) values ('family','2026-12-05','2026-12-08','sheet')"));
await t('check_out must be after check_in', ()=>db.query("insert into availability_blocks(room_id,check_in,check_out,source) values ('family','2026-12-10','2026-12-10','sheet')"), /check/);
const sel = JSON.stringify({ check_in:'2026-12-26', check_out:'2026-12-28', adults:3, kids:[6], price_version:1, total_pesos:7000, quote:{total:7000}, selection:[{roomId:'twin',adults:2},{roomId:'family',adults:1}], rooms:[{room_id:'twin',adults:2},{room_id:'family',adults:1}] });
await t('staff can change dates, rooms and guests in one step, with history and audit', async()=>{
  const x = await mk('BQ-SELA','k9','2027-03-01','2027-03-03',['twin']);
  const r = await db.query('select update_inquiry_selection($1,$2::jsonb,$3,$4) ok',[x,sel,U,'Added a family room']); if(!r.rows[0].ok) throw new Error('not updated');
  const q = await db.query('select check_in::text ci, total_pesos tp, (select count(*)::int from inquiry_rooms where inquiry_id=$1) n, (select count(*)::int from inquiry_events where inquiry_id=$1 and note=$2) ev, (select count(*)::int from audit_log where target=$1::text and action=$3) au from inquiries where id=$1',[x,'Added a family room','inquiry.selection']);
  const v=q.rows[0]; if(v.ci!=='2026-12-26'||v.tp!==7000||v.n!==2||v.ev!==1||v.au!==1) throw new Error(JSON.stringify(v)); });
await t('a booked inquiry cannot be changed', async()=>{ await db.query('select update_inquiry_selection($1,$2::jsonb,$3,$4)',[c,sel,U,'x']); }, /booked/);
await t('changing an unknown inquiry returns nothing', async()=>{ const r=await db.query("select update_inquiry_selection('00000000-0000-0000-0000-00000000dead',$1::jsonb,$2,'x') ok",[sel,U]); if(r.rows[0].ok!==null) throw new Error('expected null'); });
const count = async (room) => (await db.query("select count(*)::int n from availability_blocks where source='sheet' and room_id=$1",[room])).rows[0].n;
await t('sheet sync replaces every sheet block in one step', async()=>{
  await db.query("delete from availability_blocks where source='sheet'");
  await db.query("select replace_sheet_blocks($1::jsonb)",[JSON.stringify([{room_id:'twin',check_in:'2027-05-01',check_out:'2027-05-04'},{room_id:'family',check_in:'2027-05-02',check_out:'2027-05-03'}])]);
  const r=await db.query("select replace_sheet_blocks($1::jsonb) n",[JSON.stringify([{room_id:'twin',check_in:'2027-06-01',check_out:'2027-06-02'}])]);
  if (r.rows[0].n!==1 || await count('twin')!==1 || await count('family')!==0) throw new Error('not replaced'); });
await t('a sheet block may overlap a booked inquiry (staff mark both)', ()=>db.query("select replace_sheet_blocks($1::jsonb)",[JSON.stringify([{room_id:'twin',check_in:'2026-12-23',check_out:'2026-12-26'}])]));
await t('a bad sheet leaves the old blocks untouched', async()=>{
  await db.query("select replace_sheet_blocks($1::jsonb)",[JSON.stringify([{room_id:'twin',check_in:'2027-07-01',check_out:'2027-07-03'}])]);
  try { await db.query("select replace_sheet_blocks($1::jsonb)",[JSON.stringify([{room_id:'twin',check_in:'2027-08-01',check_out:'2027-08-05'},{room_id:'twin',check_in:'2027-08-03',check_out:'2027-08-06'}])]) } catch {}
  const r=await db.query("select check_in::text ci from availability_blocks where source='sheet' and room_id='twin'"); if (r.rows.length!==1 || r.rows[0].ci!=='2027-07-01') throw new Error(JSON.stringify(r.rows)); });
await t('replace_sheet_blocks refuses an unknown room', ()=>db.query("select replace_sheet_blocks($1::jsonb)",[JSON.stringify([{room_id:'ghost',check_in:'2027-08-01',check_out:'2027-08-05'}])]), /foreign key|violates/);
await t('idempotency key blocks duplicate', ()=>mk('BQ-DDDD','k1','2026-12-01','2026-12-02',['twin']), /unique/);
await t('bad ref code refused', ()=>mk('xx','k9','2026-12-01','2026-12-02',['twin']), /check/);
await t('audit log is insert-only', async()=>{ await db.query("insert into audit_log(action) values ('x')"); await db.query("update audit_log set action='y'"); }, /insert-only/);
await t('inquiry events insert-only', async()=>{ await db.query("insert into inquiry_events(inquiry_id,to_status) values ($1,'new')",[a]); await db.query("delete from inquiry_events"); }, /insert-only/);
await t('public view has no inquiry columns', async()=>{ const r=await db.query("select column_name from information_schema.columns where table_name='public_closed_nights'"); const cols=r.rows.map(x=>x.column_name).sort().join(); if(cols!=='check_in,check_out,hotel_id,room_id') throw new Error(cols); });
// RLS: use a non-superuser role
await db.exec(`create role anon_r; create role staff_r;
 grant usage on schema public to anon_r, staff_r; grant select,update,insert on all tables in schema public to anon_r, staff_r;
 grant usage on schema auth to anon_r, staff_r; grant execute on all functions in schema public to anon_r, staff_r; grant execute on all functions in schema auth to anon_r, staff_r;`);
await db.exec(`set role anon_r`);
await t('anon reads no inquiries', async()=>{ const r=await db.query('select count(*)::int n from inquiries'); if(r.rows[0].n!==0) throw new Error('leak '+r.rows[0].n); });
await t('anon reads no profiles', async()=>{ const r=await db.query('select count(*)::int n from profiles'); if(r.rows[0].n!==0) throw new Error('leak'); });
await t('anon cannot insert inquiry', ()=>db.query("insert into inquiries(ref_code,idempotency_key,check_in,check_out,adults,price_version,total_pesos,quote) values ('BQ-ZZZZ','kz','2026-12-01','2026-12-02',1,1,1,'{}')"), /row-level security/);
await t('anon cannot update status', async()=>{ const r=await db.query("update inquiries set status='lost' returning id"); if(r.rows.length) throw new Error('updated'); });
await db.exec('reset role');
await db.exec(`set app.uid='${U}'; set role staff_r`);
await t('super reads inquiries', async()=>{ const r=await db.query('select count(*)::int n from inquiries'); if(r.rows[0].n<3) throw new Error('none'); });
await t('super reads profiles', async()=>{ const r=await db.query('select count(*)::int n from profiles'); if(r.rows[0].n!==1) throw new Error('n'); });
await db.exec('reset role');
await db.exec(`insert into auth.users values ('00000000-0000-0000-0000-0000000000b1'); insert into profiles(id,username,display_name,role,provider,email,auth_user_id) values ('00000000-0000-0000-0000-0000000000b1','joy','Joy','admin','password','joy@example.com','00000000-0000-0000-0000-0000000000b1');
 set app.uid='00000000-0000-0000-0000-0000000000b1'; set role staff_r`);
await t('admin cannot write prices', ()=>db.query("insert into price_versions(body) values ('{}')"), /row-level security/);
await t('admin cannot read audit log', async()=>{ const r=await db.query('select count(*)::int n from audit_log'); if(r.rows[0].n!==0) throw new Error('leak'); });
await t('admin can read inquiries', async()=>{ const r=await db.query('select count(*)::int n from inquiries'); if(r.rows[0].n<3) throw new Error('none'); });
await t('admin cannot edit rooms', async()=>{ const r=await db.query("update rooms set name='x' returning id"); if(r.rows.length) throw new Error('edited'); });

// ---- API functions (migration 0002), run as the service role ----
await db.exec('reset role');
await db.exec(`insert into rooms(id,name,capacity) values ('deluxe','Deluxe',2) on conflict do nothing`);
const payload=(ref,key,ci,co,room)=>JSON.stringify({ref_code:ref,idempotency_key:key,check_in:ci,check_out:co,adults:2,kids:[],price_version:1,total_pesos:3600,quote:{ok:true,total:3600},rooms:[{room_id:room,adults:2}],request_text:'Lower floor please'});
let n1,n2;
await t('create_inquiry stores inquiry, rooms and a first event', async()=>{ const r=await db.query('select create_inquiry($1::jsonb) id',[payload('BQ-F001','fk1','2027-02-01','2027-02-03','deluxe')]); n1=r.rows[0].id;
  const c=await db.query('select (select count(*) from inquiry_rooms where inquiry_id=$1)::int rooms,(select count(*) from inquiry_events where inquiry_id=$1)::int ev',[n1]); if(c.rows[0].rooms!==1||c.rows[0].ev!==1) throw new Error(JSON.stringify(c.rows[0])); });
await t('create_inquiry with a repeated idempotency key fails', ()=>db.query('select create_inquiry($1::jsonb)',[payload('BQ-F002','fk1','2027-02-01','2027-02-03','deluxe')]), /idempotency/);
await t('create_inquiry with a repeated reference code fails on ref_code', ()=>db.query('select create_inquiry($1::jsonb)',[payload('BQ-F001','fk2','2027-02-01','2027-02-03','deluxe')]), /ref_code/);
n2=(await db.query('select create_inquiry($1::jsonb) id',[payload('BQ-F003','fk3','2027-02-02','2027-02-04','deluxe')])).rows[0].id;
await t('set_inquiry_status Booked closes nights, logs event and audit', async()=>{ await db.query("select set_inquiry_status($1,'booked',$2,'confirmed by phone')",[n1,U]);
  const c=await db.query("select (select count(*) from availability_blocks where inquiry_id=$1)::int b,(select count(*) from inquiry_events where inquiry_id=$1 and to_status='booked')::int e,(select count(*) from audit_log where target=$1::text)::int a",[n1]); if(c.rows[0].b!==1||c.rows[0].e!==1||c.rows[0].a!==1) throw new Error(JSON.stringify(c.rows[0])); });
await t('overlapping Booked through the function is refused (23P01)', ()=>db.query("select set_inquiry_status($1,'booked',$2)",[n2,U]), /already booked/);
await t('set_inquiry_status Cancelled reopens nights', async()=>{ await db.query("select set_inquiry_status($1,'cancelled',$2)",[n1,U]); const c=await db.query('select count(*)::int n from availability_blocks where inquiry_id=$1',[n1]); if(c.rows[0].n!==0) throw new Error('still closed'); });
await t('set_inquiry_status on a missing id returns nothing', async()=>{ const r=await db.query("select * from set_inquiry_status('00000000-0000-0000-0000-000000000000','lost',$1)",[U]); if(r.rows[0]?.id) throw new Error('row'); });
await t('guest_activity accepts a search and refuses a bad visitor code', async()=>{ await db.query("insert into guest_activity (visitor,kind,check_in,check_out,adults,kids,rooms) values ('abc12345xyz','search','2026-12-25','2026-12-28',2,1,1)"); const c=await db.query("select count(*)::int n from guest_activity"); if(c.rows[0].n!==1) throw new Error('not saved') })
await t('guest_activity refuses a visitor code with symbols', ()=>db.query("insert into guest_activity (visitor,kind) values ('bad code!','page')"), /check|violates/i)
await t('guest_activity refuses an unknown kind', ()=>db.query("insert into guest_activity (visitor,kind) values ('abc12345xyz','spy')"), /check|violates/i)
await t('count_visit adds up', async()=>{ await db.query("select count_visit('2026-12-01','/')"); await db.query("select count_visit('2026-12-01','/')"); const r=await db.query("select hits from visit_daily where day='2026-12-01'"); if(r.rows[0].hits!==2) throw new Error(String(r.rows[0].hits)); });

const P1='00000000-0000-0000-0000-0000000000c1';
await t('an admin needs an email', ()=>db.query("insert into profiles(username,display_name,role,provider) values ('noemail','No Email','admin','password')"), /profiles_email_required/);
await t('an email must be lowercase', ()=>db.query("insert into profiles(username,display_name,role,provider,email) values ('caps','Caps','admin','password','Caps@Example.com')"), /profiles_email_required/);
await t('a super admin cannot use password sign-in', ()=>db.query("insert into profiles(username,display_name,role,provider,email) values ('badsuper','Bad','super','password','bad@example.com')"), /profiles_role_provider/);
await t('an admin cannot use Google sign-in', ()=>db.query("insert into profiles(username,display_name,role,provider,email) values ('badadmin','Bad','admin','google','bad2@example.com')"), /profiles_role_provider/);
await t('two people cannot share an email, even with different capitals', ()=>db.query("insert into profiles(username,display_name,role,provider,email) values ('dup','Dup','admin','password','JOY@example.com')"), /duplicate|unique|profiles_email_required/);
await t('a profile no longer needs a Supabase user to exist first', async()=>{ await db.query("insert into profiles(id,username,display_name,role,provider,email) values ($1,'lee','Lee','super','google','lee@gmail.com')",[P1]); });
await t('sessions and codes are removed with the person', async()=>{
  await db.query("insert into staff_sessions(token_hash,profile_id,expires_at) values ('h1',$1, now()+interval '1 hour')",[P1]);
  await db.query("insert into staff_challenges(profile_id,code_hash,expires_at) values ($1,'x', now()+interval '10 minutes')",[P1]);
  await db.query('delete from profiles where id=$1',[P1]);
  const r=await db.query("select (select count(*) from staff_sessions)::int s,(select count(*) from staff_challenges)::int c"); if(r.rows[0].s!==0||r.rows[0].c!==0) throw new Error(JSON.stringify(r.rows[0])); });
await t('RLS helpers follow the Supabase user id', async()=>{ await db.exec("select set_config('app.uid','00000000-0000-0000-0000-0000000000b1',false)"); const r=await db.query('select is_staff() a, is_super() b'); await db.exec("select set_config('app.uid','',false)"); if(!r.rows[0].a||r.rows[0].b) throw new Error(JSON.stringify(r.rows[0])); });

await t('sample seed loads and the live price comes back through the same query the API uses', async()=>{
  await db.exec(fs.readFileSync(new URL('./seed.sql', import.meta.url),'utf8'));
  const r=await db.query("select version_id, price_versions.body->'rooms' rooms from price_live join price_versions on price_versions.id=price_live.version_id"); if(!r.rows.length||!r.rows[0].rooms.length) throw new Error('no live price');
  const m=await db.query("select value from hotel_settings where key='maintenance'"); if(m.rows[0].value.on!==false) throw new Error('maintenance'); });

// ---- more than one hotel (0016)
await t('Atelevi is hotel one and owns what existed', async()=>{ const r=await db.query("select (select count(*)::int from hotels) h, (select count(*)::int from rooms where hotel_id='atelevi') r"); if(r.rows[0].h!==1||r.rows[0].r<2) throw new Error(JSON.stringify(r.rows[0])); });
await db.exec("insert into hotels(id,name,mode,markup_pct) values ('sunset','Sunset Palms','request',12.5); insert into rooms(id,name,capacity,hotel_id) values ('sunset--twin','Sunset Twin',2,'sunset')");
await t('a hotel id must be web-safe', ()=>db.query("insert into hotels(id,name) values ('Bad Id','x')"), /check/);
await t('an inquiry takes the hotel of its room', async()=>{ const x=await mk('BQ-HOT1','kh1','2027-02-01','2027-02-03',['sunset--twin']); const r=await db.query('select hotel_id from inquiries where id=$1',[x]); if(r.rows[0].hotel_id!=='sunset') throw new Error(r.rows[0].hotel_id); });
await t('guest views are filtered by hotel', async()=>{ const a2=await db.query("select count(*)::int n from public_rooms where hotel_id='sunset'"); const b2=await db.query("select count(*)::int n from public_rooms where hotel_id='atelevi'"); if(a2.rows[0].n!==1||b2.rows[0].n<2) throw new Error(JSON.stringify([a2.rows,b2.rows])); });
await t('closed nights carry the hotel of the room', async()=>{ await db.query("insert into availability_blocks(room_id,check_in,check_out,source) values ('sunset--twin','2027-03-01','2027-03-04','manual')"); const r=await db.query("select count(*)::int n from public_closed_nights where hotel_id='sunset'"); if(r.rows[0].n!==1) throw new Error(String(r.rows[0].n)); });
await t('a hotel sheet sync leaves other hotels alone', async()=>{
  const before=(await db.query("select count(*)::int n from availability_blocks where source='sheet' and room_id='family'")).rows[0].n;
  await db.query("select replace_sheet_blocks($1::jsonb,'sunset')",[JSON.stringify([{room_id:'sunset--twin',check_in:'2027-04-01',check_out:'2027-04-03'},{room_id:'twin',check_in:'2027-04-01',check_out:'2027-04-03'}])]);
  const after=(await db.query("select count(*)::int n from availability_blocks where source='sheet' and room_id='family'")).rows[0].n;
  const mine=(await db.query("select count(*)::int n from availability_blocks where source='sheet' and room_id='sunset--twin'")).rows[0].n;
  const foreign=(await db.query("select count(*)::int n from availability_blocks where source='sheet' and room_id='twin' and check_in='2027-04-01'")).rows[0].n;
  if(before!==after||mine!==1||foreign!==0) throw new Error(JSON.stringify({before,after,mine,foreign})); });
await t('every hotel has its own live price list', async()=>{ await db.exec("insert into price_versions(body,hotel_id) values ('{\"x\":1}','sunset')"); await db.exec("insert into price_live(version_id,hotel_id) select max(id),'sunset' from price_versions where hotel_id='sunset'"); const r=await db.query("select count(*)::int n from price_live"); if(r.rows[0].n!==2) throw new Error(String(r.rows[0].n)); });
console.log(`\n${pass} passed, ${fail} failed`);
