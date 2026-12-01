-- Reverse Matchup identity guard.
-- A returned person whose name clearly differs from the uploaded contact can never be associated.
-- Name similarity is supporting evidence only; missing or ambiguous names stay in human review.
CREATE OR REPLACE FUNCTION public.reverse_name_evidence(p_contact text,p_person text) RETURNS text
 LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE _c text[]; _p text[]; _overlap int;
BEGIN
 SELECT coalesce(array_agg(t ORDER BY o),'{}') INTO _c FROM (SELECT t,min(ord) o
   FROM regexp_split_to_table(regexp_replace(lower(coalesce(p_contact,'')),'[^a-z[:space:]]',' ','g'),'[[:space:]]+') WITH ORDINALITY x(t,ord)
   WHERE length(t)>1 GROUP BY t) s;
 SELECT coalesce(array_agg(t ORDER BY o),'{}') INTO _p FROM (SELECT t,min(ord) o
   FROM regexp_split_to_table(regexp_replace(lower(coalesce(p_person,'')),'[^a-z[:space:]]',' ','g'),'[[:space:]]+') WITH ORDINALITY x(t,ord)
   WHERE length(t)>1 GROUP BY t) s;
 IF cardinality(_c)=0 OR cardinality(_p)=0 THEN RETURN 'unknown'; END IF;
 SELECT count(*) INTO _overlap FROM unnest(_p) t WHERE t=ANY(_c);
 IF _overlap=0 THEN RETURN 'mismatch'; END IF;
 IF _c[cardinality(_c)]=_p[cardinality(_p)] AND _overlap>=2 THEN RETURN 'match'; END IF;
 RETURN 'partial';
END $$;
REVOKE EXECUTE ON FUNCTION public.reverse_name_evidence(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_name_evidence(text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.confirm_upload_reverse_property(p_property uuid,p_actor uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _p upload_reverse_properties; _s upload_reverse_searches; _org uuid; _type text; _cap int; _client uuid; _row uuid; _next int; _cached boolean; _status text; _contact text; _evidence text;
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
 -- Identity guard: stored evidence only (original uploaded row + saved search result). No caller-supplied name or flag is read.
 SELECT payload->>'name' INTO _contact FROM upload_staged_rows WHERE id=_s.staged_id;
 _evidence:=reverse_name_evidence(_contact,_s.persons->_p.person_index->>'fullName');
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

-- "Not this person": the candidate stays on record, unassociated, and can no longer be confirmed.
CREATE OR REPLACE FUNCTION public.dismiss_upload_reverse_property(p_property uuid,p_actor uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _p upload_reverse_properties; _s upload_reverse_searches;
BEGIN
 SELECT * INTO _p FROM upload_reverse_properties WHERE id=p_property FOR UPDATE;
 SELECT * INTO _s FROM upload_reverse_searches WHERE id=_p.search_id;
 IF NOT EXISTS(SELECT 1 FROM lender_portfolios p WHERE p.id=_s.book_id AND p.assigned_user_id=p_actor AND _s.requested_by=p_actor
   AND EXISTS(SELECT 1 FROM lender_members m WHERE m.user_id=p_actor AND m.lender_org_id=p.lender_org_id)) THEN
   RAISE EXCEPTION 'Match not found' USING ERRCODE='42501';
 END IF;
 IF _p.status='not_this_person' THEN RETURN jsonb_build_object('status',_p.status); END IF;
 IF _p.status NOT IN ('needs_review','waiting_capacity') THEN RAISE EXCEPTION 'Already associated'; END IF;
 UPDATE upload_reverse_properties SET status='not_this_person',confirmed_at=NULL WHERE id=p_property;
 RETURN jsonb_build_object('status','not_this_person');
END $$;
REVOKE EXECUTE ON FUNCTION public.dismiss_upload_reverse_property(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dismiss_upload_reverse_property(uuid,uuid) TO service_role;
