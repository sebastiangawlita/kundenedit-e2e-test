create table einstellung (
  id int primary key default 1 check (id = 1),
  firma text not null default '', anschrift text not null default '', register text not null default '',
  vertreter text not null default '', email text not null default '', steuernummer text not null default '',
  bank text not null default '', nutzungsbedingungen_url text not null default '', datenschutz_url text not null default '',
  impressum_url text not null default '', zahlungsziel_tage int not null default 14,
  bestellungen_offen boolean not null default false
);
insert into einstellung default values;

create table partner (
  id bigint generated always as identity primary key,
  firma text not null, strasse text not null default '', plz text not null default '', ort text not null default '',
  land text not null default 'DE', vertreter text not null default '', register text not null default '',
  ust_id text not null default '', steuernummer text not null default '',
  kunden_email text not null default '', kunden_telefon text not null default '',
  intern_email text not null default '', intern_telefon text not null default '',
  ruecksende_anschrift text not null default '', zahlungsarten text not null default '',
  weee text not null default '', batterie text not null default '', lucid text not null default '',
  agb_url text not null default '', widerruf_url text not null default '', datenschutz_url text not null default '',
  status text not null default 'vorbereitung' check (status in ('vorbereitung','aktiv','gesperrt')),
  sperrgrund text not null default '',
  provision_bp int not null default 1200 check (provision_bp between 0 and 5000),
  mindest_cent int not null default 200 check (mindest_cent >= 0),
  start_bp int not null default 1000 check (start_bp between 0 and 5000),
  start_monate int not null default 3 check (start_monate between 0 and 24),
  erstellt_am timestamptz not null default now()
);

create table nutzer (
  id bigint generated always as identity primary key,
  email text not null unique check (email = lower(email)), name text not null,
  rolle text not null check (rolle in ('admin','partner')),
  partner_id bigint references partner(id),
  passwort text, totp text, totp_aktiv boolean not null default false, totp_schritt bigint not null default 0,
  aktiv boolean not null default true, letzter_login timestamptz, erstellt_am timestamptz not null default now(),
  check ((rolle = 'partner') = (partner_id is not null))
);
create table sitzung (
  token text primary key, nutzer_id bigint not null references nutzer(id) on delete cascade,
  voll boolean not null, erstellt_am timestamptz not null default now(), zuletzt_am timestamptz not null default now()
);
create table zugangslink (
  token text primary key, nutzer_id bigint not null references nutzer(id) on delete cascade,
  gueltig_bis timestamptz not null
);
create table versuch (schluessel text not null, am timestamptz not null default now());
create index on versuch (schluessel, am);

create table produkt (
  id bigint generated always as identity primary key,
  partner_id bigint not null references partner(id),
  kennung text not null unique check (kennung ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null, beschreibung text not null default '', artikelnummer text not null default '', ean text not null default '',
  preis_cent int not null check (preis_cent > 0), ust_prozent int not null default 19 check (ust_prozent in (0,7,19)),
  versand_cent int not null default 0 check (versand_cent >= 0), lieferzeit text not null default '',
  bestand int not null default 0 check (bestand >= 0),
  hersteller text not null default '', eu_verantwortlich text not null default '', sicherheit text not null default '',
  akku boolean not null default false,
  sichtbar boolean not null default true, freigegeben_am timestamptz, erstellt_am timestamptz not null default now()
);
create table nachweis (
  id bigint generated always as identity primary key,
  partner_id bigint not null references partner(id), produkt_id bigint references produkt(id) on delete cascade,
  art text not null, dateiname text not null, mime text not null, groesse int not null, inhalt bytea not null,
  erstellt_am timestamptz not null default now()
);

create sequence bestellnummer start 1001;
create table bestellung (
  id bigint generated always as identity primary key,
  nummer text not null unique default 'B-' || nextval('bestellnummer'),
  formular text unique, partner_id bigint not null references partner(id), produkt_id bigint not null references produkt(id),
  produkt_name text not null, menge int not null check (menge between 1 and 10),
  einzel_cent int not null, waren_cent int not null, versand_cent int not null, ust_prozent int not null,
  kunde_schluessel text, kunde_name text, kunde_email text, kunde_telefon text, kunde_strasse text, kunde_plz text, kunde_ort text,
  kunde_land text not null default 'DE', kunde_notiz text, anonym_am timestamptz,
  status text not null default 'eingegangen'
    check (status in ('eingegangen','angenommen','abgelehnt','bezahlt','versandt','storniert','widerrufen','erstattet')),
  eingang_am timestamptz not null default now(), angenommen_am timestamptz, abgelehnt_am timestamptz, bezahlt_am timestamptz,
  versandt_am timestamptz, storniert_am timestamptz, widerrufen_am timestamptz, erstattet_am timestamptz,
  erstattet_cent int not null default 0, sendungsnummer text not null default '',
  provision_bp int, mindest_cent int,
  check (erstattet_cent between 0 and waren_cent), check (bezahlt_am is null or (provision_bp is not null and mindest_cent is not null))
);
create index on bestellung (partner_id, eingang_am desc);
create index on bestellung (kunde_schluessel);
create index on bestellung (bezahlt_am);
create table ereignis (
  id bigint generated always as identity primary key,
  bestellung_id bigint not null references bestellung(id) on delete cascade,
  art text not null, text text not null default '', vorher jsonb, zurueckgenommen boolean not null default false,
  nutzer_id bigint references nutzer(id), am timestamptz not null default now()
);

-- Einzige Stelle, an der Umsatz und Provision berechnet werden (Anlage 1 des Händlervertrags).
create view bestellwert as
select b.*, w.netto_cent,
  case when w.netto_cent > 0 then greatest(b.mindest_cent, round(w.netto_cent * b.provision_bp / 10000.0)::int) else 0 end as provision_cent
from bestellung b, lateral (select case
  when b.bezahlt_am is null or b.abgelehnt_am is not null or b.storniert_am is not null or b.widerrufen_am is not null then 0
  else round((b.waren_cent - b.erstattet_cent) * 100.0 / (100 + b.ust_prozent))::int end as netto_cent) w;

create table rechnungszaehler (jahr int primary key, stand int not null);
create table rechnung (
  id bigint generated always as identity primary key,
  nummer text not null unique, art text not null check (art in ('rechnung','storno')),
  partner_id bigint not null references partner(id), monat date not null,
  storniert boolean not null default false, bezug_id bigint references rechnung(id),
  absender jsonb not null, empfaenger jsonb not null, summe_cent int not null,
  datum date not null, faellig date not null, bezahlt_am timestamptz
);
create unique index rechnung_je_monat on rechnung (partner_id, monat) where art = 'rechnung' and not storniert;
create table rechnungsposition (
  id bigint generated always as identity primary key,
  rechnung_id bigint not null references rechnung(id), bestellung_id bigint not null references bestellung(id),
  text text not null, netto_cent int not null, betrag_cent int not null
);
create index on rechnungsposition (bestellung_id);

create table mail (
  id bigint generated always as identity primary key,
  bestellung_id bigint references bestellung(id) on delete cascade,
  an text not null, betreff text not null, inhalt text not null,
  erstellt_am timestamptz not null default now(), gesendet_am timestamptz, fehler text not null default ''
);
create table protokoll (
  id bigint generated always as identity primary key, am timestamptz not null default now(),
  nutzer_id bigint references nutzer(id), partner_id bigint, text text not null
);
