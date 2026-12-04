import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";

function safeTree(src) {
  if(fs.lstatSync(src).isSymbolicLink())throw Error("Symlink in skill source (manual review required)");
  for(const e of fs.readdirSync(src,{withFileTypes:true})){
    if(e.isSymbolicLink()||(!e.isDirectory()&&!e.isFile()))throw Error("Unsupported skill entry: "+e.name);
    if(e.isDirectory())safeTree(path.join(src,e.name));
  }
}
export function digestSkill(src){
 safeTree(src);
 const hash=createHash("sha256");
 function walk(dir,rel=""){
  for(const e of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
   const key=rel+e.name,p=path.join(dir,e.name);
   if(e.isDirectory()){hash.update(JSON.stringify(["dir",key]));walk(p,key+"/");}
   else hash.update(JSON.stringify(["file",key,createHash("sha256").update(fs.readFileSync(p)).digest("hex")]));
  }
 }
 walk(src);return hash.digest("hex");
}
