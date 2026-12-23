ALTER TABLE public.homeowner_gift_invites ADD COLUMN short_code text;

DO $$
DECLARE r RECORD; c text;
BEGIN
  FOR r IN SELECT id FROM public.homeowner_gift_invites WHERE short_code IS NULL LOOP
    LOOP
      c := substr(md5(random()::text || clock_timestamp()::text), 1, 10);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.homeowner_gift_invites g WHERE g.short_code = c);
    END LOOP;
    UPDATE public.homeowner_gift_invites SET short_code = c WHERE id = r.id;
  END LOOP;
END $$;

CREATE UNIQUE INDEX homeowner_gift_invites_short_code_idx ON public.homeowner_gift_invites(short_code);