-- Widerrufe, die Kunden selbst über /widerruf erklären (§ 356a BGB).
create table widerruf (
  id bigint generated always as identity primary key,
  formular text not null unique, bestellung_id bigint references bestellung(id) on delete cascade,
  nummer text not null, name text not null, email text not null, umfang text not null default '',
  eingang_am timestamptz not null default now(), erledigt_am timestamptz
);
create index on widerruf (bestellung_id);
