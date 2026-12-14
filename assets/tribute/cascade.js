// A collapsing jump core discharges through two pairs of nearby escorts.
// Each new battle owns a new ships array. Nothing carries across a restart.
(function(root){
  'use strict';
  const battles=new WeakMap();
  const reach=1050,hop=640,period=20;
  const point=s=>[s.x,s.y,s.z];
  const distance=(s,p)=>Math.hypot(s.x-p[0],s.y-p[1],s.z-p[2]);

  function visible(s){
    return s&&s.vao&&s.arr&&!s.grace&&!s.reliefPending&&!s.jumped&&!s.disabled&&
      !s.cloaked&&!(s.cloakAmt>.05)&&Number.isFinite(s.x)&&Number.isFinite(s.y)&&Number.isFinite(s.z);
  }
  function active(s){return visible(s)&&!s.dead&&s.hp>0;}
  function escort(s,side,story,pilotId,races){
    return active(s)&&s.side===side&&s.id!==pilotId&&s.slen>0&&s.slen<180&&!s.hulls&&
      !s.hero&&!s.ace&&!s.convoy&&!s.convoyHome&&!s.abandoned&&!s.steadyCapital&&
      !races[s.race]?.unique&&story?.sides?.[side]?.flag!==s.id&&!story?.objective?.ids?.includes(s.id);
  }
  function owner(ships,source,side){
    return active(source)&&source.side===1-side&&ships[source.id]===source;
  }

  // Called from kill while the dying hull still has its mesh. Only accept
  // the attacker of this particular hit. Never infer one from lastHit.
  function collapse(ships,hull,source,now,story,pilotId,races){
    if(!hull?.dead||hull.destruction!=='catastrophic'||!(hull.slen>=300)||!visible(hull)||
       ships[hull.id]!==hull||story?.objective?.done||!owner(ships,source,hull.side))return false;
    const side=hull.side;
    let state=battles.get(ships);
    if(state&&now<state.next[side])return false;
    const center=point(hull),near=[];
    let strength=0;
    for(const s of ships){
      if(s.side!==side||!active(s))continue;
      strength++;
      if(!escort(s,side,story,pilotId,races))continue;
      const d=distance(s,center);
      if(d<=reach)near.push({target:s,d});
    }
    if(near.length<2||strength<3)return false;
    near.sort((a,b)=>a.d-b.d||a.target.id-b.target.id);
    // Two direct arcs. Each may fork once if enough escorts remain.
    // Resolve ties by ID, never by a random roll.
    const links=[],forks=[];
    const limit=Math.min(4,Math.max(2,Math.floor(strength/2)));
    for(let i=0;i<2;i++){
      const parent=near.shift();
      links.push(parent);
      // Reserve a neighbour for the first lead before choosing the
      // second, so two separated groups each get their own branch.
      if(2+forks.length>=limit||near.length<=1-i)continue;
      const origin=point(parent.target);
      let index=-1,best=hop;
      for(let j=0;j<near.length;j++){
        const d=distance(near[j].target,origin);
        if(d<best){index=j;best=d;}
      }
      if(index>=0)forks.push({...near.splice(index,1)[0],parent});
    }
    links.push(...forks);
    if(!state){
      state={next:[-Infinity,-Infinity],pending:[]};
      battles.set(ships,state);
    }
    state.next[side]=now+period;
    state.pending.push({center,side,race:hull.race,source,start:now,links,index:0});
    return true;
  }

  const delays=[.10,.19,.38,.49];
  function step(ships,now,story,pilotId,races,beams,flash,wound,reduced=false){
    const pending=battles.get(ships)?.pending;
    if(!pending?.length)return;
    for(let i=pending.length-1;i>=0;i--){
      const event=pending[i],{links,source,side,center,race}=event;
      while(event.index<links.length&&now>=event.start+delays[event.index]){
        const link=links[event.index++],{target,parent}=link;
        // A missed lead leaves no afterglow to fork from. A successful
        // fork starts at its impact point even if the lead broke apart.
        const a=parent?parent.impact:center;
        if(!a||!owner(ships,source,side)||story?.objective?.done||ships[target.id]!==target||
           !escort(target,side,story,pilotId,races)||distance(target,center)>reach||
           (parent&&distance(target,a)>hop))continue;
        let another=false;
        for(const s of ships)if(s!==target&&s.side===side&&active(s)){another=true;break;}
        if(!another)continue;
        const b=link.impact=point(target);
        beams.push({cascade:true,a,b,t0:now,side,race,life:parent?.32:.48,
          arc:!reduced,fo:!reduced,coherent:reduced,quiet:true,
          wid:reduced?4:parent?21:34,col:parent?[.28,.94,1]:[.64,.42,1]});
        if(!reduced){
          if(event.index===1)flash(...center,now,220,12);
          flash(...b,now,parent?64:94,parent?4:11);
        }
        // Standard armour, damage and kill accounting. Only small hulls
        // can be struck, so no victim can schedule another collapse.
        wound(target,parent?1.85:3.2,source,now);
      }
      if(event.index===links.length)pending.splice(i,1);
    }
  }
  const api={collapse,step};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ArmadaCascade=api;
})(globalThis);
