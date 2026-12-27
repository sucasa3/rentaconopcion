// Actual migration SQL against an isolated in-memory PostgreSQL engine; no network/database credentials.
const {PGlite}=require(process.env.SUCASA_PGLITE_MODULE || '@electric-sql/pglite');const fs=require('fs');const assert=require('assert/strict');
(async()=>{
const db=new PGlite();
await db.exec(`CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';GRANT USAGE ON SCHEMA auth TO authenticated;CREATE TABLE profiles(id uuid PRIMARY KEY,address text,city text,state text,zip text);ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;GRANT SELECT,UPDATE ON profiles TO authenticated;CREATE POLICY own_profile ON profiles TO authenticated USING(id=auth.uid()) WITH CHECK(id=auth.uid());INSERT INTO profiles VALUES('11111111-1111-1111-1111-111111111111','123 Test St.','Example','GA','30000'),('22222222-2222-2222-2222-222222222222','456 Other St.','Example','GA','30000');`);
await db.exec(fs.readFileSync('drizzle/migrations/0062_homeowner_financial_facts.sql','utf8'));
await db.exec(fs.readFileSync('drizzle/migrations/0067_atomic_homeowner_financial_facts.sql','utf8'));
await db.exec(`SET ROLE authenticated;SET request.jwt.claim.sub='11111111-1111-1111-1111-111111111111'`);
const save=(field,n=null,b=null,remove=false)=>db.query('SELECT save_homeowner_financial_fact($1,$2,$3,$4)',[field,n,b,remove]);
const rows=async()=> (await db.query('SELECT field,value_numeric,value_bool FROM homeowner_financial_facts ORDER BY field')).rows;
await save('property_debt',300000);await save('mortgage_rate',6);await save('paid_off',null,true);assert.deepEqual((await rows()).map(x=>x.field),['paid_off']);
await save('property_debt',0);assert.deepEqual((await rows()).map(x=>x.field),['property_debt']);assert.equal(Number((await rows())[0].value_numeric),0);
await save('paid_off',null,false);assert.equal((await rows()).length,2);
await save('paid_off',null,null,true);assert.deepEqual((await rows()).map(x=>x.field),['property_debt']);
for(const bad of [['other',1],['property_debt',-1],['home_value',999],['mortgage_rate',26],['paid_off',1],['property_debt','NaN']])await assert.rejects(()=>save(...bad));
await db.exec(`RESET ROLE; CREATE FUNCTION fail_fact_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected cleanup failure'; END $$; CREATE TRIGGER fail_delete BEFORE DELETE ON homeowner_financial_facts FOR EACH ROW EXECUTE FUNCTION fail_fact_delete(); SET ROLE authenticated`);
await assert.rejects(()=>save('paid_off',null,true));assert.deepEqual((await rows()).map(x=>x.field),['property_debt']); // paid-off insert rolled back
await db.exec('RESET ROLE;DROP TRIGGER fail_delete ON homeowner_financial_facts;SET ROLE authenticated');
await db.exec(`SET request.jwt.claim.sub='22222222-2222-2222-2222-222222222222'`);assert.equal((await rows()).length,0);await save('paid_off',null,true);
await db.exec(`SET request.jwt.claim.sub='11111111-1111-1111-1111-111111111111'`);assert.deepEqual((await rows()).map(x=>x.field),['property_debt']);
await db.exec(`UPDATE profiles SET address='789 New St' WHERE id=auth.uid()`);await save('home_value',600000);const keys=(await db.query('SELECT DISTINCT property_key FROM homeowner_financial_facts ORDER BY property_key')).rows;assert.equal(keys.length,2);
await db.exec(`SET request.jwt.claim.sub=''`);await assert.rejects(()=>save('home_value',500000));await db.exec('RESET ROLE;SET ROLE anon');await assert.rejects(()=>save('home_value',500000));
console.log('PASS: replacement, zero, false, removal, six validation failures, transaction rollback, owner isolation, property isolation, unauthenticated and anonymous denial.');await db.close();
})().catch(e=>{console.error(e);process.exit(1)});
