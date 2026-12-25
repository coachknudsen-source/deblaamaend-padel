-- To øl-ansvarlige fra 8 tilmeldte. Køres FØR training.js med to øl-ansvarlige lægges på main.
alter table public.padel_training_days add column if not exists beer_by2 integer references public.padel_players(id);

do $m$
declare src text; upd text;
begin
  src := pg_get_functiondef('public.padel_data(uuid)'::regprocedure);
  upd := replace(src, $a$'beer', beer_by))$a$, $a$'beer', beer_by, 'beer2', beer_by2))$a$);
  if upd = src then raise exception 'padel_data: beer not found'; end if;
  execute upd;
end $m$;

drop function public.padel_training_beer(uuid, date, boolean);
create function public.padel_training_beer(p_token uuid, p_day date, p_take boolean, p_player_id integer default null)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare me public.padel_players; b1 integer; b2 integer; n integer; target integer; who text;
begin
  me := padel_auth(p_token);
  if not ('padel' = any(me.sports)) or extract(dow from p_day) = 1 then raise exception 'Øl-ordningen gælder padeltræning'; end if;
  if p_day < current_date then raise exception 'Træningen er overstået'; end if;
  if p_take then insert into padel_training_days(day) values (p_day) on conflict (day) do nothing; end if;
  -- Rækken låses, så to spillere der trykker samtidig ikke får samme plads.
  select beer_by, beer_by2 into b1, b2 from padel_training_days where day = p_day for update;
  if p_take then
    if me.id = b1 or me.id = b2 then return; end if;
    if b1 is null then
      update padel_training_days set beer_by = me.id, updated_at = now() where day = p_day;
      return;
    end if;
    select count(*) into n from padel_training_signups where day = p_day and status = 'ja';
    if b2 is null and n >= 8 then
      update padel_training_days set beer_by2 = me.id, updated_at = now() where day = p_day;
      return;
    end if;
    select string_agg(split_part(name, ' ', 1), ' og ' order by (id = b1) desc) into who from padel_players where id in (b1, b2);
    raise exception '% tager allerede øl med', who;
  else
    target := coalesce(p_player_id, case when me.id = b2 then b2 when me.is_admin and me.id is distinct from b1 then b1 else me.id end);
    if target is distinct from me.id and not me.is_admin then raise exception 'Det er ikke dig der har øllen'; end if;
    if target is null or (target is distinct from b1 and target is distinct from b2) then raise exception 'Det er ikke dig der har øllen'; end if;
    -- Giver den første fra sig, rykker nummer to op.
    if target = b1 then update padel_training_days set beer_by = b2, beer_by2 = null, updated_at = now() where day = p_day;
    else update padel_training_days set beer_by2 = null, updated_at = now() where day = p_day; end if;
  end if;
end $function$;
revoke all on function public.padel_training_beer(uuid, date, boolean, integer) from public, authenticated, service_role;
grant execute on function public.padel_training_beer(uuid, date, boolean, integer) to anon;
notify pgrst, 'reload schema';
