"use strict";

(() => {
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  function cameraMatrix() {
    const height = 4.65;
    const distance = 12.25;
    const pitch = Math.atan2(height - .21, distance);
    const c = Math.cos(pitch);
    const s = Math.sin(pitch);
    const lens = 1 / Math.tan(13.45 * Math.PI / 180);
    const near = .1;
    const far = 50;
    const a = (far + near) / (near - far);
    const b = (2 * far * near) / (near - far);
    const y = -c * height + s * distance;
    const z = -s * height - c * distance;

    return new Float32Array([
      lens, 0, 0, 0,
      0, lens * c, a * s, -s,
      0, -lens * s, a * c, -c,
      0, lens * y, a * z + b, -z,
    ]);
  }

  const camera = cameraMatrix();
  // Depth from the area light is shared by paper, foliage and blossoms.
  // The flying plant has the same object transform in both rendering passes.
  const transform = `
    attribute vec3 a_position;
    attribute vec3 a_uv;
    uniform mat4 u_piece;
    uniform vec2 u_angle;
    uniform vec4 u_slide;
    varying vec3 v_uv;
    const vec3 key = vec3(-0.526, 0.768, 0.365);
    vec3 spin(vec3 p) {
      return vec3(u_angle.x*p.x + u_angle.y*p.z, p.y, u_angle.x*p.z - u_angle.y*p.x);
    }
    vec3 plantPosition() {
      vec3 p = (u_piece * vec4(a_position,1.)).xyz;
      // Slide the base through the binding, then up the stem's curved
      // channel. Above the neck, move the whole blossom out and up.
      if(u_slide.x > 0.) {
        float a = u_slide.x;
        float len = u_slide.y+1.38;
        float t = clamp((p.y+1.38)/len,0.,1.);
        float low = 1.-smoothstep(.0,.92,t);
        float y = p.y + a*(.53 + 1.24*low);
        float track = pow(clamp((y+1.38)/len,0.,1.),1.63)-pow(t,1.63);
        p.xz += u_slide.zw * mix(.18*a,track,low);
        p.y = y;
      }
      return spin(p);
    }
    vec3 lightView(vec3 p) {
      vec3 right = normalize(cross(vec3(0.,1.,0.),key));
      vec3 up = cross(key,right);
      return vec3(dot(right,p),dot(up,p),-dot(key,p)) * 0.268;
    }
  `;
  const lightVertex = transform + `
    void main() {
      vec3 pos = plantPosition();
      gl_Position = vec4(lightView(pos),1.);
      v_uv = a_uv;
    }
  `;
  const lightFragment = `
    precision highp float;
    varying vec3 v_uv;
    uniform sampler2D u_texture;
    void main() {
      if(v_uv.z > 5.5 && v_uv.z < 8.5 && texture2D(u_texture,v_uv.xy).a < .47) discard;
      float z = gl_FragCoord.z*255.;
      gl_FragColor = vec4(floor(z)/255.,fract(z),0.,1.);
    }
  `;
  const vertexSource = transform + `
    attribute vec3 a_normal;
    attribute vec3 a_color;
    uniform mat4 u_camera;
    uniform vec4 u_screen;
    varying vec3 v_normal;
    varying vec3 v_color;
    varying vec3 v_shadow;
    varying vec3 v_pos;

    void main() {
      vec3 position = plantPosition();
      vec4 clip = u_camera * vec4(position, 1.0);
      vec2 screen = (clip.xy / clip.w) * u_screen.xy + u_screen.zw;
      gl_Position = vec4(screen * clip.w, clip.z, clip.w);
      v_pos = position;
      v_uv = a_uv;
      v_shadow = .5 * lightView(position) + .5;
      v_normal = spin(mat3(u_piece) * a_normal);
      v_color = a_color;
    }
  `;
  const fragmentSource = `
    precision highp float;
    varying vec3 v_normal;
    varying vec3 v_color;
    varying vec3 v_uv;
    varying vec3 v_pos;
    varying vec3 v_shadow;
    uniform sampler2D u_texture;
    uniform sampler2D u_depth;
    uniform float u_texel;
    uniform vec4 u_dye;
    const vec3 key = vec3(-0.526,0.768,0.365);
    float shadowSample(vec2 offset, float z) {
      vec2 rg = texture2D(u_depth,v_shadow.xy+offset).rg;
      float depth = rg.r + rg.g/255.;
      return smoothstep(-.0014, .0014, z-depth);
    }
    float shade(float facing, float radius) {
      if (max(abs(v_shadow.x-.5),abs(v_shadow.y-.5))>.493) return 0.;
      float z = v_shadow.z - (.00068 + u_texel*(1.-abs(facing))*1.81);
      vec2 d = vec2(.0031,.0010)*radius;
      float s = shadowSample(vec2(0.), z)*2.;
      for(int i=0;i<8;i++){
        s += shadowSample(d,z);
        d = mat2(-.822,.753,-.753,-.822)*d;
      }
      return s*.10;
    }
    void main() {
      vec3 view = normalize(vec3(0.,4.65,12.25) - v_pos);
      vec3 n = normalize(v_normal);
      if (dot(n,view) < 0.) n = -n;
      float material = v_uv.z;
      bool petal = material < 5.5;
      bool leaf = !petal && material < 8.5;
      bool paper = material > 9.5 && material < 10.5;
      bool silk = material > 10.5;
      vec3 base = v_color;
      vec4 tex = texture2D(u_texture,v_uv.xy);
      if (leaf && tex.a < .47) discard;
      if (petal || leaf) {
        vec3 pigment = tex.rgb;
        if (petal && tex.a < .48) pigment = material < 2.5 ? vec3(1.,.72,.8) :
          (material > 3.5 && material < 4.5 ? vec3(1.,.86,.24) : vec3(1.,.95,.86));
        if (material > 2.5 && material < 3.5) pigment = mix(pigment,vec3(1.,.98,.96),.32);
        if (leaf) pigment = mix(pigment,vec3(.39,.49,.30),.22);
        base *= pigment;
        if (petal && u_dye.a>.0) {
          // Keep the folds, veins, and translucent edges from the botanical
          // texture when a petal takes on a new hue from the photograph.
          float luma = dot(base,vec3(.32,.54,.14));
          float edge = smoothstep(.72,1.12,luma);
          vec3 dyed = u_dye.rgb * (.49 + .77*luma);
          base = mix(base,mix(dyed,vec3(1.,.96,.89),edge*.23),u_dye.a);
        }
      }
      float direct = dot(n,key);
      float shadow = shade(direct, paper ? 2.25 : (petal ? .94 : 1.));
      float facing = clamp(dot(n,view),0.,1.);
      float fresnel = pow(1.-facing,3.);
      float fill = max(dot(n,vec3(.78,.32,.5)),0.);
      float sky = .5+.5*n.y;
      float diffuse = .65 + .16*sky + .11*fill + .24*max(0.,direct);
      float halfLight = max(dot(n,normalize(key+view)),0.);
      float shine = .042 * pow(halfLight,12.);
      vec3 filterColor = vec3(.71,.61,.58);
      if(petal) {
        // The softbox stays by the camera as the stems turn. Only the
        // overhead key casts shadows, so the fill reaches inner folds.
        diffuse = .66 + .08*sky + .14*max(0.,direct) + .072*abs(direct);
        shine = .044*pow(halfLight,9.);
        filterColor = material < 2.5 ? vec3(.89,.62,.68) : vec3(.94,.83,.80);
      } else if(leaf) {
        diffuse += .11*max(-direct,0.);
        shine = .16*pow(halfLight,21.) + .054*fresnel;
      } else if(paper || silk) {
        float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        diffuse += (paper ? .18 : .01) + grain*.027;
        if(silk) {
          shine = .44*pow(halfLight,10.) + .19*fresnel + .056*pow(abs(sin(v_uv.x*233.)),2.);
          base *= vec3(1.03,.86,.92);
        }
        filterColor = paper ? vec3(.99,.88,.90) : vec3(.68,.53,.58);
      }
      vec3 result = (base*diffuse + vec3(1.,.954,.93)*shine) * mix(vec3(1.),filterColor,shadow);
      if (petal) {
        float softbox = .155 + .096*facing + .043*fill;
        float glint = .024*pow(facing,6.) + .072*fresnel;
        result += base*softbox + vec3(1.,.958,.946)*glint;
      }
      vec3 excess = max(result-.88,vec3(0.));
      result = min(result,vec3(.88)) + .128*excess/(excess+.128);
      gl_FragColor = vec4(result,1.);
    }
  `;

  function programFor(gl, vertex, fragment) {
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ].map(([kind, source]) => {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    shaders.forEach((shader) => gl.deleteShader(shader));
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const attributes = ["position","normal","color","uv"].map(k => gl.getAttribLocation(program,"a_"+k));
    const names = ["piece","camera","angle","screen","texture","depth","texel","dye","slide"];
    const uniforms = Object.fromEntries(names.map(k => [k,gl.getUniformLocation(program, "u_"+k)]));
    return { program, attributes, uniforms };
  }

  async function loadTexture() {
    // Loading an image from file:// directly into WebGL is blocked by
    // browsers. Keep the WebP in a local script so the shop works offline.
    if (!window.stebelTexture) {
      await new Promise((resolve,reject) => {
        const source = document.createElement("script");
        source.src = "assets/botanical.js";
        source.onload = resolve;
        source.onerror = reject;
        document.head.append(source);
      });
    }
    const image = new Image();
    image.src = window.stebelTexture;
    await image.decode();
    return image;
  }

  let botanical;
  async function createRenderer(canvas, shop = false) {
    const compact = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
    const gl = canvas.getContext("webgl", {
      alpha:true, antialias:true, depth:true, powerPreference:"low-power",
    });
    if (!gl) return null;
    const image = await (botanical ??= loadTexture());
    const lit = programFor(gl,vertexSource,fragmentSource);
    const depth = programFor(gl,lightVertex,lightFragment);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    function texture(slot, filter) {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
      return tex;
    }
    texture(0,gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.generateMipmap(gl.TEXTURE_2D);

    const shadowSize = shop ? (compact ? 384 : 640) : (compact ? 768 : 1280);
    const map = texture(1,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,shadowSize,shadowSize,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,map,0);
    const zBuffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER,zBuffer);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,shadowSize,shadowSize);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,zBuffer);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Shadow buffer unavailable");
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.useProgram(lit.program);
    gl.uniformMatrix4fv(lit.uniforms.camera,false,camera);
    gl.uniform1i(lit.uniforms.depth,1);
    gl.uniform1f(lit.uniforms.texel,1/shadowSize);

    function upload(data) {
      const buffer = gl.createBuffer();
      const elements = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,data.vertices,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);
      const offset = data.indices.byteLength;
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,offset + data.coarse.byteLength,gl.STATIC_DRAW);
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,0,data.indices);
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,offset,data.coarse);
      return { buffer, elements, count:data.indices.length, fastCount:data.coarse.length, offset };
    }
    const still = [0,0,0,0];
    let pass, activeBuffer, fast;
    function draw(mesh, matrix = identity, dye = still, slide = still) {
      if (mesh !== activeBuffer) {
        activeBuffer = mesh;
        gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.elements);
        pass.attributes.forEach((slot,index) => {
          if (slot < 0) return;
          gl.enableVertexAttribArray(slot);
          gl.vertexAttribPointer(slot,3,gl.FLOAT,false,48,index*12);
        });
      }
      gl.uniformMatrix4fv(pass.uniforms.piece,false,matrix);
      gl.uniform4fv(pass.uniforms.slide,slide);
      if (pass === lit) gl.uniform4fv(pass.uniforms.dye,dye);
      gl.drawElements(gl.TRIANGLES,fast ? mesh.fastCount : mesh.count,gl.UNSIGNED_SHORT,fast ? mesh.offset : 0);
    }


    function dispose(mesh) {
      gl.deleteBuffer(mesh.buffer);
      gl.deleteBuffer(mesh.elements);
    }

    function paint({yaw, scale, coarse = false, shadows = true}, objects) {
      fast = coarse;
      function run(program) {
        pass = program;
        activeBuffer = null;
        gl.useProgram(pass.program);
        gl.uniform2f(pass.uniforms.angle, Math.cos(yaw), Math.sin(yaw));
        if (pass === lit) gl.uniform4fv(pass.uniforms.screen, scale);
        objects(draw, pass.uniforms);
      }
      if (shadows) {
        gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
        gl.viewport(0,0,shadowSize,shadowSize);
        gl.clearColor(1,1,1,1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        run(depth);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      }
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      run(lit);
      // Do not leave an enabled attribute pointing at a retired stem.
      if (shop) {
        for (const slot of new Set([...lit.attributes,...depth.attributes])) {
          if (slot >= 0) gl.disableVertexAttribArray(slot);
        }
      }
    }
    return { paint, upload, dispose, gl, compact };
  }

  window.stebelBouquetScene = { createRenderer };
})();
