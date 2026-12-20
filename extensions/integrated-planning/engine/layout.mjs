import {Workbook,SpreadsheetFile} from '@oai/artifact-tool'
import fs from 'node:fs'
const {data,titles}=JSON.parse(fs.readFileSync("spec.json","utf8")),w=Workbook.create()
let i=0
for(const [n,entries] of Object.entries(data)){
 const s=w.worksheets.add(n),a=Array.from({length:n==='Events'?172:40},()=>Array(32).fill(null))
 s.showGridLines=false
 for(let [addr,v] of Object.entries(entries)){
  const [,l,r]=addr.match(/([A-Z]+)(\d+)/),c=[...l].reduce((acc,x)=>acc*26+x.charCodeAt(0)-64,0)
  if(typeof v!=="string"||!v.startsWith("="))a[r-1][c-1]=v
 }
 a[0][0]='   VIETNOVA     /     '+String(++i).padStart(2,'0')+'      '+titles[i-1].toUpperCase()
 s.getRange("A1:AF"+a.length).values=a
 const band=s.getRange('A1:H1')
 band.format.fill='#102C47';band.format.font={name:'Calibri',size:16,bold:true,color:'#FFFFFF'}
 band.format.rowHeight=36
}
await (await SpreadsheetFile.exportXlsx(w)).save("shell.xlsx")

