-- Contact-only correction: searchable, editable retained contacts with history-safe re-search.

-- 1. Snapshot of the contact name each search was run for (history never follows later edits).
ALTER TABLE public.upload_reverse_searches ADD COLUMN input_name text;
UPDATE public.upload_reverse_searches s SET input_name = r.payload->>'name'
  FROM public.upload_staged_rows r WHERE r.id = s.staged_id AND s.input_name IS NULL;

-- 2. A contact may hold more than one search, but only for identifiers never searched before.
--    Per-identifier uniqueness (upload_reverse_phone_once / upload_reverse_email_once) is unchanged.
DROP INDEX IF EXISTS public.upload_reverse_staged_filter_once;
CREATE INDEX IF NOT EXISTS upload_reverse_searches_staged_idx ON public.upload_reverse_searches(staged_id);

-- 3. Reservation: same ceiling, cap and global lock; snapshots the name; allows a corrected search
--    only when every identifier sent is unsearched and no earlier search on the contact is unresolved.
CREATE OR REPLACE FUNCTION public.reserve_upload_reverse(p_batch uuid,p_actor uuid,p_items jsonb,p_max_lookups integer,p_max_cost_cents integer,p_month_cap integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _book uuid; _org uuid; _r jsonb; _s upload_staged_rows; _existing uuid; _ids uuid[]:='{}'; _new uuid[]:='{}'; _n int; _used int; _phone text; _email text;
BEGIN
 SELECT b.book_id,p.lender_org_id INTO _book,_org FROM contact_import_batches b JOIN lender_portfolios p ON p.id=b.book_id
 WHERE b.id=p_batch AND b.upload_flow='mixed' AND p.assigned_user_id=p_actor
 AND EXISTS(SELECT 1 FROM lender_members m WHERE m.user_id=p_actor AND m.lender_org_id=p.lender_org_id);
 IF _book IS NULL THEN RAISE EXCEPTION 'Upload not found' USING ERRCODE='42501'; END IF;
 _n:=jsonb_array_length(p_items);
 IF _n<1 OR _n>10 OR p_max_lookups IS DISTINCT FROM _n OR p_max_cost_cents IS NULL OR p_max_cost_cents<_n*30 THEN RAISE EXCEPTION 'Reverse spending ceiling exceeded'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('upload_reverse_global_spend'));
 SELECT coalesce(sum(coalesce(estimated_cost_cents,reserved_cents)),0) INTO _used FROM upload_reverse_searches WHERE created_at>=date_trunc('month',now());
 SELECT _used+coalesce(sum(CASE WHEN status IN ('pending','provider_error') THEN greatest(estimated_cost_cents,30) ELSE estimated_cost_cents END),0)
 INTO _used FROM batchdata_reverse_lookups WHERE created_at>=date_trunc('month',now());
 FOR _r IN SELECT value FROM jsonb_array_elements(p_items) LOOP
   _phone:=nullif(_r->>'phone',''); _email:=nullif(_r->>'email','');
   SELECT * INTO _s FROM upload_staged_rows WHERE id=(_r->>'stagedId')::uuid AND batch_id=p_batch AND book_id=_book AND outcome='contact_only' FOR UPDATE;
   IF _s.id IS NULL OR (_phone IS NULL AND _email IS NULL) THEN RAISE EXCEPTION 'Contact not eligible'; END IF;
   -- Any identifier already searched in this book is a reuse: never dispatched again.
   SELECT id INTO _existing FROM upload_reverse_searches WHERE book_id=_book AND (input_phone=_phone OR input_email=_email) LIMIT 1;
   -- Same contact, nothing new supplied: reuse its latest search.
   IF _existing IS NULL AND NOT EXISTS(SELECT 1 FROM upload_reverse_searches WHERE staged_id=_s.id) THEN NULL; END IF;
   IF _existing IS NULL THEN
     IF EXISTS(SELECT 1 FROM upload_reverse_searches WHERE staged_id=_s.id AND status NOT IN ('no_match','matched','needs_review'))
     THEN RAISE EXCEPTION 'unresolved_search — an earlier search for this contact is still held'; END IF;
     IF EXISTS(SELECT 1 FROM batchdata_reverse_lookups WHERE (org_id=_org OR requested_by=p_actor) AND
       (input_phone=_phone OR input_email=_email))
     OR EXISTS(SELECT 1 FROM upload_reverse_searches s JOIN lender_portfolios bp ON bp.id=s.book_id
       WHERE (bp.lender_org_id=_org OR s.requested_by=p_actor) AND
       (s.input_phone=_phone OR s.input_email=_email))
     THEN RAISE EXCEPTION 'Previously searched contact — no repeat paid search'; END IF;
     IF p_month_cap IS NULL OR _used+30>p_month_cap THEN RAISE EXCEPTION 'Monthly reverse spending limit'; END IF;
     INSERT INTO upload_reverse_searches(batch_id,staged_id,book_id,requested_by,input_phone,input_email,input_name)
     VALUES(p_batch,_s.id,_book,p_actor,_phone,_email,_s.payload->>'name') RETURNING id INTO _existing;
     _new:=array_append(_new,_existing); _used:=_used+30;
   END IF;
   _ids:=array_append(_ids,_existing);
 END LOOP;
 RETURN jsonb_build_object('ids',_ids,'dispatchIds',_new,'maxCostCents',cardinality(_new)*30);
END $$;
REVOKE EXECUTE ON FUNCTION public.reserve_upload_reverse(uuid,uuid,jsonb,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_upload_reverse(uuid,uuid,jsonb,integer,integer,integer) TO service_role;

-- 4. The one-time all-persons re-search keeps the original search's name snapshot.
CREATE OR REPLACE FUNCTION public.reserve_upload_reverse_rerun(p_search uuid, p_actor uuid, p_max_cost_cents integer, p_month_cap integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _o upload_reverse_searches; _org uuid; _used int; _id uuid;
BEGIN
 IF p_max_cost_cents IS DISTINCT FROM 30 THEN RAISE EXCEPTION 'Reverse spending ceiling exceeded'; END IF;
 SELECT * INTO _o FROM upload_reverse_searches WHERE id=p_search FOR UPDATE;
 SELECT p.lender_org_id INTO _org FROM lender_portfolios p WHERE p.id=_o.book_id AND p.assigned_user_id=p_actor
   AND EXISTS(SELECT 1 FROM lender_members m WHERE m.user_id=p_actor AND m.lender_org_id=p.lender_org_id);
 IF _o.id IS NULL OR _o.requested_by<>p_actor OR _org IS NULL THEN RAISE EXCEPTION 'Search not found' USING ERRCODE='42501'; END IF;
 IF _o.owner_filter<>'owners_only' OR _o.status<>'no_match' OR _o.rerun_of IS NOT NULL THEN RAISE EXCEPTION 'This result is not eligible for a filter-change search'; END IF;
 IF EXISTS(SELECT 1 FROM upload_reverse_searches s JOIN lender_portfolios bp ON bp.id=s.book_id
   WHERE s.owner_filter='all_persons' AND (bp.lender_org_id=_org OR s.requested_by=p_actor OR s.staged_id=_o.staged_id)
   AND (s.staged_id=_o.staged_id OR s.input_phone=_o.input_phone OR s.input_email=_o.input_email))
 THEN RAISE EXCEPTION 'Already searched with the all-persons filter — no repeat paid search'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('upload_reverse_global_spend'));
 SELECT coalesce(sum(coalesce(estimated_cost_cents,reserved_cents)),0) INTO _used FROM upload_reverse_searches WHERE created_at>=date_trunc('month',now());
 SELECT _used+coalesce(sum(CASE WHEN status IN ('pending','provider_error') THEN greatest(estimated_cost_cents,30) ELSE estimated_cost_cents END),0)
   INTO _used FROM batchdata_reverse_lookups WHERE created_at>=date_trunc('month',now());
 IF p_month_cap IS NULL OR _used+30>p_month_cap THEN RAISE EXCEPTION 'Monthly reverse spending limit'; END IF;
 INSERT INTO upload_reverse_searches(batch_id,staged_id,book_id,requested_by,input_phone,input_email,owner_filter,rerun_of,input_name)
 VALUES(_o.batch_id,_o.staged_id,_o.book_id,p_actor,_o.input_phone,_o.input_email,'all_persons',_o.id,_o.input_name) RETURNING id INTO _id;
 RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.reserve_upload_reverse_rerun(uuid,uuid,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_upload_reverse_rerun(uuid,uuid,integer,integer) TO service_role;

-- 5. Identity guard reads the name saved with the search, never the contact's current (editable) name.
CREATE OR REPLACE FUNCTION public.confirm_upload_reverse_property(p_property uuid,p_actor uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _p upload_reverse_properties; _s upload_reverse_searches; _org uuid; _type text; _cap int; _client uuid; _row uuid; _next int; _cached boolean; _status text; _evidence text;
BEGIN
 SELECT * INTO _p FROM upload_reverse_properties WHERE id=p_property FOR UPDATE;
 SELECT * INTO _s FROM upload_reverse_searches WHERE id=_p.search_id;
 SELECT p.lender_org_id,o.org_type INTO _org,_type FROM lender_portfolios p JOIN lender_orgs o ON o.id=p.lender_org_id
 WHERE p.id=_s.book_id AND p.assigned_user_id=p_actor AND _s.requested_by=p_actor
 AND EXISTS(SELECT 1 FROM lender_members m WHERE m.user_id=p_actor AND m.lender_org_id=p.lender_org_id);
 IF _org IS NULL THEN RAISE EXCEPTION 'Match not found' USING ERRCODE='42501'; END IF;
 IF _p.status IN ('added','already_in_book') THEN RETURN jsonb_build_object('status',_p.status); END IF;
 IF _s.status NOT IN ('matched','needs_review') THEN RAISE EXCEPTION 'Result cannot be confirmed'; END IF;
 IF _p.status NOT IN ('needs_review','waiting_capacity') THEN RAISE EXCEPTION 'Result cannot be confirmed'; END IF;
 -- Identity guard: stored evidence only (name snapshot saved with the search + saved search result).
 -- Editing the contact later cannot change this comparison. No caller-supplied name or flag is read.
 _evidence:=reverse_name_evidence(_s.input_name,_s.persons->_p.person_index->>'fullName');
 IF _evidence='mismatch' THEN RAISE EXCEPTION 'identity_mismatch' USING ERRCODE='P0001'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('org_capacity:'||_org::text));
 PERFORM 1 FROM contact_import_batches WHERE id=_s.batch_id FOR UPDATE;
 SELECT id INTO _client FROM lender_portfolio_clients WHERE portfolio_id=_s.book_id AND archived_at IS NULL AND address_key=_p.payload->>'address_key' LIMIT 1;
 IF _client IS NOT NULL THEN
   UPDATE upload_reverse_properties SET status='already_in_book',client_id=_client,confirmed_at=now() WHERE id=p_property;
   RETURN jsonb_build_object('status','already_in_book');
 END IF;
 IF _type='agent' THEN _cap:=private.agent_credit_remaining(_org);
 ELSE _cap:=org_profile_capacity(_org)-org_active_profile_count(_org); END IF;
 IF coalesce(_cap,0)<=0 THEN
   UPDATE upload_reverse_properties SET status='waiting_capacity',confirmed_at=now() WHERE id=p_property;
   RETURN jsonb_build_object('status','waiting_capacity');
 END IF;
 SELECT EXISTS(SELECT 1 FROM property_intel WHERE lower(split_part(address_line1,',',1))=lower(_p.payload->>'address')
 AND left(zip,5)=left(_p.payload->>'zip',5) AND (avm IS NOT NULL OR detail IS NOT NULL)) INTO _cached;
 PERFORM set_config('sucasa.intake_hold',_s.batch_id::text,true);
 INSERT INTO lender_portfolio_clients(portfolio_id,client_name,client_email,client_phone,address_line1,city,state,zip,address_key)
 VALUES(_s.book_id,_p.payload->>'name',_s.input_email,_s.input_phone,_p.payload->>'address',_p.payload->>'city',_p.payload->>'state',_p.payload->>'zip',_p.payload->>'address_key') RETURNING id INTO _client;
 INSERT INTO enrichment_intake_holds(client_id,batch_id) VALUES(_client,_s.batch_id) ON CONFLICT(client_id) DO NOTHING;
 PERFORM set_config('sucasa.intake_hold','',true);
 SELECT coalesce(max(row_number),0)+1 INTO _next FROM upload_staged_rows WHERE batch_id=_s.batch_id;
 _status:=CASE WHEN _cached THEN 'added_cached' ELSE 'added_needs_lookup' END;
 INSERT INTO upload_staged_rows(batch_id,book_id,row_number,outcome,cached,payload,client_id)
 VALUES(_s.batch_id,_s.book_id,_next,_status,_cached,_p.payload,_client) RETURNING id INTO _row;
 UPDATE upload_reverse_properties SET status='added',staged_id=_row,client_id=_client,confirmed_at=now() WHERE id=p_property;
 RETURN jsonb_build_object('status','added','cached',_cached);
END $$;
REVOKE EXECUTE ON FUNCTION public.confirm_upload_reverse_property(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_upload_reverse_property(uuid,uuid) TO service_role;

-- 6. Contact-only rows of one book, for anyone who can already see that book. Read-only.
--    A contact leaves this list once one of its Matchup properties is added (or found already in the book).
CREATE OR REPLACE FUNCTION public.book_contact_only_rows(p_book uuid)
 RETURNS TABLE(staged_id uuid, batch_id uuid, contact_name text, contact_phone text, contact_email text,
   created_at timestamptz, edited boolean, can_edit boolean, search_count integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT r.id, r.batch_id, r.payload->>'name', r.payload->>'phone', r.payload->>'email', r.created_at,
   r.payload ? 'uploaded',
   coalesce(p.assigned_user_id = auth.uid(), false)
     AND EXISTS(SELECT 1 FROM lender_members m WHERE m.user_id = auth.uid() AND m.lender_org_id = p.lender_org_id),
   (SELECT count(*)::int FROM upload_reverse_searches s WHERE s.staged_id = r.id)
 FROM upload_staged_rows r JOIN lender_portfolios p ON p.id = r.book_id
 WHERE r.book_id = p_book AND r.outcome = 'contact_only' AND r.promoted_at IS NULL
   AND lender_book_visible(auth.uid(), p.lender_org_id, p.assigned_user_id)
   AND NOT EXISTS(SELECT 1 FROM upload_reverse_properties c JOIN upload_reverse_searches s ON s.id = c.search_id
     WHERE s.staged_id = r.id AND c.status IN ('added','already_in_book'))
 ORDER BY r.created_at DESC, r.row_number
$$;
REVOKE EXECUTE ON FUNCTION public.book_contact_only_rows(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.book_contact_only_rows(uuid) TO authenticated, service_role;

-- 7. In-place correction of a retained contact. Own book only (seeing a book does not allow editing it).
--    Keeps the row, its batch and its searches; keeps the values as uploaded; starts no search or lookup.
CREATE OR REPLACE FUNCTION public.update_staged_contact(p_staged uuid,p_actor uuid,p_name text,p_phone text,p_email text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _s upload_staged_rows; _phone text:=nullif(btrim(coalesce(p_phone,'')),''); _email text:=nullif(lower(btrim(coalesce(p_email,''))),'');
 _name text:=nullif(btrim(coalesce(p_name,'')),''); _pk text; _ek text; _key text;
BEGIN
 SELECT * INTO _s FROM upload_staged_rows WHERE id=p_staged FOR UPDATE;
 IF _s.id IS NULL OR NOT EXISTS(SELECT 1 FROM lender_portfolios p WHERE p.id=_s.book_id AND p.assigned_user_id=p_actor
   AND EXISTS(SELECT 1 FROM lender_members m WHERE m.user_id=p_actor AND m.lender_org_id=p.lender_org_id))
 THEN RAISE EXCEPTION 'contact_not_found' USING ERRCODE='42501'; END IF;
 IF _s.outcome<>'contact_only' OR _s.promoted_at IS NOT NULL OR EXISTS(SELECT 1 FROM upload_reverse_properties c
   JOIN upload_reverse_searches s ON s.id=c.search_id WHERE s.staged_id=_s.id AND c.status IN ('added','already_in_book'))
 THEN RAISE EXCEPTION 'contact_not_editable'; END IF;
 IF _name IS NULL THEN RAISE EXCEPTION 'name_required'; END IF;
 IF _phone IS NOT NULL AND _phone !~ '^[2-9][0-9]{2}[2-9][0-9]{6}$' THEN RAISE EXCEPTION 'invalid_phone'; END IF;
 IF _email IS NOT NULL AND _email !~ '^[^[:space:]@,;()]+@[^[:space:]@,;()]+\.[^[:space:]@,;()]+$' THEN RAISE EXCEPTION 'invalid_email'; END IF;
 IF _phone IS NULL AND _email IS NULL THEN RAISE EXCEPTION 'identifier_required'; END IF;
 _pk:='phone:'||_phone; _ek:='email:'||_email;
 -- Keep the existing key while its identifier is unchanged, so later uploads still recognise this contact.
 _key:=CASE WHEN _s.identity_key IS NOT NULL AND _s.identity_key IN (_pk,_ek) THEN _s.identity_key ELSE coalesce(_ek,_pk) END;
 IF EXISTS(SELECT 1 FROM upload_staged_rows o WHERE o.book_id=_s.book_id AND o.id<>_s.id AND o.promoted_at IS NULL
   AND o.outcome IN ('contact_only','waiting_capacity') AND o.identity_key IN (_pk,_ek))
 THEN RAISE EXCEPTION 'duplicate_contact'; END IF;
 UPDATE upload_staged_rows SET identity_key=_key,
   payload=payload || jsonb_build_object('name',_name,'phone',_phone,'email',_email,
     'uploaded',coalesce(payload->'uploaded',jsonb_build_object('name',payload->'name','phone',payload->'phone','email',payload->'email')),
     'edited_at',now(),'edited_by',p_actor)
 WHERE id=_s.id;
 RETURN jsonb_build_object('id',_s.id,'name',_name,'phone',_phone,'email',_email);
END $$;
REVOKE EXECUTE ON FUNCTION public.update_staged_contact(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.update_staged_contact(uuid,uuid,text,text,text) TO service_role;