import { describe, expect, it, vi } from "vitest";
import { saveHomeownerFactAtomic } from "./homeowner-facts.server";
describe("atomic financial save adapter", () => {
  it.each([true,false,0,300000,null])("preserves the exact answer %s in a single RPC", async value=>{
    const rpc=vi.fn().mockResolvedValue({error:null});
    const field=typeof value==='boolean'?'paid_off':'property_debt';
    expect(await saveHomeownerFactAtomic({rpc},field,value)).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('save_homeowner_financial_fact',{_field:field,_numeric:typeof value==='number'?value:null,_boolean:typeof value==='boolean'?value:null,_remove:value===null});
  });
  it("does not fall back to separate writes when the RPC is unavailable",async()=>{
    const rpc=vi.fn().mockResolvedValue({error:{message:'unavailable'}});const from=vi.fn();
    expect(await saveHomeownerFactAtomic({rpc,from},'paid_off',true)).toBe(false);expect(from).not.toHaveBeenCalled();
  });
});
