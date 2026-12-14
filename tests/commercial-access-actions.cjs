'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const original=fs.readFileSync('supabase/functions/manage-advisor/index.ts','utf8');
const text=stripTypeScriptTypes(original.replace(/^import[^\n]+\n/,''),{mode:'strip'});
const profiles={
 tech:{id:'tech',role:'tech_admin',active:true,organization_id:'synthetic-a'},
 op:{id:'op',role:'admin',active:true,organization_id:'synthetic-a'},
 advisor:{id:'advisor',role:'advisor',active:true,organization_id:'synthetic-a'},
 inactive:{id:'inactive',role:'advisor',active:false,organization_id:'synthetic-a'},
 foreign:{id:'foreign',role:'advisor',active:true,organization_id:'synthetic-b'}
};
async function run(){
 let handler, actions=[];
 function createClient(_url,key,options){
  if(key==='anon_key')return {auth:{getUser:async()=>({
   data:{user:{id:options.global.headers.Authorization.slice(7)}},error:null
  })}};
  assert.equal(key,'service_key');
  function from(table){
   const f={};
   return {select(){return this;},eq(k,v){f[k]=v;return this;},order(){return this;},
    single:async()=>({data:profiles[f.id]||null}),maybeSingle:async()=>({data:{status:'active',seat_limit:50}}),
    async limit(){return {data:Object.values(profiles).filter(p=>p.organization_id===f.organization_id&&p.role===f.role&&(f.active===undefined||p.active===f.active)).slice(0,1)};},
    then(ok,bad){return Promise.resolve({data:Object.values(profiles).filter(p=>p.organization_id===f.organization_id&&p.active)}).then(ok,bad);},
    async upsert(p){assert.equal(table,'profiles');actions.push(['profileWrite',p.role,p.active]);return {error:null};}};
  }
  return {from,auth:{admin:{
   async createUser(){actions.push(['newAuth']);return {data:{user:{id:'synthetic-created'}},error:null};},
   async updateUserById(){actions.push(['writeAuth']);return {error:null};},
   async deleteUser(){actions.push(['deleteAuth']);return {error:null};}
  }}};
 }
 const ctx=vm.createContext({Request,Response,Date,createClient,Deno:{env:{get:key=>({SUPABASE_URL:'http://localhost.invalid',SUPABASE_ANON_KEY:'anon_key',SUPABASE_SERVICE_ROLE_KEY:'service_key'})[key]},serve:fn=>{handler=fn;}}});
 vm.runInContext(text,ctx);
 const base={action:'upsert',fullName:'Synthetic Account',email:'fake@example.invalid',password:'Sample9!password'};
 const req=(role,body)=>handler(new Request('http://localhost.invalid',{
  method:'POST',headers:{Authorization:'Bearer '+role,'Content-Type':'application/json'},body:JSON.stringify(body)
 }));
 assert.equal((await req('op',{...base,role:'admin'})).status,403);
 assert.equal((await req('op',{...base,role:'tech_admin'})).status,403);
 assert.equal((await req('op',{action:'delete',id:'advisor'})).status,403);
 assert.equal((await req('op',{...base,id:'tech',role:'advisor'})).status,403);
 assert.equal((await req('advisor',{...base,role:'advisor'})).status,403);
 assert.equal((await req('inactive',{...base,role:'advisor'})).status,403);
 assert.equal((await req('tech',{...base,id:'foreign',role:'advisor'})).status,403);
 assert.equal((await req('tech',{...base,id:'tech',role:'advisor',active:false})).status,400);
 assert.deepEqual(actions,[]);
 for(const [actor,form] of [
  ['op',{...base,role:'advisor'}],
  ['op',{...base,id:'advisor',role:'advisor',active:false}],
  ['op',{...base,id:'advisor',role:'advisor',email:'changed@example.invalid'}],
  ['op',{...base,id:'advisor',role:'advisor',password:'Other!strong9'}],
  ['op',{...base,action:'bootstrap'}],
  ['advisor',{...base,action:'bootstrap'}],
  ['tech',{...base,id:'advisor',role:'tech_admin'}],
  ['tech',{...base,role:'tech_admin',active:false}],
  ['tech',{action:'delete',id:'tech'}],
 ]){
  const expected=form.action==='delete'&&actor==='tech'?400:403;
  assert.equal((await req(actor,form)).status,expected);
 }
 assert.deepEqual(actions,[],'Denied requests never mutate Auth or profiles');
 assert.equal((await req('tech',{...base,id:'advisor',role:'advisor',active:false})).status,200);
 assert.deepEqual(actions,[['writeAuth'],['profileWrite','advisor',false]]);
 actions=[];
 assert.equal((await req('tech',{...base,role:'admin'})).status,200);
 assert.deepEqual(actions,[['newAuth'],['profileWrite','admin',true]]);
 console.log('PASS: technical vs operational account controls and operational management denied before writes');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
