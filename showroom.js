"use strict";

(() => {
  const { compose, makeWrap } = window.VeloraArrangement;
  const { helpers } = window.stebelBouquetModel;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const simple = () => reduced.matches || navigator.connection?.saveData;
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  const tau = 2 * Math.PI;
  const easing = t => t*t*(3-2*t);
  const pictures = new WeakMap();
  let pending;

  // There is a single offscreen WebGL stage for the entire shop. Each
  // card keeps its last frame, not its own context or a rendering loop.
  async function createStudio() {
    const source = document.createElement("canvas");
    const gpu = await window.stebelBouquetScene.createRenderer(source, true);
    if (!gpu) throw new Error("WebGL unavailable");
    const { upload, dispose, paint, compact } = gpu;
    const heads = new Map();
    let previous, active, paper, design;
    const neutral = [0,0,0,0];
    source.addEventListener("webglcontextlost", () => {
      pending = null;
      document.querySelectorAll(".turntable").forEach(el => el.classList.remove("painted"));
    });

    function free(model) {
      if (!model) return;
      dispose(model.greenery);
      for (const plant of model.plants) dispose(plant.body);
    }

    function prepare(product, counts, animate) {
      const signature = [product.id,product.color,counts.join(),(product.tones || []).join()].join("/");
      if (active?.signature === signature) return;
      free(previous);
      previous = null;
      if (design?.id !== product.id || design.color !== product.color) {
        if (paper) dispose(paper);
        design = product;
        paper = upload(makeWrap(product));
      }
      if (animate && active) previous = active;
      else free(active);

      const model = compose(product, counts);
      const old = new Map(previous?.plants.map(p => [p.key,p]));
      const sameFrame = previous?.product.id === product.id;
      const plants = model.plants.map(({body, matrix, kind, key}) => {
        const variant = Number(key.split("-").pop())%4;
        const id = kind+variant;
        if (!heads.has(id)) heads.set(id, upload(helpers.flower(kind,variant,false,compact)));
        const before = old.get(key);
        const from = sameFrame ? before?.matrix : null;
        const dye = product.dyes?.[key] || neutral;
        old.delete(key);
        return {key, matrix, from, dye, oldDye:before?.dye, head:heads.get(id), body:upload(body)};
      });
      const removed = sameFrame ? Array.from(old.values()) : previous?.plants.slice() || [];
      const changed = plants.find(p => !p.from) || removed[0];
      const m = changed?.matrix;
      active = {
        product, signature, plants, removed, sameFrame, greenery:upload(model.greenery),
        paperTransform:model.wrapMatrix, angle:m ? -Math.atan2(m[12],m[14]) : 0,
      };
    }

    function drawPlant(draw, plant, amount, blend) {
      if (amount < .003) return;
      const {matrix:m, from, dye, oldDye} = plant;
      const tint = !oldDye || blend===1 ? dye :
        dye.map((v,i)=>oldDye[i]+(v-oldDye[i])*blend);
      if (amount===1 && (!from || blend===1)) {
        draw(plant.body);
        draw(plant.head,m,tint);
        return;
      }
      // The blossom and stem share a neck, a path and a shadow. Ease the
      // stem out first, leaving room before its replacement settles in.
      const head = m.slice();
      const sway = Math.sin(Math.PI*amount);
      // When the number of neighbours changes, briefly tuck the moving
      // heads in. Their centres can then follow their new paths cleanly.
      const shift = from ? Math.hypot(m[12]-from[12],m[13]-from[13],m[14]-from[14]) : 0;
      const clearance = 1-Math.min(.18,shift*.26)*Math.sin(blend*Math.PI);
      const growth = amount*(1+.048*sway)*clearance;
      for (let i=0;i<12;i++) head[i]*=growth;
      for (let k=12;k<15;k++) {
        if (from) head[k]+=(from[k]-m[k])*(1-blend);
      }
      const lift = 1-amount + .24*sway;
      const slide = [lift,head[13],head[12],head[14]];
      // The tip of a stem follows a moving head while its base stays tied.
      const len = m[13]+1.4;
      const dx=(head[12]-m[12])/len, dz=(head[14]-m[14])/len;
      const dy = (head[13]-m[13])/len;
      const stem = new Float32Array([
        1,0,0,0, dx,1+dy,dz,0, 0,0,1,0,
        dx*1.4,dy*1.4,dz*1.4,1,
      ]);
      if (amount>.22) draw(plant.body,stem,neutral,slide);
      draw(plant.head,head,tint,slide);
    }

    function frame(canvas, yaw, t = 1, moving = false) {
      const detail = ["studio-canvas","hero-canvas","gift-canvas"].includes(canvas.id);
      const size = detail ? (compact ? (moving ? 320 : 600) : (moving ? 624 : 960))
        : (compact ? (moving ? 240 : 352) : (moving ? 448 : 640));
      if (source.width !== size) source.width = source.height = size;
      const delay = active.removed.length ? .44 : active.sameFrame ? .12 : 0;
      const blend = easing(clamp((t-(active.removed.length ? .18 : 0))/.72,0,1));
      const grow = easing(clamp((t-delay)/(1-delay),0,1));
      const { plants, greenery, paperTransform, removed } = active;
      const shrink = 1-easing(clamp(t/(plants.some(p=>!p.from) ? .47 : 1),0,1));
      const quality=compact ? (moving ? .25 : .58) : (moving ? .69 : 1);
      paint({yaw,scale:[1,1,0,0],quality,coarse:compact && moving}, draw => {
        draw(paper,paperTransform);
        draw(previous && !active.sameFrame && t<.44 ? previous.greenery : greenery);
        for (const [i, plant] of plants.entries()) {
          const stagger = active.sameFrame ? 0 : (i%6)*.052;
          const enter = clamp((grow-stagger)/(1-stagger),0,1);
          drawPlant(draw,plant,!previous || plant.from ? 1 : enter,previous ? blend : 1);
        }
        if (previous && t<1) for (const plant of removed) drawPlant(draw, plant, shrink, 1);
      });
      if (canvas.width !== size) canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(source,0,0);
      canvas.classList.add("painted");
      if (t===1 && previous) {
        free(previous);
        previous = null;
        active.removed.length = 0;
        for (const plant of plants) {
          plant.oldDye = null;
          plant.from = null;
        }
      }
    }
    return { prepare, frame, compact, get angle() { return active.angle; } };
  }

  function renderer() {
    pending ??= createStudio().catch(() => {
      document.documentElement.classList.add("flat-shop");
      return null;
    });
    return pending;
  }

  function attach(canvas, product, counts = product.counts, start = 0) {
    const listeners = new AbortController();
    const options = {signal:listeners.signal};
    const picture = canvas.parentElement;
    const card = canvas.closest("[data-product]");
    const host = card || canvas;
    const isEditor = !card;
    let yaw = start, angle = start, base = start;
    let raf = 0, request = 0, since = 0, drag, blockClick = false;
    let changed = false;
    let tintChange = false;
    let duration = 560;
    let lastDraw = 0;

    async function render(now) {
      raf = 0;
      const ticket = request;
      const studio = await renderer();
      if (request!==ticket || !canvas.isConnected || listeners.signal.aborted) return;
      if (!counts.some(Boolean)) {
        tickets.delete(canvas);
        canvas.classList.remove("painted");
        return;
      }
      if (!studio) {
        await sketch(canvas,product,counts);
        if (changed && !simple()) {
          canvas.animate([{opacity:.55},{opacity:1}],{duration:280,easing:"ease-out"});
        }
        changed=false;
        return;
      }
      const rotating=drag || (since && now-since<duration);
      if (studio.compact && rotating && !changed && now-lastDraw<31) {
        schedule();
        return;
      }
      studio.prepare(product, counts, changed && !simple());
      if (changed) {
        const delta = studio.angle-yaw;
        angle = tintChange ? Math.round(yaw/tau)*tau : yaw + Math.atan2(Math.sin(delta),Math.cos(delta));
        duration = tintChange ? 810 : 620;
        since = simple() ? 0 : now;
        base = yaw;
        changed = false;
      }
      const t = since && !simple() ? clamp((now-since)/duration,0,1) : 1;
      yaw = base + (angle-base)*easing(t);
      studio.frame(canvas,yaw,t,!!drag || t<1);
      lastDraw=now;
      if (t<1) schedule();
      else since = 0;
    }
    function schedule() {
      request++;
      if (!raf) raf = requestAnimationFrame(render);
    }

    canvas.addEventListener("pointerdown", e => {
      if (!e.isPrimary || e.button !== 0 || !counts.some(Boolean)) return;
      blockClick = false;
      drag = {x:e.clientX, y:e.clientY, id:e.pointerId, yaw, width:canvas.clientWidth};
      canvas.setPointerCapture(e.pointerId);
    },options);
    canvas.addEventListener("pointermove", e => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX-drag.x;
      if (!blockClick && (Math.abs(dx)<5 || Math.abs(dx)<Math.abs(e.clientY-drag.y))) return;
      blockClick = true;
      since = 0;
      picture.classList.add("turning");
      if (!simple()) picture.style.setProperty("--petal-breeze", `${clamp(dx*.16,-26,26)}px`);
      angle = base = drag.yaw + dx/drag.width*tau;
      schedule();
    },options);
    function release(e) {
      if (e.pointerId!==drag?.id) return;
      drag = null;
      picture.classList.remove("turning");
      picture.style.removeProperty("--petal-breeze");
      if (blockClick) schedule();
    }
    for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
      canvas.addEventListener(type,release,options);
    }
    host.addEventListener("click", e => {
      if (blockClick && e.detail && e.target===canvas) {
        e.preventDefault();
        e.stopPropagation();
      }
      blockClick = false;
    },{...options,capture:true});
    host.addEventListener("keydown", e => {
      if (!["ArrowLeft","ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      base = yaw;
      angle += (e.key==="ArrowLeft" ? -1 : 1)*Math.PI/6;
      duration = 560;
      since = simple() ? 0 : performance.now()-120;
      schedule();
    },options);

    const instance = {
      get yaw() { return yaw; },
      finish() {
        // Opening the card mid-animation must not freeze a half-added stem.
        if (since || changed) {
          since = 0;
          changed = false;
          base = yaw = angle;
          schedule();
        }
        return yaw;
      },
      turn(delta) {
        base = yaw;
        angle += delta;
        duration = Math.abs(delta)>=tau ? 1680 : 620;
        since = simple() ? 0 : performance.now();
        schedule();
      },
      update(next, reset = false, nextProduct) {
        tintChange = !!nextProduct;
        if (nextProduct) product = nextProduct;
        counts = next.slice();
        changed = !reset && counts.some(Boolean);
        if (!changed) {
          since = 0;
          base = angle = 0;
        }
        schedule();
      },
      destroy() {
        tickets.delete(canvas);
        listeners.abort();
        cancelAnimationFrame(raf);
        canvas.classList.remove("painted");
        picture.classList.remove("turning");
        picture.style.removeProperty("--petal-breeze");
        pictures.delete(canvas);
      },
    };
    pictures.set(canvas,instance);
    if (isEditor) schedule();
    else {
      const wake = () => { if (!pending) renderer(); };
      host.addEventListener("pointerenter",wake,{...options,once:true});
      host.addEventListener("focus",wake,{...options,once:true});
      canvas.addEventListener("pointerdown",wake,{...options,once:true});
    }
    return instance;
  }

  // file:// can draw these local images without reading any canvas pixels.
  // This path is also used by the gift and the cart if WebGL is unavailable.
  const sprites = new Map();
  function sprite(id) {
    if (!sprites.has(id)) {
      const img = new Image();
      img.src = "assets/velora/"+id+".webp";
      sprites.set(id,img.decode().then(()=>img));
    }
    return sprites.get(id);
  }

  const tickets = new WeakMap();
  // Tint each distinct cutout once per composition. Keep the original
  // highlights and alpha mask, without pixel reads on local file URLs.
  function tintedHead(image, dye) {
    const tile = document.createElement("canvas");
    tile.width = image.naturalWidth;
    tile.height = image.naturalHeight;
    const ctx = tile.getContext("2d");
    ctx.drawImage(image, 0, 0);
    ctx.fillStyle = "rgb(" + dye.slice(0,3).map(v => Math.round(255*v)).join(",") + ")";
    ctx.globalCompositeOperation = "color";
    ctx.globalAlpha = dye[3];
    ctx.fillRect(0, 0, tile.width, tile.height);
    ctx.globalCompositeOperation = "source-atop";
    ctx.globalAlpha = dye[3] * .36;
    ctx.fillRect(0, 0, tile.width, tile.height);
    ctx.globalCompositeOperation = "destination-in";
    ctx.globalAlpha = 1;
    ctx.drawImage(image, 0, 0);
    return tile;
  }

  async function sketch(canvas, product, counts) {
    const ticket = {};
    tickets.set(canvas,ticket);
    const original = !product.custom && counts.every((n,i)=>n===product.counts[i]);
    const paper = product.frameImage && product.frameImage!=="original" ? product.frameImage+"-"+product.slug : product.slug || product.id;
    const art = original ? [await sprite(product.id)] :
      await Promise.all([...window.stebelShop.flowers.map(f=>sprite("head-"+f.id)),sprite("paper-"+paper)]);
    if (tickets.get(canvas)!==ticket) return;
    canvas.width=canvas.height=600;
    const c=canvas.getContext("2d");
    if (original) c.drawImage(art[0],0,0,600,600);
    else {
      // Project the same attachment points into the same camera as WebGL.
      // Draw the cut ends and stems behind ALL heads, back to front.
      const model=compose(product,counts);
      const width=model.wrapMatrix[0];
      const heads=model.plants.map(({matrix:m,kind,key})=>{
        const i=window.stebelShop.flowers.findIndex(f=>f.id===kind);
        const length=Math.hypot(m[4],m[5],m[6]);
        const y=m[13]-.21;
        const depth=.341*y+.94*m[14];
        const focal=1255/(13.03-depth);
        const x=300+m[12]*focal;
        const v=300-(.94*y-.341*m[14])*focal;
        const size=length*focal*1.89;
        return {key,i,x,y:v,depth,size,angle:m[4]/length};
      }).sort((a,b)=>a.depth-b.depth);
      c.lineCap="round";
      heads.forEach(({x,y},i)=>{
        const root=300+(i%6-2.5)*7*width;
        const base=520+(i%4)*6;
        const sap=c.createLinearGradient(root,base,x,y);
        sap.addColorStop(0,["#4d6d3e","#405f47","#587143","#40664e"][i%4]);
        sap.addColorStop(.58,["#638553","#527653","#798c51","#5d805e"][i%4]);
        sap.addColorStop(1,"#88a46b");
        c.beginPath();
        c.strokeStyle=sap;
        c.lineWidth=7;
        c.moveTo(root,base);
        c.quadraticCurveTo(300,392,x,y);
        c.stroke();
        c.beginPath();
        c.strokeStyle="#dce2a05e";
        c.lineWidth=1.3;
        c.moveTo(root-1.6,base);
        c.quadraticCurveTo(298,392,x-1.6,y);
        c.stroke();
      });
      c.drawImage(art[4],300*(1-width),0,600*width,600);
      const shades = new Map();
      for(const {key,i,x,y,size,angle} of heads) {
        c.save();
        c.translate(x,y);
        c.rotate(angle*.52);
        const dye=product.dyes?.[key];
        const shade = i + "/" + dye;
        if (dye && !shades.has(shade)) shades.set(shade,tintedHead(art[i],dye));
        c.drawImage(shades.get(shade) || art[i],-size*.5,-size*.5,size,size);
        c.restore();
      }
    }
    canvas.classList.add("painted");
  }

  async function thumbnail(img, product, counts, yaw) {
    if (!product.tones && !yaw && counts.every((n,i)=>n===product.counts[i])) return;
    const studio = await renderer();
    if (!img.isConnected || !img.closest("dialog[open]")) return;
    const canvas = document.createElement("canvas");
    if (!studio) {
      await sketch(canvas,product,counts);
      canvas.className = "cart-thumb";
      img.replaceWith(canvas);
      return;
    }
    studio.prepare(product,counts,false);
    studio.frame(canvas,Number.isFinite(yaw) ? yaw : 0);
    const small = document.createElement("canvas");
    small.width = small.height = 144;
    small.getContext("2d").drawImage(canvas,0,0,144,144);
    img.src = small.toDataURL("image/webp",.9);
  }
  window.VeloraStudio = { attach, thumbnail, lookup:canvas=>pictures.get(canvas) };
})();
