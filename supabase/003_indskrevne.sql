-- Indskrevne spillere: holdlisten (én plads pr. spiller), som holdforslaget bygger på. Kun admin kan se og rette den.
alter table public.padel_players add column if not exists list_no integer;

create or replace function public.padel_save_list(p_token uuid, p_ids integer[])
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform padel_admin(p_token);
  if coalesce(cardinality(p_ids), 0) > 50 then raise exception 'Listen er for lang'; end if;
  if exists (select 1 from unnest(p_ids) x where x is not null group by x having count(*) > 1) then
    raise exception 'En spiller kan kun stå på listen én gang'; end if;
  update padel_players set list_no = array_position(p_ids, id)
   where list_no is distinct from array_position(p_ids, id);
end $$;
grant execute on function public.padel_save_list(uuid, integer[]) to anon, authenticated;

-- padel_data: send list_no med, men kun til admin.
do $$
declare src text := pg_get_functiondef('public.padel_data(uuid)'::regprocedure);
        old text := '''avatar'', avatar) order by sort_order, name)';
begin
  if position('list_no' in src) > 0 then return; end if;
  if position(old in src) = 0 then raise exception 'padel_data ser anderledes ud end ventet'; end if;
  execute replace(src, old, '''avatar'', avatar, ''list_no'', case when me.is_admin then list_no end) order by sort_order, name)');
end $$;
