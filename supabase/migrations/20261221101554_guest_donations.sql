alter table kyb.requests
  alter column uid drop not null,
  add column guest text,
  add column guest_name text,
  add constraint requests_actor check ((uid is null) <> (guest is null)),
  add constraint requests_public_name check (
    case when guest is not null and mode = 'named'
      then guest_name is not null and length(trim(guest_name)) between 1 and 20
      else guest_name is null end
  );

create index requests_guest on kyb.requests (guest, at desc) where guest is not null;

-- Keep unrelated visitors separate even when they use the same public name.
create or replace view kyb.ranking with (security_invoker=true) as
  select d.uid, d.donor, d.mode, sum(d.amount) as total,
         rank() over(order by sum(d.amount) desc) as rank
    from kyb.deposits d
    left join kyb.requests r on r.id = d.request
   where d.cancelled is null and d.mode != 'private'
   group by d.uid, d.donor, d.mode, r.guest;
