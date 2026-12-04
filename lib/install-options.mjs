import {locations} from "./core/paths.mjs";
export {locations} from "./core/paths.mjs";
import { createInterface } from "node:readline/promises";

export const categories=["tools","skills","mcps","plugins","hooks"];
const values=new Set(["--scope","--target","--skills-dir","--project-dir","--only","--profile","--skill","--plugin","--mcp","--tool"]);
const flags=new Set(["--dry-run","--yes","-y","--interactive","--help","-h","--version"]);
export function parseArgs(argv){
 const args=[...argv],command=args[0]&&!args[0].startsWith("-")?args.shift():"install";
 const opts={};
 while(args.length){
  const k=args.shift();
  if(k in opts)throw Error("Duplicate option: "+k);
  if(values.has(k)){const v=args.shift();if(!v||v.startsWith("-"))throw Error("Missing value: "+k);opts[k]=v;}
  else if(flags.has(k))opts[k]=true;
  else throw Error("Unknown option: "+k);
 }
 return {command,opts};
}
export function selectedParts(opts,loc,profiles){
 const specific=["skill","mcp","plugin","tool"].filter(k=>opts["--"+k]).map(k=>k==="skill"?"skills":k==="mcp"?"mcps":k==="plugin"?"plugins":"tools");
 const profile=opts["--profile"]||"full";
 if(!Object.hasOwn(profiles,profile))throw Error("Unknown profile: "+profile);
 const parts=opts["--only"]?opts["--only"].split(","):specific.length?specific:loc.scope==="global"&&loc.target!=="claude-code"?(profiles[profile].categories||categories):["skills"];
 if(parts.some(p=>!categories.includes(p))||new Set(parts).size!==parts.length)throw Error("Invalid or repeated category in --only");
 if(specific.some(p=>!parts.includes(p)))throw Error("A component filter does not match --only");
 if(loc.scope==="custom"&&parts.some(p=>p!=="skills"))throw Error("Custom scope is skills-only. Install other components separately.");
 if(loc.scope==="project"&&parts.includes("tools"))throw Error("Executables are global. Install tools separately with --scope global.");
 if(loc.target==="claude-code"&&parts.some(p=>p!=="skills"))throw Error("Claude Code target supports skills only; OpenCode components require shared/opencode target.");
 return {parts,profile};
}
export async function wizard(opts,profiles){
 if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error("Interactive mode requires a terminal. Use explicit flags and --yes for automation.");
 const rl=createInterface({input:process.stdin,output:process.stdout});
 try{
  console.log("\nAgent Toolbox | "+process.platform+" / "+process.arch);
  const ask=async(question,fallback)=>{const v=(await rl.question(question+" ["+fallback+"]: ")).trim();return v||fallback;};
  if(!opts["--scope"]){
   const n=await ask("Scope: 1 global, 2 project, 3 custom","1");
   if(!["1","2","3"].includes(n))throw Error("Invalid choice");
   opts["--scope"]={1:"global",2:"project",3:"custom"}[n];
  }
  if(opts["--scope"]==="custom")opts["--skills-dir"] ||= await ask("Skills directory","./toolbox-skills");
  else if(!opts["--target"]){
   const n=await ask("Skills: 1 shared (.agents), 2 OpenCode, 3 Claude Code","1");
   if(!["1","2","3"].includes(n))throw Error("Invalid choice");
   opts["--target"]={1:"shared",2:"opencode",3:"claude-code"}[n];
  }
  if(opts["--scope"]==="project"&&!opts["--project-dir"])opts["--project-dir"]=await ask("Project directory",process.cwd());
  opts["--profile"] ||= await ask("Profile: "+Object.keys(profiles).join(", "),"minimal");
  const loc=locations(opts), defaultParts=loc.scope==="global"&&loc.target!=="claude-code"?profiles[opts["--profile"]]?.categories?.join(",")||categories.join(","):"skills";
  opts["--only"] ||= await ask("Categories (comma separated)",defaultParts);
  const sel=selectedParts(opts,loc,profiles);
  if(sel.parts.includes("skills")&&!opts["--skill"]){const ids=await ask("Skill IDs separated by commas (profile = use selected profile)","profile");if(ids!=="profile")opts["--skill"]=ids;}
  console.log("Selected profile:",opts["--profile"],"| Full may install all supported components and third-party code.");
  console.log("Skills destination:",loc.skillDir,"\nOpenCode config:",loc.configDir,"\nCategories:",sel.parts.join(", "));
  const confirm=await ask("Proceed? (y/N)","N");
  return ["y","yes","s","sim"].includes(confirm.toLowerCase());
 }finally{rl.close();}
}
