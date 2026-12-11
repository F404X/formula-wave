// Garage: rotating car on a turntable with live trail preview.
import * as THREE from 'three';
import { buildCarModel, buildCarModelUltra, part } from './carModel.js';
import { createParticles } from './particles.js';

export function createGarage(material) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#17171d');
  scene.fog = new THREE.Fog('#17171d', 30, 70);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x303040, 2.4));
  const key = new THREE.DirectionalLight(0xfff1d6, 2.4); key.position.set(4, 8, 6); scene.add(key);

  const platGeo = part(new THREE.CylinderGeometry(4.2, 4.4, 0.3, 16), 0, 0.15, 0, '#2a2a32');
  const ringGeo = part(new THREE.CylinderGeometry(4.6, 4.6, 0.12, 16), 0, 0.06, 0, '#ffd400');
  const floorGeo = part(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), 0, 0, 0, '#202028');
  const platform = new THREE.Group();
  for (const g of [floorGeo, ringGeo, platGeo]) platform.add(new THREE.Mesh(g, material));
  scene.add(platform);

  const cam = new THREE.PerspectiveCamera(36, 1, 0.5, 120);
  const particles = createParticles(scene, { cube: 260, oct: 80, ico: 80, heart: 80 });
  let model = null, angle = 0, trail = 'none';
  const pivot = new THREE.Group(); pivot.position.y = 0.3; scene.add(pivot);

  return {
    scene, cam,
    setCar(def, c1, c2, ultra) {
      if (model) model.dispose();
      model = ultra ? buildCarModelUltra(def, c1, c2) : buildCarModel(def, c1, c2, material);
      pivot.add(model.group);
      model.wheels.forEach((w) => (w.rotation.y = 0.25));
    },
    setColors(c1, c2) { model?.setColors(c1, c2); },
    setTrail(id) { trail = id; particles.clear(); },
    resize(w, h) {
      cam.aspect = w / h;
      const portrait = h > w;
      // keep the car centered in the area not covered by the side/bottom panel
      cam.setViewOffset(w, h, portrait ? 0 : w * 0.2, portrait ? h * 0.24 : 0, w, h);
      const D = Math.max(14, 10 / (0.65 * cam.aspect)); // narrow screens: step back so the car fits the width
      cam.position.set(0, D * 0.44, D);
      cam.lookAt(0, 0.6, 0);
      cam.updateProjectionMatrix();
    },
    update(dt) {
      angle += dt * 0.7;
      pivot.rotation.y = angle;
      // rear of the car in world space
      const rx = -Math.sin(angle) * 2.5, rz = -Math.cos(angle) * 2.5;
      particles.trail(trail, dt, rx, 0.6, rz, angle, 2);
      particles.update(dt);
      model?.spin?.(dt * 3);
    },
    particles,
  };
}
