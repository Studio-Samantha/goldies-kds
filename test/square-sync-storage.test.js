const assert=require('node:assert/strict');
const Module=require('node:module');
const test=require('node:test');
process.env.GOLDIES_TEST_MODE='1'; process.env.SUPABASE_URL='https://fake.invalid'; process.env.SUPABASE_SERVICE_ROLE_KEY='offline-test-only';
let row=null, storedItems=[], writes=0, deletes=0, inserts=0, failInsert=false,paginationFixture=null;
const db={from(table){if(paginationFixture)return paginationFixture.from(table);let action;return {select(){action='select';return this},delete(){action='delete';return this},eq(){return this},order(){return this},maybeSingle(){return Promise.resolve({data:row,error:null})},upsert(value){writes++;row=structuredClone(value);return Promise.resolve({error:null})},insert(value){inserts++;if(failInsert)return Promise.resolve({error:{message:'offline fixture insert failed'}});storedItems=structuredClone(value);return Promise.resolve({error:null})},then(resolve,reject){if(action==='delete'){deletes++;storedItems=[];return Promise.resolve({error:null}).then(resolve,reject)}if(action==='select'&&table==='kds_order_items')return Promise.resolve({data:structuredClone(storedItems),error:null}).then(resolve,reject);return Promise.reject(Error('mock unexpected')).then(resolve,reject)}}}};
const original=Module._load;
Module._load=function(request,parent,isMain){if(request==='dotenv')return {config:()=>({})};if(request==='express'){const app={set:()=>app,use:()=>app,get:()=>app,post:()=>app,patch:()=>app,listen:()=>app};const e=()=>app;e.json=()=>()=>{};e.static=()=>()=>{};return e}if(request==='cors')return ()=>()=>{};if(request==='nodemailer')return {createTransport:()=>({})};if(request==='exceljs')return {Workbook:class{}};if(request==='pdfkit')return class{};if(request==='@supabase/supabase-js')return {createClient:()=>db};if(request==='square')return {Client:class{},Environment:{Sandbox:'sandbox',Production:'production'}};return original(request,parent,isMain)};
const {__testExports:{upsertTicket,loadStoredActiveTickets,readStoredOrders}}=require('../server');
Module._load=original;
const time=Date.parse('2026-12-28T20:00:00Z');
const ticket={id:'fixture-a',orderNumber:'A01',createdAt:time,source:'Square Register',status:'new',diningOption:'Pickup',customerName:'Offline Fixture',employeeName:'Tester',items:[{id:'line-a',name:'Latte',qty:1,modifiers:[],note:'',category:'Coffee'}]};
const raw={id:'fixture-a',state:'OPEN',version:1n,createdAt:new Date(time).toISOString(),lineItems:[{uid:'line-a',name:'Latte',quantity:'1'}]};
test('actual upsertTicket skips identical complete stored order, repairs missing items and keeps staff status',async()=>{
  let r=await upsertTicket(ticket,raw,{skipUnchanged:true});assert.equal(r.syncAction,'created');assert.deepEqual([writes,deletes,inserts],[1,1,1]);
  r=await upsertTicket(ticket,raw,{skipUnchanged:true});assert.equal(r.syncAction,'unchanged');assert.deepEqual([writes,deletes,inserts],[1,1,1]);
  storedItems=[];r=await upsertTicket(ticket,raw,{skipUnchanged:true});assert.equal(r.syncAction,'updated');assert.deepEqual([writes,deletes,inserts],[2,2,2]);assert.equal(storedItems.length,1);
  row.status='completed';row.completed_at='2026-12-28T20:04:00Z';row.raw_order.kdsStatusEvents=[{status:'completed',at:row.completed_at}];
  r=await upsertTicket(ticket,{...raw,version:2n},{skipUnchanged:true});assert.equal(r.status,'completed');assert.equal(row.status,'completed');assert.equal(row.raw_order.kdsStatusEvents.length,1);
  failInsert=true;r=await upsertTicket({...ticket,items:[{...ticket.items[0],qty:2}]},{...raw,version:3n},{skipUnchanged:true});assert.equal(r.storageFallback,true);assert.equal(storedItems.length,0);
  failInsert=false;r=await upsertTicket({...ticket,items:[{...ticket.items[0],qty:2}]},{...raw,version:3n},{skipUnchanged:true});assert.equal(r.storageFallback,undefined);assert.equal(storedItems[0].quantity,2);
});

test('actual active-ticket read retrieves all 1005 orders and 2010 items with bounded ID filters', async()=>{
  const orders=Array.from({length:1005},(_,i)=>({square_order_id:`offline-${i}`,order_number:`${i}`,created_at:'2026-12-28T10:00:00Z',status:'new',raw_order:{}}));
  const items=orders.flatMap((o,i)=>[0,1].map(j=>({id:i*2+j,order_id:o.square_order_id,square_line_item_uid:`line-${j}`,name:'Latte',quantity:1,modifiers:[],note:'',category:'Coffee'})));
  let largestFilter=0;paginationFixture={from(table){let ids=null;const q={select(){return q},gte(){return q},or(){return q},in(key,values){if(key==='order_id'){ids=values;largestFilter=Math.max(largestFilter,values.length)}return q},order(){return q},range(a,b){const data=table==='kds_orders'?orders:items.filter(item=>ids.includes(item.order_id));return Promise.resolve({data:data.slice(a,b+1),error:null})}};return q}};
  try{const loaded=await loadStoredActiveTickets();assert.equal(loaded.length,1005);assert.equal(loaded.reduce((n,t)=>n+t.items.length,0),2010);assert.ok(largestFilter<=40);}finally{paginationFixture=null;}
});

test("report reads keep paging past failed-only orders and preserve split tenders", async () => {
  const failed = {cardDetails: {status: "FAILED"}};
  const rows = Array.from({length: 3416}, (_, i) => ({
    square_order_id: "decline-" + i, raw_order: {tenders: [failed]},
  }));
  rows.push({square_order_id: "retry", raw_order: {tenders: [failed, {type: "CASH"}]}});
  rows.push({square_order_id: "cash", raw_order: {tenders: [{type: "CASH"}]}});
  let pages = 0;
  paginationFixture = {from(table) {
    assert.equal(table, "kds_orders");
    const q = {
      select() { return q; }, gte() { return q; }, lte() { return q; }, order() { return q; },
      or(filter) {
        assert.match(filter, /cardDetails->>status.is.null/);
        assert.match(filter, /tenders->1.not.is.null/);
        return q;
      },
      range(a,b) { pages++; return Promise.resolve({data: rows.slice(a,b+1)}); },
    };
    return q;
  }};
  try {
    const results = await readStoredOrders("square_order_id, raw_order", new Date(0), new Date());
    assert.equal(pages, 9);
    assert.deepEqual(results.map(r => r.square_order_id), ["retry", "cash"]);
  } finally { paginationFixture = null; }
});
