ALTER TABLE "reservations" ADD COLUMN "pickup_code" text;--> statement-breakpoint
DO $$
DECLARE
  rec RECORD;
  body12 text;
  digits16 text;
  s integer;
  i integer;
  d integer;
  cd integer;
  candidate text;
BEGIN
  FOR rec IN SELECT id FROM "reservations" WHERE "pickup_code" IS NULL LOOP
    LOOP
      body12 := lpad((floor(random() * 1000000000000))::bigint::text, 12, '0');
      digits16 := '2998' || body12;
      s := 0;
      FOR i IN 1..16 LOOP
        d := ascii(substr(digits16, i, 1)) - 48;
        IF (i % 2) = 0 THEN
          s := s + d * 3;
        ELSE
          s := s + d;
        END IF;
      END LOOP;
      cd := (10 - (s % 10)) % 10;
      candidate := digits16 || cd::text;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM "reservations" WHERE "pickup_code" = candidate);
    END LOOP;
    UPDATE "reservations" SET "pickup_code" = candidate WHERE id = rec.id;
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "reservations" ALTER COLUMN "pickup_code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_pickup_code_unique" UNIQUE("pickup_code");