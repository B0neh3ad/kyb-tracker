create table kyb.point_notes (
  id uuid primary key,
  point uuid not null references kyb.points(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 140),
  at timestamptz not null default clock_timestamp()
);
create index point_notes_point on kyb.point_notes(point, at desc);
alter table kyb.point_notes enable row level security;
revoke all on kyb.point_notes from public, anon, authenticated;
