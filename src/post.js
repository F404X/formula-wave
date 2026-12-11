// Render pipeline. Low/Medium/High render straight to the (pixelated) canvas, exactly as before.
// Ultra adds: Khronos PBR Neutral tone mapping (keeps the paint colors true), soft sun shadows that follow the car, a sky environment map for car reflections,
// subtle bloom (desktop) and, with the "Antialiasing" option, a 4x MSAA render target + smooth (bilinear) upscaling.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { setUltraEnv } from './carModel.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const SHADOW_HALF = 38; // meters around the car covered by the shadow map

export function createPost(renderer, { mobile, tod }) {
  let ultra = false, aa = false, composer = null, renderPass = null, bloom = null;
  let w = 2, h = 2, envTex = null, envAge = 0, pmrem = null, lastScene = null, marked = 0, sunLight = null;
  const snapV = new THREE.Vector3();
  const api = {
    get ultra() { return ultra; },
    get aa() { return ultra && aa; },
    get env() { return envTex; },
    configure(opts) {
      const wasUltra = ultra, wasAA = aa;
      ultra = !!opts.ultra; aa = !!opts.aa;
      renderer.shadowMap.enabled = ultra;
      renderer.shadowMap.type = THREE.PCFShadowMap; // soft (filtered) in this three version
      renderer.toneMapping = ultra ? THREE.NeutralToneMapping : THREE.NoToneMapping; // applied by OutputPass
      renderer.toneMappingExposure = 1.0;
      tod.setFogScale(ultra ? 0.85 : 1);
      if (wasUltra !== ultra || wasAA !== aa) { disposeComposer(); lastScene = null; }
      if (ultra) buildComposer();
      else { envTex?.dispose(); envTex = null; setUltraEnv(null); }
      renderer.domElement.classList.toggle('smooth', ultra && aa); // bilinear upscaling instead of chunky pixels
    },
    resize(width, height) { w = width; h = height; composer?.setSize(w, h); },
    // call after a new scene was built / lights replaced
    attach(scene) { lastScene = scene; marked = 0; },
    refreshEnv() {
      if (!ultra) return;
      pmrem ||= new THREE.PMREMGenerator(renderer);
      const es = new THREE.Scene(), proxy = tod.skyProxy();
      es.add(new THREE.Mesh(proxy.geometry, proxy.material));
      const old = envTex;
      envTex = pmrem.fromScene(es, 0.02, 1, 1100).texture;
      setUltraEnv(envTex);
      old?.dispose();
      envAge = 0;
    },
    render(scene, cam, car, dt) {
      if (!ultra) { renderer.render(scene, cam); return; }
      if (scene !== lastScene) api.attach(scene);
      if (!envTex) api.refreshEnv();
      else if ((envAge += dt) > 20) api.refreshEnv(); // real-time sky drifts
      if (car) updateShadows(scene, car);
      renderPass.scene = scene; renderPass.camera = cam;
      composer.render();
    },
  };

  function updateShadows(scene, car) {
    if (sunLight !== tod.sunLight) {
      if (sunLight) sunLight.castShadow = false;
      sunLight = tod.sunLight;
      if (!sunLight) return;
      const s = sunLight.shadow, m = mobile ? 1024 : 2048;
      sunLight.castShadow = true;
      s.mapSize.set(m, m); s.map?.dispose(); s.map = null;
      const c = s.camera; c.left = c.bottom = -SHADOW_HALF; c.right = c.top = SHADOW_HALF; c.near = 1; c.far = 260; c.updateProjectionMatrix();
      s.bias = -0.0004; s.normalBias = 0.35; s.radius = 2.5;
      if (!sunLight.target.parent) scene.add(sunLight.target);
    }
    snapV.set(Math.round(car.x), 0, Math.round(car.z));
    sunLight.target.position.copy(snapV);
    sunLight.position.copy(snapV).addScaledVector(tod.sunDir, 130);
    sunLight.target.updateMatrixWorld();
    if (marked++ % 90 === 0) scene.traverse((o) => { if (o.isMesh && !o.userData.noShadow && !o.isSky && o.material.isMeshLambertMaterial) o.receiveShadow = true; });
  }

  function disposeComposer() { composer?.dispose(); composer = null; if (sunLight) sunLight.castShadow = false; sunLight = null; }

  function buildComposer() {
    if (composer) return;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: aa ? 4 : 0 });
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(1);
    renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    composer.addPass(renderPass);
    if (!mobile) { bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.5, 0.95); composer.addPass(bloom); }
    const out = new OutputPass();
    composer.addPass(out);
    composer.setSize(w, h);
  }
  return api;
}
