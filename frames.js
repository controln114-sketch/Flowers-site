"use strict";

(() => {
  // One recipe per reference colour. The three groups have a fixed
  // number of stems for each frame, so the bouquet keeps its silhouette.
  const frames = [
    {
      slug:"sunset", name:"Закат", color:"#e9c2b9",
      alt:"Сиреневые облака и розовая дорожка закатного солнца на воде",
      points:[[.205,.31],[.423,.585],[.754,.185],[.86,.628],[.345,.736],[.503,.6],[.585,.798]],
      recipe:[ [4,1,0,0],[2,2,2,0],[0,0,0,3] ],
      kinds:[0,2,3,3,0,1,2],
    },
    {
      slug:"garden", name:"Сад после дождя", color:"#cbd4c8",
      alt:"Роза с дождевыми каплями на лепестках в тёмной зелени сада",
      points:[[.37,.337],[.592,.725],[.803,.381],[.227,.25],[.64,.225],[.708,.41],[.205,.68]],
      recipe:[ [3,0,0,1],[0,4,0,0],[0,0,0,5] ],
      kinds:[0,1,3,3,0,1,0],
    },
    {
      slug:"morning", name:"Утренний свет", color:"#ebdab9",
      alt:"Луг с золотистыми цветами в утренних лучах",
      points:[[.217,.107],[.328,.553],[.731,.08],[.693,.28],[.37,.165],[.234,.59],[.83,.158]],
      recipe:[ [0,5,0,0],[0,0,5,0],[2,1,1,0] ],
      kinds:[1,2,0,3,1,2,0],
    },
  ];

  const clamp = n=>Math.max(0,Math.min(1,n));
  const fields = new Map(frames.map(f=>[f.slug,atob(window.VeloraSamples[f.slug])]));
  function sample(frame,[x,y]) {
    const field = fields.get(frame.slug);
    const u = Math.max(1,Math.min(118,Math.floor(x*120)));
    const v = Math.max(1,Math.min(78,Math.floor(y*80)));
    const rgb = [0,0,0];
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      const offset = ((v+i)*120+u+j)*3;
      for(let k=0;k<3;k++) rgb[k]+=field.charCodeAt(offset+k);
    }
    return rgb.map(n=>Math.round(n/9));
  }

  const distance=(a,b)=>a.reduce((d,n,i)=>d+(n-b[i])**2,0);
  const hex=rgb=>"#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("");
  for (const f of frames) {
    f.samples=f.points.map(point=>sample(f,point));
    f.id="frame-"+f.slug;
  }

  function develop(frame, coords) {
    const marks = Array.isArray(coords) && coords.length===3 &&
      coords.every(p=>Array.isArray(p) && p.length===2 && p.every(n=>Number.isFinite(n) && n>=0 && n<=1))
      ? coords : frame.points.slice(0,3);
    const colors = marks.map(p=>sample(frame,p));
    const counts = [0,0,0,0];
    const dyes = {};
    const slots = [];
    colors.forEach((rgb,i)=>{
      const nearest = frame.samples.reduce((a,tone,j)=>
        distance(rgb,tone)<distance(rgb,frame.samples[a]) ? j : a,0);
      const kind=frame.kinds[nearest];
      let group=frame.recipe[i];
      if(kind!==frame.kinds[i]) {
        const retain=group.reduce((sum,n)=>sum+n,0);
        group=[0,0,0,0];
        group[kind]=retain-1;
        group[frame.kinds[i]]++;
      }
      slots.push(kind);
      const largest=Math.max(...rgb);
      const color=rgb.map(n=>clamp((n + Math.max(0,147-largest)*.73)/255));
      group.forEach((n,j)=>{
        for(let k=0;k<n;k++) {
          const key=window.stebelShop.flowers[j].id+"-"+counts[j]++;
          dyes[key]=[...color, j===kind ? .78 : .49];
        }
      });
    });
    const tones=colors.map(hex);
    const custom=tones.some((t,i)=>t!==hex(frame.samples[i]));
    return {id:frame.id,name:frame.name, color:frame.color,slug:frame.slug,counts,marks,tones,slots,dyes,custom};
  }

  window.VeloraFrames = { frames, develop, sample, hex };
})();
