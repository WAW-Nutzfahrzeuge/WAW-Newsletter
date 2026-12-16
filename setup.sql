begin;
create schema if not exists waw_private;
create table if not exists waw_private.reviewers(user_id uuid primary key references auth.users(id) on delete cascade);
revoke all on waw_private.reviewers from public,anon,authenticated;
alter table waw_private.reviewers enable row level security;
create or replace function public.waw_team_board(p_id uuid default null,p_state text default null,p_note text default '') returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
if auth.uid() is null or not exists(select from waw_private.reviewers where user_id=auth.uid()) then raise insufficient_privilege;end if;
if p_id is not null then
if not exists(select from public.waw_latest_offer_v1 where inbound_id=p_id) then raise exception 'stale';end if;
insert into public.waw_manual_review(inbound_id,state,note) values(p_id,p_state,p_note) on conflict(inbound_id) do update set state=p_state,note=p_note,updated_at=now();
end if;
return (select coalesce(jsonb_agg(jsonb_build_object('id',l.inbound_id,'date',l.received_at,'email',i.from_email,'v',l.report->'v','test',l.report->'test','lo',l.report->'low','hi',l.report->'high','sale',l.report->'sale','details',split_part(l.report->>'body','ANTWORTENTWURF',1),'state',coalesce(m.state,'Offen'),'note',coalesce(m.note,'')) order by l.received_at desc),'[]') from public.waw_latest_offer_v1 l join public.inbound_messages i on i.id=l.inbound_id left join public.waw_manual_review m on m.inbound_id=l.inbound_id);
end $$;
revoke all on function public.waw_team_board(uuid,text,text) from public,anon;
grant execute on function public.waw_team_board(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
