-- Hand-written: Drizzle can't express exclusion constraints.
--
-- The database itself refuses a second booking on a court that overlaps
-- one already holding, pending or confirmed, however many requests race.
-- Failed and cancelled bookings don't count. Ranges are half-open ([)),
-- so back-to-back bookings (10:00-11:00 then 11:00-12:00) are allowed.

-- btree_gist lets one GiST index mix "=" on text/uuid with "&&" on ranges.
create extension if not exists btree_gist with schema extensions;--> statement-breakpoint

alter table public.bookings
  add constraint bookings_no_court_overlap
  exclude using gist (
    club_id with =,
    court_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  )
  where (status in ('holding', 'pending', 'confirmed'));--> statement-breakpoint

-- Guardrail: one person can't be in two places at once, at any club.
alter table public.bookings
  add constraint bookings_no_person_overlap
  exclude using gist (
    person_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  )
  where (status in ('holding', 'pending', 'confirmed'));
