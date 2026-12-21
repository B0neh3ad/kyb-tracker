create schema kyb;
revoke all on schema kyb from public, anon, authenticated;
set local search_path = kyb, pg_catalog;

create table users(
 id uuid primary key default gen_random_uuid(), login text unique not null,
 password text not null, recovery text not null, role text not null default 'member' check(role in ('member','owner','admin')),
 nickname text not null, bio text default '', color text default '#b4e6cd', avatar uuid, named boolean default true
);
create unique index one_owner on users(role) where role='owner';
create table sessions(token text primary key, uid uuid references users not null, expires timestamptz not null, challenge text, verified timestamptz);
create table passkeys(id text primary key, uid uuid references users not null, key text not null, counter bigint not null);
create table limits(k text primary key, n int not null, expires timestamptz not null);
create table audit(id uuid primary key default gen_random_uuid(), uid uuid references users, action text not null, target uuid, at timestamptz default now());
create table sharing(id boolean primary key check(id), version int default 0, active boolean default true);
insert into sharing(id) values(true);
create table points(
 id uuid primary key, uid uuid references users not null, consent int not null, segment int not null,
 observed timestamptz not null, at timestamptz not null, visible timestamptz not null check(visible>=at+interval '10 minutes'),
 lat double precision not null, lng double precision not null, meters int not null, hidden boolean default false
);
create index timeline on points(visible) where not hidden;
create table accounts(id uuid primary key default gen_random_uuid(), bank text not null, holder text not null, number text not null, at timestamptz default now());
create table requests(
 id uuid primary key, uid uuid references users not null, account uuid references accounts not null, sender text,
 amount int not null check(amount>0), mode text not null check(mode in ('named','anonymous','private')),
 status text default 'pending' check(status in ('pending','approved','revise','cancelled')), reason text, at timestamptz default now(), updated timestamptz default now(), version int default 1
);
create table deposits(
 id uuid primary key, request uuid unique references requests, account uuid references accounts not null, uid uuid references users,
 donor text, sender text, amount int not null check(amount>0), mode text not null check(mode in ('named','anonymous','private')),
 ref text not null, at timestamptz default now(), cancelled text, unique(account,ref)
);
create table history(id uuid primary key default gen_random_uuid(), uid uuid references users, mode text, amount int8, rank int8, at timestamptz default now());
create view ranking with (security_invoker=true) as
 select uid, donor, mode,sum(amount) as total, rank() over(order by sum(amount) desc) as rank
 from deposits where cancelled is null and mode!='private' group by uid,donor,mode;

create table media(id uuid primary key,uid uuid references users not null,avatar boolean not null, at timestamptz default now());
create table entries(
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('post','cheer','comment','reply','thanks')),
 uid uuid references users, guest text, name text, body text not null, photos uuid[] not null default '{}',
 parent uuid references entries, reply uuid references entries, deposit uuid unique references deposits,
 point uuid references points, at timestamptz default now(), hidden boolean default false, published boolean default true,
 check((uid is null)<>(guest is null)),check((kind in ('comment','reply'))=(parent is not null)),check((kind='thanks')=(deposit is not null))
);
create index feed on entries(at desc,id desc);
create index thread on entries(parent,at);
create index mine on entries(uid,kind);
create table likes(entry uuid references entries, actor text,primary key(entry,actor));
create table suggestions(id uuid primary key default gen_random_uuid(), category text not null,body text not null,at timestamptz default now(), reviewer uuid references users, checked timestamptz);
create table views(visitor text, tab text, device text,at timestamptz default now());
create index view_time on views(at);
revoke all on all tables in schema kyb from public, anon, authenticated;
do $$declare t record;
begin
 for t in select tablename from pg_tables where schemaname='kyb' loop
 execute format('alter table kyb.%I enable row level security', t.tablename);
 end loop;
end$$;
