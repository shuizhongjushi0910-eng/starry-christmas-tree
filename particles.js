/**
 * 高定级 WebGL GPU 3D 粒子圣诞树 + 照片粒子化引擎（融合「粒子记忆」流体尾迹 & 全息点阵核心）
 * 特性：
 * - 桌面 36,000 颗 / 手机 22,000 颗超精细 GPU 微粒，丝滑 60fps
 * - 「粒子记忆」同款 GPU 流体卷曲尾迹场（6 组动态尾迹）+ 长按引力奇点旋涡 + 松手超新星爆发
 * - 任意相册/自拍照片一键「粒子化」：22,000–36,000 颗粒子按高清均匀点阵 3D 还原真实照片色彩与立体浮雕，
 *   支持手指打散卷曲、3D 视差微倾、奇点吸聚并一键流回圣诞树！
 * - 9 种正向 3D 圣诞元素雕塑：圣诞树 / 挥手背礼袋圣诞老人 / 经典冰晶雪花 / 飞天驯鹿雪橇圣诞老人 / 圣诞苹果糖 / 捧星光爱心圣诞老人 / 圣诞雪人 / 圣诞双铃铛 / 红鼻麋鹿
 */
(function () {
  const WAKE_COUNT = 6;
  const DEFAULT_ZOOM = 1.0;

  const VERTEX_SHADER_SRC = `
    precision highp float;
    attribute vec3 aPosA;
    attribute vec3 aPosB;
    attribute vec3 aColA;
    attribute vec3 aColB;
    attribute vec4 aMeta; // x: phase, y: baseSize, z: stagger, w: typeFlag

    uniform float uTime;
    uniform float uMorph;
    uniform float uRotY;
    uniform float uRotX;
    uniform float uZoom;
    uniform float uUnitPx;
    uniform vec2  uResolution;
    uniform float uCenterYOffset;
    uniform vec2  uHandOffset;
    uniform float uDpr;
    uniform float uIsTree;
    uniform float uPhotoMode;       // 0.0 = 圣诞发光雕塑, 1.0 = 高清点阵照片粒子模式
    uniform vec4  uWakes[6];        // xy: ndc pos, z: strength, w: mode (0=fluid curl, 1=gravity vortex)
    uniform vec2  uWakeVel[6];      // velocity vector in ndc
    uniform float uExplode;         // 0..1 超新星绽放散开
    uniform float uImplode;         // 0..1 握拳全图星核螺旋凝聚

    varying vec3  vColor;
    varying float vAlpha;
    varying float vPhotoMix;

    vec2 turn90(vec2 v) {
      return vec2(-v.y, v.x);
    }

    void main() {
      float phase   = aMeta.x;
      float size    = aMeta.y;
      float stagger = aMeta.z;
      float flag    = aMeta.w;

      float t = smoothstep(stagger * 0.24, 0.76 + stagger * 0.24, uMorph);
      vec3 pos = mix(aPosA, aPosB, t);
      vec3 col = mix(aColA, aColB, t);

      // 形态切换中段：3D 星河丝绸漩涡过渡
      float swirl = sin(t * 3.14159265) * (0.52 + stagger * 0.22);
      if (swirl > 0.0005) {
        float dir = (fract(phase * 13.7) > 0.5) ? 1.0 : -1.0;
        float ca = cos(swirl * dir);
        float sa = sin(swirl * dir);
        pos.xz = vec2(pos.x * ca - pos.z * sa, pos.x * sa + pos.z * ca);
        pos *= (1.0 + sin(t * 3.14159265) * 0.14);
      }

      // ✊ 握拳全图星核凝聚：整个 3D 雕塑优雅螺旋向中心收缩成璀璨金色星团！
      if (uImplode > 0.001) {
        float imp = clamp(uImplode, 0.0, 1.0);
        float ease = imp * imp * (3.0 - 2.0 * imp);
        float twist = ease * (3.6 + phase * 2.6);
        float csI = cos(twist), snI = sin(twist);
        pos.xz = vec2(pos.x * csI - pos.z * snI, pos.x * snI + pos.z * csI);
        float rCore = 0.07 + fract(phase * 17.3) * 0.25;
        vec3 starCore = vec3(
          sin(phase * 6.2831 + uTime * 2.5) * rCore,
          cos(stagger * 3.1415 + uTime * 1.9) * rCore,
          cos(phase * 6.2831 - uTime * 2.1) * rCore
        );
        pos = mix(pos, starCore, ease * 0.86);
        col = mix(col, vec3(1.0, 0.93, 0.70), ease * 0.46);
      }

      // 超新星爆发 / 握拳张手绽放切换
      if (uExplode > 0.001) {
        float a1 = phase * 6.28318 + uTime * 0.55;
        float a2 = stagger * 3.14159;
        vec3 burstDir = vec3(sin(a2) * cos(a1), cos(a2), sin(a2) * sin(a1));
        pos += (normalize(pos + vec3(0.001)) * 0.55 + burstDir * 0.92) * uExplode * (0.42 + stagger * 0.78);
      }

      // 细腻生命微息（照片模式下幅度极小；所有圣诞雕塑外圈星尘 flag===3 在 3D 空间轻柔漂浮！）
      float breathScale = mix(1.0, 0.22, uPhotoMode);
      if (uPhotoMode < 0.5 && flag > 2.5) {
        pos.y += sin(uTime * 0.85 + phase * 6.28) * 0.085;
        pos.x += cos(uTime * 0.62 + phase * 8.1) * 0.055;
      } else {
        pos.y += sin(uTime * 1.15 + phase * 6.28) * 0.005 * breathScale;
      }

      // 3D 右手系旋转（+x 向右，+y 向上，+z 朝向屏幕正面！）
      float cY = cos(uRotY);
      float sY = sin(uRotY);
      float rx = pos.x * cY + pos.z * sY;
      float rz = -pos.x * sY + pos.z * cY;

      float cX = cos(uRotX);
      float sX = sin(uRotX);
      float ry = pos.y * cX - rz * sX;
      float rz2 = pos.y * sX + rz * cX;

      float camZ = 3.35 / uZoom;
      float depth = max(0.35, camZ - rz2);
      float persp = 2.65 / depth;

      vec2 ndc;
      ndc.x = (rx * persp * uUnitPx) / (uResolution.x * 0.5) + uHandOffset.x;
      ndc.y = (ry * persp * uUnitPx) / (uResolution.y * 0.5) + uCenterYOffset + uHandOffset.y;

      // 高定星光拂过微澜 + 长按星辉涟漪（零撕裂、零黑缝、零扭曲畸变，始终保持雕塑高级完整美感！）
      float aspect = uResolution.x / uResolution.y;
      float spark = 0.0;
      vec2 totalShift = vec2(0.0);

      for (int k = 0; k < 6; k++) {
        vec4 wk = uWakes[k];
        if (wk.z <= 0.005) continue;
        vec2 diff = ndc - wk.xy;
        diff.x *= aspect;
        float d = length(diff);
        if (wk.w > 0.5) {
          // 长按：优雅扩散的同心星辉涟漪光波（绝不吸扯扭曲雕塑，只让粒子依次泛起金色微光与轻盈呼吸！）
          float waveR = fract(uTime * 0.72) * 0.85;
          float ring = exp(-pow((d - waveR) / 0.10, 2.0));
          float coreGlow = exp(-(d * d) / 0.08) * 0.32;
          float pulse = (ring * 0.68 + coreGlow) * min(1.0, wk.z);
          vec2 dirN = diff / (d + 0.025);
          totalShift += dirN * (ring * 0.0085 * min(1.0, wk.z));
          spark += pulse * 0.62;
        } else if (d < 0.22) {
          // 经过粒子：零撕裂丝绒拂光微澜（只轻柔点亮并微微颤动，绝不划出黑沟或堆白块！）
          float w = exp(-(d * d) / (0.22 * 0.22) * 2.4) * min(1.0, wk.z);
          vec2 breeze = vec2(
            sin(phase * 19.0 + uTime * 3.4),
            cos(phase * 13.0 + uTime * 3.0)
          ) * 0.0055 + uWakeVel[k] * 0.032;
          totalShift += breeze * w;
          spark += w * 0.42;
        }
      }

      spark = clamp(spark, 0.0, 0.72);
      ndc.x += totalShift.x / aspect;
      ndc.y += totalShift.y;

      float twinkle = 0.68 + 0.32 * sin(uTime * (1.7 + fract(phase) * 2.5) + phase * 6.2831);
      float ribbonBoost = 0.0;
      if (uIsTree > 0.5 && flag > 0.5 && flag < 1.5) {
        float hNorm = clamp((pos.y + 1.12) / 2.34, 0.0, 1.0);
        float wavePos = fract(uTime * 0.24);
        float distW = abs(hNorm - wavePos);
        distW = min(distW, 1.0 - distW);
        ribbonBoost = smoothstep(0.14, 0.0, distW) * 0.72;
      }

      float depthFade = clamp((2.15 + rz2) * 0.46, 0.26, 1.0);
      vPhotoMix = uPhotoMode;

      // 雕塑模式温和香槟微光辉映，严控上限防过曝发白！
      vec3 glowAdd = vec3(0.24, 0.20, 0.12) * (spark * mix(0.85, 0.38, uPhotoMode) + ribbonBoost * 0.62);
      vColor = min(col + glowAdd, vec3(1.18));

      float sculptAlpha = clamp((0.50 + 0.46 * twinkle + ribbonBoost * 0.42 + spark * 0.32) * depthFade, 0.22, 1.0);
      float photoAlpha  = clamp((0.86 + 0.14 * twinkle + spark * 0.14) * mix(0.65, 1.0, depthFade), 0.35, 1.0);
      vAlpha = mix(sculptAlpha, photoAlpha, uPhotoMode);

      float sculptSize = size * persp * uDpr * 1.18 * (0.86 + 0.28 * twinkle + ribbonBoost * 0.38 + spark * 0.24) * (1.0 - uImplode * 0.14);
      float photoSize  = 3.45 * persp * uDpr * (0.94 + 0.12 * twinkle + spark * 0.18);
      gl_PointSize = clamp(mix(sculptSize, photoSize, uPhotoMode), 1.6, 24.0 * uDpr);
      gl_Position = vec4(ndc, clamp(-rz2 * 0.2, -0.95, 0.95), 1.0);
    }
  `;

  const FRAGMENT_SHADER_SRC = `
    precision mediump float;
    varying vec3  vColor;
    varying float vAlpha;
    varying float vPhotoMix;

    void main() {
      vec2 uv = gl_PointCoord - vec2(0.5);
      float d2 = dot(uv, uv) * 4.0;
      if (d2 > 1.0) discard;

      // 圣诞雕塑态：珠宝星核 + 柔雾光晕
      float core = exp(-d2 * 14.5);
      float glow = exp(-d2 * 3.1) * 0.76;
      float edge = smoothstep(1.0, 0.16, d2);
      float sculptAlpha = clamp((core + glow) * edge * vAlpha * 1.18, 0.0, 1.0);
      vec3  sculptCol   = mix(vColor * 1.12, vec3(1.0, 0.98, 0.91), core * 0.54);

      // 照片粒子化态（「粒子记忆」高清 OLED 点阵质感：锐利圆点 + 柔边不糊不发白！）
      float disc = smoothstep(1.0, 0.38, d2);
      float photoAlpha = disc * vAlpha;
      vec3  photoCol   = vColor * (0.96 + 0.12 * (1.0 - d2));

      vec3  finalCol   = mix(sculptCol, photoCol, vPhotoMix);
      float finalAlpha = mix(sculptAlpha, photoAlpha, vPhotoMix);
      gl_FragColor = vec4(finalCol, finalAlpha);
    }
  `;

  /**
   * 粒子日记（Antigravity OLED）同款独立 3D 照片粒子着色器：
   * - 影室立体主光 + 掠射菲涅尔微光 + 棱镜轮廓流光 + 晶珠左上高光
   * - 预乘 Alpha 混色（ONE, ONE_MINUS_SRC_ALPHA）：极度通透鲜艳，绝不发灰发暗！
   * - 完整支持流体尾迹卷曲、握拳引力旋涡、挥手丝滑平移与推拉缩放！
   */
  const PHOTO_VS_SRC = `
    precision highp float;
    attribute vec3 aPos;
    attribute vec4 aCol;    // rgb: 粒子日记调色原色, a: 柔边透明度
    attribute vec4 aStyle;  // x: seed, y: worldDotSize, z: dust(0=主体晶珠, 0.4..1=浮游棱镜星尘), w: edge
    attribute vec2 aNorm;   // 平滑 3D 立体表面法线 (nx, ny)

    uniform float uTime;
    uniform float uOpacity;
    uniform float uRotY;
    uniform float uRotX;
    uniform float uZoom;
    uniform float uUnitPx;
    uniform vec2  uResolution;
    uniform float uCenterYOffset;
    uniform vec2  uHandOffset;
    uniform float uDpr;
    uniform vec4  uWakes[6];
    uniform vec2  uWakeVel[6];
    uniform float uExplode;
    uniform float uImplode;

    varying vec4  vColor;
    varying float vDust;
    varying float vNear;

    vec2 turn90(vec2 v) {
      return vec2(-v.y, v.x);
    }

    void main() {
      float seed = aStyle.x;
      float worldDot = aStyle.y;
      float dust = aStyle.z;
      float edge = aStyle.w;

      vec3 pos = aPos;

      // 外围棱镜星环自转与微尘轻盈悬浮呼吸（主体稳如高清画作，星尘如极光环绕！）
      if (dust > 0.85) {
        float spin = uTime * (0.14 + 0.08 * fract(seed * 31.7));
        float cs = cos(spin), sn = sin(spin);
        pos.xz = vec2(pos.x * cs - pos.z * sn, pos.x * sn + pos.z * cs);
        pos.y += sin(uTime * 0.95 + seed * 6.2831) * 0.032;
      } else if (dust > 0.35) {
        float lift = fract(seed + uTime * (0.045 + 0.03 * fract(seed * 19.3)));
        pos.y += lift * 0.14;
        pos.x += sin(uTime * 1.1 + seed * 17.3) * 0.024;
      } else {
        pos.y += sin(uTime * 1.05 + seed * 6.2831) * 0.0022;
      }

      // ✊ 握拳全图星核凝聚（照片模式也优雅螺旋收缩成璀璨星团！）
      if (uImplode > 0.001) {
        float imp = clamp(uImplode, 0.0, 1.0);
        float ease = imp * imp * (3.0 - 2.0 * imp);
        float twist = ease * (3.4 + seed * 2.4);
        float csI = cos(twist), snI = sin(twist);
        pos.xz = vec2(pos.x * csI - pos.z * snI, pos.x * snI + pos.z * csI);
        float rCore = 0.07 + fract(seed * 19.7) * 0.26;
        vec3 starCore = vec3(
          sin(seed * 6.2831 + uTime * 2.4) * rCore,
          cos(fract(seed * 13.1) * 3.1415 + uTime * 1.8) * rCore,
          cos(seed * 6.2831 - uTime * 2.0) * rCore
        );
        pos = mix(pos, starCore, ease * 0.86);
      }

      // 超新星爆发 / 握拳松手散开
      if (uExplode > 0.001) {
        float a1 = seed * 6.28318 + uTime * 0.55;
        float a2 = fract(seed * 23.7) * 3.14159;
        vec3 burstDir = vec3(sin(a2) * cos(a1), cos(a2), sin(a2) * sin(a1));
        pos += (normalize(pos + vec3(0.001)) * 0.50 + burstDir * 0.88) * uExplode * (0.38 + fract(seed * 11.3) * 0.72);
      }

      // 3D 旋转与透视投影
      float cY = cos(uRotY), sY = sin(uRotY);
      float rx = pos.x * cY + pos.z * sY;
      float rz = -pos.x * sY + pos.z * cY;

      float cX = cos(uRotX), sX = sin(uRotX);
      float ry = pos.y * cX - rz * sX;
      float rz2 = pos.y * sX + rz * cX;

      float camZ = 3.35 / uZoom;
      float depth = max(0.35, camZ - rz2);
      float persp = 2.65 / depth;

      vec2 ndc;
      ndc.x = (rx * persp * uUnitPx) / (uResolution.x * 0.5) + uHandOffset.x;
      ndc.y = (ry * persp * uUnitPx) / (uResolution.y * 0.5) + uCenterYOffset + uHandOffset.y;

      // 3D 照片柔光拂过微澜 + 长按星辉同心波（绝不撕裂五官或产生黑洞畸变！）
      float aspect = uResolution.x / uResolution.y;
      float spark = 0.0;
      vec2 totalShift = vec2(0.0);

      for (int k = 0; k < 6; k++) {
        vec4 wk = uWakes[k];
        if (wk.z <= 0.005) continue;
        vec2 diff = ndc - wk.xy;
        diff.x *= aspect;
        float d = length(diff);
        if (wk.w > 0.5) {
          float waveR = fract(uTime * 0.72) * 0.85;
          float ring = exp(-pow((d - waveR) / 0.10, 2.0));
          float coreGlow = exp(-(d * d) / 0.08) * 0.26;
          vec2 dirN = diff / (d + 0.025);
          totalShift += dirN * (ring * 0.007 * min(1.0, wk.z));
          spark += (ring * 0.60 + coreGlow) * min(1.0, wk.z);
        } else if (d < 0.22) {
          float w = exp(-(d * d) / (0.22 * 0.22) * 2.4) * min(1.0, wk.z);
          vec2 breeze = vec2(
            sin(seed * 19.0 + uTime * 3.4),
            cos(seed * 13.0 + uTime * 3.0)
          ) * 0.0045 + uWakeVel[k] * 0.026;
          totalShift += breeze * w;
          spark += w * 0.40;
        }
      }

      spark = clamp(spark, 0.0, 0.70);
      ndc.x += totalShift.x / aspect;
      ndc.y += totalShift.y;

      // 粒子日记同款双面 360° 影室立体光 + 掠射菲涅尔高光 + Antigravity 冰蓝紫棱镜流光！
      float nz = sqrt(max(0.06, 1.0 - dot(aNorm, aNorm)));
      vec3 n = normalize(vec3(aNorm.x * cY + nz * sY, aNorm.y, -aNorm.x * sY + nz * cY));
      vec3 keyDir = normalize(vec3(-0.38, 0.42, 0.82));
      float ndl = abs(dot(n, keyDir));
      vec3 halfVec = normalize(keyDir + vec3(0.0, 0.0, 1.0));
      float spec3D = pow(abs(dot(n, halfVec)), 14.0);
      float rim3D = pow(1.0 - abs(n.z), 2.1);

      float depthNorm = clamp(rz2 * 1.45, -1.0, 1.0);
      float sculptMask = 1.0 - smoothstep(0.28, 0.82, dust);
      float shade3D = mix(1.0, 0.86 + 0.24 * ndl + 0.10 * depthNorm, sculptMask * 0.78);

      float phase = seed * 6.2831853 + pos.x * 3.8 - pos.y * 3.1 + uTime * 0.72;
      vec3 prismColor = mix(vec3(0.46, 0.88, 1.00), vec3(0.76, 0.62, 1.00), 0.5 + 0.5 * sin(phase));
      prismColor = mix(prismColor, vec3(0.95, 0.98, 1.00), 0.35 * (0.5 + 0.5 * cos(phase * 1.6)));

      float prismEnergy = clamp(spark * 0.85 + edge * 0.16 * (1.0 - dust), 0.0, 1.0);
      vec3 tint = aCol.rgb * shade3D + vec3(0.78, 0.92, 1.0) * (spec3D * 0.16 + rim3D * 0.09) * sculptMask;
      tint = mix(tint, prismColor, prismEnergy * mix(0.28, 0.68, dust));
      tint = mix(tint, vec3(0.96, 0.99, 1.0), smoothstep(0.60, 1.20, spark) * 0.45);

      float shimmer = 0.84 + 0.16 * sin(seed * 131.0 + uTime * 2.1);
      float alpha = aCol.a * mix(1.0, shimmer, dust) * uOpacity;
      if (dust > 0.85) {
        float depthCue = 0.28 + 0.78 * smoothstep(-1.1, 0.9, rz2);
        alpha *= depthCue;
      }
      alpha = clamp(alpha * (1.0 + spark * 0.28), 0.0, 1.0);

      float starSpark = dust > 0.45 ? pow(max(0.0, sin(seed * 97.0 + uTime * 2.3)), 6.0) : 0.0;
      float dotPx = worldDot * persp * uUnitPx * uDpr * (1.0 + spark * 0.24 + starSpark * 0.40);
      gl_PointSize = clamp(dotPx, 1.35 * uDpr, 22.0 * uDpr);

      vDust = clamp(dust, 0.0, 1.0);
      vNear = clamp(depthNorm * 0.6 + 0.4, 0.0, 1.0) * sculptMask;
      vColor = vec4(tint, alpha);
      gl_Position = vec4(ndc, clamp(-rz2 * 0.18, -0.95, 0.95), 1.0);
    }
  `;

  const PHOTO_FS_SRC = `
    precision mediump float;
    varying vec4  vColor;
    varying float vDust;
    varying float vNear;

    void main() {
      vec2 point = (gl_PointCoord - 0.5) * 2.0;
      float dist2 = dot(point, point);
      if (dist2 > 1.0) discard;

      // 粒子日记 Antigravity OLED 晶珠：饱满高饱和圆珠 + 左上微弱立体高光 + 星尘微芒！
      float innerEdge = mix(0.24, 0.04, vDust);
      float core = 1.0 - smoothstep(innerEdge, 0.98, dist2);
      float halo = exp(-dist2 * mix(4.6, 2.4, vDust));
      vec2 ap = abs(point);
      float spike = exp(-(ap.x * 7.6 + ap.y * 1.5)) + exp(-(ap.y * 7.6 + ap.x * 1.5));
      float starShape = clamp(core * 0.88 + halo * 0.34 + spike * 0.42 * vDust, 0.0, 1.0) * (1.0 - smoothstep(0.80, 1.0, dist2));
      float discShape = mix(core, max(core, halo * 0.72), 0.16);
      float shape = mix(discShape, starShape, vDust);

      float beadSpec = exp(-dot(point - vec2(-0.28, -0.32), point - vec2(-0.28, -0.32)) * 4.8) * vNear * 0.20;
      float alpha = shape * vColor.a;
      vec3 rgb = mix(vColor.rgb, vec3(0.97, 0.99, 1.0), clamp(vDust * exp(-dist2 * 9.0) * 0.50 + beadSpec, 0.0, 0.72));
      gl_FragColor = vec4(rgb * alpha, alpha);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(prog));
      return null;
    }
    return prog;
  }

  /** 生成 11 种正向 3D 圣诞雕塑（3 款差异化圣诞树 + 4 款差异化圣诞老人 + 重做高定全身麋鹿 + 雪花/苹果糖/雪人，已删铃铛） */
  function buildAllChristmasShapes(count) {
    const keys = [
      "tree",
      "tree-aurora",
      "tree-rose",
      "santa",
      "santa-sleigh",
      "santa-chimney",
      "santa-heart",
      "reindeer",
      "snowflake",
      "apple",
      "snowman"
    ];
    const shapes = {};
    keys.forEach(k => {
      shapes[k] = { pos: new Float32Array(count * 3), col: new Float32Array(count * 3) };
    });
    const meta = new Float32Array(count * 4);

    const assign = (buf, i3, pt) => {
      buf.pos[i3] = pt.x; buf.pos[i3 + 1] = pt.y; buf.pos[i3 + 2] = pt.z;
      buf.col[i3] = pt.r; buf.col[i3 + 1] = pt.g; buf.col[i3 + 2] = pt.b;
    };

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const i4 = i * 4;

      const tPt = sampleTree(i, count);
      assign(shapes.tree,             i3, tPt);
      assign(shapes["tree-aurora"],   i3, sampleTreeAurora(i, count));
      assign(shapes["tree-rose"],     i3, sampleTreeRose(i, count));
      assign(shapes.santa,            i3, sampleSanta(i, count));
      assign(shapes["santa-sleigh"],  i3, sampleSantaSleigh(i, count));
      assign(shapes["santa-chimney"], i3, sampleSantaChimney(i, count));
      assign(shapes["santa-heart"],   i3, sampleSantaHeart(i, count));
      assign(shapes.reindeer,         i3, sampleReindeer(i, count));
      assign(shapes.snowflake,        i3, sampleSnowflake(i, count));
      assign(shapes.apple,            i3, sampleCandyApple(i, count));
      assign(shapes.snowman,          i3, sampleSnowman(i, count));

      meta[i4]     = Math.random();
      meta[i4 + 1] = tPt.size;
      meta[i4 + 2] = Math.random();
      meta[i4 + 3] = tPt.flag;
    }

    return { shapes, meta };
  }

  /**
   * 1. 丰盈高定 8 层松枝 3D 粒子圣诞树（树冠饱满不空洞 + 42 颗 3D 圣诞彩球 + 暖金灯带 + 树干雪座 + 伯利恒顶星！）
   */
  function sampleTree(i, total) {
    const ratio = i / total;

    // 1.1 树顶真 3D 立体双十字五角星（360° 任意角度看都是精致五角星，绝不变细竖条！）
    if (ratio < 0.045) {
      const sub = ratio / 0.045;
      if (sub < 0.78) {
        const arm = i % 5;
        const a0 = (arm * Math.PI * 2) / 5 + Math.PI * 0.5;
        const a1 = a0 + Math.PI / 5;
        const t = Math.random();
        const fill = Math.pow(Math.random(), 0.56);
        const sx = ((1 - t) * Math.cos(a0) * 0.20 + t * Math.cos(a1) * 0.078) * fill;
        const sy = ((1 - t) * Math.sin(a0) * 0.20 + t * Math.sin(a1) * 0.078) * fill;
        const rotPlane = (i % 10 < 5);
        return {
          x: rotPlane ? sx : (Math.random() - 0.5) * 0.036,
          y: 1.24 + sy,
          z: rotPlane ? (Math.random() - 0.5) * 0.036 : sx,
          r: 1.0, g: 0.94, b: 0.66,
          size: 3.1 + Math.random() * 1.9,
          flag: 2
        };
      }
      const pt = randSphere(0.24);
      return {
        x: pt.x, y: 1.24 + pt.y, z: pt.z,
        r: 1.0, g: 0.88, b: 0.52, size: 2.2 + Math.random() * 1.7, flag: 2
      };
    }

    // 1.2 暖金树干 + 宽阔璀璨星河雪尘底座（5%）
    if (ratio < 0.095) {
      const sub = (ratio - 0.045) / 0.05;
      if (sub < 0.42) {
        const h = Math.random();
        const a = Math.random() * Math.PI * 2;
        const rad = (0.14 - h * 0.022) * (0.55 + 0.45 * Math.sqrt(Math.random()));
        return {
          x: Math.cos(a) * rad,
          y: -1.22 + h * 0.24,
          z: Math.sin(a) * rad,
          r: 0.72, g: 0.50, b: 0.28,
          size: 2.3 + Math.random() * 1.5,
          flag: 0
        };
      }
      const a = Math.random() * Math.PI * 2;
      const rad = 0.22 + Math.pow(Math.random(), 0.68) * 0.96;
      const isGold = i % 3 !== 2;
      return {
        x: Math.cos(a) * rad,
        y: -1.20 + (Math.random() - 0.5) * 0.055,
        z: Math.sin(a) * rad,
        r: isGold ? 1.0 : 0.78, g: isGold ? 0.88 : 0.93, b: isGold ? 0.58 : 1.0,
        size: 2.0 + Math.random() * 1.8,
        flag: 0
      };
    }

    // 1.3 69% 丰盈饱满的 8 层羽状松针枝冠（从顶部树尖 y=+1.16 一直铺满到底部裙摆 y=-1.00，绝不稀疏空洞！）
    if (ratio < 0.725) {
      const sub = (ratio - 0.095) / 0.63;
      const h = sub < 0.11
        ? (0.72 + Math.random() * 0.28)
        : (1 - Math.pow(Math.random(), 0.70));

      const tiers = 8;
      const tierFloat = (1 - h) * tiers;
      const tierIdx = Math.floor(tierFloat);
      const tierPos = tierFloat - tierIdx; // 0=该层顶端, 1=该层外展裙摆尖端
      const ang = Math.random() * Math.PI * 2;

      // 每层枝叶带有真实松枝瓣状起伏 + 下垂弧度
      const lobes = 5 + Math.min(5, tierIdx);
      const scallop = 0.88 + 0.12 * Math.cos(ang * lobes + tierIdx * 1.15);
      const flare = 0.68 + 0.38 * Math.pow(tierPos, 0.78);
      const baseCone = 0.03 + Math.pow(1 - h, 0.90) * 0.96;
      const maxR = baseCone * flare * scallop;

      // 24% 实心内芯防中空 + 76% 饱满外层松针枝簇
      const isCore = (i % 4 === 0);
      const radialFill = isCore
        ? (0.16 + 0.52 * Math.sqrt(Math.random()))
        : (0.58 + 0.42 * Math.pow(Math.random(), 0.36));
      const rad = maxR * radialFill;
      const droop = -Math.pow(radialFill, 1.8) * (0.055 + (1 - h) * 0.045);

      const isSnowTip = !isCore && radialFill > 0.90 && tierPos > 0.62 && Math.random() < 0.38;
      const isWarmTip = !isCore && radialFill > 0.86 && Math.random() < 0.11;

      const tipGuard = h > 0.82 ? (1.0 - (h - 0.82) * 0.75) : 1.0;
      let r = (0.08 + radialFill * 0.16) * tipGuard;
      let g = (0.56 + radialFill * 0.38) * tipGuard;
      let b = (0.34 + radialFill * 0.24) * tipGuard;
      if (isCore) { r = 0.06; g = 0.44; b = 0.28; }
      else if (isSnowTip) { r = 0.88; g = 0.97; b = 1.0; }
      else if (isWarmTip) { r = 1.0; g: 0.88; b: 0.54; }

      return {
        x: Math.cos(ang) * rad,
        y: -1.00 + h * 2.16 + droop,
        z: Math.sin(ang) * rad,
        r, g, b,
        size: (isCore ? 2.25 : 2.50) + Math.random() * 1.95,
        flag: 0
      };
    }

    // 1.4 两条优雅盘绕松枝外缘的香槟金丝光灯带（12%）
    if (ratio < 0.85) {
      const strand = i % 2;
      const h = 0.04 + Math.random() * 0.91;
      const tiers = 8;
      const tierPos = ((1 - h) * tiers) % 1;
      const flare = 0.76 + 0.28 * Math.pow(tierPos, 0.80);
      const coneR = (0.03 + Math.pow(1 - h, 0.90) * 0.96) * flare + 0.025;
      const ang = h * Math.PI * 2 * 4.6 + strand * Math.PI + (Math.random() - 0.5) * 0.07;
      const drape = -Math.abs(Math.sin(ang * 2.5)) * 0.025;
      const warm = Math.random();
      return {
        x: Math.cos(ang) * coneR,
        y: -1.00 + h * 2.16 + drape + (Math.random() - 0.5) * 0.015,
        z: Math.sin(ang) * coneR,
        r: 1.0, g: 0.84 + warm * 0.12, b: 0.44 + warm * 0.30,
        size: 2.85 + Math.random() * 2.05,
        flag: 1
      };
    }

    // 1.5 42 颗真实的 3D 立体圣诞彩球（红宝 / 香槟金 / 珍珠白 / 暖琥珀，均匀点缀在各层松枝尖！）
    if (ratio < 0.935) {
      const baubleCount = 42;
      const bIdx = i % baubleCount;
      const h = 0.08 + ((bIdx + 0.4) / baubleCount) * 0.83;
      const ang = bIdx * 2.399963 + 0.4;
      const tiers = 8;
      const tierPos = ((1 - h) * tiers) % 1;
      const flare = 0.78 + 0.28 * Math.pow(tierPos, 0.80);
      const rad = (0.03 + Math.pow(1 - h, 0.90) * 0.96) * flare + 0.02;

      const bx = Math.cos(ang) * rad;
      const by = -1.00 + h * 2.16 - 0.03;
      const bz = Math.sin(ang) * rad;

      const spherePt = randShellSphere(0.044, 0.55);
      const cIdx = bIdx % 5;
      let r = 1.0, g = 0.22, b = 0.32;
      if (cIdx === 1 || cIdx === 4) { r = 1.0; g = 0.86; b = 0.42; }
      else if (cIdx === 2) { r = 1.0; g = 0.97; b = 0.90; }
      else if (cIdx === 3) { r = 1.0; g = 0.56; b = 0.26; }

      return {
        x: bx + spherePt.x,
        y: by + spherePt.y,
        z: bz + spherePt.z,
        r, g, b,
        size: 3.05 + Math.random() * 2.15,
        flag: 2
      };
    }

    // 1.6 漫天环绕树周的梦幻漂浮星尘微粒（6.5% = ~2,340 颗桌面 / ~1,430 颗手机，绝美环绕呼吸感！）
    const ang = Math.random() * Math.PI * 2;
    const rad = 0.56 + Math.pow(Math.random(), 0.72) * 1.18;
    const y = -1.24 + Math.random() * 2.66;
    const tint = i % 4;
    const isIce = tint === 1;
    const isMint = tint === 3;
    return {
      x: Math.cos(ang) * rad,
      y,
      z: Math.sin(ang) * rad,
      r: isIce ? 0.86 : (isMint ? 0.68 : 1.0),
      g: isIce ? 0.95 : (isMint ? 0.96 : 0.91),
      b: isIce ? 1.0 : (isMint ? 0.86 : 0.64),
      size: 2.0 + Math.random() * 2.2,
      flag: 3
    };
  }

  /** 2. 圣诞雪人 ☃️ */
  function sampleSnowman(i, total) {
    const ratio = i / total;
    if (ratio < 0.35) {
      const sub = ratio / 0.35;
      if (sub < 0.08) {
        const idx = i % 2;
        const pt = randSphere(0.055);
        return { x: pt.x, y: -0.26 - idx * 0.22 + pt.y, z: 0.54 + pt.z * 0.4, r: 1.0, g: 0.84, b: 0.44 };
      }
      const pt = randShellSphere(0.58, 0.72);
      return { x: pt.x * 1.04, y: -0.46 + pt.y * 0.94, z: pt.z * 0.95, r: 0.92, g: 0.96, b: 1.0 };
    }
    if (ratio < 0.62) {
      const sub = (ratio - 0.35) / 0.27;
      if (sub < 0.12) {
        const t = Math.random();
        const rad = (1 - t) * 0.058 + 0.008;
        const a = Math.random() * Math.PI * 2;
        return { x: Math.cos(a) * rad + t * 0.08, y: 0.34 + Math.sin(a) * rad, z: 0.36 + t * 0.32, r: 1.0, g: 0.48, b: 0.14 };
      } else if (sub < 0.20) {
        const side = i % 2 === 0 ? -1 : 1;
        const pt = randSphere(0.036);
        return { x: side * 0.13 + pt.x, y: 0.45 + pt.y, z: 0.34 + pt.z * 0.4, r: 0.20, g: 0.30, b: 0.48 };
      } else if (sub < 0.28) {
        const side = i % 2 === 0 ? -1 : 1;
        const pt = randSphere(0.06);
        return { x: side * 0.21 + pt.x, y: 0.34 + pt.y * 0.7, z: 0.30 + pt.z * 0.4, r: 1.0, g: 0.55, b: 0.66 };
      }
      const pt = randShellSphere(0.39, 0.74);
      return { x: pt.x, y: 0.36 + pt.y * 0.94, z: pt.z * 0.95, r: 0.96, g: 0.98, b: 1.0 };
    }
    if (ratio < 0.75) {
      const sub = (ratio - 0.62) / 0.13;
      if (sub < 0.62) {
        const a = Math.random() * Math.PI * 2;
        const rMaj = 0.35, rMin = 0.075 * Math.sqrt(Math.random()), phi = Math.random() * Math.PI * 2;
        return { x: (rMaj + rMin * Math.cos(phi)) * Math.cos(a), y: 0.03 + rMin * Math.sin(phi), z: (rMaj + rMin * Math.cos(phi)) * Math.sin(a), r: 0.96, g: 0.18, b: 0.28 };
      }
      const t = Math.random();
      const isStripe = t > 0.65 && t < 0.78;
      return {
        x: 0.24 + t * 0.14 + (Math.random() - 0.5) * 0.11, y: 0.02 - t * 0.46, z: 0.30 + t * 0.08 + (Math.random() - 0.5) * 0.05,
        r: isStripe ? 1.0 : 0.96, g: isStripe ? 0.86 : 0.18, b: isStripe ? 0.46 : 0.28
      };
    }
    if (ratio < 0.87) {
      const sub = (ratio - 0.75) / 0.12;
      let lx = 0, ly = 0, lz = 0, r = 0.30, g = 0.36, b = 0.50;
      if (sub < 0.35) {
        const a = Math.random() * Math.PI * 2, rad = 0.22 + Math.random() * 0.24;
        lx = Math.cos(a) * rad; lz = Math.sin(a) * rad;
      } else {
        const h = Math.random(), a = Math.random() * Math.PI * 2, rad = (0.24 + h * 0.04) * (0.72 + 0.28 * Math.random());
        lx = Math.cos(a) * rad; ly = h * 0.42; lz = Math.sin(a) * rad;
        if (h < 0.26) {
          if (lz > 0.16 && Math.abs(lx) < 0.07) { r = 1.0; g = 0.86; b = 0.45; }
          else { r = 0.96; g = 0.20; b = 0.30; }
        }
      }
      const tilt = -0.18;
      return { x: lx * Math.cos(tilt) - ly * Math.sin(tilt) - 0.04, y: 0.70 + lx * Math.sin(tilt) + ly * Math.cos(tilt), z: lz, r, g, b };
    }
    if (ratio < 0.935) {
      const side = i % 2 === 0 ? 1 : -1;
      const t = Math.random();
      const isTwig = (i % 5 === 0) && t > 0.55;
      return {
        x: side * (0.48 + t * 0.44) + (Math.random() - 0.5) * 0.03,
        y: -0.22 + t * 0.38 + (isTwig ? (t - 0.55) * 0.36 : 0) + (Math.random() - 0.5) * 0.03,
        z: (Math.random() - 0.5) * 0.04, r: 0.86, g: 0.64, b: 0.42
      };
    }
    const a = Math.random() * Math.PI * 2, rad = 0.72 + Math.random() * 0.88;
    const isIce = i % 2 === 0;
    return { x: Math.cos(a) * rad, y: -1.05 + Math.random() * 2.30, z: Math.sin(a) * rad, r: isIce ? 0.84 : 1.0, g: isIce ? 0.95 : 0.90, b: isIce ? 1.0 : 0.62 };
  }

  /** 3A. 圣诞老人 · 挥手背礼袋版 🎅（金丝圆眼镜 + 举手挥舞 + 鼓鼓金色礼袋与拐杖糖） */
  function sampleSanta(i, total) {
    const ratio = i / total;

    // 1. 圣诞帽（向右飘垂 + 白绒帽檐 + 冬青小浆果 + 大绒球）
    if (ratio < 0.19) {
      const sub = ratio / 0.19;
      if (sub < 0.28) {
        const a = Math.random() * Math.PI * 2;
        const rMaj = 0.30, rMin = 0.078 * Math.pow(Math.random(), 0.45), phi = Math.random() * Math.PI * 2;
        return {
          x: -0.02 + (rMaj + rMin * Math.cos(phi)) * Math.cos(a),
          y: 0.56 + rMin * Math.sin(phi),
          z: 0.02 + (rMaj + rMin * Math.cos(phi)) * Math.sin(a),
          r: 0.99, g: 0.99, b: 1.0
        };
      }
      if (sub < 0.35) {
        // 帽檐左侧冬青叶 + 红浆果点缀
        if (i % 3 === 0) {
          const pt = randSphere(0.042);
          return { x: -0.23 + pt.x, y: 0.63 + pt.y, z: 0.24 + pt.z, r: 1.0, g: 0.22, b: 0.32 };
        }
        const t = Math.random(), side = (i % 2 === 0) ? 1 : -1;
        return {
          x: -0.25 - t * 0.12 + side * 0.03,
          y: 0.62 + side * (0.04 + t * 0.06),
          z: 0.23 + (Math.random() - 0.5) * 0.03,
          r: 0.18, g: 0.88, b: 0.55
        };
      }
      if (sub < 0.86) {
        const t = Math.random();
        const cx = -0.02 + Math.pow(t, 1.45) * 0.54;
        const cy = 0.60 + t * 0.62 - Math.pow(t, 2.5) * 0.32;
        const rad = (1 - t) * 0.29 + 0.024;
        const a = Math.random() * Math.PI * 2;
        const fill = 0.56 + 0.44 * Math.sqrt(Math.random());
        return {
          x: cx + Math.cos(a) * rad * fill,
          y: cy + (Math.random() - 0.5) * 0.035,
          z: 0.02 + Math.sin(a) * rad * fill * 0.9,
          r: 0.98, g: 0.16 + t * 0.08, b: 0.25
        };
      }
      const pt = randSphere(0.11);
      return { x: 0.54 + pt.x, y: 0.89 + pt.y, z: 0.06 + pt.z, r: 1.0, g: 0.99, b: 1.0 };
    }

    // 2. 脸庞 + 金丝圆眼镜 + 亮晶晶眼睛 + 圆红鼻 + 红晕脸颊
    if (ratio < 0.32) {
      const sub = (ratio - 0.19) / 0.13;
      if (sub < 0.22) {
        // 招牌金丝圆眼镜框 + 鼻梁横杠
        if (i % 9 === 0) {
          const t = (Math.random() - 0.5) * 0.08;
          return { x: t, y: 0.41 + (Math.random() - 0.5) * 0.012, z: 0.295, r: 1.0, g: 0.88, b: 0.44 };
        }
        const side = i % 2 === 0 ? -1 : 1;
        const a = Math.random() * Math.PI * 2;
        const gr = 0.068 + (Math.random() - 0.5) * 0.01;
        return {
          x: side * 0.11 + Math.cos(a) * gr,
          y: 0.405 + Math.sin(a) * gr,
          z: 0.285 + (Math.random() - 0.5) * 0.012,
          r: 1.0, g: 0.86, b: 0.42
        };
      }
      if (sub < 0.32) {
        // 眼镜内亮晶晶笑眼
        const side = i % 2 === 0 ? -1 : 1;
        const t = (Math.random() - 0.5) * Math.PI * 0.8;
        return {
          x: side * 0.11 + Math.sin(t) * 0.032,
          y: 0.405 + Math.cos(t) * 0.022,
          z: 0.278,
          r: 0.82, g: 0.95, b: 1.0
        };
      }
      if (sub < 0.44) {
        // 圆润小樱桃红鼻子
        const pt = randSphere(0.052);
        return { x: pt.x, y: 0.325 + pt.y, z: 0.31 + pt.z * 0.8, r: 1.0, g: 0.36, b: 0.44 };
      }
      if (sub < 0.56) {
        // 温暖腮红
        const side = i % 2 === 0 ? -1 : 1;
        const pt = randSphere(0.06);
        return { x: side * 0.18 + pt.x, y: 0.30 + pt.y * 0.65, z: 0.24 + pt.z * 0.45, r: 1.0, g: 0.52, b: 0.62 };
      }
      const pt = randShellSphere(0.28, 0.72);
      return { x: pt.x, y: 0.36 + pt.y * 0.88, z: pt.z * 0.92, r: 1.0, g: 0.83, b: 0.72 };
    }

    // 3. 蓬松八字胡 + 云朵大白胡子
    if (ratio < 0.51) {
      const sub = (ratio - 0.32) / 0.19;
      if (sub < 0.24) {
        const side = i % 2 === 0 ? -1 : 1;
        const t = Math.random();
        const rad = 0.052 * (1 - t * 0.42);
        const a = Math.random() * Math.PI * 2;
        return {
          x: side * (0.03 + t * 0.22) + Math.cos(a) * rad * 0.4,
          y: 0.26 - Math.sin(t * Math.PI) * 0.04 + t * 0.035 + Math.sin(a) * rad,
          z: 0.295 - t * 0.05 + (Math.random() - 0.5) * 0.04,
          r: 1.0, g: 0.99, b: 1.0
        };
      }
      const t = Math.random();
      const width = (1 - Math.pow(t, 1.32)) * 0.35 + 0.05;
      const ang = (Math.random() - 0.5) * Math.PI * 1.08;
      const fill = 0.46 + 0.54 * Math.sqrt(Math.random());
      return {
        x: Math.sin(ang) * width * fill,
        y: 0.25 - t * 0.48,
        z: Math.cos(ang) * (0.24 * (1 - t * 0.42)) * fill + 0.15,
        r: 0.96, g: 0.98, b: 1.0
      };
    }

    // 4. 圣诞红大衣 + 立体金框皮带扣 + 白绒滚边 + 一双小雪地靴
    if (ratio < 0.74) {
      const sub = (ratio - 0.51) / 0.23;
      if (sub < 0.11) {
        // 下摆蓬松白绒边
        const a = Math.random() * Math.PI * 2, rad = 0.50 + (Math.random() - 0.5) * 0.07;
        return {
          x: Math.cos(a) * rad,
          y: -0.76 + (Math.random() - 0.5) * 0.10,
          z: Math.sin(a) * rad * 0.85,
          r: 0.98, g: 0.99, b: 1.0
        };
      }
      if (sub < 0.22) {
        // 一双小靴子
        const side = i % 2 === 0 ? -1 : 1;
        const h = Math.random();
        const a = Math.random() * Math.PI * 2;
        const rad = (0.11 + (1 - h) * 0.035) * (0.65 + 0.35 * Math.random());
        const isTrim = h > 0.78;
        return {
          x: side * 0.19 + Math.cos(a) * rad,
          y: -0.99 + h * 0.20,
          z: 0.05 + (1 - h) * 0.06 + Math.sin(a) * rad,
          r: isTrim ? 1.0 : 0.32,
          g: isTrim ? 0.88 : 0.38,
          b: isTrim ? 0.48 : 0.56
        };
      }
      if (sub < 0.31) {
        // 明确闪耀的空心金色方形皮带扣！
        const edge = i % 4;
        const u = (Math.random() - 0.5) * 2;
        let bx = 0, by = 0;
        if (edge === 0)      { bx = u * 0.13; by = -0.31; }
        else if (edge === 1) { bx = u * 0.13; by = -0.45; }
        else if (edge === 2) { bx = -0.13;    by = -0.38 + u * 0.07; }
        else                 { bx = 0.13;     by = -0.38 + u * 0.07; }
        return {
          x: bx + (Math.random() - 0.5) * 0.02,
          y: by + (Math.random() - 0.5) * 0.02,
          z: 0.45 + (Math.random() - 0.5) * 0.02,
          r: 1.0, g: 0.90, b: 0.40
        };
      }
      const h = Math.random();
      const y = -0.75 + h * 0.92;
      const bodyR = 0.49 - h * 0.14 + Math.sin(h * Math.PI) * 0.11;
      const ang = Math.random() * Math.PI * 2;
      const fill = 0.65 + 0.35 * Math.sqrt(Math.random());
      const x = Math.cos(ang) * bodyR * fill;
      const z = Math.sin(ang) * bodyR * fill * 0.84;
      const isBelt = y > -0.46 && y < -0.30;
      const isWhiteTrim = !isBelt && z > 0.24 && Math.abs(x) < 0.055;
      let r = 0.96, g = 0.16, b = 0.25;
      if (isBelt) { r = 0.26; g = 0.32; b = 0.48; }
      else if (isWhiteTrim) { r = 0.99; g: 0.99; b = 1.0; }
      return { x, y, z, r, g, b };
    }

    // 5. 高举挥手的左臂 + 白绒袖口 + 红手套 + 问候星光
    if (ratio < 0.83) {
      const sub = (ratio - 0.74) / 0.09;
      if (sub < 0.60) {
        const t = Math.random();
        const ax = -0.34 - t * 0.38;
        const ay = 0.02 + t * 0.38 - Math.sin(t * Math.PI) * 0.04;
        const az = 0.05 + t * 0.10;
        const rad = 0.095 - t * 0.02;
        const a = Math.random() * Math.PI * 2;
        return {
          x: ax + Math.cos(a) * rad * 0.55,
          y: ay + Math.sin(a) * rad,
          z: az + Math.cos(a) * rad * 0.8,
          r: 0.96, g: 0.16, b: 0.25
        };
      }
      if (sub < 0.76) {
        const pt = randSphere(0.088);
        return { x: -0.71 + pt.x, y: 0.38 + pt.y, z: 0.15 + pt.z, r: 0.99, g: 0.99, b: 1.0 };
      }
      if (sub < 0.92) {
        const pt = randSphere(0.095);
        return { x: -0.78 + pt.x * 0.95, y: 0.50 + pt.y * 1.12, z: 0.17 + pt.z * 0.7, r: 0.98, g: 0.22, b: 0.30 };
      }
      // 挥手上方俏皮金色星光弧线
      const arc = (i % 2 === 0) ? 0.16 : 0.24;
      const a = 0.6 + Math.random() * 1.7;
      return {
        x: -0.78 + Math.cos(a) * arc,
        y: 0.52 + Math.sin(a) * arc,
        z: 0.18 + (Math.random() - 0.5) * 0.04,
        r: 1.0, g: 0.90, b: 0.52
      };
    }

    // 6. 右臂背起鼓鼓的金色圣诞大礼袋 + 露出的红白拐杖糖！
    if (ratio < 0.935) {
      const sub = (ratio - 0.83) / 0.105;
      if (sub < 0.16) {
        // 右手臂扶住礼袋口
        const t = Math.random();
        const a = Math.random() * Math.PI * 2, rad = 0.082;
        return {
          x: 0.32 + t * 0.20 + Math.cos(a) * rad * 0.5,
          y: 0.04 + t * 0.22 + Math.sin(a) * rad,
          z: 0.04 + Math.cos(a) * rad * 0.8,
          r: 0.96, g: 0.16, b: 0.25
        };
      }
      if (sub < 0.74) {
        // 鼓鼓的焦糖金色大礼袋
        const pt = randShellSphere(1.0, 0.72);
        const isCinch = pt.y > 0.72;
        return {
          x: 0.62 + pt.x * 0.33,
          y: -0.14 + pt.y * 0.42,
          z: -0.04 + pt.z * 0.28,
          r: isCinch ? 1.0 : 0.96,
          g: isCinch ? 0.24 : 0.72,
          b: isCinch ? 0.34 : 0.34
        };
      }
      if (sub < 0.84) {
        // 礼袋口红金束带蝴蝶结
        const a = Math.random() * Math.PI * 2, rad = 0.13 + Math.random() * 0.05;
        return {
          x: 0.56 + Math.cos(a) * rad,
          y: 0.27 + (Math.random() - 0.5) * 0.045,
          z: -0.02 + Math.sin(a) * rad,
          r: 1.0, g: 0.86, b: 0.44
        };
      }
      // 礼袋顶探出的红白条纹拐杖糖！
      const t = Math.random();
      let cx, cy;
      if (t < 0.65) {
        const u = t / 0.65;
        cx = 0.60 + u * 0.10;
        cy = 0.28 + u * 0.34;
      } else {
        const u = (t - 0.65) / 0.35;
        const ang = Math.PI - u * Math.PI * 1.15;
        cx = 0.79 + Math.cos(ang) * 0.095;
        cy = 0.62 + Math.sin(ang) * 0.095;
      }
      const stripe = Math.floor(t * 14) % 2 === 0;
      const pt = randSphere(0.032);
      return {
        x: cx + pt.x, y: cy + pt.y, z: 0.02 + pt.z,
        r: stripe ? 1.0 : 1.0,
        g: stripe ? 0.20 : 0.98,
        b: stripe ? 0.30 : 1.0
      };
    }

    // 7. 环绕圣诞星尘光环（6.5% 漂浮微粒）
    const a = Math.random() * Math.PI * 2, rad = 0.76 + Math.random() * 0.86;
    const isIce = i % 3 === 0;
    return { x: Math.cos(a) * rad, y: -1.05 + Math.random() * 2.25, z: Math.sin(a) * rad, r: isIce ? 0.86 : 1.0, g: isIce ? 0.95 : 0.90, b: isIce ? 1.0 : 0.60 };
  }

  /** 3B. 圣诞老人 · 飞天驯鹿雪橇版 🛷🎅（红金雪橇 + 圣诞老人挥手拉星光缰绳 + 红鼻驯鹿跃空飞驰！） */
  function sampleSantaSleigh(i, total) {
    const ratio = i / total;

    // 辅助函数：整体微仰 8° 营造腾空飞翔的电影感
    const tiltFlight = (x, y, z, r, g, b) => {
      const ang = 0.13;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      return {
        x: x * ca - y * sa,
        y: x * sa + y * ca + 0.04,
        z, r, g, b
      };
    };

    // 1. 红金经典圣诞雪橇机身 + 卷曲双金滑板
    if (ratio < 0.31) {
      const sub = ratio / 0.31;
      if (sub < 0.28) {
        // 两条优雅卷头金色雪橇滑板
        const zSide = (i % 2 === 0) ? 0.16 : -0.16;
        const t = Math.random();
        let x, y;
        if (t < 0.78) {
          x = -0.98 + (t / 0.78) * 1.06;
          y = -0.44;
        } else {
          const u = (t - 0.78) / 0.22;
          const a = -Math.PI * 0.5 + u * Math.PI * 1.25;
          x = 0.08 + Math.cos(a) * 0.13;
          y = -0.31 + Math.sin(a) * 0.13;
        }
        return tiltFlight(
          x + (Math.random() - 0.5) * 0.02,
          y + (Math.random() - 0.5) * 0.022,
          zSide + (Math.random() - 0.5) * 0.022,
          1.0, 0.87, 0.44
        );
      }
      if (sub < 0.36) {
        // 滑板金色支撑立柱
        const zSide = (i % 2 === 0) ? 0.15 : -0.15;
        const colX = (i % 4 < 2) ? -0.72 : -0.22;
        const h = Math.random();
        return tiltFlight(
          colX + (Math.random() - 0.5) * 0.02,
          -0.44 + h * 0.20,
          zSide + (Math.random() - 0.5) * 0.02,
          1.0, 0.86, 0.46
        );
      }
      // 猩红雪橇车厢 + 顶缘金色雕花滚边
      const u = Math.random(); // 0=车尾靠背(-0.94), 1=车头翘尖(-0.02)
      const x = -0.94 + u * 0.92;
      const topCurve = (u < 0.24)
        ? 0.20 - Math.pow(u / 0.24, 1.4) * 0.24
        : (u < 0.78 ? -0.04 + Math.sin((u - 0.24) * 3.0) * 0.04 : -0.02 + Math.pow((u - 0.78) / 0.22, 1.4) * 0.22);
      const botCurve = -0.26 + Math.pow(Math.abs(u - 0.5) * 2, 2.4) * 0.08;
      const v = Math.random();
      const y = botCurve + v * (topCurve - botCurve);
      const side = (i % 2 === 0) ? 1 : -1;
      const halfZ = 0.18 * (0.85 + 0.15 * Math.sin(u * Math.PI));
      const z = (sub < 0.86) ? side * halfZ * (0.86 + 0.14 * Math.random()) : (Math.random() - 0.5) * halfZ * 2;
      const isGoldRim = v > 0.86 || v < 0.08;
      return tiltFlight(
        x, y, z,
        isGoldRim ? 1.0 : 0.96,
        isGoldRim ? 0.88 : 0.15,
        isGoldRim ? 0.45 : 0.24
      );
    }

    // 2. 坐在雪橇里开心挥手驾驭缰绳的圣诞老人
    if (ratio < 0.52) {
      const sub = (ratio - 0.31) / 0.21;
      if (sub < 0.28) {
        // 迎风向后飘扬的圣诞红帽 + 白檐 + 绒球
        if (sub < 0.07) {
          const a = Math.random() * Math.PI * 2, rMaj = 0.14, rMin = 0.04 * Math.random(), phi = Math.random() * Math.PI * 2;
          return tiltFlight(-0.42 + (rMaj + rMin * Math.cos(phi)) * Math.cos(a), 0.44 + rMin * Math.sin(phi), (rMaj + rMin * Math.cos(phi)) * Math.sin(a), 0.99, 0.99, 1.0);
        }
        if (sub > 0.24) {
          const pt = randSphere(0.062);
          return tiltFlight(-0.74 + pt.x, 0.62 + pt.y, pt.z, 1.0, 0.99, 1.0);
        }
        const t = Math.random();
        const cx = -0.42 - t * 0.31;
        const cy = 0.46 + Math.sin(t * Math.PI * 0.8) * 0.22 + t * 0.15;
        const rad = (1 - t) * 0.14 + 0.018, a = Math.random() * Math.PI * 2;
        return tiltFlight(cx + Math.cos(a) * rad * 0.7, cy + Math.sin(a) * rad, Math.sin(a + 1.2) * rad * 0.8, 0.98, 0.17, 0.26);
      }
      if (sub < 0.48) {
        // 侧颜圆脸 + 飘逸白胡子
        if (sub < 0.38) {
          const pt = randShellSphere(0.14, 0.7);
          return tiltFlight(-0.40 + pt.x, 0.32 + pt.y, pt.z, 1.0, 0.83, 0.72);
        }
        const t = Math.random();
        return tiltFlight(
          -0.30 - t * 0.14 + (Math.random() - 0.5) * 0.07,
          0.26 - t * 0.20 + (Math.random() - 0.5) * 0.05,
          (Math.random() - 0.5) * 0.14,
          0.98, 0.99, 1.0
        );
      }
      if (sub < 0.74) {
        // 圣诞红上身大衣
        const pt = randShellSphere(0.20, 0.65);
        return tiltFlight(-0.44 + pt.x * 0.95, 0.06 + pt.y * 1.05, pt.z * 0.85, 0.96, 0.16, 0.25);
      }
      if (sub < 0.88) {
        // 开心高举向夜空挥手的手臂 + 小手套
        const t = Math.random();
        const isGlove = t > 0.78;
        const pt = randSphere(isGlove ? 0.055 : 0.045);
        return tiltFlight(
          -0.46 + t * 0.12 + pt.x,
          0.16 + t * 0.38 + pt.y,
          0.12 + pt.z,
          isGlove ? 1.0 : 0.96,
          isGlove ? 0.96 : 0.18,
          isGlove ? 0.92 : 0.26
        );
      }
      // 前伸握住金色缰绳的手臂
      const t = Math.random();
      const pt = randSphere(0.042);
      return tiltFlight(-0.34 + t * 0.22 + pt.x, 0.12 + t * 0.10 + pt.y, 0.05 + pt.z, 0.96, 0.18, 0.26);
    }

    // 3. 雪橇后座满载溢出的金色礼物袋 & 彩宝礼盒星光
    if (ratio < 0.63) {
      const sub = (ratio - 0.52) / 0.11;
      if (sub < 0.72) {
        const pt = randShellSphere(0.21, 0.68);
        return tiltFlight(-0.72 + pt.x * 0.95, 0.14 + pt.y * 1.15, pt.z * 0.82, 0.96, 0.72, 0.34);
      }
      // 礼袋顶闪耀绿松/红宝/金星小礼物点缀
      const idx = i % 3;
      const pt = randSphere(0.085);
      const ox = idx === 0 ? -0.78 : (idx === 1 ? -0.66 : -0.72);
      const oy = idx === 0 ? 0.34 : (idx === 1 ? 0.36 : 0.40);
      return tiltFlight(
        ox + pt.x, oy + pt.y, pt.z,
        idx === 0 ? 0.20 : 1.0,
        idx === 0 ? 0.88 : (idx === 1 ? 0.86 : 0.28),
        idx === 0 ? 0.58 : (idx === 1 ? 0.44 : 0.42)
      );
    }

    // 4. 前方腾空跃起的红鼻驯鹿鲁道夫 + 金色星光缰绳！
    if (ratio < 0.90) {
      const sub = (ratio - 0.63) / 0.27;
      if (sub < 0.14) {
        // 两条优雅下垂弧线的星光金缰绳（从圣诞老人手心连到驯鹿项圈）
        const t = Math.random();
        const zOff = (i % 2 === 0) ? 0.07 : -0.07;
        const rx = -0.14 + t * 0.86;
        const ry = 0.22 + t * 0.06 - Math.sin(t * Math.PI) * 0.12;
        return tiltFlight(
          rx, ry + (Math.random() - 0.5) * 0.012, zOff,
          1.0, 0.90, 0.52
        );
      }
      if (sub < 0.46) {
        // 驯鹿矫健身躯 + 暖白肚皮 + 小绒尾
        if (sub > 0.42) {
          const pt = randSphere(0.048);
          return tiltFlight(0.27 + pt.x, 0.12 + pt.y, pt.z, 0.98, 0.96, 0.92);
        }
        const t = Math.random();
        const a = Math.random() * Math.PI * 2;
        const rad = 0.125 + Math.sin(t * Math.PI) * 0.032;
        const fill = 0.65 + 0.35 * Math.sqrt(Math.random());
        const yOff = Math.sin(a) * rad * fill;
        const isBelly = yOff < -0.06;
        return tiltFlight(
          0.32 + t * 0.42,
          0.06 + yOff * 0.92,
          Math.cos(a) * rad * fill * 0.78,
          isBelly ? 0.98 : 0.88,
          isBelly ? 0.88 : 0.60,
          isBelly ? 0.74 : 0.34
        );
      }
      if (sub < 0.64) {
        // 昂扬脖颈 + 麋鹿头 + 鲜红发亮鲁道夫鼻子 + 红铃铛项圈
        if (sub < 0.50) {
          const pt = randSphere(0.046);
          return tiltFlight(0.95 + pt.x, 0.34 + pt.y, pt.z, 1.0, 0.16, 0.24);
        }
        if (sub < 0.55) {
          const a = Math.random() * Math.PI * 2;
          return tiltFlight(0.73 + Math.cos(a) * 0.04, 0.22 + Math.sin(a) * 0.08, Math.sin(a) * 0.09, 0.98, 0.18, 0.28);
        }
        if (sub < 0.60) {
          const pt = randShellSphere(0.11, 0.72);
          return tiltFlight(0.83 + pt.x * 1.15, 0.36 + pt.y * 0.82, pt.z * 0.78, 0.90, 0.62, 0.36);
        }
        const t = Math.random(), a = Math.random() * Math.PI * 2, rad = 0.072;
        return tiltFlight(0.68 + t * 0.13 + Math.cos(a) * rad * 0.5, 0.12 + t * 0.22, Math.sin(a) * rad, 0.86, 0.58, 0.34);
      }
      if (sub < 0.78) {
        // 闪耀金色鹿角（左右对称双分叉）
        const zSide = (i % 2 === 0) ? 0.06 : -0.06;
        const t = Math.random();
        let ax, ay;
        if (i % 3 === 0) {
          ax = 0.79 - t * 0.16;
          ay = 0.44 + t * 0.30;
        } else if (i % 3 === 1) {
          ax = 0.72 + t * 0.14;
          ay = 0.56 + t * 0.18;
        } else {
          ax = 0.76 - t * 0.04;
          ay = 0.52 + t * 0.22;
        }
        return tiltFlight(
          ax + (Math.random() - 0.5) * 0.018,
          ay + (Math.random() - 0.5) * 0.018,
          zSide + (Math.random() - 0.5) * 0.025,
          1.0, 0.88, 0.48
        );
      }
      // 四条飞奔跃空的麋鹿长腿！
      const leg = i % 4;
      const t = Math.random();
      const zOff = (leg % 2 === 0) ? 0.07 : -0.07;
      let lx, ly;
      if (leg < 2) {
        // 前腿向前腾跃屈膝
        lx = 0.68 + t * (leg === 0 ? 0.24 : 0.16);
        ly = -0.02 - t * 0.14 + Math.sin(t * Math.PI) * 0.09;
      } else {
        // 后腿向后潇洒蹬出
        lx = 0.34 - t * (leg === 2 ? 0.22 : 0.15);
        ly = -0.02 - t * 0.26;
      }
      return tiltFlight(
        lx + (Math.random() - 0.5) * 0.022,
        ly + (Math.random() - 0.5) * 0.022,
        zOff + (Math.random() - 0.5) * 0.02,
        0.86, 0.58, 0.34
      );
    }

    // 5. 梦幻金银星尘飞行尾迹（0.90..0.935）+ 漫天环绕漂浮星尘（0.935..1.00）
    if (ratio < 0.935) {
      const t = Math.random();
      const strand = i % 2;
      const tx = 0.86 - t * 1.98;
      const ty = -0.42 - Math.pow(t, 1.35) * 0.34 + Math.sin(t * 7.5 + strand * 2.2) * 0.055;
      const isIce = (i % 5 === 0);
      return tiltFlight(
        tx, ty + (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.26,
        isIce ? 0.78 : 1.0,
        isIce ? 0.94 : 0.88,
        isIce ? 1.0 : 0.54
      );
    }
    const a = Math.random() * Math.PI * 2, rad = 0.76 + Math.random() * 0.88;
    const isIce = i % 3 === 0;
    return { x: Math.cos(a) * rad, y: -0.95 + Math.random() * 2.05, z: Math.sin(a) * rad, r: isIce ? 0.84 : 1.0, g: isIce ? 0.95 : 0.90, b: isIce ? 1.0 : 0.60 };
  }

  /** 3C. 圣诞老人 · 捧星光爱心浪漫版 💝🎅（双手捧起立体粉金粒子爱心 + 左歪绒帽 + 漂浮星心彩蛋！） */
  function sampleSantaHeart(i, total) {
    const ratio = i / total;

    // 1. 胸前双手捧起的璀璨 3D 立体粉金大爱心！（最吸睛浪漫核心！）
    if (ratio < 0.29) {
      const t = Math.random() * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3) / 16;
      const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
      const shell = 0.26 + 0.74 * Math.pow(Math.random(), 0.56);
      const isRim = shell > 0.93;
      const zThick = Math.sqrt(Math.max(0.02, 1 - shell * shell * 0.72)) * (Math.random() - 0.5) * 0.28;
      return {
        x: hx * 0.38 * shell,
        y: -0.17 + hy * 0.35 * shell,
        z: 0.40 + zThick,
        r: 1.0,
        g: isRim ? 0.80 : (0.18 + (1 - shell) * 0.16),
        b: isRim ? 0.52 : (0.38 + (1 - shell) * 0.18)
      };
    }

    // 2. 向左俏皮歪斜的绒边圣诞帽 + 绒球
    if (ratio < 0.45) {
      const sub = (ratio - 0.29) / 0.16;
      if (sub < 0.28) {
        const a = Math.random() * Math.PI * 2, rMaj = 0.31, rMin = 0.08 * Math.pow(Math.random(), 0.45), phi = Math.random() * Math.PI * 2;
        return {
          x: 0.02 + (rMaj + rMin * Math.cos(phi)) * Math.cos(a),
          y: 0.57 + rMin * Math.sin(phi),
          z: (rMaj + rMin * Math.cos(phi)) * Math.sin(a),
          r: 0.99, g: 0.99, b: 1.0
        };
      }
      if (sub < 0.86) {
        const t = Math.random();
        const cx = 0.02 - Math.pow(t, 1.45) * 0.52;
        const cy = 0.60 + t * 0.60 - Math.pow(t, 2.5) * 0.30;
        const rad = (1 - t) * 0.30 + 0.025, a = Math.random() * Math.PI * 2, fill = 0.56 + 0.44 * Math.sqrt(Math.random());
        return {
          x: cx + Math.cos(a) * rad * fill,
          y: cy + (Math.random() - 0.5) * 0.035,
          z: Math.sin(a) * rad * fill * 0.9,
          r: 0.98, g: 0.17 + t * 0.07, b: 0.27
        };
      }
      const pt = randSphere(0.115);
      return { x: -0.52 + pt.x, y: 0.88 + pt.y, z: 0.04 + pt.z, r: 1.0, g: 0.99, b: 1.0 };
    }

    // 3. 温暖笑眯眯圆脸 + 金丝圆眼镜 + 腮红 + 蓬松白胡子
    if (ratio < 0.64) {
      const sub = (ratio - 0.45) / 0.19;
      if (sub < 0.16) {
        // 金丝圆眼镜 + 双眼弯弯笑眼
        const side = i % 2 === 0 ? -1 : 1;
        if (i % 5 < 2) {
          const u = (Math.random() - 0.5) * Math.PI * 0.9;
          return { x: side * 0.115 + Math.sin(u) * 0.036, y: 0.41 + Math.cos(u) * 0.024, z: 0.30, r: 1.0, g: 0.96, b: 0.86 };
        }
        const a = Math.random() * Math.PI * 2, gr = 0.068;
        return { x: side * 0.115 + Math.cos(a) * gr, y: 0.41 + Math.sin(a) * gr, z: 0.295, r: 1.0, g: 0.88, b: 0.45 };
      }
      if (sub < 0.26) {
        const side = i % 2 === 0 ? -1 : 1, pt = randSphere(0.066);
        return { x: side * 0.20 + pt.x, y: 0.32 + pt.y * 0.65, z: 0.25 + pt.z * 0.45, r: 1.0, g: 0.48, b: 0.60 };
      }
      if (sub < 0.34) {
        const pt = randSphere(0.052);
        return { x: pt.x, y: 0.335 + pt.y, z: 0.32 + pt.z * 0.75, r: 1.0, g: 0.36, b: 0.46 };
      }
      if (sub < 0.60) {
        const pt = randShellSphere(0.30, 0.72);
        return { x: pt.x, y: 0.37 + pt.y * 0.88, z: pt.z * 0.92, r: 1.0, g: 0.84, b: 0.74 };
      }
      // 软糯白胡子环绕下巴
      const t = Math.random();
      const width = (1 - Math.pow(t, 1.4)) * 0.34 + 0.06;
      const ang = (Math.random() - 0.5) * Math.PI * 1.12;
      const fill = 0.5 + 0.5 * Math.sqrt(Math.random());
      return {
        x: Math.sin(ang) * width * fill,
        y: 0.26 - t * 0.24,
        z: Math.cos(ang) * 0.23 * fill + 0.14,
        r: 0.98, g: 0.99, b: 1.0
      };
    }

    // 4. 圆滚滚圣诞红大衣 + 双手向前温柔合捧爱心 + 白绒手套 + 小靴子
    if (ratio < 0.88) {
      const sub = (ratio - 0.64) / 0.24;
      if (sub < 0.24) {
        // 左右双臂向前环抱爱心 + 暖白绒袖口与手套
        const side = i % 2 === 0 ? -1 : 1;
        const t = Math.random();
        const isMitten = t > 0.78;
        const isCuff = t > 0.66 && t <= 0.78;
        const ax = side * (0.44 - Math.pow(t, 1.2) * 0.18);
        const ay = 0.02 - t * 0.22;
        const az = 0.02 + t * 0.36;
        const rad = isMitten ? 0.088 : (isCuff ? 0.095 : 0.082);
        const pt = randSphere(rad);
        return {
          x: ax + pt.x, y: ay + pt.y, z: az + pt.z,
          r: (isCuff || isMitten) ? 1.0 : 0.96,
          g: isCuff ? 0.99 : (isMitten ? 0.88 : 0.16),
          b: isCuff ? 1.0 : (isMitten ? 0.72 : 0.26)
        };
      }
      if (sub < 0.36) {
        const a = Math.random() * Math.PI * 2, rad = 0.50 + (Math.random() - 0.5) * 0.07;
        return { x: Math.cos(a) * rad, y: -0.78 + (Math.random() - 0.5) * 0.10, z: Math.sin(a) * rad * 0.86, r: 0.99, g: 0.99, b: 1.0 };
      }
      if (sub < 0.46) {
        const side = i % 2 === 0 ? -1 : 1, h = Math.random(), a = Math.random() * Math.PI * 2, rad = 0.12 * (0.65 + 0.35 * Math.random());
        return {
          x: side * 0.19 + Math.cos(a) * rad,
          y: -0.99 + h * 0.19,
          z: 0.05 + Math.sin(a) * rad,
          r: h > 0.78 ? 1.0 : 0.34,
          g: h > 0.78 ? 0.88 : 0.40,
          b: h > 0.78 ? 0.52 : 0.58
        };
      }
      const h = Math.random(), y = -0.76 + h * 0.92;
      const bodyR = 0.50 - h * 0.14 + Math.sin(h * Math.PI) * 0.11;
      const ang = Math.random() * Math.PI * 2, fill = 0.65 + 0.35 * Math.sqrt(Math.random());
      return {
        x: Math.cos(ang) * bodyR * fill,
        y,
        z: Math.sin(ang) * bodyR * fill * 0.82,
        r: 1.0, g: 0.20, b: 0.30
      };
    }

    // 5. 空中飘浮的 3 颗浪漫迷你粉金小爱心（0.88..0.935）+ 环绕漂浮星尘（0.935..1.00）
    if (ratio < 0.935) {
      const which = i % 3;
      const centers = [
        { cx: 0.64, cy: 0.54, cz: 0.16, sc: 0.13 },
        { cx: -0.68, cy: 0.34, cz: 0.14, sc: 0.11 },
        { cx: 0.52, cy: 0.88, cz: 0.06, sc: 0.095 }
      ];
      const c = centers[which];
      const t = Math.random() * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3) / 16;
      const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
      const f = 0.55 + 0.45 * Math.random();
      return {
        x: c.cx + hx * c.sc * f,
        y: c.cy + hy * c.sc * f,
        z: c.cz + (Math.random() - 0.5) * 0.04,
        r: 1.0, g: which === 2 ? 0.86 : 0.48, b: which === 2 ? 0.56 : 0.68
      };
    }
    const a = Math.random() * Math.PI * 2, rad = 0.72 + Math.random() * 0.88;
    const isPink = i % 3 === 0;
    return { x: Math.cos(a) * rad, y: -1.00 + Math.random() * 2.25, z: Math.sin(a) * rad, r: 1.0, g: isPink ? 0.68 : 0.88, b: isPink ? 0.80 : 0.62 };
  }

  /** 1B. 圣诞树 · 极光冰晶雪树版 ❄️🎄（冰雪蓝银白螺旋雪枝 + 垂挂水晶冰凌 + 六角雪晶顶星） */
  function sampleTreeAurora(i, total) {
    const ratio = i / total;

    // 树顶六角冰雪水晶星（3D 十字交错）
    if (ratio < 0.055) {
      const arm = i % 6;
      const a = (arm * Math.PI) / 3 + Math.PI / 2;
      const t = Math.random();
      const cross = (i % 12 < 6);
      const len = 0.21 * t;
      const side = (Math.random() - 0.5) * 0.028 * (1 - t * 0.6);
      const lx = Math.cos(a) * len - Math.sin(a) * side;
      const ly = Math.sin(a) * len + Math.cos(a) * side;
      return {
        x: cross ? lx : lx * 0.35,
        y: 1.24 + ly,
        z: cross ? (Math.random() - 0.5) * 0.05 : lx * 0.85,
        r: 0.86 + t * 0.14, g: 0.96, b: 1.0
      };
    }

    // 冰晶雪冠主体（6 层优雅下垂弧形雪松 + 冰蓝/银白/极光浅紫渐变，树尖控亮不过曝！）
    if (ratio < 0.68) {
      const h = 1 - Math.pow(Math.random(), 0.62);
      const tiers = 6;
      const tierFloat = (1 - h) * tiers;
      const tierIdx = Math.floor(tierFloat);
      const tierPos = tierFloat - tierIdx;
      const ang = Math.random() * Math.PI * 2;
      const lobes = 6;
      const scallop = 0.85 + 0.15 * Math.cos(ang * lobes + tierIdx * 0.55);
      const flare = 0.64 + 0.42 * Math.pow(tierPos, 0.75);
      const maxR = (0.03 + Math.pow(1 - h, 0.88) * 0.94) * flare * scallop;
      const fill = 0.42 + 0.58 * Math.pow(Math.random(), 0.40);
      const rad = maxR * fill;
      const droop = -Math.pow(fill, 1.9) * (0.07 + (1 - h) * 0.05);

      const tipGuard = h > 0.74 ? (1.0 - (h - 0.74) * 1.1) : 1.0;
      const auroraWave = 0.5 + 0.5 * Math.sin(h * 5.2 + ang * 1.5);
      const isWhiteFrost = fill > 0.90;
      let r = (isWhiteFrost ? 0.90 : (0.30 + auroraWave * 0.34)) * tipGuard;
      let g = (isWhiteFrost ? 0.96 : (0.74 + (1 - auroraWave) * 0.18)) * tipGuard;
      let b = 1.0 * tipGuard;
      return { x: Math.cos(ang) * rad, y: -1.04 + h * 2.18 + droop, z: Math.sin(ang) * rad, r, g, b };
    }

    // 垂挂在各层雪松枝尖的水晶冰棱 & 银蓝光珠（14%）
    if (ratio < 0.82) {
      const strand = i % 36;
      const tier = strand % 6;
      const hBase = 0.12 + ((5 - tier) / 6) * 0.76;
      const ang = strand * 2.399963;
      const rad = (0.04 + Math.pow(1 - hBase, 0.88) * 0.94) * 0.96;
      const drop = Math.random();
      const isPearl = drop > 0.78;
      return {
        x: Math.cos(ang) * rad + (Math.random() - 0.5) * (isPearl ? 0.045 : 0.015),
        y: -1.04 + hBase * 2.18 - drop * 0.17,
        z: Math.sin(ang) * rad + (Math.random() - 0.5) * (isPearl ? 0.045 : 0.015),
        r: isPearl ? 1.0 : 0.76,
        g: isPearl ? 0.98 : 0.94,
        b: 1.0
      };
    }

    // 双极光丝带环绕 + 底部冰晶星轮底座（0.82..0.935）+ 漫天环绕极光星尘（0.935..1.00）
    if (ratio < 0.935) {
      const sub = (ratio - 0.82) / 0.115;
      if (sub < 0.62) {
        const h = Math.random();
        const rad = 0.05 + Math.pow(1 - h, 0.88) * 0.98 + 0.05;
        const ang = h * Math.PI * 2 * 4.2 + (i % 2) * Math.PI;
        return {
          x: Math.cos(ang) * rad,
          y: -1.04 + h * 2.18 + (Math.random() - 0.5) * 0.02,
          z: Math.sin(ang) * rad,
          r: 0.72, g: 0.90, b: 1.0
        };
      }
      const a = Math.random() * Math.PI * 2, rad = 0.25 + Math.random() * 0.86;
      return { x: Math.cos(a) * rad, y: -1.14 + (Math.random() - 0.5) * 0.03, z: Math.sin(a) * rad, r: 0.78, g: 0.92, b: 1.0 };
    }
    const a = Math.random() * Math.PI * 2, rad = 0.58 + Math.random() * 1.12;
    const isGold = i % 3 === 0;
    return { x: Math.cos(a) * rad, y: -1.18 + Math.random() * 2.55, z: Math.sin(a) * rad, r: isGold ? 1.0 : 0.78, g: isGold ? 0.92 : 0.94, b: isGold ? 0.70 : 1.0 };
  }

  /** 1C. 圣诞树 · 香槟玫瑰金高定星光树 ✨🎄（建筑感双螺旋丝带光雕 + 玫瑰金珍珠球 + 光环底座） */
  function sampleTreeRose(i, total) {
    const ratio = i / total;

    // 树顶双层香槟金光芒星
    if (ratio < 0.06) {
      const arm = i % 8;
      const a = (arm * Math.PI) / 4;
      const len = (arm % 2 === 0 ? 0.22 : 0.13) * Math.pow(Math.random(), 0.65);
      const isCross = i % 16 < 8;
      return {
        x: isCross ? Math.cos(a) * len : (Math.random() - 0.5) * 0.04,
        y: 1.24 + Math.sin(a) * len,
        z: isCross ? (Math.random() - 0.5) * 0.04 : Math.cos(a) * len,
        r: 1.0, g: 0.92, b: 0.72
      };
    }

    // 优雅流光双螺旋丝带主体（58%，宽阔立体的高定光带如香槟金缎带盘旋而上，树尖细腻不过曝！）
    if (ratio < 0.64) {
      const ribbon = i % 3;
      const h = 1 - Math.pow(Math.random(), 0.62);
      const baseR = 0.03 + Math.pow(1 - h, 0.92) * 0.95;
      const bandWidth = (Math.random() - 0.5) * (0.12 + (1 - h) * 0.14);
      const ang = h * Math.PI * 2 * 3.8 + (ribbon * Math.PI * 2) / 3 + (Math.random() - 0.5) * 0.15;
      const thick = (Math.random() - 0.5) * 0.065;
      const rad = Math.max(0.02, baseR + thick);
      const isRose = ribbon === 1;
      const isEdge = Math.abs(bandWidth) > (0.08 + (1 - h) * 0.09);
      const tipGuard = h > 0.74 ? (1.0 - (h - 0.74) * 1.1) : 1.0;
      return {
        x: Math.cos(ang) * rad,
        y: -1.04 + h * 2.18 + bandWidth,
        z: Math.sin(ang) * rad,
        r: 1.0 * tipGuard,
        g: (isEdge ? 0.94 : (isRose ? 0.60 : 0.82)) * tipGuard,
        b: (isEdge ? 0.78 : (isRose ? 0.70 : 0.48)) * tipGuard
      };
    }

    // 树内悬浮香槟金/玫瑰粉珍珠光球（22%，38 颗立体珍珠浮于丝带间！）
    if (ratio < 0.86) {
      const pearlCount = 38;
      const pIdx = i % pearlCount;
      const h = 0.08 + ((pIdx + 0.5) / pearlCount) * 0.82;
      const ang = pIdx * 2.399963 + 0.25;
      const rad = (0.04 + Math.pow(1 - h, 0.92) * 0.88) * (0.76 + (pIdx % 3) * 0.12);
      const sp = randShellSphere(0.046, 0.5);
      const isBlush = pIdx % 3 === 0;
      const isIvory = pIdx % 3 === 1;
      return {
        x: Math.cos(ang) * rad + sp.x,
        y: -1.02 + h * 2.14 + sp.y,
        z: Math.sin(ang) * rad + sp.z,
        r: 1.0,
        g: isIvory ? 0.96 : (isBlush ? 0.56 : 0.86),
        b: isIvory ? 0.90 : (isBlush ? 0.68 : 0.46)
      };
    }

    // 浪漫分层金色光环底座（0.86..0.935）+ 漫天升腾玫瑰金漂浮星尘（0.935..1.00）
    if (ratio < 0.935) {
      const ring = i % 3;
      const rad = 0.42 + ring * 0.28 + (Math.random() - 0.5) * 0.04;
      const a = Math.random() * Math.PI * 2;
      return {
        x: Math.cos(a) * rad,
        y: -1.14 + (Math.random() - 0.5) * 0.025,
        z: Math.sin(a) * rad,
        r: 1.0, g: ring === 1 ? 0.68 : 0.86, b: ring === 1 ? 0.76 : 0.52
      };
    }
    const a = Math.random() * Math.PI * 2, rad = 0.56 + Math.random() * 1.12;
    const isBlush = i % 3 === 1;
    return { x: Math.cos(a) * rad, y: -1.16 + Math.random() * 2.52, z: Math.sin(a) * rad, r: 1.0, g: isBlush ? 0.74 : 0.90, b: isBlush ? 0.82 : 0.62 };
  }

  /** 3D. 圣诞老人 · 爬烟囱送礼惊喜版 🧱🎅（厚厚积雪砖石烟囱 + 探身挥舞星星灯笼的圣诞老人 + 拐杖糖与绿礼盒！） */
  function sampleSantaChimney(i, total) {
    const ratio = i / total;

    // 1. 立体 360° 圣诞红砖烟囱身（y: -1.00 .. -0.18，四面立体，转 360° 都超清晰！）
    if (ratio < 0.34) {
      const face = i % 4;
      const u = (Math.random() - 0.5) * 2; // -1..1
      const v = Math.random();             // 0..1
      const halfW = 0.42;
      const y = -1.00 + v * 0.80;
      const thick = (Math.random() - 0.5) * 0.05;
      let x = 0, z = 0;
      if (face === 0)      { x = u * halfW; z = halfW + thick; }
      else if (face === 1) { x = u * halfW; z = -halfW + thick; }
      else if (face === 2) { x = halfW + thick; z = u * halfW; }
      else                 { x = -halfW + thick; z = u * halfW; }

      // 清晰红砖纹理与暖白勾缝
      const row = Math.floor(v * 6);
      const isMortarY = Math.abs((v * 6) - Math.round(v * 6)) < 0.085;
      const brickShift = (row % 2 === 0) ? 0 : 0.5;
      const colVal = (u + 1) * 1.5 + brickShift;
      const isMortarX = Math.abs(colVal - Math.round(colVal)) < 0.08;
      const isMortar = isMortarY || isMortarX;
      return {
        x, y, z,
        r: isMortar ? 0.94 : 0.86,
        g: isMortar ? 0.88 : 0.32,
        b: isMortar ? 0.82 : 0.28
      };
    }

    // 2. 烟囱顶部厚实垂落的蓬松积雪檐口（y ≈ -0.16）
    if (ratio < 0.46) {
      const face = i % 4;
      const u = (Math.random() - 0.5) * 2;
      const lipW = 0.49;
      const drip = Math.sin((u + 1) * Math.PI * 2.5) * 0.045;
      const yOff = (Math.random() - 0.5) * 0.13 + drip * 0.5;
      let x = 0, z = 0;
      if (face === 0)      { x = u * lipW; z = lipW * (0.85 + Math.random() * 0.18); }
      else if (face === 1) { x = u * lipW; z = -lipW * (0.85 + Math.random() * 0.18); }
      else if (face === 2) { x = lipW * (0.85 + Math.random() * 0.18); z = u * lipW; }
      else                 { x = -lipW * (0.85 + Math.random() * 0.18); z = u * lipW; }
      return { x, y: -0.16 + yOff, z, r: 0.94, g: 0.98, b: 1.0 };
    }

    // 3. 从烟囱里探出半身的圣诞老人（红衣 + 大白胡子 + 暖脸金丝眼镜 + 经典歪绒帽！）
    if (ratio < 0.80) {
      const sub = (ratio - 0.46) / 0.34;
      if (sub < 0.24) {
        // 探出的圆润圣诞红上身 + 白绒前襟
        const h = Math.random();
        const y = -0.14 + h * 0.42;
        const rad = 0.33 - h * 0.05;
        const a = Math.random() * Math.PI * 2;
        const fill = 0.65 + 0.35 * Math.sqrt(Math.random());
        const x = Math.cos(a) * rad * fill - 0.04;
        const z = Math.sin(a) * rad * fill;
        const isTrim = z > 0.16 && Math.abs(x + 0.04) < 0.045;
        return { x, y, z, r: isTrim ? 1.0 : 0.96, g: isTrim ? 0.99 : 0.16, b: isTrim ? 1.0 : 0.25 };
      }
      if (sub < 0.44) {
        // 笑眯眯圆脸 + 金丝圆眼镜 + 红樱桃鼻 + 腮红
        if (sub < 0.29) {
          const side = i % 2 === 0 ? -1 : 1, a = Math.random() * Math.PI * 2;
          return { x: -0.04 + side * 0.095 + Math.cos(a) * 0.055, y: 0.45 + Math.sin(a) * 0.055, z: 0.23, r: 1.0, g: 0.88, b: 0.44 };
        }
        if (sub < 0.33) {
          const pt = randSphere(0.044);
          return { x: -0.04 + pt.x, y: 0.39 + pt.y, z: 0.25 + pt.z, r: 1.0, g: 0.36, b: 0.44 };
        }
        const pt = randShellSphere(0.23, 0.72);
        return { x: -0.04 + pt.x, y: 0.42 + pt.y * 0.9, z: pt.z * 0.92, r: 1.0, g: 0.84, b: 0.73 };
      }
      if (sub < 0.64) {
        // 蓬松雪白大胡子
        const t = Math.random();
        const width = (1 - Math.pow(t, 1.35)) * 0.29 + 0.04;
        const ang = (Math.random() - 0.5) * Math.PI * 1.1;
        const fill = 0.5 + 0.5 * Math.sqrt(Math.random());
        return {
          x: -0.04 + Math.sin(ang) * width * fill,
          y: 0.33 - t * 0.34,
          z: Math.cos(ang) * 0.20 * fill + 0.11,
          r: 0.98, g: 0.99, b: 1.0
        };
      }
      // 飘逸圣诞红帽 + 白绒檐 + 大白球
      if (sub < 0.73) {
        const a = Math.random() * Math.PI * 2, rMaj = 0.24, rMin = 0.065 * Math.sqrt(Math.random()), phi = Math.random() * Math.PI * 2;
        return { x: -0.04 + (rMaj + rMin * Math.cos(phi)) * Math.cos(a), y: 0.59 + rMin * Math.sin(phi), z: (rMaj + rMin * Math.cos(phi)) * Math.sin(a), r: 0.99, g: 0.99, b: 1.0 };
      }
      if (sub < 0.94) {
        const t = Math.random();
        const cx = -0.04 - Math.pow(t, 1.4) * 0.42;
        const cy = 0.62 + t * 0.52 - Math.pow(t, 2.4) * 0.24;
        const rad = (1 - t) * 0.24 + 0.02, a = Math.random() * Math.PI * 2, fill = 0.56 + 0.44 * Math.sqrt(Math.random());
        return { x: cx + Math.cos(a) * rad * fill, y: cy + (Math.random() - 0.5) * 0.03, z: Math.sin(a) * rad * fill * 0.9, r: 0.98, g: 0.17, b: 0.26 };
      }
      const pt = randSphere(0.095);
      return { x: -0.47 + pt.x, y: 0.89 + pt.y, z: 0.03 + pt.z, r: 1.0, g: 0.99, b: 1.0 };
    }

    // 4. 高举提着发光圣诞金灯笼的右手 + 拐杖糖（0.80..0.935）+ 漫天环绕星尘（0.935..1.00）
    if (ratio < 0.935) {
      const sub = (ratio - 0.80) / 0.135;
      if (sub < 0.36) {
        const t = Math.random();
        const pt = randSphere(t > 0.82 ? 0.068 : 0.062);
        const isCuff = t > 0.72 && t <= 0.84;
        return {
          x: 0.24 + t * 0.30 + pt.x,
          y: 0.14 + t * 0.42 + pt.y,
          z: 0.08 + pt.z,
          r: isCuff ? 1.0 : 0.96,
          g: isCuff ? 0.99 : 0.17,
          b: isCuff ? 1.0 : 0.26
        };
      }
      if (sub < 0.70) {
        const isFlame = i % 3 === 0;
        const pt = isFlame ? randSphere(0.075) : randShellSphere(0.125, 0.78);
        return {
          x: 0.58 + pt.x * 0.85,
          y: 0.40 + pt.y * 1.15,
          z: 0.12 + pt.z * 0.85,
          r: 1.0,
          g: isFlame ? 0.96 : 0.82,
          b: isFlame ? 0.72 : 0.36
        };
      }
      const t = Math.random();
      let cx, cy;
      if (t < 0.62) { cx = -0.34 - t * 0.08; cy = -0.10 + (t / 0.62) * 0.36; }
      else {
        const u = (t - 0.62) / 0.38;
        const ang = u * Math.PI * 1.15;
        cx = -0.49 + Math.cos(ang) * 0.085;
        cy = 0.26 + Math.sin(ang) * 0.085;
      }
      const stripe = Math.floor(t * 12) % 2 === 0;
      const pt = randSphere(0.028);
      return { x: cx + pt.x, y: cy + pt.y, z: 0.12 + pt.z, r: 1.0, g: stripe ? 0.20 : 0.98, b: stripe ? 0.30 : 1.0 };
    }
    const a = Math.random() * Math.PI * 2, rad = 0.74 + Math.random() * 0.86;
    const isSnow = i % 3 === 0;
    return { x: Math.cos(a) * rad, y: -1.00 + Math.random() * 2.25, z: Math.sin(a) * rad, r: isSnow ? 0.88 : 1.0, g: isSnow ? 0.96 : 0.90, b: isSnow ? 1.0 : 0.60 };
  }

  /** 4. 圣诞苹果糖 🍎 */
  function sampleCandyApple(i, total) {
    const ratio = i / total;
    if (ratio < 0.64) {
      const u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1);
      const sinV = Math.sin(v), cosV = Math.cos(v);
      const shoulder = 1.0 + 0.20 * Math.sin(v * 1.15) - 0.16 * Math.pow(Math.max(0, -cosV), 1.8);
      const dimpleTop = Math.exp(-Math.pow(v / 0.42, 2)) * 0.34;
      const dimpleBot = Math.exp(-Math.pow((Math.PI - v) / 0.38, 2)) * 0.22;
      const fill = 0.78 + 0.22 * Math.pow(Math.random(), 0.35);
      const rad = 0.76 * shoulder * fill;
      const x = rad * sinV * Math.cos(u), z = rad * sinV * Math.sin(u);
      const y = -0.22 + (0.72 * cosV - dimpleTop + dimpleBot) * fill;
      const dripEdge = 0.16 + 0.14 * Math.sin(u * 5.0 + 0.6) + 0.06 * Math.cos(u * 9.0);
      const isCaramel = y > dripEdge && fill > 0.85;
      const isGloss = (Math.hypot(x + 0.26, y - 0.06) + Math.abs(z - 0.66) * 0.8) < 0.24 && z > 0.45;
      let r = 0.96, g = 0.15, b = 0.26;
      if (isGloss) { r = 1.0; g = 0.96; b = 0.92; }
      else if (isCaramel) { r = 1.0; g = 0.78; b = 0.38; }
      else if (y < -0.55) { r = 0.78; g = 0.10; b = 0.20; }
      return { x, y, z, r, g, b };
    }
    if (ratio < 0.74) {
      const h = Math.random(), ang = Math.random() * Math.PI * 2, rad = 0.048 * Math.sqrt(Math.random());
      return { x: Math.cos(ang) * rad, y: 0.28 + h * 0.96, z: Math.sin(ang) * rad, r: 0.96, g: 0.80, b: 0.56 };
    }
    if (ratio < 0.87) {
      const sub = (ratio - 0.74) / 0.13;
      if (sub < 0.18) { const bIdx = i % 3, pt = randSphere(0.045); return { x: (bIdx - 1) * 0.075 + pt.x, y: 0.46 + (bIdx === 1 ? 0.05 : 0) + pt.y, z: 0.14 + pt.z, r: 1.0, g: 0.24, b: 0.34 }; }
      const side = i % 2 === 0 ? 1 : -1, t = Math.random(), wOff = (Math.random() - 0.5) * 2 * Math.sin(t * Math.PI) * 0.16;
      return { x: side * (0.06 + t * 0.50), y: 0.46 + Math.sin(t * Math.PI * 0.78) * 0.22 + wOff * 0.45, z: 0.05 + wOff * 0.85, r: 0.14, g: 0.86, b: 0.56 };
    }
    if (ratio < 0.935) {
      const side = i % 2 === 0 ? 1 : -1, theta = Math.random() * Math.PI * 2;
      return { x: side * (0.04 + Math.abs(Math.cos(theta)) * 0.24), y: 0.58 + Math.sin(theta) * 0.11 + (Math.random() - 0.5) * 0.03, z: 0.08 + 0.18 * Math.sin(theta * 0.5) * 0.35 + (Math.random() - 0.5) * 0.05, r: 1.0, g: 0.86, b: 0.48 };
    }
    const a = Math.random() * Math.PI * 2, rad = 0.78 + Math.random() * 0.82;
    const isRuby = i % 4 === 0;
    return { x: Math.cos(a) * rad, y: -1.00 + Math.random() * 2.25, z: Math.sin(a) * rad, r: 1.0, g: isRuby ? 0.52 : 0.90, b: isRuby ? 0.58 : 0.64 };
  }

  /** 5. 超逼真经典六角冰晶雪花 ❄️ */
  function sampleSnowflake(i, total) {
    const ratio = i / total;
    if (ratio < 0.18) {
      const sub = ratio / 0.18, seg = i % 6, a0 = (seg * Math.PI) / 3 + Math.PI / 6, a1 = a0 + Math.PI / 3, t = Math.random();
      if (sub < 0.45) {
        const rad = 0.21;
        return { x: (1 - t) * Math.cos(a0) * rad + t * Math.cos(a1) * rad + (Math.random() - 0.5) * 0.025, y: (1 - t) * Math.sin(a0) * rad + t * Math.sin(a1) * rad + (Math.random() - 0.5) * 0.025, z: (Math.random() - 0.5) * 0.045, r: 0.95, g: 0.98, b: 1.0 };
      } else if (sub < 0.82) {
        const rad = 0.38;
        return { x: (1 - t) * Math.cos(a0) * rad + t * Math.cos(a1) * rad + (Math.random() - 0.5) * 0.022, y: (1 - t) * Math.sin(a0) * rad + t * Math.sin(a1) * rad + (Math.random() - 0.5) * 0.022, z: (Math.random() - 0.5) * 0.04, r: 0.68, g: 0.91, b: 1.0 };
      }
      const pt = randSphere(0.11);
      return { x: pt.x, y: pt.y, z: pt.z * 0.4, r: 1.0, g: 0.96, b: 0.86 };
    }
    if (ratio < 0.935) {
      const arm = i % 6, baseAngle = (arm * Math.PI) / 3 + Math.PI / 2, cA = Math.cos(baseAngle), sA = Math.sin(baseAngle);
      const sub = (ratio - 0.18) / 0.755, side = (i % 12 < 6) ? 1 : -1;
      let lx = 0, ly = 0, isTip = false;
      if (sub < 0.28) { lx = 0.06 + Math.random() * 1.04; ly = (Math.random() - 0.5) * 0.052; }
      else if (sub < 0.54) { const t = Math.random(); lx = 0.36 + t * 0.21; ly = side * (t * 0.364) + (Math.random() - 0.5) * 0.032; }
      else if (sub < 0.76) { const t = Math.random(); lx = 0.64 + t * 0.17; ly = side * (t * 0.294) + (Math.random() - 0.5) * 0.028; }
      else if (sub < 0.90) { const t = Math.random(); lx = 0.86 + t * 0.10; ly = side * (t * 0.173) + (Math.random() - 0.5) * 0.024; isTip = true; }
      else { const u = Math.random(), v = (Math.random() - 0.5) * 2; lx = 1.02 + u * 0.16; ly = v * (1 - Math.abs(u - 0.5) * 2) * 0.085; isTip = true; }
      const glow = clamp(lx / 1.15, 0, 1);
      return { x: lx * cA - ly * sA, y: lx * sA + ly * cA, z: (Math.random() - 0.5) * 0.055, r: isTip ? 1.0 : (0.58 + glow * 0.42), g: isTip ? 0.99 : (0.86 + glow * 0.14), b: 1.0 };
    }
    const a = Math.random() * Math.PI * 2, rad = 0.62 + Math.random() * 1.02;
    const isGold = i % 4 === 0;
    return { x: Math.cos(a) * rad, y: -1.10 + Math.random() * 2.30, z: Math.sin(a) * rad, r: isGold ? 1.0 : 0.82, g: isGold ? 0.92 : 0.95, b: isGold ? 0.72 : 1.0 };
  }

  /** 6. 高定全身优雅腾跃圣诞驯鹿 🦌✨（参考北欧水晶圣诞麋鹿雕塑：矫健身姿 + 优雅抬蹄 + 红围巾金铃 + 皇冠多叉金鹿角，360°全立体绝美！） */
  function sampleReindeer(i, total) {
    const ratio = i / total;

    // 辅助：沿 3D 线段生成饱满圆柱体肢段（用于修长鹿腿、脖颈、精致鹿角）
    const limb = (x0, y0, z0, x1, y1, z1, r0, r1, rCol, gCol, bCol) => {
      const t = Math.random();
      const rad = (r0 + (r1 - r0) * t) * (0.62 + 0.38 * Math.sqrt(Math.random()));
      const a = Math.random() * Math.PI * 2;
      const b = Math.random() * Math.PI;
      return {
        x: x0 + (x1 - x0) * t + Math.sin(b) * Math.cos(a) * rad,
        y: y0 + (y1 - y0) * t + Math.cos(b) * rad * 0.75,
        z: z0 + (z1 - z0) * t + Math.sin(b) * Math.sin(a) * rad,
        r: rCol, g: gCol, b: bCol
      };
    };

    // 1. 皇冠般优雅对称的多叉金色大鹿角（23% — 最具辨识度的圣诞灵魂！）
    if (ratio < 0.23) {
      const zSide = (i % 2 === 0) ? 1 : -1;
      const branch = Math.floor(i / 2) % 5;
      const t = Math.random();
      let x = 0, y = 0, z = 0;
      if (branch === 0 || branch === 1) {
        // 主角干：从头顶向后上方优雅划出双弧线，再轻盈上扬！
        x = 0.44 - Math.sin(t * Math.PI * 0.68) * 0.26 + Math.pow(t, 2.2) * 0.14;
        y = 0.56 + t * 0.56;
        z = zSide * (0.06 + Math.pow(t, 0.82) * 0.28);
      } else if (branch === 2) {
        // 前眉枝（严丝合缝从主干分出向前上翘）
        x = 0.33 + t * 0.25;
        y = 0.68 + t * 0.24;
        z = zSide * (0.14 + t * 0.09);
      } else if (branch === 3) {
        // 中分叉（严丝合缝从主干向上扬起）
        x = 0.26 + t * 0.14;
        y = 0.80 + t * 0.28;
        z = zSide * (0.20 + t * 0.10);
      } else {
        // 顶分叉（高挑收尖）
        x = 0.24 - t * 0.12;
        y = 0.90 + t * 0.24;
        z = zSide * (0.25 + t * 0.10);
      }
      const isTip = t > 0.78;
      const spread = 0.022 * (1 - t * 0.45);
      return {
        x: x + (Math.random() - 0.5) * spread,
        y: y + (Math.random() - 0.5) * spread,
        z: z + (Math.random() - 0.5) * spread,
        r: 1.0,
        g: isTip ? 0.96 : 0.86,
        b: isTip ? 0.74 : 0.46
      };
    }

    // 2. 精致鹿头 + 灵动尖耳 + 璀璨红鼻子鲁道夫 + 昂扬优雅长脖颈（23%）
    if (ratio < 0.46) {
      const sub = (ratio - 0.23) / 0.23;
      if (sub < 0.13) {
        // 发光圣诞红宝石鼻子（位于吻尖最前！）
        const pt = randSphere(0.062);
        return { x: 0.77 + pt.x, y: 0.45 + pt.y, z: pt.z, r: 1.0, g: 0.16, b: 0.24 };
      }
      if (sub < 0.22) {
        // 一对灵巧向后轻立的鹿耳
        const zSide = (i % 2 === 0) ? 1 : -1;
        const t = Math.random();
        const w = Math.sin(t * Math.PI) * 0.042;
        return {
          x: 0.41 - t * 0.18 + (Math.random() - 0.5) * w,
          y: 0.54 + t * 0.15 + (Math.random() - 0.5) * w * 0.6,
          z: zSide * (0.08 + t * 0.11) + (Math.random() - 0.5) * 0.02,
          r: 0.96, g: 0.74, b: 0.46
        };
      }
      if (sub < 0.27) {
        // 双侧明亮星眸
        const zSide = (i % 2 === 0) ? 1 : -1;
        const pt = randSphere(0.024);
        return { x: 0.55 + pt.x, y: 0.50 + pt.y, z: zSide * 0.092 + pt.z * 0.5, r: 1.0, g: 0.98, b: 0.90 };
      }
      if (sub < 0.54) {
        // 雕塑感锥形优雅鹿头 + 修长吻部
        const t = Math.random(); // 0=脑后(0.38), 1=吻尖(0.75)
        const radY = (1 - t * 0.52) * 0.125;
        const radZ = (1 - t * 0.56) * 0.105;
        const a = Math.random() * Math.PI * 2;
        const fill = 0.68 + 0.32 * Math.sqrt(Math.random());
        const isCream = t > 0.55 && Math.sin(a) < 0;
        return {
          x: 0.39 + t * 0.35,
          y: 0.49 - t * 0.045 + Math.sin(a) * radY * fill,
          z: Math.cos(a) * radZ * fill,
          r: isCream ? 1.0 : 0.94,
          g: isCream ? 0.90 : 0.68,
          b: isCream ? 0.76 : 0.38
        };
      }
      // 昂扬优雅的S曲线长脖颈 + 暖白颈毛
      const t = Math.random(); // 0=胸肩, 1=头底
      const nx = 0.24 + t * 0.22 + Math.sin(t * Math.PI) * 0.05;
      const ny = 0.06 + t * 0.40;
      const rad = (0.145 - t * 0.045) * (0.68 + 0.32 * Math.sqrt(Math.random()));
      const a = Math.random() * Math.PI * 2;
      const isChest = Math.cos(a) > 0.45 && t < 0.65;
      return {
        x: nx + Math.cos(a) * rad * 0.92,
        y: ny + (Math.random() - 0.5) * 0.03,
        z: Math.sin(a) * rad * 0.85,
        r: isChest ? 1.0 : 0.92,
        g: isChest ? 0.93 : 0.66,
        b: isChest ? 0.82 : 0.36
      };
    }

    // 3. 绯红圣诞围巾与颈间闪烁金铃铛（9%）
    if (ratio < 0.55) {
      const sub = (ratio - 0.46) / 0.09;
      if (sub < 0.28) {
        // 胸前圆润发亮小金铃
        const pt = randSphere(0.064);
        return { x: 0.42 + pt.x, y: 0.16 + pt.y, z: pt.z, r: 1.0, g: 0.88, b: 0.44 };
      }
      if (sub < 0.68) {
        // 环绕脖颈的立体绯红丝绒围巾圈
        const a = Math.random() * Math.PI * 2;
        const rMaj = 0.135, rMin = 0.038 * Math.sqrt(Math.random()), phi = Math.random() * Math.PI * 2;
        return {
          x: 0.32 + (rMaj + rMin * Math.cos(phi)) * Math.cos(a),
          y: 0.22 + rMin * Math.sin(phi) - Math.cos(a) * 0.04,
          z: (rMaj + rMin * Math.cos(phi)) * Math.sin(a),
          r: 0.98, g: 0.17, b: 0.28
        };
      }
      // 迎风飘扬的围巾尾摆
      const t = Math.random();
      return {
        x: 0.22 - t * 0.26,
        y: 0.22 - t * 0.12 + Math.sin(t * 5.0) * 0.03 + (Math.random() - 0.5) * 0.045,
        z: 0.11 + t * 0.04 + (Math.random() - 0.5) * 0.035,
        r: 0.98, g: 0.18, b: 0.28
      };
    }

    // 4. 矫健流线型驯鹿身躯 + 浅金肚皮 + 翘起的小白绒尾（19%）
    if (ratio < 0.74) {
      const sub = (ratio - 0.55) / 0.19;
      if (sub > 0.90) {
        // 俏皮翘起的小白尾
        const t = Math.random();
        const pt = randSphere(0.052 * (1 - t * 0.4));
        return { x: -0.49 - t * 0.12 + pt.x, y: 0.07 + t * 0.11 + pt.y, z: pt.z, r: 1.0, g: 0.98, b: 0.94 };
      }
      const t = Math.random(); // 0=臀部(-0.46), 1=胸前(+0.34)
      const x = -0.46 + t * 0.80;
      // 真实鹿身曲线：胸阔、腰收、臀圆
      const waist = 1.0 - 0.16 * Math.sin(t * Math.PI);
      const env = Math.sin(Math.pow(t, 0.85) * Math.PI);
      const radY = (0.09 + 0.125 * env) * waist;
      const radZ = (0.075 + 0.105 * env) * waist;
      const a = Math.random() * Math.PI * 2;
      const fill = 0.68 + 0.32 * Math.sqrt(Math.random());
      const yOff = Math.sin(a) * radY * fill;
      const isBelly = yOff < -radY * 0.45;
      const isBackFrost = yOff > radY * 0.65 && Math.random() < 0.35;
      return {
        x,
        y: -0.02 + yOff,
        z: Math.cos(a) * radZ * fill,
        r: isBackFrost ? 1.0 : (isBelly ? 1.0 : 0.92),
        g: isBackFrost ? 0.92 : (isBelly ? 0.90 : 0.64),
        b: isBackFrost ? 0.66 : (isBelly ? 0.76 : 0.35)
      };
    }

    // 5. 四条修长灵动的鹿腿 + 金色小鹿蹄（经典圣诞高抬前蹄腾跃姿态！16%）
    if (ratio < 0.90) {
      const leg = i % 4;
      const seg = Math.floor(i / 4) % 2; // 0=上肢, 1=下肢+蹄
      const isHoof = Math.random() > 0.86 && seg === 1;
      const rC = isHoof ? 1.0 : 0.90;
      const gC = isHoof ? 0.88 : 0.62;
      const bC = isHoof ? 0.48 : 0.34;

      if (leg === 0) {
        // 右前腿：优雅高高抬起屈膝踏雪！
        return seg === 0
          ? limb(0.24, -0.08, 0.08, 0.46, -0.24, 0.09, 0.068, 0.044, rC, gC, bC)
          : limb(0.46, -0.24, 0.09, 0.38, -0.52, 0.09, 0.044, 0.032, rC, gC, bC);
      }
      if (leg === 1) {
        // 左前腿：稳健修长轻踏星尘
        return seg === 0
          ? limb(0.20, -0.08, -0.08, 0.24, -0.44, -0.08, 0.068, 0.042, rC, gC, bC)
          : limb(0.24, -0.44, -0.08, 0.27, -0.82, -0.08, 0.042, 0.032, rC, gC, bC);
      }
      if (leg === 2) {
        // 右后腿：带经典鹿后膝弯折，优雅后蹬
        return seg === 0
          ? limb(-0.34, -0.06, 0.08, -0.48, -0.42, 0.08, 0.076, 0.044, rC, gC, bC)
          : limb(-0.48, -0.42, 0.08, -0.40, -0.82, 0.08, 0.044, 0.032, rC, gC, bC);
      }
      // 左后腿：修长迈步支撑
      return seg === 0
        ? limb(-0.32, -0.06, -0.08, -0.34, -0.42, -0.08, 0.074, 0.042, rC, gC, bC)
        : limb(-0.34, -0.42, -0.08, -0.24, -0.82, -0.08, 0.042, 0.032, rC, gC, bC);
    }

    // 6. 蹄下流光星尘雪晕（0.90..0.935）+ 漫天环绕漂浮星尘（0.935..1.00）
    if (ratio < 0.935) {
      const a = Math.random() * Math.PI * 2, rad = 0.20 + Math.random() * 0.68;
      return { x: Math.cos(a) * rad, y: -0.84 + (Math.random() - 0.5) * 0.05, z: Math.sin(a) * rad * 0.6, r: 1.0, g: 0.90, b: 0.62 };
    }
    const a = Math.random() * Math.PI * 2, rad = 0.72 + Math.random() * 0.88;
    const isIce = i % 3 === 0;
    return { x: Math.cos(a) * rad, y: -1.00 + Math.random() * 2.25, z: Math.sin(a) * rad, r: isIce ? 0.86 : 1.0, g: isIce ? 0.95 : 0.90, b: isIce ? 1.0 : 0.62 };
  }

  function randSphere(radius) {
    const u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1), r = radius * Math.cbrt(Math.random());
    return { x: r * Math.sin(v) * Math.cos(u), y: r * Math.cos(v), z: r * Math.sin(v) * Math.sin(u) };
  }

  function randShellSphere(radius, innerRatio) {
    const u = Math.random() * Math.PI * 2, v = Math.acos(2 * Math.random() - 1);
    const r = radius * (innerRatio + (1 - innerRatio) * Math.sqrt(Math.random()));
    return { x: r * Math.sin(v) * Math.cos(u), y: r * Math.cos(v), z: r * Math.sin(v) * Math.sin(u) };
  }

  /** 快速 O(N) 可分离盒式模糊（与粒子日记同款平滑人像/风景深度场，绝不抠出眼睛黑洞！） */
  function boxBlurSeparable(src, w, h, radius) {
    const r = Math.max(1, radius | 0);
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0, cnt = 0;
      const maxInit = Math.min(w - 1, r);
      for (let x = 0; x <= maxInit; x++) { sum += src[row + x]; cnt++; }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / cnt;
        const addX = x + r + 1;
        const remX = x - r;
        if (addX < w) { sum += src[row + addX]; cnt++; }
        if (remX >= 0) { sum -= src[row + remX]; cnt--; }
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0, cnt = 0;
      const maxInit = Math.min(h - 1, r);
      for (let y = 0; y <= maxInit; y++) { sum += tmp[y * w + x]; cnt++; }
      for (let y = 0; y < h; y++) {
        out[y * w + x] = sum / cnt;
        const addY = y + r + 1;
        const remY = y - r;
        if (addY < h) { sum += tmp[addY * w + x]; cnt++; }
        if (remY >= 0) { sum -= tmp[remY * w + x]; cnt--; }
      }
    }
    return out;
  }

  function smoothstepJS(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /**
   * 粒子日记（Antigravity OLED）同款高清 3D 照片点云构建器：
   * - 桌面 72,000+ / 手机 40,000+ 颗蜂巢交错 OLED 晶珠
   * - 复刻粒子日记招牌暗部提亮曝光（1.07 + 0.34*(1-lum)）+ 鲜活饱和度（1.20）+ 边缘冰蓝棱镜流光
   * - 复刻粒子日记平滑人像/风景空间深度场与 3D 表面法线（立体旋转有真实浮雕与光影，绝不毁五官！）
   * - 附带优雅倾斜 3D 棱镜星尘环与升腾微尘（青蓝/紫韵/星白 + 照片主色融合）
   */
  function buildParticleDiaryPhotoCloud(img, maxTotalCount) {
    const iw = img.naturalWidth || img.width || 512;
    const ih = img.naturalHeight || img.height || 512;
    const aspect = clamp(iw / ih, 0.58, 1.78);

    // 针对自适应安全区 unitPx 与 DEFAULT_ZOOM=1.0 优化照片画幅，居中大气不越界！
    const halfW = aspect >= 1 ? 1.18 : 1.12 * aspect;
    const halfH = aspect >= 1 ? 1.18 / aspect : 1.12;

    const coreBudget = Math.floor(maxTotalCount * 0.87);
    const cols = clamp(Math.round(Math.sqrt(coreBudget * aspect)), 64, 340);
    const rows = clamp(Math.round(coreBudget / cols), 64, 340);

    const c = document.createElement("canvas");
    c.width = cols;
    c.height = rows;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cols, rows);
    const pixels = ctx.getImageData(0, 0, cols, rows).data;

    const totalPx = cols * rows;
    const luminance = new Float32Array(totalPx);
    const focusSeed = new Float32Array(totalPx);
    const aerialSeed = new Float32Array(totalPx);
    const portraitSeed = new Float32Array(totalPx);
    const skySeed = new Float32Array(totalPx);
    const edgeArr = new Float32Array(totalPx);

    let skinSum = 0, centerCnt = 0;
    for (let i = 0; i < totalPx; i++) {
      const p4 = i * 4;
      luminance[i] = (pixels[p4] * 0.2126 + pixels[p4 + 1] * 0.7152 + pixels[p4 + 2] * 0.0722) / 255;
    }

    for (let y = 0; y < rows; y++) {
      const v = (y + 0.5) / rows;
      const ny = v - 0.5;
      const y0 = y > 0 ? y - 1 : 0;
      const y1 = y < rows - 1 ? y + 1 : rows - 1;
      for (let x = 0; x < cols; x++) {
        const u = (x + 0.5) / cols;
        const nx = u - 0.5;
        const i = y * cols + x;
        const p4 = i * 4;
        const r = pixels[p4] / 255, g = pixels[p4 + 1] / 255, b = pixels[p4 + 2] / 255;
        const lum = luminance[i];
        const x0 = x > 0 ? x - 1 : 0;
        const x1 = x < cols - 1 ? x + 1 : cols - 1;
        const gx = luminance[y * cols + x1] - luminance[y * cols + x0];
        const gy = luminance[y1 * cols + x] - luminance[y0 * cols + x];
        const gMag = Math.hypot(gx, gy);
        edgeArr[i] = smoothstepJS(0.02, 0.24, gMag);
        focusSeed[i] = smoothstepJS(0.014, 0.16, gMag);
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        aerialSeed[i] = clamp((r - b) * 0.72 + chroma * 0.42, -0.35, 0.80);

        const upperW = 1 - smoothstepJS(0.16, 0.64, v);
        const smoothBright = smoothstepJS(0.42, 0.78, lum) * (1 - smoothstepJS(0.012, 0.075, gMag));
        skySeed[i] = upperW * smoothBright * clamp(0.62 + (b - r) * 1.15, 0.25, 1.2);

        const isSkin = r > 0.26 && r > g * 1.03 && g > b * 0.90 && (r - b) > 0.05 && (r - g) < 0.36 && lum < 0.92;
        if (u > 0.22 && u < 0.78 && v > 0.10 && v < 0.86) {
          centerCnt++;
          if (isSkin) skinSum++;
        }
        const subjectWin = Math.exp(-((nx * nx) / 0.22 + ((ny - 0.04) * (ny - 0.04)) / 0.20));
        portraitSeed[i] = (isSkin ? 0.95 : focusSeed[i] * 0.55) * subjectWin;
      }
    }

    // 粒子日记同款平滑空间深度场（双次盒式模糊防五官撕裂与黑洞）
    const minDim = Math.min(cols, rows);
    const wideR = Math.max(4, Math.round(minDim * 0.068));
    const medR = Math.max(3, Math.round(minDim * 0.042));
    const focusEnv = boxBlurSeparable(boxBlurSeparable(focusSeed, cols, rows, wideR), cols, rows, wideR);
    const aerialEnv = boxBlurSeparable(boxBlurSeparable(aerialSeed, cols, rows, medR), cols, rows, medR);
    const skyEnv = boxBlurSeparable(boxBlurSeparable(skySeed, cols, rows, medR), cols, rows, medR);
    const portraitCue = smoothstepJS(0.035, 0.16, skinSum / Math.max(1, centerCnt));
    const portraitEnv = portraitCue > 0.02
      ? boxBlurSeparable(boxBlurSeparable(portraitSeed, cols, rows, wideR), cols, rows, wideR)
      : null;

    let fMean = 0, aMean = 0, pMean = 0;
    for (let i = 0; i < totalPx; i++) {
      fMean += focusEnv[i];
      aMean += aerialEnv[i];
      if (portraitEnv) pMean += portraitEnv[i];
    }
    fMean /= totalPx; aMean /= totalPx; pMean /= totalPx;

    const rawDepth = new Float32Array(totalPx);
    for (let y = 0; y < rows; y++) {
      const v = (y + 0.5) / rows;
      const ny = v - 0.5;
      const ground = (v - 0.48) * 0.22 * (1 - 0.42 * portraitCue);
      for (let x = 0; x < cols; x++) {
        const nx = (x + 0.5) / cols - 0.5;
        const i = y * cols + x;
        const dome = (0.20 - (nx * nx + ny * ny)) * 0.22;
        const pLift = portraitEnv ? (portraitEnv[i] - pMean) * 0.28 * portraitCue : 0;
        const raw = (focusEnv[i] - fMean) * 0.26 + (aerialEnv[i] - aMean) * 0.14 + ground + pLift - skyEnv[i] * 0.20 + dome;
        rawDepth[i] = Math.tanh(raw / 0.26) * 0.34;
      }
    }
    const smoothDepth = boxBlurSeparable(rawDepth, cols, rows, Math.max(2, Math.round(minDim * 0.024)));
    let dMean = 0;
    for (let i = 0; i < totalPx; i++) dMean += smoothDepth[i];
    dMean /= totalPx;
    for (let i = 0; i < totalPx; i++) smoothDepth[i] -= dMean;

    // 计算平滑 3D 表面法线（驱动影室立体高光与菲涅尔边缘光）
    const normX = new Float32Array(totalPx);
    const normY = new Float32Array(totalPx);
    const nSpan = Math.max(1, Math.round(minDim * 0.014));
    const nScale = 0.85 * (minDim / (nSpan * 24));
    for (let y = 0; y < rows; y++) {
      const y0 = Math.max(0, y - nSpan), y1 = Math.min(rows - 1, y + nSpan);
      for (let x = 0; x < cols; x++) {
        const x0 = Math.max(0, x - nSpan), x1 = Math.min(cols - 1, x + nSpan);
        const i = y * cols + x;
        let gx = -(smoothDepth[y * cols + x1] - smoothDepth[y * cols + x0]) * nScale;
        let gy = (smoothDepth[y1 * cols + x] - smoothDepth[y0 * cols + x]) * nScale;
        const mag = Math.hypot(gx, gy);
        if (mag > 0.62) { const k = 0.62 / mag; gx *= k; gy *= k; }
        normX[i] = gx; normY[i] = gy;
      }
    }

    const pos = new Float32Array(maxTotalCount * 3);
    const col = new Float32Array(maxTotalCount * 4);
    const style = new Float32Array(maxTotalCount * 4);
    const norm = new Float32Array(maxTotalCount * 2);

    const worldPitch = Math.max((halfW * 2) / cols, (halfH * 2) / rows);
    const prismPalette = [
      [0.44, 0.89, 1.00],
      [0.64, 0.76, 1.00],
      [0.78, 0.64, 1.00],
      [0.94, 0.98, 1.00]
    ];

    let idx = 0;
    let meanR = 0, meanG = 0, meanB = 0, coreCnt = 0;
    const risers = [];

    for (let y = 0; y < rows && idx < maxTotalCount; y++) {
      const v = (y + 0.5) / rows;
      const py = 0.5 - v; // WebGL 正向：顶 +0.5，底 -0.5
      const hexShift = (y & 1) ? 0.5 / cols : 0;
      for (let x = 0; x < cols && idx < maxTotalCount; x++) {
        const i = y * cols + x;
        const p4 = i * 4;
        const srcA = pixels[p4 + 3] / 255;
        if (srcA < 0.05) continue;

        const u = (x + 0.5) / cols;
        const px = u - 0.5 + hexShift;

        // 粒子日记同款超椭圆柔和羽化边缘（彻底告别死板方框和糊黄边角！）
        const ang = Math.atan2(-py, px);
        const ripple = Math.sin(ang * 4 - 0.6) * 0.022 + Math.cos(ang * 7 + 0.5) * 0.012;
        const ellip = 2 * Math.pow(Math.pow(Math.abs(px), 2.95) + Math.pow(Math.abs(py), 2.95), 1 / 2.95) - ripple;
        const subject = 1 - smoothstepJS(0.84, 1.045, ellip);
        if (subject < 0.02) continue;

        const r = pixels[p4] / 255, g = pixels[p4 + 1] / 255, b = pixels[p4 + 2] / 255;
        const lum = luminance[i];
        const edge = edgeArr[i];
        const seed = Math.random();

        // 粒子日记招牌鲜活通透调色：暗部智能提亮曝光 + 饱满自然饱和度 + 轮廓冰蓝棱镜微光！
        const exposure = 1.07 + 0.34 * (1 - lum);
        const sat = 1.18;
        const cr = clamp((lum + (r - lum) * sat) * exposure, 0, 1);
        const cg = clamp((lum + (g - lum) * sat) * exposure, 0, 1);
        const cb = clamp((lum + (b - lum) * sat) * exposure, 0, 1);
        const edgeTint = edge * 0.048;
        const red = cr + (0.62 - cr) * edgeTint;
        const green = cg + (0.88 - cg) * edgeTint;
        const blue = cb + (1.00 - cb) * edgeTint;

        meanR += cr; meanG += cg; meanB += cb; coreCnt++;

        const wx = (px + (Math.random() - 0.5) * 0.26 / cols) * (halfW * 2);
        const wy = (py + (Math.random() - 0.5) * 0.26 / rows) * (halfH * 2);
        const wz = smoothDepth[i] + edge * 0.032;

        const buoyancy = Math.min(0.30, (1 - subject) * 0.28 + edge * 0.04);
        const worldDot = worldPitch * (1.20 + lum * 0.16 + edge * 0.10 - buoyancy * 0.14);
        const alpha = Math.min(1, subject * srcA * (0.90 + lum * 0.09 + edge * 0.04));

        const i3 = idx * 3, i4 = idx * 4, i2 = idx * 2;
        pos[i3] = wx; pos[i3 + 1] = wy; pos[i3 + 2] = wz;
        col[i4] = red; col[i4 + 1] = green; col[i4 + 2] = blue; col[i4 + 3] = alpha;
        style[i4] = seed; style[i4 + 1] = worldDot; style[i4 + 2] = buoyancy; style[i4 + 3] = edge;
        norm[i2] = normX[i]; norm[i2 + 1] = normY[i];
        idx++;

        // 沿轮廓与柔边溢出的 Antigravity 升腾棱镜光尘
        const shed = (edge * 0.075 + (1 - subject) * 0.24) * 0.22;
        if (risers.length < 3200 && Math.random() < shed) {
          const stop = prismPalette[Math.floor(Math.random() * prismPalette.length)];
          const pm = 0.40 + Math.random() * 0.42;
          risers.push(
            wx + (Math.random() - 0.5) * 0.04,
            wy + (Math.random() - 0.5) * 0.04,
            wz + (Math.random() - 0.35) * 0.18,
            cr + (stop[0] - cr) * pm,
            cg + (stop[1] - cg) * pm,
            cb + (stop[2] - cb) * pm,
            srcA * Math.min(1, (0.36 + lum * 0.34 + edge * 0.24) * (0.65 + Math.random() * 0.35)),
            Math.random(),
            worldPitch * (0.72 + Math.pow(Math.random(), 2.2) * 1.25),
            0.46 + Math.random() * 0.36
          );
        }
      }
    }

    // 写入升腾棱镜微尘
    for (let r = 0; r < risers.length && idx < maxTotalCount; r += 10) {
      const i3 = idx * 3, i4 = idx * 4, i2 = idx * 2;
      pos[i3] = risers[r]; pos[i3 + 1] = risers[r + 1]; pos[i3 + 2] = risers[r + 2];
      col[i4] = risers[r + 3]; col[i4 + 1] = risers[r + 4]; col[i4 + 2] = risers[r + 5]; col[i4 + 3] = risers[r + 6];
      style[i4] = risers[r + 7]; style[i4 + 1] = risers[r + 8]; style[i4 + 2] = risers[r + 9]; style[i4 + 3] = 0;
      norm[i2] = 0; norm[i2 + 1] = 0;
      idx++;
    }

    // 剩余粒子：粒子日记同款倾斜 3D 棱镜星环 & 外围星尘（与照片主色+冰蓝紫光无缝融合！）
    const invCore = coreCnt ? 1 / coreCnt : 1;
    const avgR = coreCnt ? meanR * invCore : 0.68;
    const avgG = coreCnt ? meanG * invCore : 0.80;
    const avgB = coreCnt ? meanB * invCore : 0.96;
    const orbitR = Math.max(halfW, halfH) * 1.12;
    const remain = Math.max(1, maxTotalCount - idx);

    for (let k = 0; idx < maxTotalCount; k++, idx++) {
      const t = k / remain;
      const i3 = idx * 3, i4 = idx * 4, i2 = idx * 2;
      const theta = Math.random() * Math.PI * 2;
      const stop = prismPalette[k % prismPalette.length];
      let ox, oy, oz, alpha, wDot, hw;
      if (t < 0.62) {
        const rad = orbitR * (0.94 + (Math.random() + Math.random() - 1) * 0.08);
        const flatY = (Math.random() + Math.random() - 1) * 0.06;
        // 优雅倾斜 22° 的星河光环
        ox = Math.cos(theta) * rad;
        const oz0 = Math.sin(theta) * rad;
        oy = flatY * 0.92 + ox * 0.24;
        oz = oz0 * 0.85;
        alpha = 0.34 + Math.random() * 0.46;
        wDot = worldPitch * (0.72 + Math.pow(Math.random(), 2.6) * 1.45);
        hw = 0.76;
      } else {
        const rad = orbitR * (0.82 + Math.random() * 0.56);
        ox = Math.cos(theta) * rad;
        oy = (Math.random() - 0.5) * halfH * 2.55;
        oz = Math.sin(theta) * rad * 0.9;
        alpha = 0.18 + Math.random() * 0.32;
        wDot = worldPitch * (0.60 + Math.pow(Math.random(), 2.6) * 1.30);
        hw = 0.82;
      }
      pos[i3] = ox; pos[i3 + 1] = oy; pos[i3 + 2] = oz;
      col[i4] = avgR + (stop[0] - avgR) * hw;
      col[i4 + 1] = avgG + (stop[1] - avgG) * hw;
      col[i4 + 2] = avgB + (stop[2] - avgB) * hw;
      col[i4 + 3] = alpha;
      style[i4] = Math.random();
      style[i4 + 1] = wDot;
      style[i4 + 2] = 0.90 + Math.random() * 0.10;
      style[i4 + 3] = 0;
      norm[i2] = 0; norm[i2 + 1] = 0;
    }

    return { pos, col, style, norm, count: idx };
  }

  /**
   * 为 36k/22k 树形变形过渡生成匹配尺寸与粒子日记配色的目标缓冲
   */
  function sampleImageToParticleBuffer(img, count) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);

    const iw = img.naturalWidth || img.width || 512;
    const ih = img.naturalHeight || img.height || 512;
    const aspect = clamp(iw / ih, 0.58, 1.78);

    const gridBudget = Math.floor(count * 0.88);
    const cols = Math.max(48, Math.round(Math.sqrt(gridBudget * aspect)));
    const rows = Math.max(48, Math.floor(gridBudget / cols));

    const c = document.createElement("canvas");
    c.width = cols;
    c.height = rows;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cols, rows);
    const data = ctx.getImageData(0, 0, cols, rows).data;

    const halfW = aspect >= 1 ? 1.18 : 1.12 * aspect;
    const halfH = aspect >= 1 ? 1.18 / aspect : 1.12;

    let idx = 0;
    for (let ry = 0; ry < rows && idx < count; ry++) {
      for (let rx = 0; rx < cols && idx < count; rx++) {
        const k = ry * cols + rx;
        const p4 = k * 4;
        const r = data[p4] / 255, g = data[p4 + 1] / 255, b = data[p4 + 2] / 255;
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const nx = (rx / (cols - 1)) * 2 - 1;
        const ny = 1 - (ry / (rows - 1)) * 2;
        const exposure = 1.07 + 0.34 * (1 - lum);
        const sat = 1.18;

        const i3 = idx * 3;
        pos[i3]     = nx * halfW;
        pos[i3 + 1] = ny * halfH;
        pos[i3 + 2] = (0.20 - (nx * nx + ny * ny) * 0.16) * 0.28;
        col[i3]     = clamp((lum + (r - lum) * sat) * exposure, 0, 1);
        col[i3 + 1] = clamp((lum + (g - lum) * sat) * exposure, 0, 1);
        col[i3 + 2] = clamp((lum + (b - lum) * sat) * exposure, 0, 1);
        idx++;
      }
    }

    const orbitR = Math.max(halfW, halfH) * 1.10;
    for (; idx < count; idx++) {
      const i3 = idx * 3;
      const a = Math.random() * Math.PI * 2;
      const rad = orbitR * (0.90 + Math.random() * 0.30);
      pos[i3] = Math.cos(a) * rad;
      pos[i3 + 1] = (Math.random() - 0.5) * halfH * 1.8;
      pos[i3 + 2] = Math.sin(a) * rad * 0.85;
      col[i3] = 0.62; col[i3 + 1] = 0.86; col[i3 + 2] = 1.0;
    }

    return { pos, col };
  }

  class WebGLChristmasScene {
    constructor(glCanvas, overlayCanvas, callbacks) {
      this.glCanvas = glCanvas;
      this.overlayCanvas = overlayCanvas;
      this.ctx = overlayCanvas.getContext("2d");
      this.callbacks = callbacks || {};

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.isMobile = this.width < 768;

      this.mode = "tree"; // 'tree'|'snowman'|'santa'|'apple'|'snowflake'|'bell'|'reindeer'|'photo'
      this.activeParticlePhoto = null;
      this.photoMix = 0.0;
      this.targetPhotoMix = 0.0;

      this.morphProgress = 1.0;
      this.rotY = 0;
      this.rotX = 0.06;
      this.velY = 0;
      this.velX = 0;
      this.cameraActive = false;
      this.handOffsetX = 0;
      this.handOffsetY = 0;
      this.targetHandOffsetX = 0;
      this.targetHandOffsetY = 0;
      this.targetHandRotX = 0.04;
      this.pendingHandRotY = 0;
      this.handRotVelY = 0;
      this.handRotVelX = 0;
      this.gestureSpeed = 1.0;
      this.handControlUntil = 0;
      this.handPinchZoomActive = false;
      this.handFistActive = false;
      this.handFistPos = { x: 0, y: 0, charge: 0 };
      this.lastFrameMs = 0;
      this.targetZoom = DEFAULT_ZOOM;
      this.zoom = DEFAULT_ZOOM;
      this.time = 0;
      this.blizzardTimer = 0;

      // 6 组持久化流体尾迹（粒子记忆同款丝滑卷曲物理！）
      this.wakes = Array.from({ length: WAKE_COUNT }, () => ({ x: 0, y: 0, s: 0, m: 0, vx: 0, vy: 0 }));
      this.wakeCursor = 0;
      this.wakeData = new Float32Array(WAKE_COUNT * 4);
      this.wakeVelData = new Float32Array(WAKE_COUNT * 2);

      this.explodeAmount = 0;
      this.targetExplode = 0;
      this.implodeAmount = 0;
      this.targetImplode = 0;
      this.isChargingHold = false;
      this.holdTimer = null;
      this.holdCharge = 0;
      this.holdPos = { x: 0, y: 0 };

      this.photos = [];
      this.photoNodes = [];
      this.projectedPhotos = [];
      this.hoveredPhotoId = null;
      this.hoveredPhotoBoost = 1.24;
      this.hoveredPhotoShowLabel = false;

      this.snow = [];
      this.trails = [];
      this.fireworks = [];

      this.pointers = new Map();
      this.isDragging = false;
      this.dragMoved = false;
      this.lastPointer = { x: 0, y: 0 };
      this.pinchStartDist = 0;
      this.pinchStartZoom = 1;
      this.lastTapTime = 0;

      // 高密度精细点云（雕塑：手机 22,000 / 桌面 36,000；粒子日记高清照片模式：手机 42,000 / 桌面 76,000）
      this.particleCount = this.isMobile ? 22000 : 36000;
      this.hdPhotoBudget = this.isMobile ? 42000 : 76000;
      this.hdPhotoCount = 0;
      const built = buildAllChristmasShapes(this.particleCount);
      this.shapes = built.shapes;
      this.metaData = built.meta;
      this.currentPosBuf = this.shapes.tree.pos;
      this.currentColBuf = this.shapes.tree.col;

      this.gl = null;
      this.contextLost = false;
      this.contextEventsBound = false;
      this.lastHdImage = null;
      this.initWebGL();
      this.resize();
      this.initSnow();
      this.bindEvents();
      this.startLoop();
    }

    initWebGL() {
      const opts = {
        alpha: true,
        antialias: false,
        depth: false,
        powerPreference: "high-performance",
        premultipliedAlpha: false
      };
      const gl = this.glCanvas.getContext("webgl", opts)
        || this.glCanvas.getContext("webgl")
        || this.glCanvas.getContext("experimental-webgl");
      this.gl = gl;
      if (!gl) return;

      if (!this.contextEventsBound) {
        this.contextEventsBound = true;
        this.glCanvas.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          this.contextLost = true;
        }, false);
        this.glCanvas.addEventListener("webglcontextrestored", () => {
          this.contextLost = false;
          this.initWebGL();
          this.resize();
          if (this.mode === "photo" && this.lastHdImage) {
            const hd = buildParticleDiaryPhotoCloud(this.lastHdImage, this.hdPhotoBudget);
            if (this.gl && hd.count > 0) {
              this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.bufHdPos);
              this.gl.bufferData(this.gl.ARRAY_BUFFER, hd.pos, this.gl.STATIC_DRAW);
              this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.bufHdCol);
              this.gl.bufferData(this.gl.ARRAY_BUFFER, hd.col, this.gl.STATIC_DRAW);
              this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.bufHdStyle);
              this.gl.bufferData(this.gl.ARRAY_BUFFER, hd.style, this.gl.STATIC_DRAW);
              this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.bufHdNorm);
              this.gl.bufferData(this.gl.ARRAY_BUFFER, hd.norm, this.gl.STATIC_DRAW);
              this.hdPhotoCount = hd.count;
            }
          }
        }, false);
      }

      this.program = createProgram(gl, VERTEX_SHADER_SRC, FRAGMENT_SHADER_SRC);
      if (!this.program) return;

      gl.useProgram(this.program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      this.bufPosA = gl.createBuffer();
      this.bufPosB = gl.createBuffer();
      this.bufColA = gl.createBuffer();
      this.bufColB = gl.createBuffer();
      this.bufMeta = gl.createBuffer();

      const startPosA = this.contextLost ? this.currentPosBuf : (this.morphProgress >= 0.99 ? this.currentPosBuf : this.shapes.snowflake.pos);
      const startColA = this.contextLost ? this.currentColBuf : (this.morphProgress >= 0.99 ? this.currentColBuf : this.shapes.snowflake.col);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPosA);
      gl.bufferData(gl.ARRAY_BUFFER, startPosA, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPosB);
      gl.bufferData(gl.ARRAY_BUFFER, this.currentPosBuf, gl.DYNAMIC_DRAW);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufColA);
      gl.bufferData(gl.ARRAY_BUFFER, startColA, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufColB);
      gl.bufferData(gl.ARRAY_BUFFER, this.currentColBuf, gl.DYNAMIC_DRAW);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufMeta);
      gl.bufferData(gl.ARRAY_BUFFER, this.metaData, gl.STATIC_DRAW);

      if (this.morphProgress >= 0.99 && !this.hasDoneIntro) {
        this.hasDoneIntro = true;
        this.morphProgress = 0.24;
      }

      this.sculptAttribs = {
        aPosA: gl.getAttribLocation(this.program, "aPosA"),
        aPosB: gl.getAttribLocation(this.program, "aPosB"),
        aColA: gl.getAttribLocation(this.program, "aColA"),
        aColB: gl.getAttribLocation(this.program, "aColB"),
        aMeta: gl.getAttribLocation(this.program, "aMeta")
      };

      this.uniforms = {
        uTime: gl.getUniformLocation(this.program, "uTime"),
        uMorph: gl.getUniformLocation(this.program, "uMorph"),
        uRotY: gl.getUniformLocation(this.program, "uRotY"),
        uRotX: gl.getUniformLocation(this.program, "uRotX"),
        uZoom: gl.getUniformLocation(this.program, "uZoom"),
        uUnitPx: gl.getUniformLocation(this.program, "uUnitPx"),
        uResolution: gl.getUniformLocation(this.program, "uResolution"),
        uCenterYOffset: gl.getUniformLocation(this.program, "uCenterYOffset"),
        uHandOffset: gl.getUniformLocation(this.program, "uHandOffset"),
        uDpr: gl.getUniformLocation(this.program, "uDpr"),
        uIsTree: gl.getUniformLocation(this.program, "uIsTree"),
        uPhotoMode: gl.getUniformLocation(this.program, "uPhotoMode"),
        uWakes: gl.getUniformLocation(this.program, "uWakes"),
        uWakeVel: gl.getUniformLocation(this.program, "uWakeVel"),
        uExplode: gl.getUniformLocation(this.program, "uExplode"),
        uImplode: gl.getUniformLocation(this.program, "uImplode")
      };

      // 粒子日记同款高清 3D 照片着色器与独立 GPU 缓冲区
      this.photoProgram = createProgram(gl, PHOTO_VS_SRC, PHOTO_FS_SRC);
      this.bufHdPos = gl.createBuffer();
      this.bufHdCol = gl.createBuffer();
      this.bufHdStyle = gl.createBuffer();
      this.bufHdNorm = gl.createBuffer();
      if (this.photoProgram) {
        this.photoAttribs = {
          aPos: gl.getAttribLocation(this.photoProgram, "aPos"),
          aCol: gl.getAttribLocation(this.photoProgram, "aCol"),
          aStyle: gl.getAttribLocation(this.photoProgram, "aStyle"),
          aNorm: gl.getAttribLocation(this.photoProgram, "aNorm")
        };
        this.photoUniforms = {
          uTime: gl.getUniformLocation(this.photoProgram, "uTime"),
          uOpacity: gl.getUniformLocation(this.photoProgram, "uOpacity"),
          uRotY: gl.getUniformLocation(this.photoProgram, "uRotY"),
          uRotX: gl.getUniformLocation(this.photoProgram, "uRotX"),
          uZoom: gl.getUniformLocation(this.photoProgram, "uZoom"),
          uUnitPx: gl.getUniformLocation(this.photoProgram, "uUnitPx"),
          uResolution: gl.getUniformLocation(this.photoProgram, "uResolution"),
          uCenterYOffset: gl.getUniformLocation(this.photoProgram, "uCenterYOffset"),
          uHandOffset: gl.getUniformLocation(this.photoProgram, "uHandOffset"),
          uDpr: gl.getUniformLocation(this.photoProgram, "uDpr"),
          uWakes: gl.getUniformLocation(this.photoProgram, "uWakes"),
          uWakeVel: gl.getUniformLocation(this.photoProgram, "uWakeVel"),
          uExplode: gl.getUniformLocation(this.photoProgram, "uExplode"),
          uImplode: gl.getUniformLocation(this.photoProgram, "uImplode")
        };
      }
      this.maxAttribIndex = Math.max(
        ...Object.values(this.sculptAttribs),
        ...(this.photoAttribs ? Object.values(this.photoAttribs) : [0])
      );
    }

    bindAttrList(pairs) {
      const gl = this.gl;
      const used = new Set();
      for (const [loc, buf, comps] of pairs) {
        if (loc < 0) continue;
        used.add(loc);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, comps, gl.FLOAT, false, 0, 0);
      }
      for (let i = 0; i <= this.maxAttribIndex; i++) {
        if (!used.has(i)) gl.disableVertexAttribArray(i);
      }
    }

    resize() {
      if (window.innerWidth < 16 || window.innerHeight < 16) return;
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.isMobile = this.width < 768;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      const pw = Math.floor(this.width * this.dpr);
      const ph = Math.floor(this.height * this.dpr);

      this.glCanvas.width = pw;
      this.glCanvas.height = ph;
      this.glCanvas.style.width = `${this.width}px`;
      this.glCanvas.style.height = `${this.height}px`;
      if (this.gl) this.gl.viewport(0, 0, pw, ph);

      this.overlayCanvas.width = pw;
      this.overlayCanvas.height = ph;
      this.overlayCanvas.style.width = `${this.width}px`;
      this.overlayCanvas.style.height = `${this.height}px`;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 根据屏幕有效安全区域（扣除顶部标题栏与底部控制胶囊）自适应黄金默认大小
      const topInset = this.isMobile ? 66 : 64;
      const bottomInset = this.isMobile ? 102 : 94;
      const sideInset = this.isMobile ? 18 : 44;
      const safeH = Math.max(260, this.height - topInset - bottomInset);
      const safeW = Math.max(260, this.width - sideInset * 2);

      const byHeight = (safeH * (this.isMobile ? 0.86 : 0.88)) / 2.088;
      const byWidth = (safeW * (this.isMobile ? 0.96 : 0.84)) / (this.isMobile ? 1.56 : 1.62);
      this.unitPx = Math.min(byHeight, byWidth);

      const safeCenterShiftPx = (bottomInset - topInset) * 0.5;
      const treeMidBiasPx = 0.12 * 0.791 * this.unitPx;
      this.centerYOffsetNdc = clamp((safeCenterShiftPx - treeMidBiasPx) / (this.height * 0.5), -0.06, 0.06);
    }

    initSnow() {
      // 恢复今天最初那版干净通透的微星飘雪点（零粗糙雪花贴图、零模糊大圆斑！）
      const count = this.isMobile ? 52 : 90;
      this.snow = [];
      for (let i = 0; i < count; i++) {
        this.snow.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          r: 0.75 + Math.random() * 1.85,
          vy: 0.32 + Math.random() * 0.82,
          vx: (Math.random() - 0.5) * 0.32,
          sway: Math.random() * Math.PI * 2,
          alpha: 0.18 + Math.random() * 0.46
        });
      }
    }

    uploadMorphTransition(targetPos, targetCol) {
      if (!this.gl) return;
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPosA);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.currentPosBuf);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPosB);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, targetPos);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufColA);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.currentColBuf);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufColB);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, targetCol);

      this.currentPosBuf = targetPos;
      this.currentColBuf = targetCol;
      this.morphProgress = 0.0;
    }

    setMode(newMode) {
      if (!this.shapes[newMode] || (this.mode === newMode && this.targetPhotoMix < 0.5)) return;
      this.mode = newMode;
      this.activeParticlePhoto = null;
      this.targetPhotoMix = 0.0;

      this.uploadMorphTransition(this.shapes[newMode].pos, this.shapes[newMode].col);
      if (newMode !== "tree") {
        this.rotY = normalizeAngle(this.rotY);
        this.velY = 0;
        this.velX = 0;
      }
      if (this.callbacks.onModeChange) this.callbacks.onModeChange(newMode);
    }

    /** 将用户拍摄/上传的任意照片一键粒子化为粒子日记同款 42,000–76,000 颗 3D OLED 全息晶珠艺术画！ */
    morphToPhoto(photoItem) {
      if (!photoItem || !photoItem.imageUrl) return;
      const applyBuffer = (img) => {
        this.lastHdImage = img;
        const sampled = sampleImageToParticleBuffer(img, this.particleCount);
        const hd = buildParticleDiaryPhotoCloud(img, this.hdPhotoBudget);
        if (this.gl && hd.count > 0) {
          const gl = this.gl;
          gl.bindBuffer(gl.ARRAY_BUFFER, this.bufHdPos);
          gl.bufferData(gl.ARRAY_BUFFER, hd.pos, gl.STATIC_DRAW);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.bufHdCol);
          gl.bufferData(gl.ARRAY_BUFFER, hd.col, gl.STATIC_DRAW);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.bufHdStyle);
          gl.bufferData(gl.ARRAY_BUFFER, hd.style, gl.STATIC_DRAW);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.bufHdNorm);
          gl.bufferData(gl.ARRAY_BUFFER, hd.norm, gl.STATIC_DRAW);
          this.hdPhotoCount = hd.count;
        }
        this.mode = "photo";
        this.activeParticlePhoto = photoItem;
        this.targetPhotoMix = 1.0;
        this.rotY = normalizeAngle(this.rotY);
        this.velY = 0;
        this.velX = 0;
        this.uploadMorphTransition(sampled.pos, sampled.col);
        if (this.callbacks.onModeChange) this.callbacks.onModeChange("photo");
      };

      const existing = this.photos.find(p => p.id === photoItem.id);
      if (existing && existing.img && existing.img.complete && existing.img.naturalWidth > 0) {
        applyBuffer(existing.img);
      } else {
        const img = new Image();
        img.onload = () => applyBuffer(img);
        img.src = photoItem.imageUrl;
      }
    }

    setPhotos(photoItems) {
      const oldMap = new Map(this.photos.map(p => [p.id, p]));
      this.photos = (photoItems || []).map(item => {
        const prev = oldMap.get(item.id);
        let img = prev ? prev.img : null;
        if (!img || prev.imageUrl !== item.imageUrl) {
          img = new Image();
          img.src = item.imageUrl;
        }
        return { ...item, img };
      });

      const oldNodeMap = new Map(this.photoNodes.map(n => [n.photo.id, n]));
      const total = this.photos.length;
      const goldenAngle = 2.399963;

      this.photoNodes = this.photos.map((photo, idx) => {
        const existing = oldNodeMap.get(photo.id);
        // 黄金螺旋均匀挂满圣诞树各层松枝（从下层枝摆到中上树冠），与圣诞树完全同步旋转，绝不乱飞！
        const h = total === 1
          ? 0.46
          : clamp(0.14 + ((idx + 0.45) / total) * 0.66, 0.14, 0.80);
        const theta = idx === 0 ? Math.PI * 0.5 : (idx * goldenAngle + 0.55);
        const tilt = ((idx % 2 === 0 ? 1 : -1) * (0.025 + (idx % 3) * 0.015));
        const swayPhase = existing ? existing.swayPhase : (idx * 1.42);
        return {
          photo, h, theta, tilt, swayPhase,
          launchProgress: existing ? existing.launchProgress : 1,
          focusAnim: existing ? (existing.focusAnim || 0) : 0
        };
      });
    }

    animateNewestPhotos(photoIds) {
      const idSet = new Set(Array.isArray(photoIds) ? photoIds : [photoIds]);
      let focusTheta = null;
      for (const node of this.photoNodes) {
        if (idSet.has(node.photo.id)) {
          node.launchProgress = 0;
          if (focusTheta === null) focusTheta = node.theta;
        }
      }
      if (focusTheta !== null) this.rotY = focusTheta - Math.PI * 0.5;
      this.launchStarFirework(this.width * 0.5, this.height * 0.44);
    }

    launchStarFirework(tx, ty, count = 44) {
      const x = tx ?? (this.width * (0.25 + Math.random() * 0.5));
      const y = ty ?? (this.height * (0.20 + Math.random() * 0.35));
      const palette = ["#ffd97d", "#fff6d6", "#ff6b81", "#92e4ff", "#4be8b4"];
      const main = palette[Math.floor(Math.random() * palette.length)];

      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        const sp = 1.4 + Math.random() * 3.4;
        this.fireworks.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 1,
          decay: 0.015 + Math.random() * 0.012,
          color: i % 3 === 0 ? "#fffaf0" : main,
          size: 1.4 + Math.random() * 2.2
        });
      }
    }

    /** 注入流体尾迹或奇点旋涡（粒子记忆同款！） */
    injectRipple(screenX, screenY, strength = 1.0, vx = 0, vy = 0) {
      const ndcX = (screenX / this.width) * 2 - 1;
      const ndcY = -((screenY / this.height) * 2 - 1);
      const isVortex = strength < 0;
      const w = this.wakes[this.wakeCursor];
      this.wakeCursor = (this.wakeCursor + 1) % WAKE_COUNT;
      w.x = ndcX;
      w.y = ndcY;
      w.s = Math.min(1.6, Math.abs(strength));
      w.m = isVortex ? 1.0 : 0.0;
      w.vx = clamp(vx / this.width * 2.5, -0.35, 0.35);
      w.vy = clamp(-vy / this.height * 2.5, -0.35, 0.35);
    }

    setCameraActive(active) {
      this.cameraActive = Boolean(active);
      if (!this.cameraActive) {
        this.clearHandFloat();
        this.pendingHandRotY = 0;
        this.handRotVelY = 0;
        this.handRotVelX = 0;
      }
    }

    setGestureSpeed(val) {
      const num = Number(val);
      this.gestureSpeed = clamp(Number.isFinite(num) ? num : 1.0, 0.35, 2.5);
    }

    /** 张手挥动：整体稳稳居中不动！默认舒适流畅转速（可在设置中实时调节 0.4×~2.2×），支持左右惯性旋转与上下大角度俯仰！ */
    applyHandFloat(normX, normY, vx = 0, vy = 0) {
      if (!Number.isFinite(normX) || !Number.isFinite(normY)) return;
      vx = Number.isFinite(vx) ? vx : 0;
      vy = Number.isFinite(vy) ? vy : 0;
      this.handFistActive = false;
      if (this.handPinchZoomActive) {
        this.handPinchZoomActive = false;
        this.targetZoom = DEFAULT_ZOOM;
      }
      // 整体居中不动，只旋转 3D 角度
      this.targetHandOffsetX = 0;
      this.targetHandOffsetY = 0;

      const sp = clamp(this.gestureSpeed, 0.35, 2.5);
      const dvx = clamp(vx, -0.36, 0.36) * sp;
      const dvy = clamp(vy, -0.30, 0.30) * sp;

      // 左右挥掌：微动细腻跟手，快挥带舒适惯性滑行（不再过快发晕，可通过设置调速！）
      const speedX = Math.abs(dvx);
      const boostX = 1.0 + Math.min(1.5, speedX * 7.5);
      this.pendingHandRotY = clamp(this.pendingHandRotY + dvx * 1.05, -2.0, 2.0);
      const maxImpY = clamp(0.15 * Math.max(0.75, sp * 0.9), 0.08, 0.30);
      const maxVelY = clamp(0.16 * sp, 0.08, 0.34);
      const impulseY = clamp(dvx * 0.20 * boostX, -maxImpY, maxImpY);
      if (Math.sign(dvx) === Math.sign(this.handRotVelY) || speedX > 0.045) {
        this.handRotVelY = clamp(this.handRotVelY * 0.56 + impulseY, -maxVelY, maxVelY);
      } else {
        this.handRotVelY = clamp(this.handRotVelY * 0.86 + impulseY * 0.30, -maxVelY, maxVelY);
      }

      // 上下挥掌：平滑累积调整 3D 俯仰角（±64° 大视角，可随设置调节快慢）
      const speedY = Math.abs(dvy);
      const boostY = 1.0 + Math.min(1.1, speedY * 5.5);
      this.targetHandRotX = clamp(this.targetHandRotX - dvy * 1.05 * boostY, -1.12, 1.12);
      const maxVelX = clamp(0.055 * sp, 0.025, 0.11);
      this.handRotVelX = clamp(this.handRotVelX * 0.52 - dvy * 0.036 * boostY, -maxVelX, maxVelX);
      this.handControlUntil = this.time + 0.52;
    }

    /** 捏住推拉缩放（非树雕塑/3D 照片模式）：居中稳态缩放 + 轻柔俯仰，松手后平滑恢复自适应默认大小 */
    applyHandPinchDrag(normX, normY, pinchScale = 1.0, zooming = false) {
      if (!Number.isFinite(normX) || !Number.isFinite(normY)) return;
      this.handFistActive = false;
      this.handPinchZoomActive = true;
      this.targetHandOffsetX = 0;
      this.targetHandOffsetY = 0;
      this.targetHandRotX = clamp(-normY * 0.55, -0.85, 0.85);
      if (zooming && Number.isFinite(pinchScale)) {
        this.targetZoom = clamp(DEFAULT_ZOOM * pinchScale, 0.60, 1.48);
      }
      this.handControlUntil = this.time + 0.48;
    }

    /** ✊ 握拳：全图 3D 粒子优雅螺旋聚拢成璀璨金色星核（松手即绽放切换下一个图案！） */
    applyHandFist(screenX, screenY, charge = 0) {
      this.handFistActive = true;
      this.handFistPos.x = (screenX / this.width) * 2 - 1;
      this.handFistPos.y = -((screenY / this.height) * 2 - 1);
      this.handFistPos.charge = clamp(charge, 0, 1);
      this.targetImplode = clamp(0.32 + charge * 0.68, 0, 1);
      this.handControlUntil = this.time + 0.45;
    }

    /** ✊→🖐️ 握拳张手绽放：星核超新星爆发 + 触发烟花（同时由 app.js 丝滑切换下一个图案！） */
    releaseHandFist(screenX, screenY, charge = 0.65) {
      this.handFistActive = false;
      this.targetImplode = 0;
      const power = clamp(charge, 0.35, 1.0);
      this.explodeAmount = Math.max(this.explodeAmount, 0.30 + power * 0.24);
      this.launchStarFirework(this.width * 0.5 + this.handOffsetX * this.width * 0.5, this.height * 0.46 - this.handOffsetY * this.height * 0.5, 62);
    }

    /** ☝️ 单指瞄准树上照片时稳住树身，防止圣诞树跑偏干扰摘取！ */
    holdTreeSteadyForAim() {
      this.handFistActive = false;
      this.targetImplode = 0;
      this.pendingHandRotY *= 0.15;
      this.handRotVelY *= 0.15;
      this.handRotVelX = 0;
      this.handControlUntil = this.time + 0.48;
    }

    clearHandFloat() {
      this.targetHandOffsetX = 0;
      this.targetHandOffsetY = 0;
      this.pendingHandRotY *= 0.25;
      this.handRotVelX *= 0.4;
      this.handControlUntil = 0;
      this.handFistActive = false;
      this.targetImplode = 0;
      if (this.handPinchZoomActive) {
        this.handPinchZoomActive = false;
        this.targetZoom = DEFAULT_ZOOM;
      }
    }

    triggerBlizzard() {
      this.blizzardTimer = 200;
      this.explodeAmount = Math.max(this.explodeAmount, 0.32);
      this.launchStarFirework(this.width * 0.30, this.height * 0.28, 48);
      setTimeout(() => this.launchStarFirework(this.width * 0.70, this.height * 0.24, 48), 260);
    }

    findPhotoAtScreen(x, y, margin = 6) {
      for (let i = this.projectedPhotos.length - 1; i >= 0; i--) {
        const p = this.projectedPhotos[i];
        if (p.alpha < 0.35) continue;
        if (Math.abs(x - p.sx) <= p.halfW + margin && Math.abs(y - p.sy) <= p.halfH + margin) {
          return p.node.photo;
        }
      }
      return null;
    }

    /**
     * 隔空手势智能选照（支持树上挂 1 张到 30+ 张照片都能轻松精准锁定！）：
     * - mode === "point"（☝️ 单指精准瞄准）：优先锁定指尖附近最近的正面照片，带防抖滞回不跳格
     * - mode === "wave"（🖐️ 张手转树选图）：自动高光锁定树正面中心且靠近手掌高度的当前主角照片
     */
    findBestFocusPhoto(sx, sy, mode = "wave", currentId = null) {
      if (!this.projectedPhotos.length) return null;
      const frontList = this.projectedPhotos.filter(p => p.frontness > 0.34);
      const pool = frontList.length ? frontList : this.projectedPhotos;

      if (mode === "point") {
        let best = null;
        let bestScore = Infinity;
        for (const p of pool) {
          const dist = Math.hypot(sx - p.sx, sy - p.sy);
          const maxReach = Math.max(138, p.halfW * 2.6);
          if (dist > maxReach) continue;
          const sticky = p.node.photo.id === currentId ? -16 : 0;
          const score = dist - p.frontness * 16 + sticky;
          if (score < bestScore) {
            bestScore = score;
            best = p;
          }
        }
        return best ? best.node.photo : null;
      }

      const centerX = this.width * 0.5;
      const normW = Math.max(120, this.unitPx * 0.95);
      const normH = Math.max(160, this.height * 0.44);
      let best = null;
      let bestScore = Infinity;
      for (const p of pool) {
        const dxCenter = Math.abs(p.sx - centerX) / normW;
        const dyHand = Math.abs(p.sy - sy) / normH;
        const backPenalty = (1 - p.frontness) * 1.45;
        const sticky = p.node.photo.id === currentId ? -0.15 : 0;
        const score = backPenalty + dxCenter * 0.72 + dyHand * 0.62 + sticky;
        if (score < bestScore) {
          bestScore = score;
          best = p;
        }
      }
      return best ? best.node.photo : null;
    }

    getFrontmostPhoto() {
      if (!this.projectedPhotos.length) return null;
      let best = null;
      for (const p of this.projectedPhotos) {
        if (!best || p.depth > best.depth) best = p;
      }
      return best ? best.node.photo : null;
    }

    setHoveredPhoto(photoId, options) {
      this.hoveredPhotoId = photoId || null;
      if (options && typeof options === "object") {
        this.hoveredPhotoBoost = options.boost || 1.24;
        this.hoveredPhotoShowLabel = Boolean(options.showLabel);
      } else {
        this.hoveredPhotoBoost = 1.24;
        this.hoveredPhotoShowLabel = false;
      }
    }

    cancelHoldCharge() {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
      this.isChargingHold = false;
      this.holdCharge = 0;
    }

    bindEvents() {
      window.addEventListener("resize", () => this.resize());
      window.addEventListener("blur", () => {
        this.cancelHoldCharge();
        this.isDragging = false;
        this.pointers.clear();
        this.targetExplode = 0;
      });
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          this.cancelHoldCharge();
          this.isDragging = false;
          this.pointers.clear();
          this.lastFrameMs = 0;
        } else {
          this.resize();
        }
      });

      this.overlayCanvas.addEventListener("pointerdown", (e) => {
        this.overlayCanvas.setPointerCapture(e.pointerId);
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.pointers.size === 1) {
          this.isDragging = true;
          this.dragMoved = false;
          this.lastPointer = { x: e.clientX, y: e.clientY };

          this.cancelHoldCharge();
          this.holdPos = { x: e.clientX, y: e.clientY };
          this.holdTimer = setTimeout(() => {
            if (!this.dragMoved && this.pointers.size === 1) {
              this.isChargingHold = true;
              this.holdCharge = 0.45;
            }
          }, 280);
        } else if (this.pointers.size === 2) {
          this.cancelHoldCharge();
          this.isDragging = false;
          const pts = Array.from(this.pointers.values());
          this.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          this.pinchStartZoom = this.targetZoom;
        }
      });

      this.overlayCanvas.addEventListener("pointermove", (e) => {
        if (!this.isDragging && e.pointerType === "mouse") {
          const hit = this.findPhotoAtScreen(e.clientX, e.clientY, 4);
          this.hoveredPhotoId = hit ? hit.id : null;
          this.overlayCanvas.style.cursor = hit ? "pointer" : "grab";
        }

        if (!this.pointers.has(e.pointerId)) return;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.pointers.size === 2) {
          const pts = Array.from(this.pointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this.pinchStartDist > 10) {
            const ratio = dist / this.pinchStartDist;
            this.targetZoom = Math.max(0.58, Math.min(1.48, this.pinchStartZoom * ratio));
            this.targetExplode = ratio > 1.24 ? Math.min(0.68, (ratio - 1.24) * 1.15) : 0;
          }
          return;
        }

        if (this.isDragging) {
          const dx = e.clientX - this.lastPointer.x;
          const dy = e.clientY - this.lastPointer.y;
          if (Math.hypot(dx, dy) > 5) {
            this.dragMoved = true;
            this.cancelHoldCharge();
          }

          if (!this.isChargingHold) {
            // 所有圣诞雕塑与 3D 照片粒子一律支持 360° 全自由旋转 + 大角度上下俯仰观赏浮雕光影！
            this.rotY += dx * 0.0072;
            this.rotX = clamp(this.rotX + dy * 0.0046, -1.12, 1.12);
            this.targetHandRotX = this.rotX;
            this.velY = dx * 0.003;
            this.velX = dy * 0.0014;
            this.lastPointer = { x: e.clientX, y: e.clientY };

            this.injectRipple(e.clientX, e.clientY, 0.68, dx * 3.2, dy * 3.2);
            if (Math.random() < 0.72) {
              this.trails.push({
                x: e.clientX + (Math.random() - 0.5) * 8,
                y: e.clientY + (Math.random() - 0.5) * 8,
                vx: dx * 0.08 + (Math.random() - 0.5) * 0.75,
                vy: dy * 0.08 + (Math.random() - 0.5) * 0.75 - 0.25,
                life: 0.85,
                size: 1.0 + Math.random() * 1.25
              });
            }
          }
        }
      });

      this.overlayCanvas.addEventListener("pointerleave", () => {
        this.hoveredPhotoId = null;
      });

      const onPointerEnd = (e) => {
        const wasCharged = this.isChargingHold;
        const chargePower = this.holdCharge;
        this.cancelHoldCharge();

        const wasTap = this.pointers.size === 1 && !this.dragMoved && !wasCharged;
        this.pointers.delete(e.pointerId);
        if (this.pointers.size < 2) this.targetExplode = 0;
        if (this.pointers.size === 0) this.isDragging = false;

        if (wasCharged) {
          this.injectRipple(e.clientX, e.clientY, 0.85);
          this.explodeAmount = Math.max(this.explodeAmount, 0.20 + Math.min(1.0, chargePower) * 0.18);
          this.launchStarFirework(e.clientX, e.clientY, 56);
          if (this.callbacks.onBurst) this.callbacks.onBurst();
          return;
        }

        if (wasTap) {
          const hitPhoto = this.findPhotoAtScreen(e.clientX, e.clientY, 6);
          if (hitPhoto && this.callbacks.onPhotoClick) {
            this.callbacks.onPhotoClick(hitPhoto);
            return;
          }

          const now = Date.now();
          if (now - this.lastTapTime < 280) {
            this.lastTapTime = 0;
            this.launchStarFirework(e.clientX, e.clientY, 46);
            if (this.callbacks.onDoubleTap) this.callbacks.onDoubleTap();
            return;
          }
          this.lastTapTime = now;

          this.injectRipple(e.clientX, e.clientY, 0.78);
          this.launchStarFirework(e.clientX, e.clientY, 28);
          if (this.callbacks.onTapSpark) this.callbacks.onTapSpark();
        }
      };

      this.overlayCanvas.addEventListener("pointerup", onPointerEnd);
      this.overlayCanvas.addEventListener("pointercancel", onPointerEnd);

      this.overlayCanvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        this.targetZoom = clamp(this.targetZoom - e.deltaY * 0.0007, 0.58, 1.46);
      }, { passive: false });
    }

    project3D(x, y, z, cosY, sinY, cosX, sinX) {
      const rx = x * cosY + z * sinY;
      const rz = -x * sinY + z * cosY;
      const ry = y * cosX - rz * sinX;
      const rz2 = y * sinX + rz * cosX;

      const camZ = 3.35 / this.zoom;
      const depth = camZ - rz2;
      if (depth <= 0.35) return null;
      const persp = 2.65 / depth;

      return {
        sx: this.width * 0.5 + rx * persp * this.unitPx + this.handOffsetX * this.width * 0.5,
        sy: this.height * 0.5 - (ry * persp * this.unitPx + (this.centerYOffsetNdc + this.handOffsetY) * this.height * 0.5),
        scale: persp,
        depth: rz2
      };
    }

    startLoop() {
      const tick = (now) => {
        if (!document.hidden) {
          const dt = this.lastFrameMs ? clamp((now - this.lastFrameMs) / 1000, 0.004, 0.05) : 0.016;
          this.lastFrameMs = now;
          this.time += dt;
          this.update(dt);
          this.renderWebGL();
          this.renderOverlay();
        } else {
          this.lastFrameMs = 0;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    update(dt = 0.016) {
      // 自愈数值防线：彻底杜绝任何异常 NaN/Infinity 导致粒子消失或缩成一点！
      if (!Number.isFinite(this.rotY)) this.rotY = 0;
      if (!Number.isFinite(this.rotX)) this.rotX = 0.04;
      if (!Number.isFinite(this.velY)) this.velY = 0;
      if (!Number.isFinite(this.velX)) this.velX = 0;
      if (!Number.isFinite(this.pendingHandRotY)) this.pendingHandRotY = 0;
      if (!Number.isFinite(this.handRotVelY)) this.handRotVelY = 0;
      if (!Number.isFinite(this.handRotVelX)) this.handRotVelX = 0;
      if (!Number.isFinite(this.targetHandRotX)) this.targetHandRotX = 0.04;
      if (!Number.isFinite(this.handOffsetX)) this.handOffsetX = 0;
      if (!Number.isFinite(this.handOffsetY)) this.handOffsetY = 0;
      if (!Number.isFinite(this.targetZoom)) this.targetZoom = DEFAULT_ZOOM;
      if (!Number.isFinite(this.zoom) || this.zoom < 0.25) this.zoom = DEFAULT_ZOOM;
      if (!Number.isFinite(this.unitPx) || this.unitPx < 40) this.resize();
      if (!Number.isFinite(this.implodeAmount)) this.implodeAmount = 0;
      if (!Number.isFinite(this.explodeAmount)) this.explodeAmount = 0;
      if (!Number.isFinite(this.morphProgress)) this.morphProgress = 1.0;
      if (!Number.isFinite(this.photoMix)) this.photoMix = this.mode === "photo" ? 1.0 : 0.0;

      if (this.morphProgress < 1.0) {
        this.morphProgress = Math.min(1.0, this.morphProgress + 0.0155);
      }
      this.photoMix += (this.targetPhotoMix - this.photoMix) * 0.08;

      const underHand = this.handControlUntil > 0 && this.time < this.handControlUntil;
      if (!underHand) {
        this.targetHandOffsetX = 0;
        this.targetHandOffsetY = 0;
        this.handFistActive = false;
        this.targetImplode = 0;
        if (this.handPinchZoomActive) {
          this.handPinchZoomActive = false;
          this.targetZoom = DEFAULT_ZOOM;
        }
      }

      // 粒子日记同款 · 与帧率无关的指数平滑插值（1 - exp(-dt * rate)），挥手极致丝滑跟手！
      const floatEase = 1 - Math.exp(-dt * (underHand ? 11.5 : 4.2));
      this.handOffsetX += (this.targetHandOffsetX - this.handOffsetX) * floatEase;
      this.handOffsetY += (this.targetHandOffsetY - this.handOffsetY) * floatEase;

      if (!this.isDragging) {
        const frameScale = dt * 60;
        this.velY *= Math.pow(0.945, frameScale);
        this.velX *= Math.pow(0.92, frameScale);

        const yawStep = this.pendingHandRotY * (1 - Math.exp(-dt * 12.0));
        this.pendingHandRotY -= yawStep;
        // 柔和丝滑惯性滑行（2.15 阻尼率，流畅不眩晕，且随设置速度比例动态调整）
        this.handRotVelY *= Math.exp(-dt * 2.15);
        this.handRotVelX *= Math.exp(-dt * 4.5);

        // 所有圣诞雕塑与 3D 粒子照片一律丝滑 360° 完整自转；张手挥动时整体原地不动，平稳自由旋转 + 大角度俯仰！
        const autoSpin = (this.mode === "photo" ? 0.0038 : 0.0044) * frameScale;
        if (underHand) {
          this.rotY += yawStep + this.handRotVelY * frameScale + this.velY * frameScale;
          this.targetHandRotX = clamp(this.targetHandRotX + this.handRotVelX * frameScale, -1.12, 1.12);
          const pitchEase = 1 - Math.exp(-dt * 10.0);
          this.rotX += (this.targetHandRotX - this.rotX) * pitchEase;
        } else {
          this.rotY += autoSpin + yawStep + this.handRotVelY * frameScale + this.velY * frameScale;
          const pitchReturn = 1 - Math.exp(-dt * 1.35);
          this.rotX += (0.04 - this.rotX) * pitchReturn + (this.handRotVelX + this.velX) * frameScale;
          this.targetHandRotX = this.rotX;
        }
        this.rotX = clamp(this.rotX, -1.12, 1.12);
      }

      this.zoom += (this.targetZoom - this.zoom) * 0.08;
      this.explodeAmount += (this.targetExplode - this.explodeAmount) * (1 - Math.exp(-dt * 5.2));
      const implodeEase = 1 - Math.exp(-dt * (this.handFistActive ? 7.5 : 10.5));
      this.implodeAmount += ((this.handFistActive ? this.targetImplode : 0) - this.implodeAmount) * implodeEase;
      if (this.blizzardTimer > 0) this.blizzardTimer--;

      if (this.isChargingHold) {
        this.holdCharge = Math.min(1.0, this.holdCharge + dt * 0.85);
        this.wakes[0].x = (this.holdPos.x / this.width) * 2 - 1;
        this.wakes[0].y = -((this.holdPos.y / this.height) * 2 - 1);
        this.wakes[0].s = this.holdCharge;
        this.wakes[0].m = 1.0;
      }

      for (let i = 0; i < WAKE_COUNT; i++) {
        const w = this.wakes[i];
        if (!(this.isChargingHold && i === 0)) {
          w.s *= 0.915;
          if (w.s < 0.005) w.s = 0;
        }
        this.wakeData[i * 4]     = w.x;
        this.wakeData[i * 4 + 1] = w.y;
        this.wakeData[i * 4 + 2] = w.s;
        this.wakeData[i * 4 + 3] = w.m;
        this.wakeVelData[i * 2]     = w.vx;
        this.wakeVelData[i * 2 + 1] = w.vy;
      }

      const focusEase = 1 - Math.exp(-dt * 12.0);
      for (const node of this.photoNodes) {
        if (node.launchProgress < 1) node.launchProgress = Math.min(1, node.launchProgress + 0.032);
        const targetFocus = node.photo.id === this.hoveredPhotoId ? 1 : 0;
        node.focusAnim = (node.focusAnim || 0) + (targetFocus - (node.focusAnim || 0)) * focusEase;
      }
    }

    renderWebGL() {
      const gl = this.gl;
      if (!gl || !this.program || this.contextLost || (typeof gl.isContextLost === "function" && gl.isContextLost())) return;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const hdReady = Boolean(this.photoProgram && this.hdPhotoCount > 0);
      const hdOpacity = hdReady
        ? (this.mode === "photo"
          ? smoothstepJS(0.45, 0.96, this.morphProgress) * smoothstepJS(0.25, 0.85, this.photoMix)
          : smoothstepJS(0.18, 0.85, this.photoMix))
        : 0;

      // 1. 圣诞雕塑主层（以及树 -> 照片变形前期漩涡）
      if (hdOpacity < 0.985) {
        if (this.photoMix > 0.55) {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        } else {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        }

        gl.useProgram(this.program);
        this.bindAttrList([
          [this.sculptAttribs.aPosA, this.bufPosA, 3],
          [this.sculptAttribs.aPosB, this.bufPosB, 3],
          [this.sculptAttribs.aColA, this.bufColA, 3],
          [this.sculptAttribs.aColB, this.bufColB, 3],
          [this.sculptAttribs.aMeta, this.bufMeta, 4]
        ]);
        gl.uniform1f(this.uniforms.uTime, this.time);
        gl.uniform1f(this.uniforms.uMorph, this.morphProgress);
        gl.uniform1f(this.uniforms.uRotY, this.rotY);
        gl.uniform1f(this.uniforms.uRotX, this.rotX);
        gl.uniform1f(this.uniforms.uZoom, this.zoom);
        gl.uniform1f(this.uniforms.uUnitPx, this.unitPx);
        gl.uniform2f(this.uniforms.uResolution, this.width, this.height);
        gl.uniform1f(this.uniforms.uCenterYOffset, this.centerYOffsetNdc);
        gl.uniform2f(this.uniforms.uHandOffset, this.handOffsetX, this.handOffsetY);
        gl.uniform1f(this.uniforms.uDpr, this.dpr);
        gl.uniform1f(this.uniforms.uIsTree, this.mode.startsWith("tree") ? 1.0 : 0.0);
        gl.uniform1f(this.uniforms.uPhotoMode, this.photoMix);
        gl.uniform4fv(this.uniforms.uWakes, this.wakeData);
        gl.uniform2fv(this.uniforms.uWakeVel, this.wakeVelData);
        gl.uniform1f(this.uniforms.uExplode, this.explodeAmount);
        gl.uniform1f(this.uniforms.uImplode, this.implodeAmount);

        // 始终 100% 完整绘制全部粒子，绝不截断任何雕塑的头、尾、腿或彩球！
        gl.drawArrays(gl.POINTS, 0, this.particleCount);
      }

      // 2. 粒子日记同款高清 OLED 3D 照片层（预乘 Alpha 鲜艳通透 + 影室立体光 + 棱镜星尘环！）
      if (hdOpacity > 0.01 && hdReady) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.photoProgram);
        this.bindAttrList([
          [this.photoAttribs.aPos, this.bufHdPos, 3],
          [this.photoAttribs.aCol, this.bufHdCol, 4],
          [this.photoAttribs.aStyle, this.bufHdStyle, 4],
          [this.photoAttribs.aNorm, this.bufHdNorm, 2]
        ]);
        const u = this.photoUniforms;
        gl.uniform1f(u.uTime, this.time);
        gl.uniform1f(u.uOpacity, hdOpacity);
        gl.uniform1f(u.uRotY, this.rotY);
        gl.uniform1f(u.uRotX, this.rotX);
        gl.uniform1f(u.uZoom, this.zoom);
        gl.uniform1f(u.uUnitPx, this.unitPx);
        gl.uniform2f(u.uResolution, this.width, this.height);
        gl.uniform1f(u.uCenterYOffset, this.centerYOffsetNdc);
        gl.uniform2f(u.uHandOffset, this.handOffsetX, this.handOffsetY);
        gl.uniform1f(u.uDpr, this.dpr);
        gl.uniform4fv(u.uWakes, this.wakeData);
        gl.uniform2fv(u.uWakeVel, this.wakeVelData);
        gl.uniform1f(u.uExplode, this.explodeAmount);
        gl.uniform1f(u.uImplode, this.implodeAmount);
        gl.drawArrays(gl.POINTS, 0, this.hdPhotoCount);
      }
    }

    renderOverlay() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      this.renderSnow(ctx);
      this.renderHoldHalo(ctx);
      this.renderTrails(ctx);
      this.renderFireworks(ctx);

      // 所有照片专心稳稳挂在三款圣诞树枝上随树同步旋转；切换成圣诞老人/雪花/麋鹿/3D照片雕塑时纯净让出舞台！
      if (this.photoNodes.length > 0 && this.mode.startsWith("tree")) {
        const cosY = Math.cos(this.rotY), sinY = Math.sin(this.rotY);
        const cosX = Math.cos(this.rotX), sinX = Math.sin(this.rotX);
        this.renderPolaroids(ctx, cosY, sinY, cosX, sinX);
      } else {
        this.projectedPhotos = [];
      }
    }

    renderPolaroids(ctx, cosY, sinY, cosX, sinX) {
      // ✊ 握拳聚星时，树上照片第一时间率先向中心收缩隐去（绝不悬浮在空荡荡的星核外像 bug！）
      const fistFade = clamp(1 - this.implodeAmount * 2.6, 0, 1);
      // 形态切换回圣诞树时，照片伴随树枝成形优雅浮现
      const morphReveal = smoothstepJS(0.52, 0.90, this.morphProgress);
      const globalPhotoVis = fistFade * morphReveal;
      if (globalPhotoVis <= 0.015) {
        this.projectedPhotos = [];
        return;
      }

      const list = [];
      const total = this.photoNodes.length;

      // 照片越多自动越精致小巧，始终错落挂在 8 层枝冠上不拥挤不遮挡树形！
      const densityScale = total <= 4
        ? 1.0
        : (total <= 9 ? 0.85 : (total <= 16 ? 0.72 : 0.60));
      const baseSize = (this.isMobile ? 38 : 46) * densityScale;
      const centerPull = (1 - fistFade) * 0.42;
      const cxStage = this.width * 0.5;
      const cyStage = this.height * 0.48;

      for (let i = 0; i < total; i++) {
        const node = this.photoNodes[i];
        // 精准贴合圣诞树 8 层松枝外缘（彻底贴树悬挂，无悬空无乱飘！）
        const tierPos = ((1 - node.h) * 8) % 1;
        const flare = 0.74 + 0.30 * Math.pow(tierPos, 0.80);
        const rad = (0.03 + Math.pow(1 - node.h, 0.90) * 0.96) * flare + 0.03;

        const x = Math.cos(node.theta) * rad;
        const z = Math.sin(node.theta) * rad;
        const y = -1.00 + node.h * 2.16 - 0.02;

        const proj = this.project3D(x, y, z, cosY, sinY, cosX, sinX);
        if (!proj) continue;

        const lp = easeOutBack(node.launchProgress);
        const rawSx = this.width * 0.5 + (proj.sx - this.width * 0.5) * lp;
        const rawSy = (this.height - 90) + (proj.sy - (this.height - 90)) * lp;
        const sx = rawSx + (cxStage - rawSx) * centerPull;
        const sy = rawSy + (cyStage - rawSy) * centerPull;

        const isTargeted = fistFade > 0.85 && node.photo.id === this.hoveredPhotoId;
        const fa = isTargeted ? (node.focusAnim || 0) : 0;
        const frontness = clamp((proj.depth + 0.90) / 1.80, 0, 1);
        const baseAlpha = 0.18 + Math.pow(frontness, 1.3) * 0.80;
        const alpha = (baseAlpha + (1.0 - baseAlpha) * fa) * (globalPhotoVis * globalPhotoVis);
        const baseCardScale = 0.88 + 0.14 * frontness;
        const targetScale = Math.max(baseCardScale, this.hoveredPhotoBoost);
        const visScale = 0.52 + 0.48 * globalPhotoVis;
        const cardW = baseSize * proj.scale * (baseCardScale + (targetScale - baseCardScale) * fa) * lp * visScale;
        const cardH = cardW * 1.12;

        // 随树转动时的真实 3D 侧转透视（被手势选中放大时自动转正方便看清画面！）
        const relSin = clamp(Math.sin(node.theta - this.rotY), -1, 1);
        const rawPerspX = 0.76 + 0.24 * Math.abs(relSin);
        const perspX = rawPerspX + (1.0 - rawPerspX) * fa;

        list.push({
          node, index: i, sx, sy, cardW, cardH, perspX,
          halfW: cardW * 0.54, halfH: cardH * 0.54,
          depth: proj.depth, alpha, frontness, isTargeted, focusAnim: fa
        });
      }

      // 被选中的照片永远排在最顶层绘制，哪怕树上挂满 20+ 张也不会被旁边照片遮挡！
      list.sort((a, b) => ((a.isTargeted ? 1 : 0) - (b.isTargeted ? 1 : 0)) || (a.depth - b.depth));
      this.projectedPhotos = list;

      for (const p of list) {
        const img = p.node.photo.img;
        const fa = p.focusAnim || 0;
        ctx.save();
        ctx.translate(p.sx, p.sy);
        ctx.rotate((p.node.tilt + Math.sin(this.time * 1.05 + p.node.swayPhase) * 0.026) * (1 - fa * 0.82));
        ctx.scale(p.perspX, 1);
        ctx.globalAlpha = p.alpha;

        const w = p.cardW, h = p.cardH;
        const r = Math.max(4, w * 0.14);

        // 被手势锁定时绘制柔和香槟金外圈光环，一眼确认即将打开哪张照片！
        if (fa > 0.12) {
          ctx.save();
          ctx.strokeStyle = `rgba(255, 228, 152, ${(fa * 0.58).toFixed(3)})`;
          ctx.lineWidth = 2.0;
          ctx.shadowColor = "rgba(255, 224, 140, 0.92)";
          ctx.shadowBlur = 18 * fa;
          ctx.beginPath();
          ctx.roundRect(-w * 0.5 - 4, -h * 0.5 - 4, w + 8, h + 8, r + 3);
          ctx.stroke();
          ctx.restore();
        }

        // 暖金微光阴影，自然贴合松枝
        ctx.shadowColor = fa > 0.2 ? "rgba(255, 232, 162, 0.95)" : "rgba(0, 0, 0, 0.42)";
        ctx.shadowBlur = 10 + 18 * fa;

        // 通透轻柔珍珠玻璃挂饰框（无丑绳、不突兀！）
        ctx.fillStyle = fa > 0.2 ? "rgba(255, 250, 236, 0.28)" : "rgba(255, 252, 245, 0.20)";
        ctx.beginPath();
        ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
        ctx.fill();

        ctx.shadowBlur = 0;

        // 圆角照片主体（经典小拍立得比例，底部微留呼吸感）
        const pad = Math.max(2, w * 0.07);
        const imgW = w - pad * 2;
        const imgH = imgW;
        const imgX = -imgW * 0.5;
        const imgY = -h * 0.5 + pad;
        const imgR = Math.max(3, r - pad * 0.55);

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(imgX, imgY, imgW, imgH, imgR);
        ctx.clip();

        if (img && img.complete && img.naturalWidth > 0) {
          const iw = img.naturalWidth, ih = img.naturalHeight, side = Math.min(iw, ih);
          ctx.drawImage(img, (iw - side) * 0.5, (ih - side) * 0.5, side, side, imgX, imgY, imgW, imgH);
        } else {
          ctx.fillStyle = "rgba(18, 30, 56, 0.65)";
          ctx.fillRect(imgX, imgY, imgW, imgH);
        }

        // 左上角微妙玻璃高光
        const sheen = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
        sheen.addColorStop(0, "rgba(255, 255, 255, 0.22)");
        sheen.addColorStop(0.4, "rgba(255, 255, 255, 0.0)");
        ctx.fillStyle = sheen;
        ctx.fillRect(imgX, imgY, imgW, imgH);
        ctx.restore();

        // 极细香槟金镶边
        ctx.strokeStyle = fa > 0.2 ? "rgba(255, 242, 198, 0.96)" : "rgba(255, 244, 214, 0.56)";
        ctx.lineWidth = 0.95 + 0.85 * fa;
        ctx.beginPath();
        ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
        ctx.stroke();

        // 顶部贴枝小金珠扣（紧贴框顶，彻底告别浮空假绳！）
        ctx.fillStyle = "#f7d98c";
        ctx.beginPath();
        ctx.arc(0, -h * 0.5, Math.max(1.8, w * 0.045), 0, Math.PI * 2);
        ctx.fill();

        // 多张照片手势锁定时，在焦点照片正下方显示精致小巧的磨砂编号/标题胶囊
        if (this.hoveredPhotoShowLabel && fa > 0.45) {
          const cap = (p.node.photo.caption || "").trim();
          const labelText = cap ? (cap.length > 7 ? `${cap.slice(0, 7)}…` : cap) : `${p.index + 1} / ${total}`;
          ctx.save();
          ctx.globalAlpha = Math.min(1, (fa - 0.35) / 0.65);
          ctx.font = "500 10.5px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
          const tw = ctx.measureText(labelText).width;
          const pw = tw + 14;
          const ph = 18;
          const py = h * 0.5 + 8;
          ctx.fillStyle = "rgba(10, 18, 36, 0.72)";
          ctx.strokeStyle = "rgba(245, 212, 135, 0.58)";
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.roundRect(-pw * 0.5, py, pw, ph, 9);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#fae4aa";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(labelText, 0, py + ph * 0.52);
          ctx.restore();
        }

        ctx.restore();
      }
    }

    renderSnow(ctx) {
      const mul = this.blizzardTimer > 0 ? 2.2 : 1;
      for (let i = 0; i < this.snow.length; i++) {
        const s = this.snow[i];
        s.sway += 0.016;
        s.y += s.vy * mul;
        s.x += (s.vx + Math.sin(s.sway) * 0.26) * mul;
        if (s.y > this.height + 10) { s.y = -8; s.x = Math.random() * this.width; }
        if (s.x < -10) s.x = this.width + 10;
        if (s.x > this.width + 10) s.x = -10;
        ctx.fillStyle = `rgba(240, 248, 255, ${s.alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    renderHoldHalo(ctx) {
      if (!this.isChargingHold || this.holdCharge <= 0.02) return;
      const hx = this.holdPos.x;
      const hy = this.holdPos.y;
      const p = clamp(this.holdCharge, 0, 1);
      const pulse = (this.time * 0.72) % 1;
      const r1 = 18 + pulse * 96;
      const a1 = (1 - pulse) * 0.55 * p;

      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      // 指尖柔和香槟星辉核心
      const grad = ctx.createRadialGradient(hx, hy, 2, hx, hy, 34 + p * 18);
      grad.addColorStop(0, `rgba(255, 246, 214, ${(0.42 * p).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(245, 212, 135, ${(0.14 * p).toFixed(3)})`);
      grad.addColorStop(1, "rgba(245, 212, 135, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hx, hy, 34 + p * 18, 0, Math.PI * 2);
      ctx.fill();

      // 细雅同心扩散星光涟漪环
      ctx.strokeStyle = `rgba(255, 236, 178, ${a1.toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(hx, hy, r1, 0, Math.PI * 2);
      ctx.stroke();

      const pulse2 = (this.time * 0.72 + 0.5) % 1;
      const r2 = 18 + pulse2 * 96;
      const a2 = (1 - pulse2) * 0.36 * p;
      ctx.strokeStyle = `rgba(180, 226, 255, ${a2.toFixed(3)})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(hx, hy, r2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    renderTrails(ctx) {
      for (let i = this.trails.length - 1; i >= 0; i--) {
        const t = this.trails[i];
        t.x += t.vx; t.y += t.vy; t.life -= 0.036;
        if (t.life <= 0) { this.trails.splice(i, 1); continue; }
        ctx.fillStyle = `rgba(255, 236, 186, ${t.life * 0.65})`;
        ctx.beginPath(); ctx.arc(t.x, t.y, t.size * t.life, 0, Math.PI * 2); ctx.fill();
      }
    }

    renderFireworks(ctx) {
      if (!this.fireworks.length) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = this.fireworks.length - 1; i >= 0; i--) {
        const f = this.fireworks[i];
        f.x += f.vx; f.y += f.vy; f.vx *= 0.968; f.vy = f.vy * 0.968 + 0.032; f.life -= f.decay;
        if (f.life <= 0) { this.fireworks.splice(i, 1); continue; }
        ctx.globalAlpha = f.life;
        ctx.fillStyle = f.color;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.size * (0.4 + 0.6 * f.life), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  function clamp(v, min, max) {
    if (!Number.isFinite(v)) return min;
    return Math.max(min, Math.min(max, v));
  }
  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  function easeOutBack(x) {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  window.WebGLChristmasScene = WebGLChristmasScene;
})();
