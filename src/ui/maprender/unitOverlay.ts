import type { MapFrontOverlay, MapUnitMarker } from './types';
import { displaySegmentFraction } from './unitMotion';
import {hoursPerBatch} from '../hourPacing';

const SVG = 'http://www.w3.org/2000/svg';

/** CSS pixel coordinates; no dependency on canvas backing-store DPR. */
export function createUnitOverlay(container: HTMLElement, project: (province: number) => [number, number]) {
  const root = document.createElement('div');
  root.className = 'unit-overlay';
  const routes = document.createElementNS(SVG, 'svg');
  routes.classList.add('unit-routes');
  routes.setAttribute('aria-hidden', 'true');
  const plans = document.createElementNS(SVG, 'svg');
  plans.classList.add('front-plans');
  plans.setAttribute('aria-hidden','true');
  root.appendChild(plans);
  root.appendChild(routes);
  const previewRoutes=document.createElementNS(SVG,'svg');
  previewRoutes.classList.add('movement-preview-routes');
  previewRoutes.setAttribute('aria-hidden','true');
  root.appendChild(previewRoutes);
  let previewPaths:number[][]=[];
  function refreshPreviewRoutes(){
    previewRoutes.replaceChildren();
    for(const path of previewPaths){
      const points=path.map(project);
      if(points.length<2||points.some(([x,y])=>!Number.isFinite(x)||!Number.isFinite(y)))continue;
      const line=document.createElementNS(SVG,'polyline');
      line.setAttribute('points',points.map(p=>p.join(',')).join(' '));
      line.setAttribute('class','movement-preview-route');
      line.setAttribute('data-testid','movement-preview-route');
      previewRoutes.appendChild(line);
      const [x,y]=points[points.length-1];
      const end=document.createElementNS(SVG,'circle');
      end.setAttribute('cx',String(x));end.setAttribute('cy',String(y));end.setAttribute('r','6');end.setAttribute('class','movement-preview-end');
      previewRoutes.appendChild(end);
    }
  }
  function setPreviewRoutes(next:number[][]){
    previewPaths=[...new Map(next.filter(p=>p.length>1).map(p=>[p.join(','),p])).values()];
    refreshPreviewRoutes();
  }
  const targets = document.createElementNS(SVG, 'svg');
  targets.classList.add('attack-candidates');
  targets.setAttribute('aria-hidden','true');
  root.appendChild(targets);
  container.appendChild(root);
  const buttons = new Map<string, HTMLButtonElement>();
  const keyOf=(m:MapUnitMarker)=>m.motion?'u:'+m.motion.unitId:'p:'+m.province;
  let clock={tick:-1,speed:0}, clockAt=performance.now(),frame=0;
  function refreshMarkers(now=performance.now()){
    for(const m of markers){
      const btn=buttons.get(keyOf(m))!;
      let [x,y]=project(m.province);
      if(m.motion){
        const [nx,ny]=project(m.motion.nextProvince);
        const fraction=displaySegmentFraction(m.motion.progress,m.motion.days,clock.speed,now-clockAt,hoursPerBatch(clock.speed)/24);
        if(Number.isFinite(nx)&&Number.isFinite(ny)){x+=(nx-x)*fraction;y+=(ny-y)*fraction;}
        btn.dataset.motionFraction=String(fraction);
      }
      btn.style.left=x+'px';btn.style.top=y+'px';
      btn.hidden=!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>container.clientWidth||y>container.clientHeight;
    }
  }
  function getUnitPositions(){
    return markers.flatMap(m=>{const button=buttons.get(keyOf(m));if(!button||button.hidden)return [];const x=parseFloat(button.style.left),y=parseFloat(button.style.top);return Number.isFinite(x)&&Number.isFinite(y)?(m.ownedUnitIds??[]).map(id=>({id,x,y})):[];});
  }
  function animate(now:number){frame=0;refreshMarkers(now);if(clock.speed>0&&markers.some(m=>m.motion))frame=requestAnimationFrame(animate);}
  function schedule(){if(frame)cancelAnimationFrame(frame);frame=0;if(clock.speed>0&&markers.some(m=>m.motion))frame=requestAnimationFrame(animate);}
  let markers: MapUnitMarker[] = [], paths: number[][] = [];
  let fronts: MapFrontOverlay[] = [];
  const targetNodes=new Map<number,SVGPathElement>();
  function refreshTargets(){
    for(const [province,node] of targetNodes){
      const [x,y]=project(province);
      if(!Number.isFinite(x)||!Number.isFinite(y)){node.setAttribute('visibility','hidden');continue;}
      node.removeAttribute('visibility');
      node.setAttribute('transform',`translate(${x} ${y})`);
    }
  }
  function setAttackTargets(provinces:number[]){
    const keep=new Set(provinces);
    for(const [p,node] of targetNodes)if(!keep.has(p)){node.remove();targetNodes.delete(p);}
    for(const p of keep){
      if(targetNodes.has(p))continue;
      const node=document.createElementNS(SVG,'path');
      node.setAttribute('d','M -26 -14 V -26 H -14 M 14 -26 H 26 V -14 M 26 14 V 26 H 14 M -14 26 H -26 V 14');
      node.setAttribute('class','attack-candidate');
      node.setAttribute('data-testid','map-attack-target-'+p);
      targets.appendChild(node);targetNodes.set(p,node);
    }
    refreshTargets();
  }
  function refreshFronts() {
    plans.replaceChildren();
    const point=(p:number)=>project(p);
    const valid=(p:number[])=>p.every(Number.isFinite);
    const el=(name:string,attrs:Record<string,string|number>)=>{
      const node=document.createElementNS(SVG,name);
      for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
      return node;
    };
    for(const f of fronts){
      const group=el('g',{'data-testid':f.id<0?'map-front-draft':'map-front-'+f.id,'data-state':f.paused?'paused':'active','data-highlighted':String(f.highlighted),class:'front-plan '+(f.paused?'paused ': '')+(f.highlighted?'highlighted ':'')+(f.planned?'prewar ':'')+f.stance});
      for(const p of f.provinces){
        const xy=point(p);if(!valid(xy))continue;
        group.appendChild(el('circle',{cx:xy[0],cy:xy[1],r:15,class:'front-province'}));
      }
      // Short perpendicular marker at the midpoint of each adjacency; not a geographic boundary.
      for(const {from,to} of f.links){
        const a=point(from),b=point(to);if(!valid(a)||!valid(b))continue;
        const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy);if(d<1)continue;
        const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2,n=Math.min(14,d*.25);
        group.appendChild(el('line',{x1:x-dy/d*n,y1:y+dx/d*n,x2:x+dy/d*n,y2:y-dx/d*n,class:'front-link'}));
      }
      // A dashed intent line connects the nearest selected anchor with each planned objective.
      // It is NOT a pathfinding result, movement route, or a guaranteed offensive order.
      for(const target of f.targets){
        const dst=point(target);if(!valid(dst))continue;
        const anchors=f.provinces.map(point).filter(valid);
        if(!anchors.length)continue;
        anchors.sort((a,b)=>Math.hypot(a[0]-dst[0],a[1]-dst[1])-Math.hypot(b[0]-dst[0],b[1]-dst[1]));
        const from=anchors[0],distance=Math.hypot(dst[0]-from[0],dst[1]-from[1]);
        if(distance<2)continue;
        group.appendChild(el('line',{x1:from[0],y1:from[1],x2:dst[0],y2:dst[1],class:'front-intent-line','data-intent-target':target}));
        const dx=(dst[0]-from[0])/distance,dy=(dst[1]-from[1])/distance;
        group.appendChild(el('path',{d:`M${dst[0]} ${dst[1]} L${dst[0]-dx*11-dy*5} ${dst[1]-dy*11+dx*5} L${dst[0]-dx*11+dy*5} ${dst[1]-dy*11-dx*5} Z`,class:'front-intent-arrow'}));
      }
      for(const p of f.targets){
        const [x,y]=point(p);if(!valid([x,y]))continue;
        group.appendChild(el('path',{d:`M${x} ${y-12} L${x+12} ${y} L${x} ${y+12} L${x-12} ${y} Z`,class:'front-target','data-target':p}));
      }
      for(const {from,to} of f.arrows){
        const a=point(from),b=point(to);if(!valid(a)||!valid(b))continue;
        const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy);if(d<18)continue;
        const ux=dx/d,uy=dy/d,x=b[0]-ux*12,y=b[1]-uy*12;
        group.appendChild(el('line',{x1:a[0]+ux*12,y1:a[1]+uy*12,x2:x,y2:y,class:'front-arrow'}));
        group.appendChild(el('path',{d:`M${x} ${y} L${x-ux*10-uy*5} ${y-uy*10+ux*5} L${x-ux*10+uy*5} ${y-uy*10-ux*5} Z`,class:'front-arrowhead'}));
      }
      const first=f.provinces[0];if(first!==undefined){
        const [x,y]=point(first);
        if(valid([x,y])){const label=el('text',{x:x+18,y:y-18,class:'front-label'});label.textContent=f.id<0?'DRAFT':'#'+f.id+(f.paused?' II':'');group.appendChild(label);}
      }
      plans.appendChild(group);
    }
  }
  function refresh() {
    refreshFronts();
    refreshTargets();
    refreshPreviewRoutes();
    refreshMarkers();
    routes.replaceChildren();
    for (const path of paths) {
      if (path.length < 2) continue;
      const points = path.map(p => project(p));
      if (points.some(([x,y]) => !Number.isFinite(x) || !Number.isFinite(y))) continue;
      const line = document.createElementNS(SVG, 'polyline');
      line.setAttribute('points', points.map(p => p.join(',')).join(' '));
      line.setAttribute('class', 'unit-route');
      routes.appendChild(line);
      const [x,y] = points[points.length - 1];
      const end = document.createElementNS(SVG, 'circle');
      end.setAttribute('cx', String(x)); end.setAttribute('cy', String(y)); end.setAttribute('r', '5');
      end.setAttribute('class', 'unit-route-end');
      routes.appendChild(end);
    }
  }
  function set(next: MapUnitMarker[], nextPaths: number[][], nextClock={tick:-1,speed:0}) {
    if(clock.tick!==nextClock.tick||clock.speed!==nextClock.speed)clockAt=performance.now();
    clock=nextClock;markers = next; paths = nextPaths;
    const keep = new Set(next.map(keyOf));
    for (const [p, button] of buttons) if (!keep.has(p)) { button.remove(); buttons.delete(p); }
    for (const m of next) {
      const key=keyOf(m);
      let button = buttons.get(key);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.dataset.unitProvince = String(m.province);
        button.dataset.testid = m.motion?'moving-unit-'+m.motion.unitId:'unit-marker-'+m.provinceId;
        if(m.motion)button.dataset.movingUnitId=String(m.motion.unitId);
        root.appendChild(button);
        buttons.set(key, button);
      }
      button.dataset.unitProvince=String(m.province);
      button.className = 'unit-marker' + (m.selected ? ' selected' : '') + (m.hostileCount && !m.count ? ' hostile' : '') + (m.battle ? ' battling' : '');
      button.textContent = (m.battle ? '⚔ ' : m.moving ? '➜ ' : '▣ ') + (m.count ? String(m.count) : '') + (m.hostileCount ? (m.count ? ' / ' : '') + '敵/E' + m.hostileCount : '');
      button.dataset.hostileCount = String(m.hostileCount);
      button.dataset.battle = String(m.battle);
      button.title = m.label;
      button.setAttribute('aria-label', m.label);
      button.setAttribute('aria-pressed', String(m.selected));
    }
    refresh();schedule();
  }
  return { set, getUnitPositions, setAttackTargets, setPreviewRoutes, setFronts: (next:MapFrontOverlay[])=>{fronts=next;refreshFronts();}, refresh, dispose: () => {if(frame)cancelAnimationFrame(frame);frame=0;root.remove();} };
}
