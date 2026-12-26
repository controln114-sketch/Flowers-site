"use strict";

(() => {
  const TAU = Math.PI * 2;
  const STOPS = [0, 0.78, 2.08, 3.48, 4.86];
  const VARIETIES = ["rose", "peony", "tulip", "iris"];
  const STEM_MATERIAL = 12;
  const SEPAL_MATERIAL = 13;
  const stemPigments = {rose:0x496a3d, peony:0x59784c, tulip:0x718f4d, iris:0x517951};
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const scale = (a, n) => [a[0] * n, a[1] * n, a[2] * n];
  const mix = (a, b, t) => [
    a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
  ];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => scale(a, 1 / (Math.sqrt(a[0]*a[0]+a[1]*a[1]+a[2]*a[2]) || 1));
  const rotateY = ([x, y, z], angle) => [x * Math.cos(angle) + z * Math.sin(angle), y, z * Math.cos(angle) - x * Math.sin(angle)];
  const color = (hex) => [16, 8, 0].map((shift) => ((hex >> shift) & 255) / 255);

  function randomFrom(seed) {
    let value = seed;
    return () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  const { sin, cos, PI, abs, sqrt } = Math;
  const mesh = () => ({ vertices: [], indices: [], coarse: [] });
  const pack = ({ vertices, indices, coarse }) => {
    if (vertices.length / 12 > 65535) throw new RangeError("Bouquet mesh needs splitting");
    return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices), coarse: new Uint16Array(coarse) };
  };

  // Pixel bounds in the source macro atlas, before WebP encoding. Plants use
  // separate UV islands. Only the leaf margins use a texture cutout.
  const parts = [
    [222, 377, 205, 347], [636, 380, 182, 353], [1036, 379, 195, 348],
    [226, 788, 195, 378], [636, 796, 112, 389], [1037, 787, 76, 377],
    [213, 1238, 166, 434], [627, 1237, 205, 418], [1049, 1241, 101, 437],
  ];
  const widthAt = [
    [.08,.44,.74,.91,.96,.93,.87,.79,.69,.45,.12],
    [.07,.41,.69,.85,.96,.96,.97,.88,.72,.5,.13],
    [.07,.33,.64,.85,.92,.97,.93,.81,.65,.38,.1],
    [.06,.32,.6,.79,.9,.95,.93,.78,.61,.41,.11],
    [.10,.5,.73,.92,.96,.97,.94,.81,.64,.38,.07],
    [.08,.45,.67,.8,.93,.97,.97,.94,.86,.72,.18],
  ];
  function surface(out, lengthSteps, widthSteps, position, pigment, material = 9) {
    const { vertices, indices } = out;
    const start = vertices.length / 12;
    const row = widthSteps + 1;
    const points = [];
    for (let i = 0; i <= lengthSteps; i++) {
      for (let j = 0; j <= widthSteps; j++) points.push(position(i / lengthSteps, j / widthSteps));
    }
    const island = parts[material];
    // Both detail levels reference the same vertices, placement, UVs and
    // normals. Keep every free edge connected when skipping interior rows.
    const strideT = lengthSteps < 3 ? 1 : lengthSteps <= 7 ? 2 : 3;
    const strideU = widthSteps < 6 ? 1 : widthSteps <= 14 ? 2 : 3;
    for (let i=0; i<lengthSteps; i+=strideT) {
      for (let j=0; j<widthSteps; j+=strideU) {
        const a = start + i*row + j;
        const b = start + Math.min(i+strideT,lengthSteps)*row+j;
        const w = Math.min(strideU,widthSteps-j);
        out.coarse.push(a,b,a+w,b,b+w,a+w);
      }
    }
    for (let i = 0; i <= lengthSteps; i++) {
      const t = i / lengthSteps;
      let half = island?.[2];
      if (material < 6) {
        const profile = widthAt[material];
        const f = .48 + 8.92 * t;
        const k = Math.floor(f);
        half *= (profile[k] + (profile[k+1] - profile[k]) * (f - k)) * .925;
      }
      for (let j = 0; j <= widthSteps; j++) {
        const u = j / widthSteps;
        const idx = i * row + j;
        const p = points[idx];
        const tangent = sub(points[i === lengthSteps ? idx : idx+row],points[i ? idx-row : idx]);
        const across = sub(points[j === widthSteps ? idx : idx+1],points[j ? idx-1 : idx]);
        const n = unit(cross(tangent,across));
        const rgb = pigment(t,u);
        const s = island ? (island[0] + (u * 2 - 1) * half) / 1254 : u;
        const v = island ? (island[1] - (material < 6 ? t * .892 + .048 : t) * island[3]) / 1254 : t;
        vertices.push(p[0],p[1],p[2], n[0],n[1],n[2], rgb[0],rgb[1],rgb[2], s,v,material);
        if (j === widthSteps || i === lengthSteps) continue;
        const a = start + idx, b = a + row;
        indices.push(a,b,a+1,b,b+1,a+1);
      }
    }
  }

  // A rose opens along a spiral. Inner petals wrap the bud, the outer
  // petals reflex away from it. The angles and lips vary independently.
  function rosette(out, random, peony, variety, detail, compact) {
    const count = peony ? 57 : 36;
    const throat = peony ? [.99,.48,.41] : [.75,.16,.28];
    const rim = peony ? (variety ? [1.18,1.05,1.02] : [1.19,1.14,1.06])
      : (variety ? [1.10,.77,.87] : [1.15,.96,1.01]);
    for (let i = 0; i < count; i++) {
      const f = (i + 1) / count;
      const s = f ** (peony ? .95 : .79);
      const a = i * 2.399963 + random() * (peony ? .77 : .49);
      const phase = random() * TAU;
      const radius = ((peony ? .059 : .007) + s * (peony ? .608 : .54)) * (.93 + .14 * random());
      const edgeY = (peony ? .492 - .184*s*s : .459 - .21*s*s) + (random() - .5) * (peony ? .135 : .089);
      const flare = (peony ? .038 : .083) * s * (.62 + .61 * random());
      const fullness = (.017 + .101 * s) * (.89 + random() * .23);
      const span = (peony ? .61 + .22*(1-s) : .81 + .86*(1-s)) * (.9 + random() * .21);
      const lean = (random() - .5) * (peony ? .111 : .056);
      const tone = .976 + random() * .09;
      const frill = peony ? .018 + random() * .020 : .006 + .011 * random();
      const depth = peony ? .042 + s * .06 : .053 + .072 * s;
      const roll = random() * .06;
      const tex = peony ? 3 : (s < .19 ? 1 : s < (variety ? .78 : .51) ? 0 : 2);
      const rows = detail ? 19 : compact ? 9 : 13;
      const strips = detail ? (peony ? 28 : 26) : compact ? 14 : (peony ? 21 : 18);
      surface(out, rows, strips, (t,u) => {
        const v = 2*u-1;
        const off = v*v;
        const l = t * (1 - off * (.105 + roll) - .212 * off**3);
        const turn = a + v * span * (.49 + .54 * sin(l*1.97)) + (peony ? .10 : .32) * (l - 1);
        const waviness = sin(6*v+phase+2*l) + .53 * sin(v*13-phase) + .24 * cos(v*21+phase);
        const ridge = frill * (l**1.8) * waviness * (peony ? .95 - .56*s**4 : 1);
        const curl = l**8 * (.65 + .35*sin(v*4.6+phase)) * (.38+.62*s);
        const fold = flare * l**6 * (1.17 + .53 * sin(phase+v*4.6));
        const bowl = fullness * sin(PI*l) + radius * (.117 + .883 * sin(l*1.72));
        const r = bowl + fold + ridge + curl*.040 + (.009 + radius*(peony ? .049 : .152))*v*l
          - (.007 + s*(peony ? .095 : .027))*l**3 - (peony ? 0 : .045)*off*s*t**3;
        const y = -.045 + edgeY * (1.29*l - .29*l*l) - depth * off * t*t + lean*v*t
          + ridge*1.21 - curl*(peony ? .044 : .072) - (peony ? .017 : .040)*l**7*cos(v*5+phase);
        return [r*cos(turn), y, r*sin(turn)];
      }, (t,u) => {
        const edge = abs(2*u-1);
        // Deeper pigment in the throat, a translucent margin on the lip.
        const light = Math.min(1,.018 + .815*t**1.54 + .34*s + .19*edge**4);
        const tint = mix(throat, rim, light);
        if (!peony) {
          tint[1] *= .62 + .39*s;
          tint[2] *= .76 + .26*s;
        }
        const margin = .045*t**11*(.87+.13*cos(u*21+phase));
        const fibre = .009*(sin(41*u+phase+3*t)+sin(73*u+phase*.6-5*t));
        return scale(tint,tone * (.66 + .318*t*t + .038*edge*edge + margin + fibre*t));
      },tex);
    }
    if (peony) {
      // Short clusters peeking through the central petaloids.
      const count = detail ? 30 : 14;
      for (let i=0; i<count; i++) {
        const a = i*2.399963;
        const r = .024+.098*sqrt(i/count);
        const y = .388+.07*random();
        const at = [r*cos(a),y,r*sin(a)];
        dome(out,at,.009,.025,color(0xc78221),color(0xffde63),5,3);
        tube(out,t=>[at[0]*(.63+.37*t),at[1]-.132*(1-t),at[2]*(.63+.37*t)],.004,color(0xfcd889),2);
      }
    }
  }

  function dome(out, origin, r, h, base, tip, slices = 12, bands = 5) {
    surface(out, bands, slices, (t,u) => {
      const radius = r * cos(t*1.57);
      return add(origin,[radius*cos(u*TAU),h*sin(t*1.57),radius*sin(u*TAU)]);
    }, t => mix(base,tip,t));
  }

  function tulip(out, random, variety, detail, compact) {
    dome(out,[0,.018,0],.059,.407,color(0xb28129),color(0xe4db5c));
    for (let i=0; i<3; i++) {
      const a = i*TAU/3;
      dome(out,polar(a,.022,.369),.025,.049,color(0xcbab4f),color(0xffec9e),8);
    }
    for (let i=0; i<6; i++) {
      const a = i * TAU / 6;
      const outer = i%2;
      const high = .744 + random()*.057 - .044*outer;
      const radius = .244 + .041*outer + .016*random();
      const open = .025 + .04 * variety + .024*random();
      const phase = random()*TAU;
      const base = [.107*cos(a),.281+random()*.048,.107*sin(a)];
      tube(out,t=>[base[0]*(.63+.37*t),.021+(base[1]-.021)*t,base[2]*(.63+.37*t)],
        .011,color(0xeec859),4);
      dome(out,base,.021,.108,color(0x9b4812),color(0x5f2d10),7);
      surface(out,detail ? 29 : compact ? 14 : 21,detail ? 26 : compact ? 12 : 18,(t,u) => {
        const v = 2*u-1;
        const l = t * (1 - (.187+.057*outer)*v*v*t - .14*v**6);
        const theta = a + v*(1.09-.17*l*l) + .19*l;
        const lip = (.016+.025*outer)*l**7*(.72+.32*sin(8*v+phase));
        const r = radius * (.145+.886*sin(l*2.52)**.67) + open*l**6 + .022*l*v
          + lip + .009*cos(v*5+2*t+phase)*t + .004*cos(v*11)*l;
        return [r*cos(theta),high*l + .011*sin(7*v+a)*l**3-.5*lip,r*sin(theta)];
      },(t,u) => {
        const v = abs(2*u-1);
        const streak = .44+.25*sin(8*v+phase)+.12*sin(19*v+phase);
        const blush = Math.min(1,(.47*t**5+.62*v**4+.18*t*t)*streak*(variety ? 1.53 : 1));
        const pigment = mix([.94,.57,.27],[1.10,1.14,1.55],sqrt(t));
        pigment[1] *= 1-.56*blush;
        pigment[2] *= 1-.41*blush;
        return scale(pigment,.92+.044*cos(14*u+i)+.09*t);
      },4);
    }
  }

  // Bearded iris. Each of the three reflexed falls supports its own
  // branching veins, orange crest and arched style. Standards rise between.
  function iris(out, random, variety, detail, compact) {
    const blue = variety === 1;
    const velvet = blue ? [.24,.20,.73] : [.40,.115,.70];
    const satin = blue ? [.56,.53,1.09] : [.76,.46,1.09];
    const lilac = blue ? [.86,.84,1.22] : [1,.79,1.19];
    const ivory = [1.32,1.22,1.02];
    const rows = detail ? 26 : compact ? 12 : 17;
    const strips = detail ? 26 : compact ? 13 : 18;
    dome(out,[0,0,0],.079,.176,color(0x697630),color(0xfde494));
    for (let i=0; i<3; i++) {
      const a = i * TAU / 3 + .06 * (random()-.5);
      const phase = random()*TAU;
      const reach = .58 + random()*.067;
      const pendant = .20 + random()*.105;
      const high = .68 + .095*random();
      const skew = (random()-.5)*.093;
      const petal = (angle, r, w, h) => [
        r*sin(angle)+w*cos(angle), h, r*cos(angle)-w*sin(angle),
      ];
      // The centre bends away from the stem. The flared lip folds back
      // down under its own weight, while the sides corrugate more strongly.
      function fall(t, v, lift=0) {
        const q = t * (1 - .087*v*v - .096*v**6);
        const edge = sin(q*2.55);
        const width = .023 + .108*edge + .213*sin(q*2.12)**4;
        const curl = .031*(sin(16*q+6*v+phase) + .65*sin(17*v-5*q))
          * (q**4 + v**4*q*.82);
        const r = .025 + reach*sin(q*1.71)*(.73+.27*q) - .055*q*v*v + curl + lift*q;
        const y = .026 + .34*sin(q*2.96) - pendant*q*q + curl*(1.3-q)
          + .087*v*v*edge + .012*cos(9*v)*edge + skew*q*v + lift*(1-q);
        return petal(a+.075*q, r, v*width + skew*q*q, y);
      }
      surface(out,rows,strips,(t,u) => fall(t,2*u-1), (t,u) => {
        const v = abs(2*u-1);
        const eye = Math.max(0, 1 - ((t-.415)/.35)**2 - (v/.77)**2);
        const light = .12 + .45*t**3 + .24*v**3 + .085*cos(12*v+phase);
        const base = mix(velvet,satin,light);
        const veins = .87+.08*sin(35*v + 5*t + phase);
        return mix(mix(base,ivory,eye*veins),lilac,.3*Math.max(t**10,v**14));
      },5);

      // Thin, tapered rays follow the same parametric surface as the lip.
      for (const sign of [-1,1]) {
        for (let j=0; j<5; j++) {
          const end = .69 - j*.033 + .023*cos(j+phase);
          surface(out,detail ? 11 : 6,1,(t,u) => {
            const v = .066 + (.11+j*.117)*(.31+.69*t) + .031*sin(t*5+phase+j)
              + (2*u-1)*(.023-.021*t);
            return fall(.28+(end-.28)*t, v*sign, .007);
          }, t=>mix([.72,.36,.83],velvet,t));
        }
      }
      surface(out,12,6,(t,u)=>{
        const w = sin(t*PI)*.104+.035;
        return fall(.255+.371*t,w*(2*u-1),.024+.036*sin(PI*t)*sin(PI*u));
      },(t,u)=>mix([1,.47,.02],[1.23,.90,.25],sin(PI*u)));
      // Offset rows of golden hairs give the beard a visible silhouette.
      const hairs = detail ? 33 : 11;
      for (let h=0; h<hairs; h++) {
        const t = (h+.5)/hairs;
        const at = fall(.275+.337*t,.083*sin(2.399963*h),.039);
        dome(out,at,detail ? .009 : .014,.027+.032*sin(PI*t),
          color(0xf78905),color(h%3 ? 0xffdb40 : 0xffef99),5,2);
      }

      // The style arm roofs the entrance to the throat, stopping just
      // short of the exposed patch of white and gold on each fall.
      surface(out,10,8,(t,u)=>{
        const v = 2*u-1;
        const radius = .042 + .268*t - .046*t*v*v;
        const y = .11 + .281*sin(t*1.93) + .041*t*v*v - .022*cos(PI*v)*t**4;
        return petal(a,radius, v*(.025+.073*t),y);
      },t=>mix([1.13,.91,.53],lilac,t),5);

      surface(out,rows,strips,(t,u) => {
        const v = 2*u-1;
        const q = t*(1-.09*v*v-.151*v**6);
        const wave = .024*(sin(v*12+phase+5*q)+.62*cos(v*22+phase))*(q**3 + q*v**4);
        const width = .023 + .214*sin(q*2.38)**1.11;
        const r = .046 + .222*sin(q*2.67) - .057*q*v*v + wave;
        const y = .038 + high*q + wave + .045*q*v;
        return petal(a+PI/3+skew*q, r, v*width+skew*q, y);
      }, (t,u) => {
        const v = abs(u*2-1);
        const pigment = mix(velvet,satin,.36+.61*sqrt(t));
        return mix(pigment,lilac,.11+.56*t**3+.24*v**6);
      },5);
    }
  }

  function flower(kind, variety, detail, compact = false) {
    const out = mesh();
    const random = randomFrom(433 + 981*variety);
    const shade=variety%2;
    if (kind === "tulip") tulip(out,random,shade,detail,compact);
    else if (kind === "iris") iris(out,random,shade,detail,compact);
    else rosette(out,random,kind === "peony",shade,detail,compact);
    return pack(out);
  }

  function leaf(out, from, to, width, material, curl, tilt, shade = 1) {
    const axis = sub(to, from);
    const side = unit(cross(axis, axis[0] || axis[2] ? [0,1,0] : [1,0,0]));
    const normal = unit(cross(side, axis));
    const tint = material === 7 ? [1.02,1.07,1.00] : [1.12,1.17,1.09];
    surface(out, 15, 6, (t,u) => {
      const v = 2*u-1;
      const rib = sin(PI*t);
      const twist = tilt + .78*(t-.5);
      const crease = width*(.39*abs(v) - .23*v*v + .092*v*sin(14*t) - .039*cos(PI*v*3)*rib);
      const across = width*(v + .19*rib);
      const along = across*cos(twist) - crease*sin(twist);
      const height = rib*curl + crease*cos(twist) + across*sin(twist);
      return add(add(mix(from,to,t),scale(side,along)),scale(normal,height));
    },(t,u) => scale(tint,shade*(.80+.19*t+.04*sin(PI*t)+.042*(1-abs(2*u-1))**8)),material);
  }

  // The iris leaf has a narrow folded blade. The broad, waxy tulip leaf
  // cradles the stem at its base and twists away from it towards the tip.
  function swordLeaf(out,from,to,narrow,tilt) {
    const axis = sub(to,from);
    const side = unit(cross(axis,[0,1,0]));
    const normal = unit(cross(side,axis));
    const tint = narrow ? [1.12,1.26,1.21] : [1.19,1.28,1.14];
    surface(out,15,8,(t,u)=>{
      const v = 2*u-1;
      const twist = tilt*(.31+t);
      const w = narrow ? .082*(1-.78*t**3) : .19*(1-.42*t**3);
      const crease = w*(.45*abs(v) - .11*v*v + .1*v*sin(7*t));
      const along = w*v*cos(twist) - crease*sin(twist);
      const y = (narrow ? .081 : .156)*sin(PI*t) + crease*cos(twist) + w*v*sin(twist);
      return add(add(mix(from,to,t),scale(side,along)),scale(normal,y));
    },(t,u)=>scale(tint,.76+.29*t+.053*cos(4*PI*u)),8);
  }

  function tube(out, curve, radius, tint, steps = 10, material = 9) {
    const stem = material === STEM_MATERIAL;
    surface(out,steps,stem ? 12 : 7,(t,u) => {
      const axis = unit(sub(curve(Math.min(1,t+.001)),curve(Math.max(0,t-.001))));
      const side = unit(cross(axis,[0,0,1]));
      const up = cross(axis,side);
      const ribs = stem ? .035*cos(5*TAU*u+.37*sin(t*8))+.019*cos(3*TAU*u-.7*t) : 0;
      const r = radius*(1-.18*t+ribs);
      return add(curve(t),add(scale(side,r*cos(u*TAU)),scale(up,r*sin(u*TAU))));
    },(t,u) => {
      if (!stem) return scale(tint,.88+.13*t+.07*cos(13*u));
      const fiber = .046*cos(5*TAU*u)+.025*sin(t*16+TAU*u);
      const sap=(.13+.14*sin(PI*t))*t;
      return scale(mix(tint,[.62,.70,.41],sap),.93+.10*t+fiber);
    },material);
  }

  const stemTube = (out,curve,radius,tint,steps) => tube(out,curve,radius,tint,steps,STEM_MATERIAL);

  function cutEnd(out,root,tie,radius,tint) {
    const axis=unit(sub(tie,root));
    const side=unit(cross(axis,[0,0,1]));
    const up=cross(axis,side);
    const face=mix(tint,[.85,.82,.59],.74);
    surface(out,5,16,(t,u)=>{
      const r=radius*t;
      return add(root,add(scale(side,r*cos(u*TAU)),scale(up,r*sin(u*TAU))));
    },(t,u)=>{
      const rings=.026*cos(29*t)+.028*t*cos(9*u*TAU);
      return mix(scale(face,.96+rings),tint,Math.max(0,(t-.72)/.28));
    },STEM_MATERIAL);
  }

  const polar = (a,r,y) => [r*sin(a),y,r*cos(a)];
  function plantBody(out,root,head,normal,angle,phase,kind,random,size=1,bundleWidth=0,avoid) {
    const tie = [root[0]*.63,-1.38,root[2]*.63];
    const bend = random()*.105-.0525;
    const curve = t => {
      const f = t**1.63;
      const at = mix(tie,head,f);
      const y = tie[1]+(head[1]-tie[1])*t;
      const sway=sin(t*PI)*(1+.23*sin(t*TAU));
      const x = at[0]+bend*cos(angle)*sway;
      const z = at[2]+bend*sin(angle)*sway;
      if (!bundleWidth) return [x,y,z];
      // Stems follow the taper of the paper up to its rim. Return to the
      // natural curve as the upper part of the stem clears the wrapping.
      const reach = bundleWidth*(.24+.44*(y+1.38)+.104*(y+1.38)**2);
      const clamp = Math.min(1, reach / (Math.hypot(x,z) || 1));
      const ease = Math.min(1, Math.max(0,(y-.64)/.27));
      const width = clamp + (1-clamp)*ease*ease*(3-2*ease);
      const p = [x*width,y,z*width];
      if (avoid && y>.70 && t<1) avoid(p);
      return p;
    };
    const green = color(stemPigments[kind]);
    const r = kind === "iris" ? .031 : kind === "tulip" ? .044 : .034;
    stemTube(out,t => mix(root,tie,t),r*1.16,scale(green,.92),4);
    cutEnd(out,root,tie,r*1.16,green);
    stemTube(out,curve,r,green,17);
    // Bouquets use a shared leaf collar, checked against every blossom.
    const count = bundleWidth ? 0 : phase ? 3 : 2;
    for (let j=0;j<count;j++) {
      const t = (phase ? .19 + j*.23 : .66 + j*.145) + random()*.03;
      const side = angle + (j%2 ? -1.32 : 1.24) + (random()-.5)*.62;
      const start = curve(t);
      const spread = phase ? (kind === "tulip" ? .78 : 1.14) : 1;
      const length = (.67 + .31*random()) * (kind === "iris" ? .68 : 1) * spread;
      const rise = kind === "iris" ? (phase ? 1.39-.22*j : .93-.21*j)
        : kind === "tulip" ? 1.04 : .27+.34*random();
      const tip = add(start,polar(side,length,rise));
      if (kind === "rose" || kind === "peony") {
        const joint = mix(start,tip,.21);
        stemTube(out,u=>mix(start,joint,u),.012,green,4);
        for (const sign of [-1,1]) {
          leaf(out,joint,add(joint,polar(side+sign*.99,.43,.20+random()*.2)),.13,kind === "rose" ? 6 : 8,.04,sign*.77,1.08);
        }
        leaf(out,joint,tip,.208,kind === "rose" ? 6 : 8,.128,j%2 ? -.96 : .9,1.13);
      } else {
        swordLeaf(out,start,tip,kind === "iris",j%2 ? .74 : -.62);
      }
    }
    // The receptacle hides the stem joint when seen from the reverse side.
    const x = unit(cross(normal,abs(normal[2])>.94 ? [0,1,0] : [0,0,1]));
    const z = cross(x,normal);
    surface(out,7,14,(t,u)=>{
      const shoulder = kind === "iris" ? .042 : kind === "tulip" ? .057 : .126;
      const radius = r*.70 + shoulder*size*t**.91*(1+.024*cos(u*TAU*5));
      const p = add(scale(x,radius*cos(TAU*u)),scale(z,radius*sin(TAU*u)));
      return add(mix(curve(.963),head,t),p);
    },t=>scale(green,1-.15*t),STEM_MATERIAL);
    if (kind === "iris") {
      for (const sign of [-1,1]) {
        const tip = add(head,add(scale(normal,.19*size),scale(x,.097*sign*size)));
        leaf(out,curve(.909),tip,.061*size,8,.039,-sign*.43,1.15);
      }
      return;
    }
    if (kind === "tulip") return;
    // Five pointed sepals cup the underside, with broader bracts on peonies.
    const rose=kind==="rose";
    const sepalTint=mix(green,color(rose ? 0x7d8956 : 0x87955b),.36);
    for (let j=0;j<5;j++) {
      const a = j*TAU/5+angle*.21;
      const dir = add(scale(x,cos(a)),scale(z,sin(a)));
      const side=cross(normal,dir);
      const reach=(rose ? .35 : .28)*(.93+.11*sin(j*2.39+angle));
      surface(out,9,6,(t,u)=>{
        const v=2*u-1;
        const lobe=rose ? .058 : .103;
        const taper=(.32+.68*sin(PI*t))*(1-.985*t**2.75);
        const serration=1+.09*sin(36*t+a)*t*abs(v);
        const along=.047+reach*t**.85;
        const rise=-.108+.107*t+.134*sin(t*2.14)-.026*v*v*sin(PI*t);
        const p=add(scale(dir,along),add(scale(normal,rise),scale(side,v*lobe*taper*serration)));
        return add(head,scale(p,size));
      },(t,u)=>scale(sepalTint,.90+.17*t+.075*(1-abs(2*u-1))**8),SEPAL_MATERIAL);
    }
  }

  function basisAt(head, normal, size, spin) {
    const x = unit(cross(normal, Math.abs(normal[2]) > .95 ? [0, 1, 0] : [0, 0, 1]));
    const z = cross(x, normal);
    const xTurn = scale(add(scale(x, Math.cos(spin)), scale(z, Math.sin(spin))), size);
    const zTurn = scale(add(scale(z, Math.cos(spin)), scale(x, -Math.sin(spin))), size);
    return new Float32Array([...xTurn, 0, ...scale(normal, size), 0, ...zTurn, 0, ...head, 1]);
  }

  function createModel() {
    const random = randomFrom(8235);
    const wrap = mesh();
    const foliage = mesh();
    const featured = [];
    const heads = [];
    const prototypes = {};
    window.stebelWrap(wrap,{surface,color,scale,mix,add,sub,unit,cross,randomFrom});

    function plant(kind,angle,r,y,size,outward,phase = 0) {
      const head = polar(angle,r,y);
      const normal = unit(polar(angle + (random()-.5)*(phase ? .12 : .52),outward,1));
      const root = polar(angle+PI+random()*.55,.061 + random()*.243,-2.36-random()*.26);
      const body = phase ? mesh() : foliage;
      plantBody(body,root,head,normal,angle,phase,kind,random,size);
      const variety = phase ? 0 : + (random() > .52);
      const detail = phase > 0;
      const key = kind + (detail ? "Focus" : variety);
      prototypes[key] ??= flower(kind,variety,detail);
      // One iris fall faces forward to reveal its beard between the standards.
      const spin = random()*TAU;
      const bloom = { kind:key, matrix:basisAt(head,normal,size,phase===4 ? -1.27 : spin) };
      if (phase) featured.push({ phase, body:pack(body), bloom, head, root });
      else heads.push(bloom);
    }

    // Work in polar coordinates: at its stop each featured blossom faces
    // the camera just to the right of centre, still fixed to its own stem.
    const focus = [
      [1.91,1.56,1.18,1.98], [1.94,1.51,1.10,1.94],
      [2.07,1.58,1.18,.55], [2.12,1.61,1.05,.72],
    ];
    VARIETIES.forEach((kind,i)=>plant(kind,.385-STOPS[i+1],...focus[i],i+1));
    plant("rose",.19,.13,2.29,1.23,.42);
    const ring = entries => {
      for (const [deg,species,r,y,size,tilt] of entries) {
        plant(VARIETIES[species],deg*PI/180,r,y,size,tilt);
      }
    };
    ring([
      [3,1,1.05,1.98,1.02,.91], [52,0,1.03,1.99,1.09,.73],
      [98,2,1.15,2.04,1.09,.38], [137,1,1.04,2.08,.94,.85],
      [186,0,1.06,2.06,1.15,.88], [232,0,1.11,1.9,1.06,.68],
      [270,2,1.13,2.01,.99,.47], [313,0,1.13,2.04,1.11,.71],
    ]);
    ring([
      [9,0,2.02,1.04,.92,2.7], [32,0,1.86,1.61,1.05,1.77],
      [58,1,1.95,1.19,1.02,1.93], [79,2,1.98,1.57,1.01,.89],
      [101,0,2.01,1.04,1.12,2.27], [126,0,1.78,1.63,1.00,1.57],
      [152,1,1.99,1.16,1.07,2.09], [188,0,2.08,.99,.95,2.32],
      [211,0,1.88,1.54,1.23,1.55], [235,2,2.08,1.31,1.1,.94],
      [254,0,2.02,.91,.94,2.58], [284,0,1.87,1.53,1.02,1.42],
      [308,1,1.84,1.08,1.02,1.94], [336,0,1.93,.89,.76,2.41],
    ]);
    // Alternate small, upright standards with lower pendent blooms.
    ring([
      [9,3,2.36,1.74,.81,.89], [46,3,2.26,1.39,.74,.84],
      [144,3,2.04,1.79,.81,.66], [222,3,2.24,1.15,.72,1.29],
      [289,3,1.78,1.96,.68,.5], [314,3,1.87,2.11,.79,.78],
    ]);
    // Silvery foliage sprigs and a few larger leaves around the collar.
    for(let i=0;i<16;i++) {
      const a = TAU*(i+.33)/16;
      const start = polar(a,1.39,.42);
      const tip = polar(a+.07,2.39+.32*random(),.48+.19*random());
      const axis = t => add(mix(start,tip,t),[0,.14*sin(PI*t),0]);
      stemTube(foliage,axis,.013,color(0x529e48),6);
      for (let j=0;j<5;j++) {
        const p = axis(.39+.15*j);
        const dir = a + (j%2 ? 1.31 : -1.29);
        const size = .15+.068*random();
        leaf(foliage,p,add(p,polar(dir,size*1.86,.13+random()*.28)),size,7,.069,random()*1.8-1);
      }
      const origin = polar(a,1.62,.76);
      leaf(foliage,origin,polar(a-.16,2.58+.29*random(),.48+.25*random()),.225,6,.18,random()-.75,1.22);
    }
    // Higher sprays at the shoulders leave the featured stems unobstructed.
    for (const deg of [-72,-59,68,85,142,221]) {
      const a = deg*PI/180;
      const start = polar(a,1.38,.47);
      const tip = polar(a,1.66+.36*random(),2.08+.39*random());
      const branch = t => add(mix(start,tip,t),polar(a+.26,.12*sin(t*PI),0));
      stemTube(foliage,branch,.015,color(0x4a9b50),6);
      for (let j=0; j<9; j++) {
        const p = branch(.36+j*.079);
        const dir = a+(j%2 ? 1.48 : -.96);
        const size = .197-.009*j;
        leaf(foliage,p,add(p,polar(dir,size*1.86,.22+random()*.2)),size,7,.065,random()*2-1,1.14);
      }
    }
    return { main:pack(foliage), wrap:pack(wrap), prototypes, heads, featured };
  }

  window.stebelBouquetModel = {
    createModel, stops: STOPS, rotateY, varieties: VARIETIES,
    helpers: {
      mesh, pack, plantBody, flower, basisAt, randomFrom, polar, unit,
      leaf, tube, stemTube, add, sub, scale, mix, cross, surface, color, rotateY,
    },
  };
})();
