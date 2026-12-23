DO $$
BEGIN
  IF to_regprocedure('uuidv7()') IS NULL THEN
    CREATE FUNCTION public.uuidv7() RETURNS uuid
    LANGUAGE plpgsql VOLATILE
    SET search_path = ''
    AS $fn$
    DECLARE
      us  bigint := floor(extract(epoch FROM clock_timestamp()) * 1000000);
      rnd text   := replace(gen_random_uuid()::text, '-', '');
    BEGIN
      RETURN (
        lpad(to_hex(us / 1000), 12, '0')
        || '7'
        || lpad(to_hex((us % 1000) * 4096 / 1000), 3, '0')
        || substr(rnd, 17, 16)
      )::uuid;
    END
    $fn$;
  END IF;
END
$$;
