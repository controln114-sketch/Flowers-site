"use strict";

(() => {
  const { bouquets, categories, flowers, wrapping, maxStems } = window.stebelShop;
  const byId = (id) => document.getElementById(id);
  const buttonIcon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const bouquetImage = id => `assets/velora/${id}.webp`;
  const stemImage = (id, suffix = "") => `assets/velora/stem-${id}${suffix}.webp`;
  const currency = new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  const money = (value) => currency.format(value);
  const plural = new Intl.PluralRules("ru-RU");
  const stemForms = { one: "стебель", few: "стебля", many: "стеблей", other: "стебля" };
  const stemCount = (value) => `${value} ${stemForms[plural.select(value)]}`;
  const {frames,develop,sample,hex} = window.VeloraFrames;
  const products = new Map([...bouquets,...frames.map(f=>develop(f))].map(p => [p.id, p]));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const lighter = Boolean(navigator.connection?.saveData);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function bouquetPrice(counts) {
    let stems = 0;
    let flowersCost = 0;
    counts.forEach((quantity, index) => {
      stems += quantity;
      flowersCost += quantity * flowers[index].price;
    });
    const wrapCost = stems > 0 ? wrapping : 0;
    return { stems, flowersCost, wrapCost, total: flowersCost + wrapCost };
  }

  function describeCounts(counts) {
    return counts.flatMap((quantity, index) => (
      quantity ? [`${flowers[index].shortName.toLowerCase()} × ${quantity}`] : []
    )).join(", ");
  }

  const grid = byId("catalog-grid");
  const catalogFilters = [...document.querySelectorAll("[data-filter]")];
  const studio = window.VeloraStudio;
  const shelf = byId("shelf-rail");
  let activeCategory = "";
  let centre = 0;
  let cards = [];
  let viewers = [];

  function rotateShelf(index, announce = true) {
    const count = cards.length;
    centre = (index+count)%count;
    cards.forEach((card, i) => {
      const offset = (i-centre+count+2)%count-2;
      if (Math.abs(Number(card.dataset.offset)-offset)>2) {
        card.getAnimations().forEach(a=>a.finish());
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
          card.animate([{opacity:0},{opacity:0,offset:.55},{opacity:1}],{duration:480});
        }
      }
      card.dataset.offset = offset;
      card.style.setProperty("--place",offset);
      card.style.setProperty("--away",Math.abs(offset));
      card.tabIndex = i === centre ? 0 : -1;
      shelf.children[i].setAttribute("aria-pressed", String(i===centre));
    });
    if (announce) {
      const item = products.get(cards[centre].dataset.product);
      byId("catalog-status").textContent = `${categories[activeCategory]}. ${item.name}, ${centre+1} из ${count}. ${money(bouquetPrice(item.counts).total)}.`;
    }
  }
  byId("shelf-prev").addEventListener("click", () => rotateShelf(centre-1));
  byId("shelf-next").addEventListener("click", () => rotateShelf(centre+1));
  shelf.addEventListener("click", e => {
    const indicator = e.target.closest("button");
    if (indicator) rotateShelf(Number(indicator.dataset.slide));
  });
  let swipe;
  shelf.addEventListener("pointerdown", e => {
    if (e.isPrimary) swipe = {x:e.clientX, start:centre, moved:false};
  });
  shelf.addEventListener("pointermove", e => {
    if (!swipe || !e.isPrimary || e.buttons!==1 || Math.abs(e.clientX-swipe.x)<9) return;
    if (!swipe.moved) shelf.setPointerCapture(e.pointerId);
    swipe.moved = true;
    const pos = swipe.start + Math.round((e.clientX-swipe.x)*5/shelf.clientWidth);
    if ((pos+50)%5 !== centre) rotateShelf(pos%5);
  });
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    shelf.addEventListener(type,()=>{ swipe = null; });
  }

  // The picture turns a single arrangement. The caption below it moves
  // the shelf, leaving vertical movement to native page scrolling.
  let slideDrag;
  grid.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button!==0 || !event.target.closest(".product-info")) return;
    slideDrag = {id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
  });
  grid.addEventListener("pointermove", event => {
    if (event.pointerId!==slideDrag?.id) return;
    if (!event.buttons) return finishSlide(event);
    const delta = event.clientX-slideDrag.x;
    if (!slideDrag.moved) {
      if (Math.abs(delta)<9 || Math.abs(delta)<Math.abs(event.clientY-slideDrag.y)) return;
      grid.setPointerCapture(event.pointerId);
      slideDrag.moved = true;
      grid.classList.add("sliding");
    }
    grid.style.setProperty("--drag-shift",clamp(delta,-145,145)+"px");
  });
  function finishSlide(event) {
    if (event.pointerId!==slideDrag?.id) return;
    if (event.type==="lostpointercapture" && event.target!==grid && slideDrag.moved) return;
    const delta = event.clientX-slideDrag.x;
    const advance = event.type==="pointerup" && slideDrag.moved && Math.abs(delta)>35;
    slideDrag = null;
    grid.classList.remove("sliding");
    grid.style.removeProperty("--drag-shift");
    if (advance) rotateShelf(centre-Math.sign(delta));
  }
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    grid.addEventListener(type,finishSlide);
  }

  function showCategory(category, announce = true) {
    if (!Object.hasOwn(categories, category) || category === activeCategory) return;
    activeCategory = category;
    catalogFilters.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.filter === category));
    });
    const selection = bouquets.filter((product) => product.category === category);
    viewers.forEach(viewer => viewer.destroy());
    grid.innerHTML = selection.map((product) => {
      const { stems, total } = bouquetPrice(product.counts);
      return `
      <button class="product-card glass" type="button" data-product="${product.id}" data-press style="--card-color: ${product.color}" aria-haspopup="dialog">
        <span class="product-picture">
          <img src="${bouquetImage(product.id)}" srcset="${bouquetImage(product.id+'-small')} 336w, ${bouquetImage(product.id)} 540w"
               sizes="(max-width: 720px) min(70vw,282px), (max-width: 1120px) 28vw, min(18vw,256px)"
               alt="" width="540" height="540" draggable="false" loading="lazy" decoding="async">
          <canvas class="turntable" width="1" height="1" aria-hidden="true"></canvas>
          <span class="turn-badge" aria-hidden="true">${buttonIcon("turn")}360°</span>
        </span>
        <span class="product-info">
          <span class="product-caption">
            <span class="product-name">${product.name}</span>
            <span class="product-quantity">${stemCount(stems)}</span>
          </span>
          <span class="product-price-row">
            <span class="product-price">${money(total)}</span>
            <span class="product-action"><span>Состав</span>${buttonIcon("diagonal")}</span>
          </span>
        </span>
      </button>
    `;
    }).join("");
    cards = Array.from(grid.children);
    shelf.innerHTML = selection.map((item, index) =>
      `<button type="button" data-slide="${index}" data-press aria-label="${index+1}. ${item.name}"></button>`
    ).join("");
    viewers = cards.map((card,i) => studio.attach(card.querySelector("canvas"),selection[i]));
    rotateShelf(0,announce);
    if (announce && !matchMedia("(prefers-reduced-motion: reduce)").matches && !navigator.connection?.saveData) {
      cards.forEach(card => {
        card.animate([
          {opacity:.25, transform:"translateY(25px) rotate(4deg)"},
          {opacity:1, transform:"translateY(0) rotate(0)"},
        ], {duration:420, delay:Math.abs(card.dataset.offset)*46, fill:"backwards", easing:"cubic-bezier(.15,.8,.2,1)"});
      });
    }
  }

  showCategory("love", false);
  catalogFilters.forEach((button) => {
    button.addEventListener("click", () => showCategory(button.dataset.filter));
  });
  grid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-product]");
    if (button) openBuilder(products.get(button.dataset.product), button);
  });

  const builder = byId("builder-dialog");
  const builderTitle = byId("builder-title");
  const builderVisual = builder.querySelector(".builder-visual");
  const builderContent = builder.querySelector(".builder-content");
  const builderImage = byId("builder-image");
  const preview = byId("bouquet-preview");
  const ingredientList = byId("ingredient-list");
  const reset = byId("reset-builder");
  const save = byId("save-builder");
  const bag = byId("bag-dialog");
  const bagButton = byId("open-bag");
  const bagItems = byId("bag-items");
  const ingredientRows = new Map();
  let editing = null;
  let editorView;

  function renderIngredientRows() {
    ingredientRows.clear();
    ingredientList.innerHTML = flowers.map((flower, index) => {
      return `
        <div class="ingredient-row" data-ingredient="${index}">
          <button type="button" class="cut-stem" data-add-stem data-quantity="1" aria-label="Добавить цветок «${flower.shortName}»"><img src="${stemImage(flower.id,"-small")}" alt="" width="82" height="142" decoding="async"></button>
          <div>
            <span class="ingredient-name">${flower.shortName}</span>
            <span class="ingredient-pricing"><span>${money(flower.price)}</span></span>
          </div>
          <div class="stepper">
            <button type="button" class="icon-button" data-quantity="-1" aria-label="Убрать стебель: ${flower.name}" data-press>${buttonIcon("minus")}</button>
            <span class="ingredient-quantity"></span>
            <button type="button" class="icon-button" data-quantity="1" aria-label="Добавить стебель: ${flower.name}" data-press>${buttonIcon("plus")}</button>
          </div>
        </div>
      `;
    }).join("");
    ingredientList.querySelectorAll("[data-ingredient]").forEach((row) => {
      ingredientRows.set(Number(row.dataset.ingredient), {
        quantity: row.querySelector(".ingredient-quantity"),
        stem: row.querySelector("[data-add-stem]"),
        plus: row.querySelector('.stepper [data-quantity="1"]'),
        minus: row.querySelector('[data-quantity="-1"]'),
      });
    });
  }

  const undo = byId("undo-builder");
  const gift = byId("gift-dialog");
  const message = byId("gift-message");
  const framePhoto = byId("frame-photo");
  const heroCanvas = byId("hero-canvas");
  const studioCanvas = byId("studio-canvas");
  const giftCanvas = byId("gift-canvas");
  const palette = byId("palette");
  const markers = Array.from(document.querySelectorAll("[data-marker]"));
  const tabs = Array.from(document.querySelectorAll("[data-frame]"));
  const drafts = new Map();
  let activeFrame;
  let activeMarker=0;
  let draft;
  let heroView;
  let giftView;
  let markerMove;
  let markerDelay;

  function setComposition(canvas,product,counts) {
    canvas.dataset.counts=counts.join();
    canvas.dataset.tones=(product.tones||[]).join();
    canvas.setAttribute("aria-label",`${product.name}. ${describeCounts(counts)}. Поворот стрелками влево и вправо.`);
  }

  function paintHero() {
    const {product,counts} = draft;
    const {stems,total} = bouquetPrice(counts);
    byId("hero-price").textContent=money(total);
    byId("hero-count").textContent=stemCount(stems);
    const poster=byId("hero-poster");
    poster.src=bouquetImage(product.id);
    setComposition(heroCanvas,product,counts);
    if (!heroView) heroView=studio.attach(heroCanvas,product,counts);
    else heroView.update(counts,false,product);
  }

  // Buttons 0..2 identify the three pins, the remaining buttons sample
  // other places on this same photograph for one-tap substitutions.
  for(let i=0;i<7;i++) {
    const button=document.createElement("button");
    button.type="button";
    button.className="swatch";
    button.dataset.swatch=i;
    palette.append(button);
  }

  function paintPalette() {
    const {marks,tones}=draft.product;
    markers.forEach((pin,i)=>{
      pin.style.left=marks[i][0]*100+"%";
      pin.style.top=marks[i][1]*100+"%";
      pin.style.setProperty("--tone",tones[i]);
      pin.setAttribute("aria-pressed",String(i===activeMarker));
      pin.setAttribute("aria-label",`Метка ${i+1}, ${tones[i]}. Перемещайте стрелками`);
    });
    const hues=tones.concat(draft.extras.map(point=>hex(sample(activeFrame,point))));
    Array.from(palette.children).forEach((el,i)=>{
      const label=i<3?`Выбрать метку ${i+1}`:`Применить оттенок к метке ${activeMarker+1}`;
      el.style.setProperty("--tone",hues[i]);
      el.title=label+" · "+hues[i];
      el.setAttribute("aria-label",el.title);
      el.setAttribute("aria-pressed",String(i===activeMarker));
    });
  }

  function chooseFrame(frame, reset = false) {
    clearTimeout(markerDelay);
    activeMarker=0;
    activeFrame=frame;
    if (reset || !drafts.has(frame.slug)) {
      const product=develop(frame);
      drafts.set(frame.slug,{product,counts:product.counts.slice(),extras:frame.points.slice(3),
        adjustments:[0,0,0,0],message:reset ? draft.message : ""});
    }
    draft=drafts.get(frame.slug);
    tabs.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.frame===frame.slug)));
    framePhoto.src="assets/frames/"+frame.slug+".jpg";
    framePhoto.alt=frame.alt;
    byId("home").dataset.mood=frame.slug;
    paintPalette();
    paintHero();
  }

  function pick(point, live = false) {
    clearTimeout(markerDelay);
    const before=draft.product;
    const marks=before.marks.slice();
    marks[activeMarker]=point;
    const product=develop(activeFrame,marks);
    // Retain manual additions and removals when resampling the palette.
    const next=product.counts.map((n,i)=>Math.max(0,n+draft.adjustments[i]));
    let sum=next.reduce((a,b)=>a+b,0);
    if (!sum) next[product.slots[activeMarker]]=1;
    while(sum>maxStems) {
      next[next.indexOf(Math.max(...next))]--;
      sum--;
    }
    draft.product=product;
    draft.counts=next;
    paintPalette();
    if (live) markerDelay=setTimeout(paintHero,100);
    else paintHero();
  }

  function movePin(event) {
    const r=framePhoto.getBoundingClientRect();
    let x=clamp((event.clientX-r.left)/r.width,.045,.955);
    let y=clamp((event.clientY-r.top)/r.height,.068,.932);
    for(const [i,p] of draft.product.marks.entries()) {
      if(i!==activeMarker && Math.hypot((x-p[0])*r.width,(y-p[1])*r.height)<36) return;
    }
    pick([x,y],true);
  }
  markers.forEach((pin,i)=>{
    pin.addEventListener("pointerdown",e=>{
      if(!e.isPrimary || e.button!==0) return;
      activeMarker=i;
      markerMove={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
      pin.setPointerCapture(e.pointerId);
      paintPalette();
    });
    pin.addEventListener("pointermove",e=>{
      if(markerMove?.id!==e.pointerId) return;
      if(Math.hypot(e.clientX-markerMove.x,e.clientY-markerMove.y)<3) return;
      markerMove.moved=true;
      movePin(e);
    });
    pin.addEventListener("lostpointercapture",e=>{
      if(markerMove?.id!==e.pointerId) return;
      if(markerMove.moved) {
        clearTimeout(markerDelay);
        paintHero();
      }
      markerMove=null;
    });
    pin.addEventListener("click",()=>{ activeMarker=i;paintPalette(); });
    pin.addEventListener("keydown",event=>{
      const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
      if(!dir) return;
      event.preventDefault();
      activeMarker=i;
      const r=pin.getBoundingClientRect();
      movePin({clientX:r.left+r.width/2+dir[0]*9,clientY:r.top+r.height/2+dir[1]*9});
    });
  });
  framePhoto.addEventListener("click",e=>{movePin(e);clearTimeout(markerDelay);paintHero();});
  palette.addEventListener("click",event=>{
    const button=event.target.closest("[data-swatch]");
    if(!button) return;
    const index=Number(button.dataset.swatch);
    if(index<3) {activeMarker=index; paintPalette();}
    else {
      const destination=draft.extras[index-3];
      const marks=draft.product.marks;
      draft.extras[index-3]=marks[activeMarker];
      const other=marks.findIndex((p,i)=>i!==activeMarker && Math.hypot(p[0]-destination[0],p[1]-destination[1])<.11);
      if(other!==-1) {
        const swapped=marks.slice();
        swapped[other]=marks[activeMarker];
        draft.product={...draft.product,marks:swapped};
      }
      pick(destination);
    }
  });
  tabs.forEach(button=>button.addEventListener("click",()=>{
    if(button.dataset.frame!==activeFrame.slug) chooseFrame(frames.find(f=>f.slug===button.dataset.frame));
  }));
  byId("reset-frame").addEventListener("click",()=>chooseFrame(activeFrame,true));
  byId("spin").addEventListener("click",()=>heroView.turn(Math.PI*.55));
  byId("edit-frame").addEventListener("click",e=>openBuilder(draft.product,e.currentTarget,null,draft));
  chooseFrame(frames[0]);

  function renderBuilder(announce=true,restore=false) {
    const { product, counts, history } = editing;
    const { stems, flowersCost, wrapCost, total } = bouquetPrice(counts);
    const original = counts.every((n,i)=>n===product.counts[i]);
    ingredientRows.forEach((row,i)=>{
      row.quantity.textContent = counts[i];
      row.minus.disabled = counts[i]===0;
      row.plus.disabled = row.stem.disabled = stems>=maxStems;
    });
    builderImage.hidden = !original || !!product.custom;
    preview.hidden=stems!==0;
    setComposition(studioCanvas,product,counts);
    editorView?.update(counts,restore);
    byId("preview-caption").textContent=product.slug ? "Из кадра «"+product.name+"»" : product.name;
    byId("visual-stem-count").textContent=stemCount(stems);
    byId("builder-description").textContent="Нажмите на цветок, чтобы добавить его в букет.";
    const hint = stems===0 ? "Добавьте хотя бы один цветок." :
      stems>=maxStems ? "В букете уже 40 стеблей. Уберите один, чтобы добавить другой." : "";
    byId("builder-hint").textContent=hint;
    byId("builder-hint").hidden=!hint;
    byId("flower-price").textContent = money(flowersCost);
    byId("wrap-price").textContent = money(wrapCost);
    byId("builder-total").value = money(total);
    reset.disabled=original;
    undo.disabled=!history.length;
    byId("show-gift").disabled=save.disabled=stems===0;
    byId("builder-status").textContent=announce ? `${stemCount(stems)}. Итого ${money(total)}.` : "";
    if(editing.draft && stems>0) {
      editing.draft.counts=counts.slice();
      editing.draft.adjustments=counts.map((n,i)=>n-product.counts[i]);
      setComposition(heroCanvas,product,counts);
      byId("hero-price").textContent=money(total);
      byId("hero-count").textContent=stemCount(stems);
    }
  }

  function openBuilder(product,opener,saved=null,fromFrame=null) {
    editing={
      product,opener,draft:fromFrame,history:[],
      counts:(saved?.counts??fromFrame?.counts??product.counts).slice(),itemId:saved?.id
    };
    byId("builder-occasion").textContent="Стол флориста";
    builderTitle.textContent=product.name;
    builderVisual.style.setProperty("--card-color",product.color);
    builderImage.alt=`Букет «${product.name}»`;
    builderImage.src=bouquetImage(product.id);
    message.value=saved?.message??fromFrame?.message??"";
    updateMessage();
    save.querySelector("span").textContent=saved?"Сохранить":"В корзину";
    byId("gift-add").firstChild.textContent=saved?"Сохранить ":"В корзину ";
    renderIngredientRows();
    renderBuilder(false);
    builder.showModal();
    const yaw=fromFrame ? heroView.finish() : Number.isFinite(saved?.yaw) ? saved.yaw : studio.lookup(opener.querySelector("canvas"))?.yaw || 0;
    editorView=studio.attach(studioCanvas,product,editing.counts,yaw);
    builder.scrollTop=builderContent.scrollTop=0;
    builderTitle.focus({preventScroll:true});
  }
  function updateMessage() {
    byId("message-count").textContent=message.value.length+" / 120";
    if(editing?.draft) editing.draft.message=message.value;
  }
  message.addEventListener("input",updateMessage);

  ingredientList.addEventListener("click",event=>{
    const button=event.target.closest("[data-quantity]");
    if(!button || !editing) return;
    const i=Number(button.closest("[data-ingredient]").dataset.ingredient);
    const delta=Number(button.dataset.quantity);
    if(editing.counts[i]+delta<0 || bouquetPrice(editing.counts).stems+delta>maxStems)return;
    const hadFocus=document.activeElement===button;
    editing.history.push(editing.counts.slice());
    editing.counts[i]+=delta;
    renderBuilder();
    if(!reduced.matches && !lighter && delta>0) {
      ingredientRows.get(i).stem.querySelector("img").animate(
        [{transform:"translateY(0)"},{transform:"translateY(-13px) rotate(7deg)"},{transform:"translateY(0)"}],
        {duration:420,easing:"ease-out"});
    }
    if(hadFocus && button.disabled)ingredientRows.get(i)[delta>0?"minus":"plus"].focus({preventScroll:true});
  });
  undo.addEventListener("click",()=>{
    if(!editing.history.length)return;
    editing.counts=editing.history.pop();
    renderBuilder();
  });
  reset.addEventListener("click",()=>{
    editing.history.push(editing.counts.slice());
    editing.counts=editing.product.counts.slice();
    renderBuilder(true,true);
  });

  byId("show-gift").addEventListener("click",()=>{
    if(!editing)return;
    const {product,counts}=editing;
    const {total,stems}=bouquetPrice(counts);
    if(!stems)return;
    gift.style.setProperty("--wrap-color",product.color);
    gift.classList.remove("opened");
    byId("gift-note").textContent=message.value.trim()||"Для тебя, с любовью!";
    byId("gift-note").classList.toggle("long-message",message.value.trim().length>85);
    byId("gift-name").textContent=product.name;
    byId("gift-summary").textContent=describeCounts(counts);
    byId("gift-price").textContent=money(total);
    byId("gift-image").src=bouquetImage(product.id);
    byId("gift-image").hidden=!!product.custom || !counts.every((n,i)=>n===product.counts[i]);
    setComposition(giftCanvas,product,counts);
    byId("open-envelope").disabled=false;
    gift.showModal();
    gift.scrollTop=0;
    byId("open-envelope").focus({preventScroll:true});
    giftView=studio.attach(giftCanvas,product,counts,editorView.finish());
  });
  byId("open-envelope").addEventListener("click",event=>{
    gift.classList.add("opened");
    event.currentTarget.disabled=true;
    byId("gift-add").focus({preventScroll:true});
  });
  byId("gift-back").addEventListener("click",()=>gift.close());
  gift.addEventListener("close",()=>{
    giftView?.destroy();
    giftView=null;
    gift.classList.remove("opened");
    if(builder.open) byId("show-gift").focus({preventScroll:true});
  });
  byId("gift-add").addEventListener("click",()=>{
    const reopen=!editing.itemId;
    gift.close();
    save.click();
    if(reopen) openBag();
  });
  function storedProduct(item) {
    const frame=frames.find(f=>f.id===item.product);
    return frame ? develop(frame,item.marks) : products.get(item.product);
  }

  const storageKey = "butonnaya-cart-v1";

  function readBag() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (!Array.isArray(saved)) return [];
      return saved.filter((item) => {
        if (item && typeof item.message!=="string") item.message="";
        if (!item || typeof item.id !== "string" || !/^[a-z0-9-]+$/i.test(item.id)) return false;
        const product = products.get(item.product);
        const counts = item.counts;
        if (!product || !Array.isArray(counts) || counts.length !== flowers.length) return false;
        const valid = counts.every(value => Number.isInteger(value) && value >= 0);
        return valid && bouquetPrice(counts).stems > 0 && bouquetPrice(counts).stems <= maxStems;
      });
    } catch {
      return [];
    }
  }

  let cart = readBag();
  function storeBag() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      // The cart stays available in memory when the browser blocks storage.
    }
    updateBagCount();
  }

  function updateBagCount() {
    byId("bag-count").textContent = cart.length;
    bagButton.setAttribute("aria-label", `Открыть корзину, ${cart.length ? `букетов: ${cart.length}` : "пусто"}`);
  }

  function renderBag() {
    byId("bag-summary").hidden = cart.length === 0;
    if (!cart.length) {
      bagItems.innerHTML = `<div class="bag-empty"><p>Корзина пока пуста.</p>
        <a class="button button-primary" href="#catalog" data-bag-catalog data-press>Выбрать букет ${buttonIcon("arrow")}</a></div>`;
      return;
    }
    bagItems.innerHTML = cart.map((item) => {
      const product = products.get(item.product);
      return `
        <article class="bag-row" data-counts="${item.counts.join()}" data-tones="${storedProduct(item).tones||[]}" >
          <img src="${bouquetImage(product.id+'-small')}" alt="" width="70" height="75" decoding="async">
          <div>
            <h3>${product.name}</h3>
            <p>${describeCounts(item.counts)}</p>
            <p class="bag-message" hidden></p>
            <span class="bag-row-price">${money(bouquetPrice(item.counts).total)}</span>
            <div class="bag-row-actions">
              <button type="button" class="text-button" data-edit-item="${item.id}" aria-label="Изменить состав букета «${product.name}»" data-press>Изменить состав</button>
              <button type="button" class="text-button" data-remove-item="${item.id}" aria-label="Удалить букет «${product.name}»" data-press>Убрать</button>
            </div>
          </div>
        </article>
      `;
    }).join("");
    bagItems.querySelectorAll(".bag-row img").forEach((img,i) => {
      const item = cart[i];
      const note=img.parentElement.querySelector(".bag-message");
      if(item.message?.trim()) {
        note.textContent="«"+item.message.trim()+"»";
        note.hidden=false;
      }
      studio.thumbnail(img,storedProduct(item),item.counts,item.yaw);
    });
    byId("bag-total").textContent = money(cart.reduce((sum, item) => sum + bouquetPrice(item.counts).total, 0));
  }

  function openBag(focusedItem) {
    renderBag();
    bag.showModal();
    const focusTarget = focusedItem && bagItems.querySelector(`[data-edit-item="${focusedItem}"]`);
    (focusTarget || byId("bag-title")).focus({ preventScroll: true });
  }

  const toast = byId("toast");
  let toastTimer;
  function showToast(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add("is-visible");
    toastTimer = setTimeout(() => {
      toast.classList.remove("is-visible");
      toast.textContent = "";
    }, 3500);
  }

  updateBagCount();
  bagButton.addEventListener("click", () => openBag());
  save.addEventListener("click", () => {
    if (!editing || !bouquetPrice(editing.counts).stems) return;
    const { itemId, product, counts } = editing;
    const yaw=editorView.finish();
    if (itemId) {
      const item = cart.find((entry) => entry.id === itemId);
      if(item){item.counts=counts.slice(); item.message=message.value; item.yaw=yaw;}
    } else {
      const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      cart.push({ id, product: product.id, counts: counts.slice(), marks:product.marks, message:message.value, yaw });
    }
    storeBag();
    builder.close();
    if (!itemId && !gift.classList.contains("opened")) showToast(`«${product.name}» добавлен в корзину`);
  });
  builder.addEventListener("close", () => {
    if (!editing) return;
    const { itemId, opener } = editing;
    if(editing.draft) {
      heroView.destroy();
      heroView=studio.attach(heroCanvas,editing.product,editing.draft.counts,editorView.yaw);
    }
    editing = null;
    editorView?.destroy();
    editorView = null;
    if (itemId) openBag(itemId);
    else if (!bag.open && opener?.isConnected) opener.focus({ preventScroll: true });
  });
  bag.addEventListener("close", () => {
    if (!builder.open) bagButton.focus({ preventScroll: true });
  });
  bagItems.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-item]");
    const remove = event.target.closest("[data-remove-item]");
    if (edit) {
      const item = cart.find((entry) => entry.id === edit.dataset.editItem);
      if (!item) return;
      bag.close();
      openBuilder(storedProduct(item), bagButton, item);
    }
    if (remove) {
      const index = cart.findIndex((entry) => entry.id === remove.dataset.removeItem);
      if (index < 0) return;
      cart.splice(index, 1);
      storeBag();
      renderBag();
      const neighbor = cart[Math.min(index, cart.length - 1)];
      const focusTarget = neighbor && bagItems.querySelector(`[data-edit-item="${neighbor.id}"]`);
      (focusTarget || bagItems.querySelector("[data-bag-catalog]"))?.focus({ preventScroll: true });
    }
    if (event.target.closest("[data-bag-catalog]")) bag.close();
  });

  byId("download-bag").addEventListener("click", () => {
    if (!cart.length) return;
    const lines = ["Velora", "Список букетов", ""];
    let sum = 0;
    cart.forEach((item, index) => {
      const { total, wrapCost } = bouquetPrice(item.counts);
      sum += total;
      lines.push(`${index + 1}. ${products.get(item.product).name}`);
      lines.push(`   ${describeCounts(item.counts)}`);
      if(item.message?.trim()) lines.push("   Открытка «"+item.message.trim()+"»");
      lines.push(`   ${money(total)} (упаковка ${money(wrapCost)})`, "");
    });
    lines.push(`Итого: ${money(sum)}`);
    const blob = new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "Velora-букеты.txt";
    link.hidden = true;
    bag.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });

  for (const dialog of [builder, bag, gift]) {
    let downOnBackdrop = false;
    dialog.addEventListener("pointerdown", (event) => {
      downOnBackdrop = event.target === dialog;
    });
    dialog.addEventListener("click", (event) => {
      if (downOnBackdrop && event.target === dialog) dialog.close();
      downOnBackdrop = false;
    });
  }

  const menu = byId("mobile-menu");
  const sectionLinks=document.querySelectorAll(".site-nav a, .mobile-menu nav a");
  const rail = byId("rose-scroll");
  const thumb = byId("rose-range");
  const catalogSection = byId("catalog");
  const page = document.documentElement;
  const reducedEffects = lighter || navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 2;
  page.classList.toggle("light-effects", reducedEffects);
  let scrollFrame = 0, scrollEnd, lastScroll = scrollY;
  let currentSection;

  function markSection() {
    scrollFrame = 0;
    const limit = Math.max(0, page.scrollHeight - page.clientHeight);
    const y = clamp(scrollY, 0, limit);
    const progress = limit ? y / limit : 0;
    const catalogTop = catalogSection.getBoundingClientRect().top;
    const catalogY = catalogTop + scrollY - document.querySelector(".site-header").offsetHeight;
    const section = limit && y >= limit - 4 ? "#contacts" : catalogTop <= innerHeight * .38 ? "#catalog" : "#home";
    if (section !== currentSection) {
      currentSection = section;
      sectionLinks.forEach(link => {
        if (link.hash === section) link.setAttribute("aria-current","location");
        else link.removeAttribute("aria-current");
      });
    }
    rail.hidden = !limit;
    thumb.value = Math.round(progress * 1000);
    const label = section === "#contacts" ? "Контакты" : section === "#catalog" ? "Каталог" : "Букет из кадра";
    thumb.setAttribute("aria-valuetext", label + ", " + Math.round(progress * 100) + "%");
    rail.style.setProperty("--progress", progress);
    rail.style.setProperty("--stop", clamp(catalogY / (limit || 1), 0, 1));
    if (lastScroll !== y && !reduced.matches && !reducedEffects) {
      rail.style.setProperty("--lean", y > lastScroll ? "12deg" : "-12deg");
      rail.classList.add("moving");
      clearTimeout(scrollEnd);
      scrollEnd = setTimeout(() => rail.classList.remove("moving"), 190);
    }
    lastScroll = y;
  }
  function trackPage() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(markSection);
  }
  thumb.addEventListener("input", () => {
    scrollTo({top:(page.scrollHeight - page.clientHeight) * thumb.valueAsNumber / 1000, behavior:"instant"});
  });
  thumb.addEventListener("keydown", event => {
    const commands = {ArrowUp:-48, ArrowDown:48, PageUp:-innerHeight*.85, PageDown:innerHeight*.85};
    if (!Object.hasOwn(commands, event.key)) return;
    event.preventDefault();
    scrollBy({top:commands[event.key], behavior:"instant"});
  });
  window.addEventListener("scroll", trackPage, {passive:true});
  window.addEventListener("resize", trackPage);
  if ("ResizeObserver" in window) new ResizeObserver(trackPage).observe(document.body);
  markSection();
  menu.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => { menu.open = false; }));
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
  document.addEventListener("pointerdown", (event) => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });

  const hover = matchMedia("(hover: hover) and (pointer: fine)");
  let pressed = null;
  let pressedBounds;
  let measuredPoint;
  let pressFrame = 0;

  function clearPressure() {
    if (!pressed) return;
    for (const prop of ["--press-x", "--press-y", "--press-rx", "--press-ry"]) pressed.style.removeProperty(prop);
    pressed = null;
  }

  document.addEventListener("pointermove", (event) => {
    if (!hover.matches || reduced.matches || lighter || event.pointerType !== "mouse") return;
    if (event.buttons && event.target.closest(".turntable")) return clearPressure();
    const target = event.target.closest(":is([data-press],.frame-tabs button,.button,.text-button,.icon-button,.spin-guide):not(:disabled)");
    if (target !== pressed) {
      clearPressure();
      if (!target) return;
      pressed = target;
      pressedBounds = target.getBoundingClientRect();
    }
    if (!pressed) return;
    measuredPoint = [event.clientX, event.clientY];
    if (pressFrame) return;
    pressFrame = requestAnimationFrame(() => {
      pressFrame = 0;
      if (!pressed) return;
      const x = clamp((measuredPoint[0] - pressedBounds.left) / pressedBounds.width, 0, 1);
      const y = clamp((measuredPoint[1] - pressedBounds.top) / pressedBounds.height, 0, 1);
      pressed.style.setProperty("--press-x", `${x * 100}%`);
      pressed.style.setProperty("--press-y", `${y * 100}%`);
      pressed.style.setProperty("--press-rx", `${(0.5 - y) * 7}deg`);
      pressed.style.setProperty("--press-ry", `${(x - 0.5) * 7}deg`);
    });
  }, { passive: true });
  document.addEventListener("pointerout", (event) => {
    if (pressed && !pressed.contains(event.relatedTarget)) clearPressure();
  }, { passive: true });
  document.addEventListener("scroll", clearPressure, { passive: true, capture: true });
})();
