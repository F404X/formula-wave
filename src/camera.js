// Chase camera: behind and above the car, aimed so the car sits low on screen and the road ahead fills the view.
import * as THREE from 'three';
import { CAMERA } from './config.js';

export function createChaseCamera() {
  const cam = new THREE.PerspectiveCamera(CAMERA.FOV, 1, CAMERA.NEAR, CAMERA.FAR);
  const look = new THREE.Vector3();
  let yaw = 0, dist = CAMERA.DIST_MIN;

  function place(x, z) {
    const el = (CAMERA.PITCH_DEG * Math.PI) / 180, aim = el - (CAMERA.CAR_DROP * CAMERA.FOV * Math.PI) / 360;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), back = dist * Math.cos(el);
    cam.position.set(x - fx * back, dist * Math.sin(el), z - fz * back);
    look.set(cam.position.x + fx * Math.cos(aim), cam.position.y - Math.sin(aim), cam.position.z + fz * Math.cos(aim));
    cam.lookAt(look);
  }

  return {
    cam,
    snap(car) { yaw = car.yaw; dist = CAMERA.DIST_MIN; place(car.x, car.z); },
    update(car, vmax, dt) {
      let dy = car.yaw - yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      yaw += dy * (1 - Math.exp(-CAMERA.YAW_LERP * dt));
      const sp = Math.min(1, Math.max(0, car.vf) / vmax);
      dist += (CAMERA.DIST_MIN + (CAMERA.DIST_MAX - CAMERA.DIST_MIN) * sp - dist) * (1 - Math.exp(-CAMERA.DIST_LERP * dt));
      place(car.x, car.z); // car tracked without lag, only heading and distance are smoothed
    },
    // slow orbit around a point (menu background)
    orbit(x, z, t) { yaw = t * 0.15; dist = 42; place(x, z); },
  };
}
