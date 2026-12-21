-- Keep the original schedule for consent v1. Only v2 permits immediate publication.
alter table kyb.points
  drop constraint points_check,
  add constraint points_publication_time check (
    (consent = 1 and visible >= at + interval '10 minutes')
    or (consent = 2 and visible >= at)
  ),
  add column sharing_version integer;
