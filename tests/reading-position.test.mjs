import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const Reading=require('../android/assets/reading-position.js')

const stableRef=ch=>'ra1_s_'+ch.repeat(36)
const winRef=ch=>'ra1_w_'+ch.repeat(36)

test('T2 ReadingPositionStore enforces 20-entry LRU, 4-part scope isolation & forbidden-field exclusion',()=>{
 let clock=1000
 const st=Reading.createReadingPositionStore({maxEntries:20,now:()=>++clock,debugInvariants:true})
 for(let i=1;i<=21;i++){
  const r=st.save({
   host:'pc0',pairId:'pair0',kind:'Codex',threadId:`th_${i}`,
   projectId:'p1',rootId:'r1',
   mode:'stable',ref:stableRef((i%16).toString(16)),
   blockIndex:i,charOffset:i*10,lineIndex:-1,blockKind:'p',
   text:'MUST_NOT_BE_STORED',cwd:'C:\\secret'
  })
  assert.equal(r.saved,true)
 }
 assert.equal(st.size(),20,'LRU cap must stay at 20')
 assert.equal(st.get({host:'pc0',pairId:'pair0',kind:'Codex',threadId:'th_1'}),null,'oldest 1st entry evicted on 21st')
 const hit21=st.get({host:'pc0',pairId:'pair0',kind:'Codex',threadId:'th_21',projectId:'p1',rootId:'r1'})
 assert.ok(hit21)
 assert.equal(hit21.blockIndex,21)
 assert.equal(hit21.charOffset,210)
 assert.equal('text' in hit21,false)
 assert.equal('cwd' in hit21,false)

 // Project/root mismatch rejects & purges stale bookmark
 assert.equal(st.get({host:'pc0',pairId:'pair0',kind:'Codex',threadId:'th_21',projectId:'p_other',rootId:'r1'}),null)
 assert.equal(st.get({host:'pc0',pairId:'pair0',kind:'Codex',threadId:'th_21'}),null)

 // Invalid ref rejected
 assert.equal(st.save({host:'pc0',pairId:'pair0',kind:'Codex',threadId:'th_bad',mode:'stable',ref:'bad'}).saved,false)
 assert.equal(st.save({host:'pc0',pairId:'pair0',kind:'Codex',threadId:'th_bad2',mode:'stable',ref:winRef('a')}).saved,false)
})

test('T2 ReadingPositionStore rejects late writes after clear/disable & preserves cert-error entries',()=>{
 const st=Reading.createReadingPositionStore({debugInvariants:true})
 const s1={host:'pc0',pairId:'pair0',kind:'Codex',threadId:'th_1'}
 const tok1=st.beginSample(s1)
 assert.equal(tok1.ok,true)
 st.clearScope(s1)
 assert.equal(st.save({...s1,mode:'stable',ref:stableRef('a'),blockIndex:2},tok1).saved,false,'stale sample after clearScope must not resurrect')

 const tok2=st.beginSample(s1)
 st.setDisabled(true)
 assert.equal(st.save({...s1,mode:'stable',ref:stableRef('a'),blockIndex:2},tok2).saved,false,'disabled store rejects writes')
 st.setDisabled(false)
 assert.equal(st.save({...s1,mode:'stable',ref:stableRef('a'),blockIndex:2},tok2).saved,false,'pre-disable token stays invalid after re-enable')

 // Save on pc0 & pc1; test prune rules:
 // - offline / certificate error MUST preserve bookmark
 // - unauthorized / pairId change / unpair / archived MUST delete bookmark
 assert.equal(st.save({...s1,mode:'stable',ref:stableRef('a'),blockIndex:3}).saved,true)
 const s2={host:'pc1',pairId:'pair1',kind:'Pi',threadId:'th_2'}
 assert.equal(st.save({...s2,mode:'window',ref:winRef('b'),blockIndex:1}).saved,true)
 st.prune([
  {host:'pc0',pairId:'pair0',online:false,authError:'certificate'},
  {host:'pc1',pairId:'pair1',online:false,authError:''}
 ])
 assert.ok(st.get(s1),'cert error freezes access without deleting bookmark')
 assert.ok(st.get(s2),'temporary offline preserves bookmark')

 st.prune([
  {host:'pc0',pairId:'pair0_new',online:true,authError:''},
  {host:'pc1',pairId:'pair1',online:true,authError:'unauthorized'}
 ])
 assert.equal(st.get(s1),null,'re-paired host drops old bookmark')
 assert.equal(st.get(s2),null,'unauthorized host drops bookmark')
})

test('T2 Locate ticket rejects A->B->A same-thread stale reply, user interaction, net switch & auth change',()=>{
 const st=Reading.createReadingPositionStore({debugInvariants:true})
 const scopeA={host:'pc0',pairId:'pair0',kind:'Codex',threadId:'same',projectId:'p1',rootId:'r1'}
 const entry={...scopeA,mode:'stable',ref:stableRef('c'),blockIndex:5,charOffset:12,lineIndex:-1,blockKind:'p',rendererVersion:1}
 st.save(entry)

 const dev={host:'pc0',pairId:'pair0',authError:''}
 // First A open (viewId=1)
 const t1=st.beginLocate({viewId:1,scope:scopeA,entry,netEpoch:10,interactSeq:0})
 assert.equal(st.validateLocate(t1,{currentViewId:1,selectedScope:scopeA,device:dev,netEpoch:10,interactSeq:0}).ok,true)

 // Switch A -> B -> A (second A open gets viewId=3, same threadId!)
 const t2=st.beginLocate({viewId:3,scope:scopeA,entry,netEpoch:10,interactSeq:0})
 assert.equal(st.validateLocate(t1,{currentViewId:3,selectedScope:scopeA,device:dev,netEpoch:10,interactSeq:0}).ok,false,'first A ticket superseded')
 assert.equal(st.validateLocate(t2,{currentViewId:3,selectedScope:scopeA,device:dev,netEpoch:10,interactSeq:0}).ok,true)

 // User interaction (IME / scroll / return to latest) invalidates t2 immediately
 assert.equal(st.validateLocate(t2,{currentViewId:3,selectedScope:scopeA,device:dev,netEpoch:10,interactSeq:1}).reason,'user_interacted')
 // Network switch invalidates t2
 assert.equal(st.validateLocate(t2,{currentViewId:3,selectedScope:scopeA,device:dev,netEpoch:11,interactSeq:0}).reason,'network_changed')
 // Certificate error invalidates t2
 assert.equal(st.validateLocate(t2,{currentViewId:3,selectedScope:scopeA,device:{...dev,authError:'certificate'},netEpoch:10,interactSeq:0}).reason,'certificate')
 // Explicit cancel invalidates t2
 st.cancelLocate('return_latest')
 assert.equal(st.validateLocate(t2,{currentViewId:3,selectedScope:scopeA,device:dev,netEpoch:10,interactSeq:0}).reason,'return_latest')
})
