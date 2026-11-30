// Developer-only synthetic grid, NOT a playable map or real-world data.
import type {Pack,PackProvince,PackCountry,PackEdge} from '../src/engine/scenario/types';
import {createEngine,type Engine} from '../src/engine/engine';
import {applyCommands} from '../src/engine/core/command';
import type {Cmd} from '../src/engine/core/state';

export const LARGE_WORLD_SIZE={rows:40,cols:50,countries:5,divisions:500,fronts:20} as const;
export type LargeWorldMode='peace'|'war';
const {rows,cols,countries}=LARGE_WORLD_SIZE;
const stripe=cols/countries;
const provinceId=(r:number,c:number)=>'P'+String(r*cols+c).padStart(4,'0');
const countryId=(c:number)=>'SYN'+c;
const index=(r:number,c:number)=>r*cols+c;

export function makeLargeWorldPack(base:Pack):Pack {
  const provinces:PackProvince[]=[],edges:PackEdge[]=[],nations:PackCountry[]=[];
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    const id=provinceId(r,c),owner=countryId(Math.floor(c/stripe));
    const centroid:[number,number]=[c*0.2,r*0.2];
    provinces.push({id,nameEn:id,nameJa:id,owner,terrain:(r+c)%10===0?'urban':'plains',
      infra:5,population:100000,centroid,cosLat:Math.cos(centroid[1]*Math.PI/180),
      areaKm2:400,coastal:false,label:[...centroid]});
    if(c+1<cols)edges.push({a:id,b:provinceId(r,c+1),km:20,strait:false});
    if(r+1<rows)edges.push({a:id,b:provinceId(r+1,c),km:20,strait:false});
  }
  for(let c=0;c<countries;c++){
    const id=countryId(c);
    // 100 divisions per country distributed on both sides of each stripe.
    const at=Array.from({length:100},(_,i)=>provinceId(i%rows,c*stripe+(i<40?0:i<80?stripe-1:Math.floor(stripe/2))));
    nations.push({id,nameEn:id,nameJa:id,color:'#'+['4477aa','aa7744','668855','aa6688','777777'][c],
      capital:provinceId(Math.floor(rows/2),c*stripe+Math.floor(stripe/2)),
      population:rows*stripe*100000,popQuality:'estimated',milFactories:100,claims:[],startDivisions:[{count:1,at}]});
  }
  const manifest={...base.manifest,id:'synthetic-tick-2000-v1',version:'1',nameEn:'Synthetic tick workload',nameJa:'合成Tick負荷'};
  delete manifest.maritimeMapVersion;
  return {manifest,provinces,countries:nations,edges,relations:{},events:[],
    techs:structuredClone(base.techs),equipmentModels:structuredClone(base.equipmentModels??[]),
    baseUrl:'synthetic://tick/',viewBbox:[0,0,10,8],
    sources:{generatedAt:'2026-11-30',sources:[],qualityNotes:'Synthetic benchmark only',simplifications:['Grid graph; no maritime data']}};
}

export function createLargeWorldEngine(pack:Pack,mode:LargeWorldMode,atomicTicks:boolean):Engine {
  const engine=createEngine(pack,{seed:20261130,playerCountryId:countryId(0),difficulty:1,atomicTicks});
  const w=engine.world;
  const sequences=new Map<string,number>();
  function issue(owner:number,type:string,p:Record<string,unknown>){
    const issuer=owner===0?'player':'ai:'+owner;
    const seq=(sequences.get(issuer)??0)+1;sequences.set(issuer,seq);
    const cmd:Cmd={issuer,seq,type,p};
    const result=applyCommands(w,[cmd])[0];
    if(!result.ok)throw new Error('fixture '+type+': '+result.reason);
  }
  if(mode==='war')for(let c=0;c<countries-1;c++)issue(c,'declareWar',{defender:c+1});
  // Five disjoint 8-row front segments per border, alternating sides.
  // 20 fronts initially, 5 assigned divisions each, no duplicate assignments.
  for(let border=0;border<countries-1;border++)for(let segment=0;segment<5;segment++){
    const owner=segment%2===0?border:border+1,enemy=owner===border?border+1:border;
    const column=owner===border?(border+1)*stripe-1:(border+1)*stripe;
    const provinces=Array.from({length:8},(_,i)=>index(segment*8+i,column));
    const units=w.units.filter(u=>u.owner===owner&&u.frontId<0&&provinces.includes(u.loc)).slice(0,5).map(u=>u.id);
    if(units.length!==5)throw new Error('fixture front lacks divisions');
    issue(owner,'createFront',{enemy,provinces,units,cap:2});
    if(mode==='war'&&segment%2===0)issue(owner,'setFrontStance',{frontId:w.fronts[w.fronts.length-1].id,stance:'attack'});
  }
  if(w.prov.count!==2000||w.units.length!==500||w.countries.count!==5||w.fronts.length!==20)throw new Error('wrong fixture size');
  return engine;
}
