"use strict";

(() => {
  // One recipe per reference colour. The three groups have a fixed
  // number of stems for each frame, so the bouquet keeps its silhouette.
  const frames = [
    {
      slug:"sunset", name:"Тёплые розы", color:"#f4d0c6",
      photo:"assets/frames/roses.webp",
      alt:"Малиновые, коралловые и нежно-розовые лепестки роз",
      points:[[.22,.47],[.71,.56],[.54,.31],[.08,.82],[.14,.20],[.89,.81],[.34,.73]],
      recipe:[[5,0,0,0],[3,0,2,0],[0,4,0,0]],
      kinds:[0,0,1,1,1,2,0],
    },
    {
      slug:"garden", name:"Лиловый сад", color:"#ded3ed",
      photo:"assets/frames/irises.webp",
      alt:"Фиолетовые, лавандовые и голубовато-сиреневые лепестки ирисов",
      points:[[.22,.19],[.48,.46],[.72,.52],[.88,.18],[.16,.78],[.49,.18],[.93,.55]],
      recipe:[[0,0,0,4],[0,4,0,0],[0,0,0,5]],
      kinds:[3,1,3,1,3,3,3],
    },
    {
      slug:"morning", name:"Медовое утро", color:"#f3e7cb",
      photo:"assets/frames/tulips.webp",
      alt:"Золотистые, абрикосовые и кремовые лепестки тюльпанов",
      points:[[.21,.25],[.63,.29],[.53,.89],[.09,.49],[.68,.78],[.94,.60],[.83,.24]],
      recipe:[[0,0,5,0],[2,0,3,0],[0,4,0,0]],
      kinds:[2,2,1,2,1,0,2],
    },
  ];

  // Saved compositions keep the palette and recipes of the photos they used.
  const sky = {
    sunset:{ name:"Закат", color:"#f4c9bd", points:[[.21,.47],[.63,.43],[.55,.14],[.66,.81],[.14,.69],[.79,.24],[.39,.23]], recipe:[[4,1,0,0],[2,2,2,0],[0,0,0,3]], kinds:[0,2,3,3,0,1,2] },
    garden:{ name:"Сад после дождя", color:"#d6ebd9", points:[[.84,.20],[.14,.62],[.54,.34],[.84,.57],[.28,.22],[.30,.88],[.94,.34]], recipe:[[3,0,0,1],[0,4,0,0],[0,0,0,5]], kinds:[0,1,3,3,0,1,0] },
    morning:{ name:"Утренний свет", color:"#f6e5bb", points:[[.30,.31],[.74,.35],[.59,.12],[.36,.62],[.535,.88],[.17,.82],[.66,.73]], recipe:[[0,5,0,0],[0,0,5,0],[2,1,1,0]], kinds:[1,2,0,3,1,2,0] },
  };
  const original = {
    sunset:{ color:"#e9c2b9", points:[[.205,.31],[.423,.585],[.754,.185],[.86,.628],[.345,.736],[.503,.6],[.585,.798]] },
    garden:{ color:"#cbd4c8", points:[[.37,.337],[.592,.725],[.803,.381],[.227,.25],[.64,.225],[.708,.41],[.205,.68]] },
    morning:{ color:"#ebdab9", points:[[.217,.107],[.328,.553],[.731,.08],[.693,.28],[.37,.165],[.234,.59],[.83,.158]] },
  };
  const archive = new WeakMap();
  const fields = new WeakMap();
  function sample(frame,[x,y]) {
    const field = fields.get(frame);
    const u = Math.max(1,Math.min(118,Math.floor(x*120)));
    const v = Math.max(1,Math.min(78,Math.floor(y*80)));
    const rgb = [0,0,0];
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      const offset = ((v+i)*120+u+j)*3;
      for(let k=0;k<3;k++) rgb[k]+=field.charCodeAt(offset+k);
    }
    const color=rgb.map(n=>Math.round(n/9));
    // Keep an isolated green cast in a photographed shadow out of the petal palette.
    if (frame.version === "floral") color[1]=Math.min(color[1],Math.max(color[0],color[2]));
    return color;
  }

  const distance=(a,b)=>a.reduce((d,n,i)=>d+(n-b[i])**2,0);
  const hex=rgb=>"#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("");
  function prepare(frame, version, samples) {
    frame.id="frame-"+frame.slug;
    frame.version=version;
    fields.set(frame,atob(samples[frame.slug]));
    frame.samples=frame.points.map(point=>sample(frame,point));
    return frame;
  }
  for (const frame of frames) {
    const earlier={...frame,...sky[frame.slug]};
    archive.set(frame,{
      sky:prepare({...earlier},"sky",window.VeloraSkySamples),
      original:prepare({...earlier,...original[frame.slug]},"original",window.VeloraSamples),
    });
    prepare(frame,"floral",window.VeloraFloralSamples);
  }

  function develop(frame, coords, frameImage = "floral") {
    const archived = archive.get(frame);
    if (Object.hasOwn(archived,frameImage)) frame=archived[frameImage];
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
      const light=.25*rgb[0]+.57*rgb[1]+.18*rgb[2];
      const fill=Math.max(0,116-light)*.48;
      const color=rgb.map(n=>(n+(255-n)*fill/255)/255);
      group.forEach((n,j)=>{
        for(let k=0;k<n;k++) {
          const key=window.stebelShop.flowers[j].id+"-"+counts[j]++;
          dyes[key]=[...color, j===kind ? .82 : .54];
        }
      });
    });
    const tones=colors.map(hex);
    const custom=frame.version!=="floral" || tones.some((t,i)=>t!==hex(frame.samples[i]));
    return {id:frame.id,name:frame.name, color:frame.color,slug:frame.slug,counts,marks,tones,slots,dyes,custom,frameImage:frame.version};
  }

  window.VeloraFrames = { frames, develop, sample, hex };
})();
