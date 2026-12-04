import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function statIfPresent(file, io=fs){
 try{return io.lstatSync(file);}catch(e){if(e.code==="ENOENT")return null;throw e;}
}
export function isWithin(base,file,p=path){
 const rel=p.relative(base,file);
 return rel===""||(!p.isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+p.sep));
}
// Canonicalize the nearest existing ancestor, without requiring a write.
export function canonicalPath(file,io=fs,p=path){
 let cur=p.resolve(file),tail=[];
 for(;;){
  const st=statIfPresent(cur,io);
  if(st){
   if(tail.length&&!io.statSync(cur).isDirectory())throw Error("Non-directory ancestor: "+cur);
   return p.join((io.realpathSync.native||io.realpathSync)(cur),...tail);
  }
  const parent=p.dirname(cur);
  if(parent===cur)throw Error("Cannot resolve path: "+file);
  tail.unshift(p.basename(cur));cur=parent;
 }
}
// The anchor is an explicitly chosen, canonical scope root. Refuse links,
// including dangling symlinks/junctions, anywhere below that root.
export function assertScopedPath(anchor,file,{leaf="directory",io=fs,p=path}={}){
 if(!isWithin(anchor,file,p))throw Error("Path escapes selected scope: "+file);
 const rel=p.relative(anchor,file),parts=rel?rel.split(p.sep):[];
 let cur=anchor;
 const ast=statIfPresent(anchor,io);
 if(!ast&&p.relative(anchor,canonicalPath(anchor,io,p))!=="")throw Error("Scope ancestor changed since selection: "+anchor);
 if(ast&&(!ast.isDirectory()||ast.isSymbolicLink()))throw Error("Unsafe scope root: "+anchor);
 if(ast&&p.relative(anchor,(io.realpathSync.native||io.realpathSync)(anchor))!=="")throw Error("Scope root changed since selection: "+anchor);
 for(let i=0;i<parts.length;i++){
  cur=p.join(cur,parts[i]);const st=statIfPresent(cur,io);
  if(!st)break;
  if(st.isSymbolicLink())throw Error("Symlink or junction in selected destination: "+cur);
  const expected=i===parts.length-1?leaf:"directory";
  if(expected==="directory"&&!st.isDirectory())throw Error("Expected directory: "+cur);
  if(expected==="file"&&!st.isFile())throw Error("Expected regular file: "+cur);
  if(!isWithin(anchor,(io.realpathSync.native||io.realpathSync)(cur),p))throw Error("Resolved path escapes selected scope: "+cur);
 }
 return file;
}
function xdgRoot(value,fallback,p){
 // XDG base directories must be absolute. Reject invalid overrides rather
 // than writing to a relative path in the current project.
 if(value&&!p.isAbsolute(value))throw Error("XDG directories must be absolute");
 return value||fallback;
}
export function locations(opts,home=os.homedir(),cwd=process.cwd(),env=process.env,io=fs,p=path){
 const scope=opts["--scope"]||"global",target=opts["--target"]||"shared";
 if(!["global","project","custom"].includes(scope))throw Error("Invalid scope: "+scope);
 if(!["shared","opencode","claude-code"].includes(target))throw Error("Invalid target: "+target);
 if(opts["--skills-dir"]&&scope!=="custom")throw Error("--skills-dir requires --scope custom");
 if(opts["--project-dir"]&&scope!=="project")throw Error("--project-dir requires --scope project");
 if(scope==="custom"&&opts["--target"])throw Error("Custom scope uses --skills-dir, not --target");
 home=canonicalPath(home,io,p);
 const configBase=canonicalPath(xdgRoot(env.XDG_CONFIG_HOME,p.join(home,".config"),p),io,p);
 const dataBase=canonicalPath(xdgRoot(env.XDG_DATA_HOME,p.join(home,".local","share"),p),io,p);
 const globalConfig=p.join(configBase,"opencode"),dataDir=p.join(dataBase,"agent-toolbox");
 let projectDir=null,configDir=globalConfig,skillDir,skillAnchor,configAnchor=configBase;
 const folder=target==="shared"?".agents":target==="claude-code"?".claude":".opencode";
 if(scope==="project"){
  const selected=p.resolve(cwd,opts["--project-dir"]||".");
  if(!io.existsSync(selected)||!io.statSync(selected).isDirectory())throw Error("Project directory must already exist");
  projectDir=canonicalPath(selected,io,p);
  if(projectDir===p.parse(projectDir).root||p.relative(home,projectDir)==="")throw Error("Select a project directory, not home or filesystem root");
  configDir=p.join(projectDir,".opencode");configAnchor=projectDir;
  skillDir=p.join(projectDir,folder,"skills");skillAnchor=projectDir;
 }else if(scope==="custom"){
  const value=opts["--skills-dir"];
  if(!value)throw Error("--scope custom requires --skills-dir");
  const expanded=/^~[\\/]/.test(value)?p.join(home,value.slice(2)):value;
  const selected=p.resolve(cwd,expanded);
  if(statIfPresent(selected,io)?.isSymbolicLink())throw Error("Custom skills destination is a symlink; choose its real path explicitly.");
  skillDir=canonicalPath(selected,io,p);
  if(skillDir===p.parse(skillDir).root||p.relative(home,skillDir)==="")throw Error("Choose a dedicated skills directory");
  // Existing aliases above the explicit custom directory are canonicalized.
  skillAnchor=p.dirname(skillDir);
 }else{
  skillDir=target==="opencode"?p.join(globalConfig,"skills"):p.join(home,folder,"skills");
  skillAnchor=target==="opencode"?configBase:home;
 }
 return {scope,target,projectDir,configDir,globalConfig,dataDir,skillDir,home,configAnchor,skillAnchor,dataAnchor:dataBase};
}
export function ancestors(dir,p=path){
 const result=[];for(let d=p.resolve(dir);;d=p.dirname(d)){result.push(d);if(p.dirname(d)===d)break;}
 return result.reverse();
}
