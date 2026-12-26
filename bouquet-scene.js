"use strict";

(() => {
  const compact = Boolean(navigator.connection?.saveData || navigator.deviceMemory<=4 || navigator.hardwareConcurrency<=4);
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
    #ifdef PETAL_DETAIL
      uniform sampler2D u_tissue;
    #endif
    uniform float u_texel;
    uniform float u_quality;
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
      float samples=u_quality<.34 ? 2. : (u_quality<.8 ? 4. : 8.);
      for(int i=0;i<8;i++){
        if(float(i)>=samples) break;
        s += shadowSample(d,z);
        d = mat2(-.822,.753,-.753,-.822)*d;
      }
      return s/(2.+samples);
    }
    #ifdef PETAL_NORMAL
      vec3 petalNormal(vec3 n,vec2 slope) {
        vec3 dx=dFdx(v_pos),dy=dFdy(v_pos);
        vec2 tx=dFdx(v_uv.xy),ty=dFdy(v_uv.xy);
        float determinant=tx.x*ty.y-tx.y*ty.x;
        if (abs(determinant)<.00000001) return n;
        vec3 along=normalize((dx*ty.y-dy*tx.y)*sign(determinant));
        vec3 across=normalize((dy*tx.x-dx*ty.x)*sign(determinant));
        return normalize(n+(along*slope.x+across*slope.y)*.28);
      }
    #endif
    void main() {
      vec3 view = normalize(vec3(0.,4.65,12.25) - v_pos);
      vec3 n = normalize(v_normal);
      if (dot(n,view) < 0.) n = -n;
      float surfaceLight=dot(n,key);
      bool reverseSide=!gl_FrontFacing;
      float material = v_uv.z;
      bool petal = material < 5.5;
      bool leaf = !petal && material < 8.5;
      bool paper = material > 9.5 && material < 10.5;
      bool stem = material > 11.5 && material < 12.5;
      bool sepal = material > 12.5;
      bool silk = material > 10.5 && material < 11.5;
      vec3 base = v_color;
      float tissue=.5;
      if (petal || leaf) {
        vec4 tex=texture2D(u_texture,v_uv.xy);
        if (leaf && tex.a<.47) discard;
        vec3 pigment = tex.rgb;
        if (petal && tex.a < .48) pigment = material < 2.5 ? vec3(1.,.72,.8) :
          (material > 3.5 && material < 4.5 ? vec3(1.,.86,.24) : vec3(1.,.95,.86));
        if (material > 2.5 && material < 3.5) pigment = mix(pigment,vec3(1.,.98,.95),.19);
        if (leaf) {
          float leafTone=dot(pigment,vec3(.22,.70,.08));
          // Lift detail from the photographed leaf while preserving its hue.
          pigment=pigment*1.14+vec3(.072,.084,.049)*(1.-leafTone);
          if (reverseSide) pigment=mix(pigment,vec3(.37,.45,.32)*(.64+.55*leafTone),.27);
        }
        if (material > 4.5 && material < 5.5) {
          float along=(787.-1254.*v_uv.y)/377.;
          float across=(1254.*v_uv.x-1037.)/76.;
          float thread=sin(21.*across/(.68+.54*along)+1.4*sin(8.*along+3.*across));
          float branches=sin(53.*across-16.*along+2.*sin(across*17.+along*5.));
          pigment *= .98-.052*pow(max(thread,0.),5.)-.022*pow(max(branches,0.),7.);
        }
        base *= pigment;
        if (petal && u_dye.a>.0) {
          // The same photo dye follows the grain, shadows and pale edges of the petal.
          float luma=dot(base,vec3(.272,.551,.177));
          float edge=smoothstep(.68,1.12,luma);
          vec3 dyed=u_dye.rgb*(.64+.61*min(1.05,luma));
          base=mix(base,mix(dyed,vec3(1.,.98,.95),edge*.14),u_dye.a);
        }
      }
      if (petal) {
        #ifdef PETAL_DETAIL
          vec2 quadrant=vec2(0.);
          if(material>2.5) quadrant=material<3.5 ? vec2(1.,0.) : (material<4.5 ? vec2(0.,1.) : vec2(1.));
          vec2 grainUV=.5*quadrant+.025+.45*fract(v_uv.xy*3.);
          vec3 grain=texture2D(u_tissue,grainUV).rgb;
          tissue=grain.b;
          base *= .985+.25*(grain.b-.5);
          #ifdef PETAL_NORMAL
            if(u_quality>.6) n=petalNormal(n,grain.rg*2.-1.);
          #endif
        #endif
        if (reverseSide) {
          float value=dot(base,vec3(.27,.55,.18));
          base=mix(base,vec3(value)*vec3(1.05,.95,1.),.13)*vec3(1.02,1.015,1.025);
        }
      }
      float direct = dot(n,key);
      float shadow=shade(surfaceLight,paper ? 1.95 : (petal ? 1.16 : 1.08));
      float facing = clamp(dot(n,view),0.,1.);
      float fresnel = pow(1.-facing,3.);
      float fill=max(dot(n,vec3(.65,.39,.65)),0.);
      float sky=.5+.5*n.y;
      float halfLight=max(dot(n,normalize(key+view)),0.);
      // Separate a cool diffuse fill from the warm, shadow-casting key.
      vec3 light=vec3(.90,.94,1.)*(.57+.19*sky+.14*fill)*(1.-.23*shadow)
        + vec3(1.,.955,.906)*(.46*max(direct,0.)*(1.-shadow));
      float shine=.009*pow(halfLight,16.);
      if (petal) {
        float transmitted=(.12+.09*(1.-tissue))*max(-direct,0.)+.076*fresnel;
        vec3 glow=material>4.5 ? vec3(.97,.90,1.) : vec3(1.,.86,.79);
        light+=glow*transmitted;
        shine=(.009+.006*tissue)*pow(halfLight,12.)+.006*fresnel;
      } else if (leaf || sepal) {
        if(sepal) {
          float vein=1.-smoothstep(.012,.065,abs(v_uv.x-.5));
          base *= 1.+.10*vein;
        }
        light+=vec3(.75,1.,.65)*(.13+.12*max(-direct,0.));
        shine=(leaf ? .025 : .013)*pow(halfLight,20.)+.007*fresnel;
      } else if (stem) {
        float fibres=sin(113.*v_uv.x+.65*sin(17.*v_uv.y));
        float pores=sin(173.*v_uv.x+23.*v_uv.y)*sin(107.*v_uv.y+8.*v_uv.x);
        base *= 1.+.029*fibres+.012*pores;
        light+=vec3(.94,1.,.85)*.12;
        shine=.016*pow(halfLight,24.)+.004*fresnel;
      } else if (paper || silk) {
        vec2 fibre=floor(v_uv.xy*vec2(440.,710.));
        float grain=fract(52.982*fract(dot(fibre,vec2(.06711056,.00583715))))-.5;
        base *= 1.+(paper ? .043 : .026)*grain;
        light+=vec3(.96,.96,1.)*(paper ? .22 : .07);
        if(silk) {
          float weave=sin(v_uv.x*173.)*sin(v_uv.y*274.);
          shine=.096*pow(halfLight,12.)+.028*fresnel+.006*weave*weave;
        }
      }
      vec3 result=sqrt(max(vec3(0.),base*base*light+vec3(1.,.97,.94)*shine));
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
    const names = ["piece","camera","angle","screen","texture","depth","tissue","texel","quality","dye","slide"];
    const uniforms = Object.fromEntries(names.map(k => [k,gl.getUniformLocation(program, "u_"+k)]));
    return { program, attributes, uniforms };
  }

  async function loadTexture(property,file) {
    // Loading an image from file:// directly into WebGL is blocked by
    // browsers. Keep the WebP in a local script so the shop works offline.
    if (!window[property]) {
      await new Promise((resolve,reject) => {
        const source = document.createElement("script");
        source.src="assets/"+file;
        source.onload = resolve;
        source.onerror = reject;
        document.head.append(source);
      });
    }
    const image = new Image();
    image.src=window[property];
    await image.decode();
    return image;
  }

  let botanical, petalDetail;
  async function createRenderer(canvas, shop = false) {
    const gl = canvas.getContext("webgl", {
      alpha:true, antialias:!compact, depth:true, powerPreference:"low-power",
    });
    if (!gl) return null;
    const [image,detailImage]=await Promise.all([
      botanical ??= loadTexture("stebelTexture","botanical.js"),
      compact ? null : (petalDetail ??= loadTexture("veloraPetalDetail","petal-detail.js").catch(()=>null)),
    ]);
    const normals=detailImage && gl.getExtension("OES_standard_derivatives");
    const extension=normals ? "#extension GL_OES_standard_derivatives : enable\n#define PETAL_NORMAL\n" : "";
    const tissue=detailImage ? "#define PETAL_DETAIL\n" : "";
    const lit=programFor(gl,vertexSource,extension+tissue+fragmentSource);
    const depth = programFor(gl,lightVertex,lightFragment);
    const enabledSlots=[...new Set([...lit.attributes,...depth.attributes])].filter(slot=>slot>=0);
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
    if (detailImage) {
      texture(2,gl.LINEAR_MIPMAP_LINEAR);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,detailImage);
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    const shadowSize = shop ? (compact ? 280 : 700) : (compact ? 512 : 1280);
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
    gl.uniform1i(lit.uniforms.texture,0);
    gl.uniform1i(lit.uniforms.depth,1);
    if (detailImage) gl.uniform1i(lit.uniforms.tissue,2);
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

    function paint({yaw, scale, coarse=false, shadows=true, quality=compact ? .58 : 1}, objects) {
      fast = coarse;
      function run(program) {
        pass = program;
        activeBuffer = null;
        gl.useProgram(pass.program);
        gl.uniform2f(pass.uniforms.angle, Math.cos(yaw), Math.sin(yaw));
        if (pass === lit) {
          gl.uniform4fv(pass.uniforms.screen,scale);
          gl.uniform1f(pass.uniforms.quality,quality);
        }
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
        for (const slot of enabledSlots) gl.disableVertexAttribArray(slot);
      }
    }
    return { paint, upload, dispose, gl, compact };
  }

  window.stebelBouquetScene = { createRenderer, compact };
})();
