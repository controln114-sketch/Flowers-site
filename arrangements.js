"use strict";

(() => {
  const h = window.stebelBouquetModel.helpers;
  const { mesh, pack, polar, unit, basisAt, plantBody, color, mix, randomFrom } = h;
  const { PI, sin, cos, sqrt, hypot, min, max } = Math;
  const tau = 2 * PI;
  const kinds = ["rose", "peony", "tulip", "iris"];
  const widths = [1, 1.12, .68, .99];
  const designs = {
    // Each row describes the high centre and the lower spiral, clockwise
    // from the front. The final values set the azimuth, slope and silk dye.
    "frame-sunset":  ["RPRI", "RITRPRITPR", -.19, .09, 0x9c354a],
    "frame-garden":  ["PRII", "IPRIPIRPI",   .27,-.11, 0x436756],
    "frame-morning": ["PTPT", "RTPTPTRPTP", -.33, .10, 0xbc7544],
    "love-1":     ["RRP",  "RRTTRPRRT",  -.21,  .10, 0xbc3159],
    "love-2":     ["PPRI", "RRIPPRIR",    .34, -.22, 0xa6574b],
    "love-3":     ["TTT",  "RRRRTRRRT",  -.41,  .26, 0x658553],
    "love-4":     ["RRR",  "PIRPIRPIR",   .13, -.09, 0xad3266],
    "love-5":     ["PRP",  "TRRTPRTRP",  -.32,  .20, 0x9e7139],
    "birthday-1": ["RTIT", "TTIRRITTIR",  .14,  .30, 0x6a8143],
    "birthday-2": ["PPP",  "RRTTRPTTR",   .20, -.10, 0xd17547],
    "birthday-3": ["PPRR", "RRIRPPIIR",  -.28, -.16, 0x89588b],
    "birthday-4": ["TITP", "PTTIIITPI",   .29,  .23, 0xbb772e],
    "birthday-5": ["RRIR", "RRTTIRITTIR", .09,  .05, 0xb02947],
    "thanks-1":   ["PP",   "IIPIIPI",    -.13, -.12, 0x4e7864],
    "thanks-2":   ["TP",   "TPPTTPT",     .29,  .21, 0xb17627],
    "thanks-3":   ["RRI",  "IIRRRRII",    .14,  .25, 0xb44669],
    "thanks-4":   ["III",  "TTIITIITI",  -.24, -.30, 0x8c6641],
    "thanks-5":   ["RR",   "PPRPRPR",     .12,  .08, 0x678050],
    "everyday-1": ["TTTT", "IIIIIIII",   -.29,  .27, 0x597847],
    "everyday-2": ["RTR",  "TTTRRRTT",   .24, -.19, 0xae8442],
    "everyday-3": ["ITR",  "ITRITIIRTR", -.17,  .19, 0x427a67],
    "everyday-4": ["PRTI", "IRRTPTIPIRT", .09, -.12, 0xbe6855],
    "everyday-5": ["III",  "PTTPIITPTT", -.36,  .24, 0x8e699b],
  };

  function seedFor(id) {
    let n = 137;
    for (const c of id) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
    return n >>> 0;
  }

  function makeWrap(product) {
    const seed = seedFor(product.id);
    const paper = color(parseInt(product.color.slice(1), 16));
    const silk = color(designs[product.id][4]);
    const swatches = {
      0xffeddf: mix(paper, [1, 1, 1], .61),
      0xf5aac0: mix(paper, silk, .42),
      0xffd7de: mix(paper, silk, .06),
      0xfbc2cf: mix(paper, silk, .28),
      0xcb4266: silk,
      0xff99ac: mix(silk, paper, .72),
    };
    const wrap = mesh();
    window.stebelWrap(wrap, {
      ...h,
      color: hex => swatches[hex] || color(hex),
      randomFrom: n => randomFrom(n ^ seed),
    });
    return pack(wrap);
  }

  // Every stem has a permanent starting point, even when its neighbours
  // are absent. New stems use a low-discrepancy sequence on the same disc.
  function anchors(design, counts, seed) {
    const [centre, spiral, turn] = design;
    const points = [];
    const next = [0, 0, 0, 0];
    function put(i, angle, radius) {
      const index = next[i]++;
      if (index >= counts[i]) return;
      const kind = kinds[i];
      const key = kind + "-" + index;
      const random = randomFrom(seed ^ seedFor(key));
      const size = .94 + .12 * random();
      const x = radius * sin(angle), z = radius * cos(angle);
      points.push({ key, kind, i, x, z, size, w: widths[i] * size, random });
    }
    for (const ring of [centre, spiral]) {
      const order = Array.from(ring, c => "RPTI".indexOf(c));
      const step = PI / order.reduce((sum, i) => sum + widths[i], 0);
      let angle = turn + (ring === centre ? .56 : 0);
      const r = ring === centre ? .17 + ring.length * .066 : .98;
      order.forEach((i, j) => {
        put(i, angle, r);
        angle += step * (widths[i] + widths[order[(j+1) % order.length]]);
      });
    }
    for (let i = 0; i < kinds.length; i++) {
      for (let j = next[i]; j < counts[i]; j++) {
        const a = turn + i * 1.51 + j * 2.399963;
        put(i, a, sqrt((.21 + j * .754877666 + i * .57) % 1));
      }
    }
    return points;
  }

  // Loosen crowded pairs locally. Work in a unit disc before bending it
  // into a dome, so adding a stem never renumbers or rotates an entire tier.
  function spaceFlowers(points, mass) {
    const count = points.length;
    if (count < 2) {
      if (count) { points[0].x = 0; points[0].z = .025; }
      return;
    }
    const gap = 1.11 / mass;
    const centrePull = .08 + 1.4 / (count * count);
    for (let step = 0; step < 16; step++) {
      for (let i = 1; i < count; i++) {
        const a = points[i];
        for (let j = 0; j < i; j++) {
          const b = points[j];
          const dx = a.x - b.x, dz = a.z - b.z;
          const d = sqrt(dx*dx + dz*dz);
          const overlap = gap * (a.w + b.w) - d;
          if (overlap <= 0) continue;
          const force = .33 * overlap / (d || 1);
          a.x += force*dx; a.z += force*dz;
          b.x -= force*dx; b.z -= force*dz;
        }
      }
      let cx = 0, cz = 0;
      for (const p of points) {
        cx += p.x / count;
        cz += p.z / count;
      }
      for (const p of points) {
        p.x -= centrePull * cx;
        p.z -= centrePull * cz;
        const radius = max(1.002, hypot(p.x, p.z));
        p.x /= radius;
        p.z /= radius;
      }
    }
  }

  // Support of each flower in a meridian plane. Samples bound both variants
  // of the petal meshes at 11.25 degree intervals, from apex to underside.
  // Normalizing the interpolated chord keeps every petal inside the bound.
  const centres = [.18,.20,.39,.17];
  const profiles = [
    [.242,.256,.286,.367,.462,.540,.597,.645,.673,.674,.660,.630,.576,.501,.408,.311,.226],
    [.324,.351,.401,.450,.537,.615,.674,.716,.742,.744,.726,.680,.627,.551,.453,.338,.246],
    [.401,.449,.479,.491,.485,.467,.437,.394,.335,.318,.308,.312,.331,.356,.377,.392,.390],
    [.664,.685,.680,.651,.606,.664,.696,.701,.706,.755,.776,.766,.727,.666,.589,.495,.383],
  ];
  function reach(plant,x,y,z) {
    const n = plant.normal;
    const c = max(-1,min(1,n[0]*x + n[1]*y + n[2]*z));
    const a = Math.acos(c)*16/PI;
    const k = min(15,a|0), f = a-k;
    const profile = profiles[plant.i];
    return max(.045, (profile[k]*(1-f)+profile[k+1]*f)*1.006 + centres[plant.i]*c + .005);
  }

  function contain(p) {
    const len = hypot(p.x,p.z);
    const safe = min(1,(2.86-p.extent*p.s)/max(.001,len));
    p.x *= safe;
    p.z *= safe;
    p.y = min(2.94-p.up*p.s, max(.81+p.down*p.s,p.low,p.y));
  }

  function settle(plants) {
    // Separate real, oriented corollas in 3D. A tall tulip can sit between
    // flatter roses without forcing every flower to the same diameter.
    for (let step=0;step<16;step++) {
      let crowded = false;
      for (let i=1;i<plants.length;i++) {
        const a = plants[i];
        for (let j=0;j<i;j++) {
          const b = plants[j];
          const dx=a.x-b.x, dy=a.y-b.y, dz=a.z-b.z;
          const d2=dx*dx+dy*dy+dz*dz;
          if (d2 > (.94*(a.s+b.s))**2) continue;
          const d=sqrt(d2)||.001, x=dx/d, y=dy/d, z=dz/d;
          const span = a.s*reach(a,-x,-y,-z)+b.s*reach(b,x,y,z);
          const overlap = span+.022-d;
          if (overlap<=0) continue;
          crowded = true;
          if (step === 15) {
            // Final separating plane even for a custom forty-stem mix.
            const ratio = max(.02,(d-.017)/span);
            a.s *= ratio; b.s *= ratio;
          } else {
            const move = overlap*.39;
            a.x+=x*move; a.y+=y*move; a.z+=z*move;
            b.x-=x*move; b.y-=y*move; b.z-=z*move;
          }
        }
      }
      if (!crowded) break;
      if (step < 15) plants.forEach(contain);
    }
  }

  const planes = profiles[0].map((_,i)=>[cos(PI*i/16),sin(PI*i/16)]);
  function distanceToCrown(p,x,y,z,offset) {
    const n=p.normal;
    const axis=x*n[0]+y*n[1]+z*n[2];
    const radius=sqrt(max(0,x*x+y*y+z*z-axis*axis));
    const height=axis-centres[p.i]*p.s;
    let gap=-Infinity, best=0;
    for (let k=0;k<planes.length;k++) {
      const c=planes[k][0],r=planes[k][1];
      const d=c*height+r*radius-profiles[p.i][k]*p.s;
      if (d>gap) { gap=d; best=k; }
    }
    if (offset && gap<.069) {
      // Bend any stem that would pass through a lower flower out to
      // the closest free plane. Preserve both ends of the stem.
      const k=planes[best][1]/(radius||1);
      const along=planes[best][0]-k*axis;
      const move=.069-gap;
      offset[0]+=(along*n[0]+k*x)*move;
      offset[1]+=(along*n[1]+k*y)*move;
      offset[2]+=(along*n[2]+k*z)*move;
    }
    return gap;
  }

  // Check a possible leaf or branch in its final location before appending
  // it. Both levels of detail share the same clearance around each blossom.
  function free(x,y,z,heads) {
    for (const p of heads) {
      const dx=x-p.x, dy=y-p.y, dz=z-p.z;
      const d2=dx*dx+dy*dy+dz*dz;
      if (d2>(p.extent*p.s+.045)**2) continue;
      if (distanceToCrown(p,dx,dy,dz)<.031) return false;
    }
    return true;
  }

  function foliage(seed, width, slope, heads) {
    const out = mesh();
    const random = randomFrom(seed);
    const count = Math.ceil(15 * width);
    const green = color(0x527447);
    function blade(from,tip,size,material,tilt) {
      if (!free(...tip,heads)) return;
      const start = out.vertices.length, indices=out.indices.length, coarse=out.coarse.length;
      h.leaf(out,from,tip,size,material,.033+size*.24,tilt,.90+random()*.24);
      for (let k=start;k<out.vertices.length;k+=12) {
        const v=out.vertices;
        const radius=hypot(v[k],v[k+2]);
        const limit=v[k+1]>.69 ? 2.88 : width*(.88+.77*v[k+1]);
        if (radius<limit && v[k+1]<2.91 && free(v[k],v[k+1],v[k+2],heads)) continue;
        out.vertices.length=start; out.indices.length=indices; out.coarse.length=coarse;
        break;
      }
    }

    // Layer low leaves inside the paper over the binding. Carry the next
    // ring horizontally across the rim before reaching between the petals.
    for(let i=0;i<count*2;i++) {
      const a=i*2.399963;
      const base = polar(a,.23*width,-.60);
      const tip = polar(a+.06,width*(.77+.43*random()),.53+random()*.25);
      blade(base,tip,(.19+.075*random())*sqrt(width),i%2 ? 6 : 8,random()-.5);
    }
    function sprig(a,rise,radius,length) {
      const start=polar(a,.37*width,.12);
      const elbow=polar(a,.89*width,.81);
      const end=polar(a+.12,width*radius,rise);
      const curve=t=>t<.34 ? mix(start,elbow,t/.34) : mix(elbow,end,(t-.34)/.66);
      let stop=1;
      for(let j=1;j<=16;j++) {
        if (!free(...curve(j/16),heads)) {stop=(j-1)/16;break;}
      }
      if(stop<.46) return;
      let lastLeaf=0;
      for(let j=0;j<length;j++) {
        const t=.35+(stop-.36)*j/(length-1);
        const from=curve(t);
        const v0=out.vertices.length;
        const angle=a+(j%2 ? 1.16 : -1.05)+random()*.27;
        const size=(.167+.085*random())*sqrt(width);
        const tip=h.add(from,polar(angle,size*(1.9+random()*.86),.10+random()*.30));
        const material=j%3===0 ? 6 : 7;
        blade(from,tip,size,material,random()*1.34-.67);
        if (out.vertices.length>v0) lastLeaf=t;
      }
      if (!lastLeaf) return;
      h.stemTube(out,t=>curve(t*(lastLeaf+.01)),.017,green,10);
    }

    for(let i=0;i<count;i++) {
      const a=i*tau/count+random()*.09;
      sprig(a,.76+random()*.14,2.29+random()*.20,6);
      sprig(a+.17,1.25+random()*.93+slope*sin(a),1.65+random()*.73,7);
      if (i%3===0) sprig(a-.05,1.08+random()*.82,.75+random()*.44,5);
    }
    return pack(out);
  }

  function compose(product, counts = product.counts) {
    const design = designs[product.id];
    const seed = seedFor(product.id);
    const points = anchors(design, counts, seed);
    const mass = sqrt(points.reduce((sum, p) => sum + p.w*p.w, 0));
    spaceFlowers(points, mass);
    const radius = min(2.23,.71*mass**.84);
    const width = min(.995,.22+radius*.39);
    const scale = 1.55 / sqrt(1 + .055*mass*mass + .64*max(0,mass-3.8));
    const slope = design[3];
    for (const p of points) {
      const {x,z,i,random} = p;
      const edge = hypot(x,z);
      const a = Math.atan2(x,z);
      const tilt = [.32+.88*edge,.33+.79*edge,.12+.38*edge,.37+.48*edge][i];
      const facing = polar(a+random()*.26-.13,tilt,1);
      facing[2] += .15*max(0,4-points.length) + [.48,.48,.16,.22][i];
      // The centre looks up towards the viewer. Keep side blooms angled
      // outward, with a gentler tilt so a profile still shows the heart.
      if (i<2) {
        facing[0]*=.77;
        facing[2]+=.16*Math.abs(x);
        if (edge<.64) facing[2]=max(.54,facing[2]);
      }
      p.normal = unit(facing);
      p.s = scale*p.size*[1,.98,1.09,.92][i];
      p.up = reach(p,0,1,0); p.down = reach(p,0,-1,0);
      p.extent = [.734,.784,.872,.905][i];
      const r = edge*radius*(.965+.05*random());
      p.x = r*sin(a); p.z = r*cos(a);
      p.y = 1.73+.33*radius - min(1.02,.52*radius)*edge**1.7 + slope*x+.12*(random()-.5)-[0,.03,.20,.08][i];
      p.low=p.y-.22;
      contain(p);
    }
    settle(points);
    const plants = points.map(({key,kind,x,y,z,normal,s,random}) => {
      const a = Math.atan2(x,z);
      const head = [x,y,z];
      const root = polar(a+PI+.32*random(),width*(.065+random()*.21),-2.35-.28*random());
      const body = mesh();
      const neighbours=points.filter(p=>p.key!==key);
      plantBody(body,root,head,normal,a,0,kind,random,s,width,point=>{
        for (const p of neighbours) {
          const dx=point[0]-p.x,dy=point[1]-p.y,dz=point[2]-p.z;
          if (dx*dx+dy*dy+dz*dz<(p.extent*p.s+.07)**2) {
            distanceToCrown(p,dx,dy,dz,point);
          }
        }
      });
      return { key, kind, matrix:basisAt(head,normal,s,tau*random()),body:pack(body) };
    });
    return {
      plants,
      greenery: foliage(seed,width,slope,points),
      wrapMatrix: new Float32Array([width,0,0,0, 0,1,0,0, 0,0,width,0, 0,0,0,1]),
    };
  }

  window.VeloraArrangement = { compose, makeWrap };
})();
