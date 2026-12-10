import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);globalThis.window={};new Function('window',fs.readFileSync('data/game-data.js','utf8'))(window);
const E=require('../js/engine.js'),AI=require('../js/ai.js');const D=window.GAME_DATA;const g=E.buildGraph(D,{});
const id=n=>D.regions.find(r=>r.short===n).id;
const [A,B]=[process.argv[2],process.argv[3]];const N=+process.argv[4]||16;const acc={A:{},B:{}};
for(let i=0;i<N;i++){const first=i%2?'blue':'red';const rules=E.makeRules('v20');rules.expandLogisticsExtra=0;const s=E.newGame(g,{rules,first});const caps={red:id(A),blue:id(B)};
E.pickCapital(s,first,caps[first]);E.pickCapital(s,E.OPP[first],caps[E.OPP[first]]);
while(s.phase==='playing'){const p=s.current;if(s.mustChoose===p){E.chooseCapital(s,p,AI.relocateCapital(s,p));continue}const a=AI.chooseAction(s,p);if(a.type==='end')E.endPhase(s,p);else{const r=E.perform(s,p,a);if(!r.ok)E.endPhase(s,p);else if(r.autoEnd&&s.phase==='playing')E.endPhase(s,p)}}
for(const [k,p] of [['A','red'],['B','blue']]){const x=acc[k],pl=s.players[p];const add=(n,v)=>x[n]=(x[n]||0)+v;add('terr',E.territory(s,p));add('s2',pl.s2);add('s3',pl.s3);add('prov',E.provinceControl(s,p).length);add('zones',(pl.zones||[]).length);add('win',s.winner===p?1:0);add('rounds',s.round);
let hub=0,coast=0,cap=0;for(const rid of s.g.ids)if(s.owner[rid]===p){const r=D.regions.find(q=>q.id===rid);if(r.hub)hub++;if(r.coast)coast++;if(r.provCap)cap++}add('hub',hub);add('coast',coast);add('provcap',cap)}}
for(const k of ['A','B'])console.log(k==='A'?A:B,Object.fromEntries(Object.entries(acc[k]).map(([a,b])=>[a,+(b/N).toFixed(1)])));
