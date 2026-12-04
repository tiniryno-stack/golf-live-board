-- 040 Bet Blitz (Dec 4, 2026): bets, passes, call-outs and rebuys. Additive only: one new table, three new
-- functions. Nothing existing changes. Rollback: drop function public.bb_act, public.bb_acts_for, public._bb_closed;
-- drop table public.bet_acts.
--
-- One row per player, hole and slot (latest wins): slot 'bet' = a bet on a player or a pass, slot 'call' = the
-- back-nine call-out (or declining it), slot 'rebuy' = buying back in. `hole` is the real hole number the act is for.
-- Money is never stored: the app derives every dollar from scores + these rows (js/betblitz.js).

create table if not exists public.bet_acts (
  event_id    uuid not null references public.events(id) on delete cascade,
  player_id   text not null,
  hole        smallint not null check (hole between 1 and 18),
  slot        text not null check (slot in ('bet', 'call', 'rebuy')),
  kind        text not null check (kind in ('bet', 'pass', 'callout', 'nocall', 'rebuy')),
  on_player   text,
  updated_at  timestamptz not null default now(),
  primary key (event_id, player_id, hole, slot)
);
alter table public.bet_acts enable row level security;  -- no policies at all: read through bb_acts_for()

-- Are hole p_hole's lines closed? They close when the hole played before it has all four scores, after a 30 s last
-- call on the phones (45 s here, for slow signal), or at once when all four have bet / passed or the hole has a score.
-- The first hole played (the warm-up) has no lines: always closed.
create or replace function public._bb_closed(e public.events, p_hole int)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_pos int; v_prev int; v_n int; v_last timestamptz; v_dec int;
begin
  v_pos := public._play_pos(e.settings, p_hole);
  if v_pos < 2 then return true; end if;
  v_prev := public._hole_at(e.settings, v_pos - 1);
  select count(*), max(updated_at) into v_n, v_last from public.scores
   where event_id = e.id and hole = v_prev and strokes is not null;
  if v_n < jsonb_array_length(coalesce(e.roster->'players', '[]'::jsonb)) then return false; end if;
  if exists (select 1 from public.scores where event_id = e.id and hole = p_hole and strokes is not null) then return true; end if;
  if now() > v_last + interval '45 seconds' then return true; end if;
  select count(*) into v_dec from public.bet_acts where event_id = e.id and hole = p_hole and slot = 'bet';
  return v_dec >= 4;
end $$;
-- (read-only helper; returns only whether a hole's bets are closed)

-- A player acts for himself only (this device's claim). Bets: on a player in the other matchup, only while the
-- hole's lines are open. Call-outs: same window (who may call out is the app's rule). One rebuy a round.
create or replace function public.bb_act(p_code text, p_device_id uuid, p_player_id text, p_hole int, p_kind text, p_on text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.events; v_gate jsonb; v_actor text; v_slot text; v_pos int; v_i int; v_j int; v_opp int; v_rot int; v_n int;
begin
  e := public._event(p_code);
  if e.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if e.settings->'betblitz' is null then return jsonb_build_object('ok', false, 'error', 'not_betblitz'); end if;
  v_gate := public._lobby_gate(e);
  if v_gate is not null then return v_gate; end if;
  if e.finalized_at is not null then return jsonb_build_object('ok', false, 'error', 'finalized'); end if;
  select player_id into v_actor from public.claims where event_id = e.id and device_id = p_device_id;
  if v_actor is null then return jsonb_build_object('ok', false, 'error', 'not_claimed'); end if;
  if v_actor <> p_player_id then return jsonb_build_object('ok', false, 'error', 'not_you'); end if;
  if p_hole is null or p_hole < 1 or p_hole > 18 then return jsonb_build_object('ok', false, 'error', 'bad_hole'); end if;
  v_slot := case p_kind when 'bet' then 'bet' when 'pass' then 'bet' when 'callout' then 'call' when 'nocall' then 'call'
                        when 'rebuy' then 'rebuy' else null end;
  if v_slot is null then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
  v_pos := public._play_pos(e.settings, p_hole);
  if v_slot = 'rebuy' then
    if exists (select 1 from public.bet_acts where event_id = e.id and player_id = p_player_id and slot = 'rebuy' and hole <> p_hole) then
      return jsonb_build_object('ok', false, 'error', 'used');
    end if;
  else
    if v_pos < 2 then return jsonb_build_object('ok', false, 'error', 'warmup'); end if;
    if v_pos >= 3 and (select count(*) from public.scores where event_id = e.id and strokes is not null
                        and hole = public._hole_at(e.settings, v_pos - 2))
                      < jsonb_array_length(coalesce(e.roster->'players', '[]'::jsonb)) then
      return jsonb_build_object('ok', false, 'error', 'not_open');
    end if;
    if public._bb_closed(e, p_hole) then return jsonb_build_object('ok', false, 'error', 'closed', 'now', now()); end if;
  end if;
  if p_kind = 'bet' then
    -- seats 0–3 in roster order; position k plays rotation (k − 2) % 3: 0 = 1v2 3v4, 1 = 1v3 2v4, 2 = 1v4 2v3
    select ord - 1 into v_i from jsonb_array_elements(e.roster->'players') with ordinality as t(p, ord) where p->>'id' = p_player_id;
    select ord - 1 into v_j from jsonb_array_elements(e.roster->'players') with ordinality as t(p, ord) where p->>'id' = p_on;
    if v_i is null or v_j is null then return jsonb_build_object('ok', false, 'error', 'bad_player'); end if;
    v_rot := (v_pos - 2) % 3;
    v_opp := case v_rot when 0 then (v_i # 1) when 1 then (v_i # 2) else 3 - v_i end;
    if v_j = v_i or v_j = v_opp then return jsonb_build_object('ok', false, 'error', 'own_matchup'); end if;
  end if;
  insert into public.bet_acts (event_id, player_id, hole, slot, kind, on_player, updated_at)
  values (e.id, p_player_id, p_hole, v_slot, p_kind, case when p_kind = 'bet' then p_on else null end, now())
  on conflict (event_id, player_id, hole, slot) do update
    set kind = excluded.kind, on_player = excluded.on_player, updated_at = excluded.updated_at;
  return jsonb_build_object('ok', true, 'now', now());
end $$;
grant execute on function public.bb_act(text, uuid, text, int, text, text) to anon, authenticated;

-- What this phone may see: its own player's rows, everyone's call-outs and rebuys, and the others' bets once that
-- hole's lines are closed (bets shown before) or the hole is scored (settings.betblitz.betsShown = 'after').
-- `decided` = who has bet or passed on each hole (no sides), for the last call.
create or replace function public.bb_acts_for(p_code text, p_device_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e public.events; v_me text; v_after boolean; v_n int; v_acts jsonb; v_dec jsonb;
begin
  e := public._event(p_code);
  if e.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select player_id into v_me from public.claims where event_id = e.id and device_id = p_device_id;
  v_after := coalesce(e.settings->'betblitz'->>'betsShown', 'before') = 'after';
  v_n := jsonb_array_length(coalesce(e.roster->'players', '[]'::jsonb));
  select coalesce(jsonb_agg(jsonb_build_object('player_id', a.player_id, 'hole', a.hole, 'kind', a.kind,
           'on_player', a.on_player, 'updated_at', a.updated_at) order by a.updated_at), '[]'::jsonb)
    into v_acts
    from public.bet_acts a
   where a.event_id = e.id
     and (a.slot <> 'bet' or a.player_id = v_me
          or (not v_after and public._bb_closed(e, a.hole))
          or (v_after and (select count(*) from public.scores s where s.event_id = e.id and s.hole = a.hole and s.strokes is not null) >= v_n));
  select coalesce(jsonb_agg(jsonb_build_object('player_id', a.player_id, 'hole', a.hole)), '[]'::jsonb)
    into v_dec from public.bet_acts a where a.event_id = e.id and a.slot = 'bet';
  return jsonb_build_object('ok', true, 'acts', v_acts, 'decided', v_dec, 'now', now());
end $$;
grant execute on function public.bb_acts_for(text, uuid) to anon, authenticated;
