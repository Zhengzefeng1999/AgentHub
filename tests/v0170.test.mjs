import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const wb=require('../android/assets/workbench-state.js')
const a={host:'device-a',pairId:'p',kind:'Pi',threadId:'one'}
const b={...a,host:'device-b'}
test('A01 A02 A05 | scoped visits, safe cold restore, forget and re-pair',()=>{
 let rows=wb.visit([],a)
 rows=wb.visit(wb.visit(rows,b),{...a,title:'do not store',path:'private',text:'secret'})
 assert.deepEqual(rows.map(wb.key),[wb.key(a),wb.key(b)])
 assert.doesNotMatch(JSON.stringify(rows),/secret|private|do not store/)
 assert.deepEqual(wb.restore({v:2,rows}),[])
 assert.deepEqual(wb.restore({v:1,rows:[null,...rows,...rows]}),rows)
 assert.deepEqual(wb.prune(rows,[{...a,pairId:'other'},b]),[rows[1]])
 assert.deepEqual(wb.prune(rows,[{...a,pairId:''}]),[rows[0]])
 assert.deepEqual(wb.visit(rows,{...a,threadId:''}),rows)
 for(let i=0;i<50;i++)rows=wb.visit(rows,{...a,threadId:String(i)})
 assert.equal(rows.length,20)
 assert.equal(rows[0].threadId,'49')
})
test('B01–04 | exact form scope and no duplicate pending copies',()=>{
 const d={...a,scopeType:'new_unbound',draftId:'d1',threadId:'',formId:'f1',text:'  '}
 assert.equal(wb.editable(d),false)
 assert.ok(wb.editable({...d,quotes:[{}]}))
 assert.ok(wb.editable({...d,attachmentIds:['x']}))
 for(const flag of ['awaitingBind','inBackup','archivedConflict'])assert.equal(wb.editable({...d,text:'x',[flag]:true}),false)
 for(const k of ['formId','pairId','kind','draftId','scopeType','projectId','threadId','host']){
  assert.equal(wb.sameDraft(d,{...d,[k]:'other'}),false)
 }
 assert.equal(wb.sameDraft(d,{...d,text:'edited'}),true)
 assert.ok(wb.pending({status:'accepted',boundStatus:'pending_bind'}))
 assert.ok(!wb.pending({status:'accepted',boundStatus:'bound'}))
 assert.ok(wb.pending({status:'accepted',boundStatus:'bound',taskStatus:'verify'}))
 assert.ok(!wb.pending({status:'verify',dismissed:true}))
})
test('C01–02 | never combine models, providers or reasoning levels',()=>{
 const g={kind:'Pi',provider:'one',model:'test',effort:'high',success:3,measured:1,firstMs:null,avgTps:23.1}
 const rows=[g,{...g,provider:'two'},{...g,kind:'Codex'},{...g,effort:'low'}]
 assert.deepEqual(wb.matches(rows,'Pi','one::test','high'),[g])
 assert.equal(wb.matches(rows,'Pi','one::test','').length,2)
 for(const id of ['test','one::','one::test::a',''])assert.deepEqual(wb.matches(rows,'Pi',id,''),[])
 assert.deepEqual(wb.matches(rows,'Codex','test',''),[])
 assert.equal(wb.matches([{...g,provider:'',kind:'OpenCode',model:'one/test'}],'OpenCode','one/test','').length,1)
 assert.match(wb.metrics(g),/首字 —.*23.1 t\/s.*样本少/)
 assert.doesNotMatch(wb.metrics({...g,measured:3}),/样本少/)
 assert.doesNotMatch(wb.metrics({...g,measured:0,avgTps:null}),/0 t\/s/)
})
test('D03 | app assets and native offline allowlist include workbench',()=>{
 for(const f of ['android/assets/index.html','android/src/Main.java'])assert.match(fs.readFileSync(f,'utf8'),/workbench-state\.js/)
})
