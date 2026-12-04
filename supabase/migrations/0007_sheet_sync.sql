-- The staff spreadsheet decides which nights are closed. Each sync replaces every sheet block in one step,
-- so guests never see a half-updated calendar.
create function replace_sheet_blocks(p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from availability_blocks where source = 'sheet';
  insert into availability_blocks (room_id, check_in, check_out, source)
    select b->>'room_id', (b->>'check_in')::date, (b->>'check_out')::date, 'sheet'
    from jsonb_array_elements(p) b;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function replace_sheet_blocks(jsonb) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function replace_sheet_blocks(jsonb) from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function replace_sheet_blocks(jsonb) to service_role;
  end if;
end $$;
