/**
 * three-scene.js
 * Renders the animated 3D AI core: an icosahedral core, orbiting ring
 * lattices, and an ambient particle field. Exposes a small public API
 * (window.JarvisScene) so app.js can drive color/intensity by state
 * without knowing anything about Three.js internals.
 */

(function () {
  const STATE_COLORS = {
    standby: 0x49d8e6,
    listening: 0x5be089,
    thinking: 0xf2a33d,
    executing: 0x8b7bff,
    speaking: 0x49d8e6,
    error: 0xe6495e,
  };

  let renderer, scene, camera;
  let core, coreWire, particles, rings = [];
  let clock;
  let targetColor = new (window.THREE ? THREE.Color : Object)(STATE_COLORS.standby);
  let currentColor;
  let energy = 0.35; // 0..1 drives pulse amplitude / rotation speed
  let targetEnergy = 0.35;
  let baseEnergy = 0.35; // energy floor set by the current app state
  let voiceLevel = 0; // 0..1 real/approximated audio amplitude on top of baseEnergy
  let mouse = { x: 0, y: 0 };
  let started = false;

  function init(canvas) {
    if (!window.THREE) {
      console.warn("Three.js failed to load — core visualization disabled.");
      return;
    }

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 7.2);

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    currentColor = new THREE.Color(STATE_COLORS.standby);

    // Ambient + point light for subtle shading on the core
    scene.add(new THREE.AmbientLight(0x334455, 1.1));
    const point = new THREE.PointLight(0x49d8e6, 1.4, 20);
    point.position.set(3, 2, 4);
    scene.add(point);

    buildCore();
    buildRings();
    buildParticles();

    clock = new THREE.Clock();
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    started = true;
    animate();
  }

  function buildCore() {
    const geo = new THREE.IcosahedronGeometry(1.15, 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x0c1118,
      emissive: 0x49d8e6,
      emissiveIntensity: 0.5,
      metalness: 0.3,
      roughness: 0.35,
      flatShading: true,
    });
    core = new THREE.Mesh(geo, mat);
    scene.add(core);

    const wireGeo = new THREE.IcosahedronGeometry(1.3, 1);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x49d8e6,
      wireframe: true,
      transparent: true,
      opacity: 0.35,
    });
    coreWire = new THREE.Mesh(wireGeo, wireMat);
    scene.add(coreWire);
  }

  function buildRings() {
    const specs = [
      { radius: 2.1, tube: 0.006, tilt: [1.2, 0.3, 0], speed: 0.12 },
      { radius: 2.55, tube: 0.004, tilt: [0.4, 1.4, 0.2], speed: -0.09 },
      { radius: 3.0, tube: 0.005, tilt: [1.5, 0.9, 0.5], speed: 0.06 },
    ];

    specs.forEach((s) => {
      const geo = new THREE.TorusGeometry(s.radius, s.tube, 8, 128);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x49d8e6,
        transparent: true,
        opacity: 0.4,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.set(s.tilt[0], s.tilt[1], s.tilt[2]);
      mesh.userData.speed = s.speed;
      scene.add(mesh);
      rings.push(mesh);
    });
  }

  function buildParticles() {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 3.6 + Math.random() * 2.6;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x49d8e6,
      size: 0.02,
      transparent: true,
      opacity: 0.5,
      sizeAttenuation: true,
    });
    particles = new THREE.Points(geo, mat);
    scene.add(particles);
  }

  function onResize() {
    if (!renderer) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  function onPointerMove(e) {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
  }

  function animate() {
    if (!started) return;
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();
    const dt = clock.getDelta();

    // ease energy & color toward targets
    energy += (targetEnergy - energy) * Math.min(1, dt * 3);
    currentColor.lerp(targetColor, Math.min(1, dt * 3));

    core.material.emissive.copy(currentColor);
    core.material.emissiveIntensity = 0.35 + energy * 0.9;
    coreWire.material.color.copy(currentColor);
    particles.material.color.copy(currentColor);
    rings.forEach((r) => (r.material.color = currentColor));

    const pulse = 1 + Math.sin(t * (1.4 + energy * 3)) * (0.02 + energy * 0.05);
    core.scale.setScalar(pulse);
    coreWire.rotation.y += dt * (0.08 + energy * 0.5);
    coreWire.rotation.x += dt * (0.04 + energy * 0.3);
    core.rotation.y -= dt * (0.05 + energy * 0.3);

    rings.forEach((r) => {
      r.rotation.z += dt * r.userData.speed * (0.6 + energy * 1.8);
    });

    particles.rotation.y += dt * (0.01 + energy * 0.04);

    // subtle camera drift toward pointer
    camera.position.x += (mouse.x * 0.6 - camera.position.x) * 0.03;
    camera.position.y += (-mouse.y * 0.4 - camera.position.y) * 0.03;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
  }

  function setState(stateKey) {
    const hex = STATE_COLORS[stateKey] || STATE_COLORS.standby;
    targetColor = new THREE.Color(hex);
    const energyMap = { standby: 0.3, listening: 0.7, thinking: 0.85, executing: 1.0, speaking: 0.6, error: 0.5 };
    baseEnergy = energyMap[stateKey] ?? 0.4;
    voiceLevel = 0;
    targetEnergy = baseEnergy;
  }

  function setVoiceLevel(level) {
    // level: 0..1 real (or approximated) playback/microphone amplitude,
    // layered on top of the current state's base energy so the core
    // visibly reacts to actual sound rather than a generic loop.
    voiceLevel = Math.max(0, Math.min(1, level));
    targetEnergy = Math.max(baseEnergy, baseEnergy * 0.5 + voiceLevel * 0.9);
    if (rings.length) {
      rings.forEach((r) => (r.material.opacity = 0.4 + voiceLevel * 0.5));
    }
  }

  window.JarvisScene = { init, setState, setVoiceLevel };
})();
