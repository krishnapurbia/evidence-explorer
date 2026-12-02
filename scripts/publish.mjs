import {spawnSync} from 'node:child_process';
const cwd=new URL('..',import.meta.url);
const cred=spawnSync('git',['credential','fill'],{input:'protocol=https\nhost=github.com\n\n',encoding:'utf8',env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'}});
const fields=Object.fromEntries(cred.stdout.trim().split('\n').map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
const token=process.env.GH_TOKEN||process.env.GITHUB_TOKEN||fields.password;
if(!token)throw Error('GitHub authentication required. Sign in using Git Credential Manager.');
const headers={'Authorization':`Bearer ${token}`,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
async function api(route,method='GET',body){const r=await fetch('https://api.github.com'+route,{method,headers,body:body?JSON.stringify(body):undefined});if(!r.ok)throw Error(`GitHub ${method} ${route}: ${r.status} ${await r.text()}`);return r.status===204?null:r.json();}
const user=await api('/user');
if(user.login!=='krishnapurbia')throw Error('Unexpected GitHub account; stopped before creating a repository.');
const name='evidence-explorer';
const exists=await fetch(`https://api.github.com/repos/${user.login}/${name}`,{headers});
if(exists.status!==404)throw Error('Repository name already exists or access is uncertain; stopped to avoid modifying existing work.');
const repo=await api('/user/repos','POST',{name,description:'An interactive multi-hop QA portfolio: recorded search traces, source citations, and transparent evaluation.',private:false,auto_init:false});
console.log('Created public repository: '+repo.html_url);
function git(args){const r=spawnSync('git',args,{cwd,encoding:'utf8',env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'}});if(r.status!==0)throw Error('Git '+args[0]+' failed: '+r.stderr);console.log(r.stdout.trim()||`git ${args[0]} completed`);}
git(['init','-b','main']);git(['add','.']);git(['commit','-m','Build Evidence Explorer recorded QA portfolio']);git(['remote','add','origin',repo.clone_url]);git(['push','-u','origin','main']);
const pages=await api(`/repos/${user.login}/${name}/pages`,'POST',{source:{branch:'main',path:'/docs'},build_type:'legacy'});
await api(`/repos/${user.login}/${name}`,'PATCH',{homepage:pages.html_url});
console.log(JSON.stringify({repository:repo.html_url,website:pages.html_url,status:pages.status}));
