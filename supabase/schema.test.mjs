import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import fs from 'fs';
const db = new PGlite({ extensions: { btree_gist } });
await db.exec(`create schema auth; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
 create function gen_random_uuid_stub() returns int language sql as 'select 1';`);
await db.exec(fs.readFileSync(new URL('./migrations/0001_init.sql', import.meta.url),'utf8'));
let pass=0, fail=0;
const t = async (name, fn, expectErr) => {
  try { await fn(); if (expectErr) {fail++; console.log('FAIL (no error):',name);} else {pass++; console.log('ok  ',name);} }
  catch(e){ if (expectErr && (!expectErr.test || expectErr.test(e.message))) {pass++; console.log('ok  ',name,'->',e.message.slice(0,60));} else {fail++; console.log('FAIL',name,e.message);} }
};
const U='00000000-0000-0000-0000-0000000000a1';
await db.exec(`insert into auth.users values ('${U}');
 insert into profiles(id,username,display_name,role) values ('${U}','mara','Mara','super');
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
await t('idempotency key blocks duplicate', ()=>mk('BQ-DDDD','k1','2026-12-01','2026-12-02',['twin']), /unique/);
await t('bad ref code refused', ()=>mk('xx','k9','2026-12-01','2026-12-02',['twin']), /check/);
await t('audit log is insert-only', async()=>{ await db.query("insert into audit_log(action) values ('x')"); await db.query("update audit_log set action='y'"); }, /insert-only/);
await t('inquiry events insert-only', async()=>{ await db.query("insert into inquiry_events(inquiry_id,to_status) values ($1,'new')",[a]); await db.query("delete from inquiry_events"); }, /insert-only/);
await t('public view has no inquiry columns', async()=>{ const r=await db.query("select column_name from information_schema.columns where table_name='public_closed_nights'"); const cols=r.rows.map(x=>x.column_name).sort().join(); if(cols!=='check_in,check_out,room_id') throw new Error(cols); });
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
await db.exec(`insert into auth.users values ('00000000-0000-0000-0000-0000000000b1'); insert into profiles(id,username,display_name,role) values ('00000000-0000-0000-0000-0000000000b1','joy','Joy','admin');
 set app.uid='00000000-0000-0000-0000-0000000000b1'; set role staff_r`);
await t('admin cannot write prices', ()=>db.query("insert into price_versions(body) values ('{}')"), /row-level security/);
await t('admin cannot read audit log', async()=>{ const r=await db.query('select count(*)::int n from audit_log'); if(r.rows[0].n!==0) throw new Error('leak'); });
await t('admin can read inquiries', async()=>{ const r=await db.query('select count(*)::int n from inquiries'); if(r.rows[0].n<3) throw new Error('none'); });
await t('admin cannot edit rooms', async()=>{ const r=await db.query("update rooms set name='x' returning id"); if(r.rows.length) throw new Error('edited'); });
console.log(`\n${pass} passed, ${fail} failed`);
