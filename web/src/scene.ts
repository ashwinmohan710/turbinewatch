import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { positions, type Turbine } from "./farm.ts";

export type State = { rpm: number; heading: number; alert: boolean; selected: boolean };

const white = new THREE.MeshStandardMaterial({ color: 0xf4f5f2, roughness: 0.55 });

function blade(length: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-1, 2);
  shape.bezierCurveTo(-3.6, length * 0.22, -2.2, length * 0.55, -0.3, length);
  shape.lineTo(0.3, length);
  shape.bezierCurveTo(0.9, length * 0.55, 1.3, length * 0.25, 1, 2);
  return new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false });
}

/** Ground height anywhere, pulled towards the surveyed height of nearby turbines. */
function terrain(spots: { east: number; north: number; up: number }[]) {
  return (x: number, z: number) => {
    let sum = 0;
    let weight = 0.00000015;
    for (const s of spots) {
      const w = 1 / (((x - s.east) ** 2 + (z + s.north) ** 2) ** 2 / 1e8 + 1);
      sum += s.up * 2.2 * w;
      weight += w;
    }
    const roll = 7 * Math.sin(x / 190) * Math.cos(z / 230) + 3 * Math.sin((x + z) / 77);
    // The farm sits on one broad hill. Its height is drawn larger than life to read on screen.
    return 150 * Math.exp(-(x * x + z * z) / 620 ** 2) + sum / weight + roll - 110;
  };
}

export function createScene(host: HTMLElement, turbines: Turbine[], onPick: (id: number) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb7d7ee);
  scene.fog = new THREE.Fog(0xcfe3ee, 1500, 3800);
  const camera = new THREE.PerspectiveCamera(36, 1, 1, 9000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 250;
  controls.maxDistance = 2600;
  controls.enablePan = false;
  controls.target.set(0, 110, 0);

  scene.add(new THREE.HemisphereLight(0xdff0ff, 0x4d6b35, 1.5));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.9);
  sun.position.set(-600, 700, 500);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -900, right: 900, top: 900, bottom: -900, far: 2500 });
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);

  const spots = positions(turbines);
  const height = terrain(spots);
  const ground = new THREE.PlaneGeometry(5200, 5200, 200, 200).rotateX(-Math.PI / 2);
  const at = ground.getAttribute("position");
  const colors: number[] = [];
  const shade = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    const z = at.getZ(i);
    at.setY(i, height(x, z));
    // A patchwork of fields.
    const field = Math.abs(Math.sin(Math.floor((x + z * 0.3) / 210) * 12.9898 + Math.floor((z - x * 0.2) / 170) * 78.233));
    shade.setHSL(0.19 + (field % 0.37) * 0.3, 0.42, 0.36 + ((field * 7) % 1) * 0.12);
    colors.push(shade.r, shade.g, shade.b);
  }
  ground.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const land = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  land.receiveShadow = true;
  scene.add(land);

  const units = turbines.map((t, k) => {
    const base = new THREE.Group();
    const { east, north } = spots[k];
    base.position.set(east, height(east, -north), -north);
    base.userData.id = t.id;
    base.scale.setScalar(1.45);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 4.6, t.hub_height, 20), white);
    tower.position.y = t.hub_height / 2;
    const yaw = new THREE.Group();
    yaw.position.y = t.hub_height;
    const skin = white.clone();
    const nacelle = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 14), skin);
    nacelle.position.z = -2;
    const rotor = new THREE.Group();
    rotor.position.z = 7;
    rotor.add(new THREE.Mesh(new THREE.SphereGeometry(3, 16, 12), white));
    const geometry = blade(t.rotor_diameter / 2);
    for (let b = 0; b < 3; b++) {
      const mesh = new THREE.Mesh(geometry, white);
      mesh.rotation.z = (b * Math.PI * 2) / 3;
      mesh.castShadow = true;
      rotor.add(mesh);
    }
    rotor.rotation.z = k * 0.7;
    tower.castShadow = nacelle.castShadow = true;
    yaw.add(nacelle, rotor);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(34, 2.5, 8, 64).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff6a13 }),
    );
    ring.position.y = 6;
    // A wide invisible column makes the thin tower easy to click.
    const target = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, t.hub_height + 30, 8), new THREE.MeshBasicMaterial());
    target.visible = false;
    target.position.y = (t.hub_height + 30) / 2;
    base.add(tower, yaw, ring, target);
    scene.add(base);
    return { turbine: t, base, yaw, rotor, ring, skin, target, state: { rpm: 0, heading: 250, alert: false, selected: false } };
  });

  const ray = new THREE.Raycaster();
  let down = [0, 0];
  renderer.domElement.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const box = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1),
      camera,
    );
    const hit = ray.intersectObjects(units.map((u) => u.target), false)[0];
    if (hit) onPick(hit.object.parent!.userData.id);
  });

  const labels = units.map((u) => {
    const label = document.createElement("button");
    label.className = "tag";
    label.onclick = () => onPick(u.turbine.id);
    host.appendChild(label);
    return label;
  });

  let panel = 0;
  // Slide the view left while the side panel covers part of it.
  const frame = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (panel && w > 800) camera.setViewOffset(w, h, panel / 2, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    frame();
    // Pull back on narrow screens so all six stay in view.
    const distance = 1250 * Math.max(1, 1.7 / camera.aspect);
    controls.maxDistance = distance * 1.6;
    camera.position.set(0.22, 0.2, 0.95).normalize().multiplyScalar(distance).add(controls.target);
  };
  const watcher = new ResizeObserver(resize);
  watcher.observe(host);

  const clock = new THREE.Clock();
  const top = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    controls.update();
    units.forEach((u, k) => {
      u.rotor.rotation.z -= (u.state.rpm / 60) * Math.PI * 2 * dt;
      // Compass heading of the nacelle: 0 is north, which is -z here.
      u.yaw.rotation.y = Math.PI - (u.state.heading * Math.PI) / 180;
      u.ring.visible = u.state.alert || u.state.selected;
      (u.ring.material as THREE.MeshBasicMaterial).color.set(u.state.alert ? 0xff6a13 : 0x123a5c);
      u.ring.scale.setScalar(u.state.alert ? 1 + 0.12 * Math.sin(clock.elapsedTime * 4) : 1);
      u.skin.color.set(u.state.alert ? 0xff7a1f : 0xf4f5f2);
      u.skin.emissive.set(u.state.alert ? 0x8a2f00 : 0x000000);
      top.set(0, (u.turbine.hub_height + u.turbine.rotor_diameter / 2 + 12) * 1.45, 0).add(u.base.position).project(camera);
      labels[k].style.transform = `translate(-50%, -100%) translate(${((top.x + 1) / 2) * host.clientWidth}px, ${((1 - top.y) / 2) * host.clientHeight}px)`;
    });
    renderer.render(scene, camera);
  });

  return {
    cover(width: number) {
      panel = width;
      frame();
    },
    update(id: number, state: State, text: string) {
      const k = units.findIndex((u) => u.turbine.id === id);
      units[k].state = state;
      if (labels[k].textContent !== text) labels[k].textContent = text;
      labels[k].classList.toggle("alert", state.alert);
      labels[k].classList.toggle("selected", state.selected);
    },
    dispose() {
      watcher.disconnect();
      renderer.setAnimationLoop(null);
      renderer.dispose();
      host.replaceChildren();
    },
  };
}
