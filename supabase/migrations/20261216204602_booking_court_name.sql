-- No default: no booking rows exist yet (booking was a stub until now).
ALTER TABLE "bookings" ADD COLUMN "court_name" text NOT NULL;