create table public.party_entries (
  id uuid primary key default gen_random_uuid(),
  owner_hash text not null check (owner_hash ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('salad','drink','activity')),
  name text not null check (length(btrim(name)) between 1 and 50),
  title text not null check (length(btrim(title)) between 1 and 100),
  note text not null default '' check (length(note) <= 300),
  normalized_title text generated always as (regexp_replace(replace(lower(btrim(title)), 'ё', 'е'), '\s+', ' ', 'g')) stored,
  created_at timestamptz not null default now(),
  unique (kind, normalized_title)
);
create unique index party_one_salad_per_guest on public.party_entries(owner_hash) where kind='salad';
alter table public.party_entries enable row level security;
revoke all on public.party_entries from anon, authenticated;
grant all on public.party_entries to service_role;

create function public.party_write_entry(
  p_owner_hash text, p_id uuid default null, p_kind text default null,
  p_name text default null, p_title text default null, p_note text default '',
  p_delete boolean default false
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare existing public.party_entries; normalized text;
begin
  if p_owner_hash is null or p_owner_hash !~ '^[0-9a-f]{64}$' then raise exception 'Нужен идентификатор гостя'; end if;
  perform pg_advisory_xact_lock(hashtext('party_entries_write'));
  if p_id is not null then
    select * into existing from public.party_entries where id=p_id;
    if not found then raise exception 'Запись уже удалена'; end if;
    if existing.owner_hash<>p_owner_hash then raise exception using errcode='42501',message='Изменять можно только свои записи'; end if;
  end if;
  if p_delete then
    if p_id is null then raise exception 'Выбери запись'; end if;
    delete from public.party_entries where id=p_id and owner_hash=p_owner_hash;
    return '{"ok":true}'::jsonb;
  end if;
  if p_kind is null or p_kind not in ('salad','drink','activity') or p_name is null or length(btrim(p_name)) not between 1 and 50 or p_title is null or length(btrim(p_title)) not between 1 and 100 or length(coalesce(p_note,''))>300 then raise exception 'Заполни имя и название'; end if;
  if p_id is not null and existing.kind<>p_kind then raise exception 'Нельзя менять раздел записи'; end if;
  normalized:=regexp_replace(replace(lower(btrim(p_title)), 'ё', 'е'), '\s+', ' ', 'g');
  if p_kind='drink' and normalized in ('водка','бехеровка','becherovka') then raise exception 'Это уже принесут Настя и Катя. Выбери другой напиток!'; end if;
  if p_id is null and (select count(*) from public.party_entries)>=100 then raise exception 'Стол уже полон! Удали лишнюю запись.'; end if;
  if p_kind='salad' then
    delete from public.party_entries where kind='salad' and owner_hash=p_owner_hash and (p_id is null or id<>p_id);
  end if;
  if p_id is null then
    insert into public.party_entries(owner_hash,kind,name,title,note) values(p_owner_hash,p_kind,btrim(p_name),btrim(p_title),btrim(coalesce(p_note,'')));
  else
    update public.party_entries set name=btrim(p_name),title=btrim(p_title),note=btrim(coalesce(p_note,'')) where id=p_id and owner_hash=p_owner_hash;
  end if;
  return '{"ok":true}'::jsonb;
end;
$$;
revoke all on function public.party_write_entry(text,uuid,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.party_write_entry(text,uuid,text,text,text,text,boolean) to service_role;
