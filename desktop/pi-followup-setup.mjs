/** Explicit opt-in. Install only a thin loader in Pi's global extensions directory.
 * Never touches the npm package, startup settings, existing sessions or other extensions.
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'

const marker='// AgentHub Pi follow-up loader v1'
const digest=s=>createHash('sha256').update(s).digest('hex')
export function setup(mode,{agentDir,dir,root}){
 const file=path.join(agentDir,'extensions','agenthub-followup.ts')
 const moduleUrl=new URL('./pi-followup.mjs',import.meta.url).href
 const loading=`${marker}
import fs from 'node:fs'
import path from 'node:path'
export default async function(pi){
 if(!process.env.PI_WEB_HOSTNAME)return
 try{
  const root=process.cwd()
  const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'))
  const sdk=JSON.parse(fs.readFileSync(path.join(root,'node_modules/@earendil-works/pi-coding-agent/package.json'),'utf8'))
  if(pkg.name!=='@agegr/pi-web'||pkg.version!=='0.26.0'||sdk.version!=='1.12.0')return
  const {bindPiQueue}=await import(${JSON.stringify(moduleUrl)})
  bindPiQueue(pi,${JSON.stringify(dir)})
 }catch{console.warn('AgentHub follow-up unavailable')}
}
`
 const body=loading+'// '+digest(loading)+'\n'
 const current=fs.existsSync(file)?fs.readFileSync(file,'utf8'):''
 if(mode==='status')return current===body?'installed':current?'different':'absent'
 if(current&&(!current.startsWith(marker+'\n')||!current.endsWith('// '+digest(current.slice(0,current.lastIndexOf('// ')))+'\n')))throw Error('Extension file changed. Kept original.')
 if(mode==='uninstall'){
  if(current)fs.unlinkSync(file)
  return 'removed'
 }
 if(mode!=='install')throw Error('Use install, status or uninstall')
 const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'))
 const sdk=JSON.parse(fs.readFileSync(path.join(root,'node_modules/@earendil-works/pi-coding-agent/package.json'),'utf8'))
 if(pkg.name!=='@agegr/pi-web'||pkg.version!=='0.26.0'||sdk.version!=='1.12.0')throw Error('Unsupported Pi Web or SDK version')
 if(!fs.existsSync(path.join(dir,'receipts.sqlite')))throw Error('Start AgentHub first')
 if(current!==body){
  fs.mkdirSync(path.dirname(file),{recursive:true})
  const tmp=file+'.'+process.pid+'.tmp'
  fs.writeFileSync(tmp,body,{flag:'wx',mode:0o600})
  fs.renameSync(tmp,file)
 }
 return 'installed'
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const agentDir=process.env.PI_CODING_AGENT_DIR||path.join(os.homedir(),'.pi/agent')
 const dir=process.env.AGENTHUB_HOME||'D:/AgentHubData'
 const root=process.env.PI_WEB_ROOT||path.join(process.env.APPDATA||'','npm/node_modules/@agegr/pi-web')
 console.log(setup(process.argv[2],{agentDir,dir,root}))
}
