import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const palette = {
  wall: 0xf2e2dc,
  wallPanel: 0x9698b8,
  floor: 0x252c68,
  trim: 0x777eaa,
  wood: 0xc87832,
  woodLight: 0xf1a345,
  apron: 0x626783,
  metal: 0xa9aaba,
  chair: 0x075be4,
  chairLight: 0x176df0,
  uniform: 0x568b86,
  uniformDark: 0x405e60,
  board: 0x164637,
  ink: 0xf5ebd6,
  skin: 0xf0bd91,
};

const studentLooks = [
  { jacket: 0x287a78, shirt: 0xe9bd54, pants: 0x303d57, hair: 0x50342b, style: 'swept' },
  { jacket: 0x773b68, shirt: 0x773b68, pants: 0x493b3b, hair: 0x4c3028, style: 'round' },
  { jacket: 0xe75d37, shirt: 0xe75d37, pants: 0x4c5637, hair: 0x60402e, style: 'curls' },
  { jacket: 0x275db4, shirt: 0xd7b879, pants: 0xc3a77c, hair: 0x50332b, style: 'bob' },
] as const;

const colliders: THREE.Box3[] = [];

interface FurnitureMaterials {
  deskTop: THREE.Material;
  chairSeat: THREE.Material;
  chairBack: THREE.Material;
  apron: THREE.Material;
  metal: THREE.Material;
}

export interface ClassroomSeat {
  id: string;
  target: THREE.Object3D;
  sittingPosition: THREE.Vector3Tuple;
  standingPosition: THREE.Vector3Tuple;
  yaw: number;
}

export interface SnackOption {
  id: string;
  name: string;
  icon: string;
  color: number;
}

export interface SnackCabinetDoor {
  snack: SnackOption;
  pivot: THREE.Group;
  hitTarget: THREE.Mesh;
  highlight: THREE.BoxHelper;
  contents: THREE.Group;
  openAngle: number;
  open: boolean;
}

export interface SnackCabinet {
  root: THREE.Group;
  bounds: THREE.Box3;
  hoverTargets: THREE.Object3D[];
  outline: THREE.BoxHelper;
  doors: SnackCabinetDoor[];
}

type ClassroomSeatPlacement = Omit<ClassroomSeat, 'target'>;

function box(
  parent: THREE.Group,
  size: THREE.Vector3Tuple,
  position: THREE.Vector3Tuple,
  color: number,
  options: { collider?: boolean; material?: THREE.Material; radius?: number } = {},
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(...size);
  const material = options.material ?? new THREE.MeshStandardMaterial({ color, roughness: 0.82 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.castShadow = size[1] > 0.18;
  mesh.receiveShadow = true;
  parent.add(mesh);
  if (options.collider) {
    mesh.updateWorldMatrix(true, false);
    const worldPosition = mesh.getWorldPosition(new THREE.Vector3());
    const radius = options.radius ?? 0;
    colliders.push(new THREE.Box3(
      new THREE.Vector3(worldPosition.x - size[0] / 2 - radius, 0, worldPosition.z - size[2] / 2 - radius),
      new THREE.Vector3(worldPosition.x + size[0] / 2 + radius, 2.4, worldPosition.z + size[2] / 2 + radius),
    ));
  }
  return mesh;
}

function makeWoodMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the classroom wood texture.');

  const grain = context.createLinearGradient(0, 0, 0, canvas.height);
  grain.addColorStop(0, '#f5b75e');
  grain.addColorStop(0.5, '#e99a42');
  grain.addColorStop(1, '#f4b65d');
  context.fillStyle = grain;
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let line = 0; line < 30; line += 1) {
    const y = line * 9 + 3;
    context.beginPath();
    context.moveTo(0, y);
    context.bezierCurveTo(72, y - 5, 168, y + 6, canvas.width, y - 2);
    context.strokeStyle = line % 3 === 0 ? 'rgba(147, 74, 26, 0.16)' : 'rgba(255, 222, 150, 0.2)';
    context.lineWidth = line % 3 === 0 ? 2 : 1;
    context.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 1);
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.48 });
}

function makeFloorMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the classroom floor texture.');

  context.fillStyle = '#252c68';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let row = 0; row < 32; row += 1) {
    for (let column = 0; column < 32; column += 1) {
      const x = column * 4 + (row % 2) * 2;
      const y = row * 4;
      context.fillStyle = (row + column) % 3 === 0
        ? 'rgba(112, 124, 205, 0.25)'
        : 'rgba(12, 19, 70, 0.24)';
      context.fillRect(x, y, 2, 1);
      context.fillRect(x + 1, y + 1, 1, 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(28, 21);
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.92 });
}

function makeWainscot(room: THREE.Group, size: THREE.Vector3Tuple, position: THREE.Vector3Tuple): void {
  box(room, size, position, palette.wallPanel, {
    material: new THREE.MeshStandardMaterial({ color: palette.wallPanel, roughness: 0.88 }),
  });
}

function sphere(parent: THREE.Group, radius: number, position: THREE.Vector3Tuple, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 18, 14),
    new THREE.MeshStandardMaterial({ color, roughness: 0.72 }),
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function ellipsoid(
  parent: THREE.Group,
  size: THREE.Vector3Tuple,
  position: THREE.Vector3Tuple,
  color: number,
): THREE.Mesh {
  const mesh = sphere(parent, 1, position, color);
  mesh.scale.set(...size);
  return mesh;
}

function limb(
  parent: THREE.Group,
  start: THREE.Vector3Tuple,
  end: THREE.Vector3Tuple,
  radius: number,
  color: number,
): THREE.Mesh {
  const from = new THREE.Vector3(...start);
  const to = new THREE.Vector3(...end);
  const direction = new THREE.Vector3().subVectors(to, from);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.82, radius, direction.length(), 12),
    new THREE.MeshStandardMaterial({ color, roughness: 0.78 }),
  );
  mesh.position.copy(from.add(to).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function makePurpleHoodieStudent(parent: THREE.Group): void {
  const person = new THREE.Group();
  parent.add(person);

  const purple = 0x773b68;
  const hood = 0x54294e;
  const skin = 0xf0bd91;
  const pants = 0x493b3b;

  ellipsoid(person, [0.2, 0.16, 0.2], [0, 0.66, 0.02], pants);
  ellipsoid(person, [0.17, 0.13, 0.2], [-0.17, 0.64, -0.02], pants);
  ellipsoid(person, [0.17, 0.13, 0.2], [0.17, 0.64, -0.02], pants);

  ellipsoid(person, [0.105, 0.31, 0.105], [-0.17, 0.51, -0.4], pants);
  ellipsoid(person, [0.105, 0.31, 0.105], [0.17, 0.51, -0.4], pants);
  ellipsoid(person, [0.115, 0.08, 0.18], [-0.17, 0.09, -0.49], 0xe9e0d1);
  ellipsoid(person, [0.115, 0.08, 0.18], [0.17, 0.09, -0.49], 0xe9e0d1);

  ellipsoid(person, [0.37, 0.34, 0.29], [0, 1.02, 0.04], purple);
  ellipsoid(person, [0.34, 0.16, 0.29], [0, 1.18, 0.08], hood);
  ellipsoid(person, [0.12, 0.2, 0.11], [-0.27, 1.1, 0.06], purple);
  ellipsoid(person, [0.12, 0.2, 0.11], [0.27, 1.1, 0.06], purple);

  for (const side of [-1, 1]) {
    limb(person, [side * 0.3, 1.14, 0.04], [side * 0.35, 1.0, -0.3], 0.105, purple);
    limb(person, [side * 0.35, 1.0, -0.3], [side * 0.31, 0.91, -0.68], 0.08, purple);
    ellipsoid(person, [0.09, 0.07, 0.075], [side * 0.31, 0.9, -0.69], skin);
  }
  ellipsoid(person, [0.085, 0.12, 0.09], [0, 1.19, 0.015], skin);

  ellipsoid(person, [0.305, 0.335, 0.27], [0, 1.48, 0.01], skin);
  for (const side of [-1, 1]) {
    ellipsoid(person, [0.07, 0.105, 0.075], [side * 0.29, 1.43, 0.005], skin);
    ellipsoid(person, [0.135, 0.15, 0.14], [side * 0.112, 1.51, -0.19], 0xfff8eb);
    sphere(person, 0.047, [side * 0.092, 1.5, -0.323], 0x292522);
    sphere(person, 0.014, [side * 0.078, 1.525, -0.337], 0xffffff);
  }
  ellipsoid(person, [0.075, 0.062, 0.055], [0, 1.42, -0.265], 0xd88d65);
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.011, 8, 24, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x713c32 }),
  );
  smile.position.set(0, 1.365, -0.25);
  smile.rotation.set(0, Math.PI, Math.PI);
  person.add(smile);

  const hair = new THREE.Group();
  person.add(hair);
  ellipsoid(hair, [0.31, 0.19, 0.27], [0, 1.74, 0.045], 0x4c3028);
  ellipsoid(hair, [0.25, 0.09, 0.11], [0, 1.66, -0.17], 0x4c3028);
  ellipsoid(hair, [0.13, 0.1, 0.1], [-0.16, 1.64, -0.17], 0x4c3028);
  ellipsoid(hair, [0.13, 0.1, 0.1], [0.16, 1.64, -0.17], 0x4c3028);
}

function makeOrangeVestStudent(parent: THREE.Group): void {
  const person = new THREE.Group();
  parent.add(person);

  const orange = 0xe75d37;
  const cream = 0xf0dfc7;
  const olive = 0x4c5637;
  const skin = 0xf0bd91;

  ellipsoid(person, [0.2, 0.16, 0.2], [0, 0.66, 0.02], olive);
  ellipsoid(person, [0.17, 0.13, 0.2], [-0.17, 0.64, -0.02], olive);
  ellipsoid(person, [0.17, 0.13, 0.2], [0.17, 0.64, -0.02], olive);
  ellipsoid(person, [0.105, 0.31, 0.105], [-0.17, 0.51, -0.4], olive);
  ellipsoid(person, [0.105, 0.31, 0.105], [0.17, 0.51, -0.4], olive);
  ellipsoid(person, [0.115, 0.08, 0.18], [-0.17, 0.09, -0.49], 0xe9e0d1);
  ellipsoid(person, [0.115, 0.08, 0.18], [0.17, 0.09, -0.49], 0xe9e0d1);

  ellipsoid(person, [0.36, 0.33, 0.28], [0, 1.02, 0.04], cream);
  ellipsoid(person, [0.29, 0.32, 0.18], [-0.12, 1.03, -0.2], orange);
  ellipsoid(person, [0.29, 0.32, 0.18], [0.12, 1.03, -0.2], orange);
  box(person, [0.035, 0.51, 0.025], [0, 1.03, -0.375], 0xf4c59d);
  for (const y of [0.84, 0.99, 1.14, 1.28]) {
    sphere(person, 0.018, [0, y, -0.397], 0xf7d7b2);
  }

  for (const side of [-1, 1]) {
    limb(person, [side * 0.3, 1.14, 0.04], [side * 0.35, 1.0, -0.3], 0.105, cream);
    limb(person, [side * 0.35, 1.0, -0.3], [side * 0.31, 0.91, -0.65], 0.08, cream);
    ellipsoid(person, [0.09, 0.07, 0.075], [side * 0.31, 0.9, -0.66], skin);
  }
  ellipsoid(person, [0.085, 0.12, 0.09], [0, 1.19, 0.015], skin);

  ellipsoid(person, [0.305, 0.335, 0.27], [0, 1.48, 0.01], skin);
  for (const side of [-1, 1]) {
    ellipsoid(person, [0.07, 0.105, 0.075], [side * 0.29, 1.43, 0.005], skin);
    ellipsoid(person, [0.135, 0.15, 0.14], [side * 0.112, 1.51, -0.19], 0xfff8eb);
    sphere(person, 0.047, [side * 0.092, 1.5, -0.323], 0x292522);
    sphere(person, 0.014, [side * 0.078, 1.525, -0.337], 0xffffff);
  }
  ellipsoid(person, [0.075, 0.062, 0.055], [0, 1.42, -0.265], 0xd88d65);
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.011, 8, 24, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x713c32 }),
  );
  smile.position.set(0, 1.365, -0.25);
  smile.rotation.set(0, Math.PI, Math.PI);
  person.add(smile);

  const hair = new THREE.Group();
  person.add(hair);
  ellipsoid(hair, [0.29, 0.17, 0.25], [0, 1.7, 0.055], 0x60402e);
  for (const [x, y, z, size] of [
    [-0.22, 1.66, -0.035, 0.15],
    [0, 1.76, 0.005, 0.17],
    [0.22, 1.66, -0.035, 0.15],
    [-0.31, 1.51, 0.04, 0.125],
    [0.31, 1.51, 0.04, 0.125],
  ]) {
    ellipsoid(hair, [size, size, size], [x, y, z], 0x60402e);
  }
  ellipsoid(hair, [0.19, 0.1, 0.15], [-0.13, 1.61, -0.17], 0x60402e);
  ellipsoid(hair, [0.19, 0.1, 0.15], [0.13, 1.61, -0.17], 0x60402e);
}

function makeBlueWorkwearStudent(parent: THREE.Group): void {
  const person = new THREE.Group();
  parent.add(person);

  const blue = 0x275db4;
  const darkBlue = 0x1e3e73;
  const khaki = 0xc3a77c;
  const cream = 0xe8dfce;
  const skin = 0xf0bd91;
  const hairColor = 0x50332b;

  ellipsoid(person, [0.2, 0.16, 0.2], [0, 0.66, 0.02], khaki);
  ellipsoid(person, [0.17, 0.13, 0.2], [-0.17, 0.64, -0.02], khaki);
  ellipsoid(person, [0.17, 0.13, 0.2], [0.17, 0.64, -0.02], khaki);
  ellipsoid(person, [0.105, 0.31, 0.105], [-0.17, 0.51, -0.4], khaki);
  ellipsoid(person, [0.105, 0.31, 0.105], [0.17, 0.51, -0.4], khaki);
  ellipsoid(person, [0.115, 0.08, 0.18], [-0.17, 0.09, -0.49], darkBlue);
  ellipsoid(person, [0.115, 0.08, 0.18], [0.17, 0.09, -0.49], darkBlue);

  ellipsoid(person, [0.36, 0.34, 0.28], [0, 1.02, 0.04], blue);
  ellipsoid(person, [0.17, 0.29, 0.035], [0, 1.02, -0.258], cream);
  for (const stripeY of [0.87, 0.99, 1.11, 1.23]) {
    box(person, [0.17, 0.035, 0.025], [0, stripeY, -0.29], 0x91bfdc);
  }
  ellipsoid(person, [0.1, 0.13, 0.035], [-0.12, 1.22, -0.26], blue);
  ellipsoid(person, [0.1, 0.13, 0.035], [0.12, 1.22, -0.26], blue);
  for (const side of [-1, 1]) {
    limb(person, [side * 0.29, 1.15, 0.04], [side * 0.36, 0.92, -0.22], 0.105, blue);
    limb(person, [side * 0.36, 0.92, -0.22], [side * 0.3, 0.8, -0.48], 0.08, blue);
    ellipsoid(person, [0.09, 0.07, 0.075], [side * 0.3, 0.79, -0.49], skin);
    box(person, [0.2, 0.07, 0.04], [side * 0.3, 0.91, -0.27], darkBlue);
    box(person, [0.18, 0.1, 0.045], [side * 0.18, 0.86, -0.23], 0x204e9d);
  }

  ellipsoid(person, [0.085, 0.12, 0.09], [0, 1.19, 0.015], skin);
  ellipsoid(person, [0.305, 0.335, 0.27], [0, 1.48, 0.01], skin);
  for (const side of [-1, 1]) {
    ellipsoid(person, [0.07, 0.105, 0.075], [side * 0.29, 1.43, 0.005], skin);
    ellipsoid(person, [0.135, 0.15, 0.14], [side * 0.112, 1.51, -0.19], 0xfff8eb);
    sphere(person, 0.047, [side * 0.092, 1.5, -0.323], 0x292522);
    sphere(person, 0.014, [side * 0.078, 1.525, -0.337], 0xffffff);
  }
  ellipsoid(person, [0.075, 0.062, 0.055], [0, 1.42, -0.265], 0xd88d65);
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.011, 8, 24, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x713c32 }),
  );
  smile.position.set(0, 1.365, -0.25);
  smile.rotation.set(0, Math.PI, Math.PI);
  person.add(smile);

  const hair = new THREE.Group();
  person.add(hair);
  ellipsoid(hair, [0.31, 0.19, 0.27], [0, 1.72, 0.045], hairColor);
  ellipsoid(hair, [0.16, 0.12, 0.18], [-0.15, 1.62, 0.01], hairColor);
  ellipsoid(hair, [0.16, 0.12, 0.18], [0.15, 1.62, 0.01], hairColor);
  ellipsoid(hair, [0.1, 0.19, 0.14], [-0.27, 1.48, 0.045], hairColor);
  ellipsoid(hair, [0.1, 0.19, 0.14], [0.27, 1.48, 0.045], hairColor);
  ellipsoid(hair, [0.12, 0.17, 0.16], [-0.15, 1.74, -0.03], hairColor);
  ellipsoid(hair, [0.12, 0.17, 0.16], [0.15, 1.74, -0.03], hairColor);

  for (const side of [-1, 1]) {
    ellipsoid(person, [0.15, 0.17, 0.22], [side * 0.18, 0.6, -0.18], khaki);
    limb(person, [side * 0.18, 0.57, -0.2], [side * 0.18, 0.36, -0.53], 0.09, khaki);
    ellipsoid(person, [0.11, 0.07, 0.16], [side * 0.18, 0.1, -0.36], darkBlue);
  }
}

function makeDesk(
  parent: THREE.Group,
  x: number,
  z: number,
  seat: number,
  materials: FurnitureMaterials,
  sitSpot?: ClassroomSeatPlacement,
): ClassroomSeat | undefined {
  const desk = new THREE.Group();
  desk.position.set(x, 0, z);
  parent.add(desk);

  box(desk, [2.35, 0.14, 1.08], [0, 1.02, 0], palette.woodLight, {
    collider: true,
    radius: 0.12,
    material: materials.deskTop,
  });
  box(desk, [2.2, 0.1, 0.12], [0, 0.91, -0.46], palette.apron, { material: materials.apron });
  for (const legX of [-0.98, 0.98]) {
    for (const legZ of [-0.39, 0.39]) {
      box(desk, [0.09, 0.9, 0.09], [legX, 0.45, legZ], palette.metal, { material: materials.metal });
    }
  }

  const chair = new THREE.Group();
  chair.position.z = 1.28;
  desk.add(chair);
  box(chair, [1.32, 0.13, 0.82], [0, 0.52, 0], palette.chair, {
    collider: true,
    radius: 0.12,
    material: materials.chairSeat,
  });
  box(chair, [1.32, 0.62, 0.12], [0, 0.87, 0.35], palette.chairLight, {
    collider: true,
    radius: 0.1,
    material: materials.chairBack,
  });
  for (const legX of [-0.52, 0.52]) {
    for (const legZ of [-0.3, 0.3]) {
      box(chair, [0.08, 0.5, 0.08], [legX, 0.25, legZ], palette.metal, { material: materials.metal });
    }
  }
  if (sitSpot) {
    const target = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 1.3, 0.55),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    target.position.set(0, 0.9, 0.18);
    chair.add(target);
    return { ...sitSpot, target };
  }
  makeStudent(chair, seat);
  return undefined;
}

function makeStudent(parent: THREE.Group, seat: number): void {
  const look = studentLooks[seat % studentLooks.length];
  if (look.style === 'round') {
    makePurpleHoodieStudent(parent);
    return;
  }
  if (look.style === 'curls') {
    makeOrangeVestStudent(parent);
    return;
  }
  if (look.style === 'bob') {
    makeBlueWorkwearStudent(parent);
    return;
  }
  const person = new THREE.Group();
  parent.add(person);
  const upperBody = new THREE.Group();
  upperBody.position.y = 0.27;
  person.add(upperBody);
  ellipsoid(upperBody, [0.35, 0.4, 0.29], [0, 0.91, -0.01], look.jacket);
  ellipsoid(upperBody, [0.15, 0.31, 0.035], [0, 0.94, -0.3], look.shirt);

  box(upperBody, [0.035, 0.32, 0.04], [0, 0.93, -0.34], 0xe3c47c);
  ellipsoid(upperBody, [0.12, 0.08, 0.045], [-0.09, 1.2, -0.28], 0xf2e5d0);
  ellipsoid(upperBody, [0.12, 0.08, 0.045], [0.09, 1.2, -0.28], 0xf2e5d0);
  for (const side of [-1, 1]) {
    limb(upperBody, [side * 0.29, 1.13, 0], [side * 0.36, 0.91, -0.12], 0.105, 0xf2e5d0);
    limb(upperBody, [side * 0.36, 0.91, -0.12], [side * 0.29, 0.79, -0.39], 0.085, 0xf2e5d0);
    box(upperBody, [0.19, 0.07, 0.035], [side * 0.29, 0.87, -0.2], 0x1d6867);
    ellipsoid(upperBody, [0.09, 0.07, 0.08], [side * 0.28, 0.77, -0.41], palette.skin);
    sphere(upperBody, 0.045, [side * 0.19, 0.95, -0.27], 0xe4c786);
  }

  const hair = new THREE.Group();
  upperBody.add(hair);
  ellipsoid(hair, [0.3, 0.17, 0.28], [-0.04, 1.34, 0.02], look.hair);
  ellipsoid(hair, [0.2, 0.13, 0.2], [0.17, 1.37, 0.055], look.hair);
  ellipsoid(hair, [0.15, 0.12, 0.19], [-0.22, 1.28, 0.07], look.hair);
  ellipsoid(hair, [0.19, 0.08, 0.17], [-0.36, 1.34, 0.05], look.hair);

  ellipsoid(upperBody, [0.25, 0.29, 0.25], [0, 1.1, 0.02], palette.skin);
  for (const side of [-1, 1]) {
    ellipsoid(upperBody, [0.065, 0.09, 0.07], [side * 0.23, 1.1, 0.02], palette.skin);
    ellipsoid(upperBody, [0.14, 0.155, 0.145], [side * 0.11, 1.13, -0.19], 0xfff8ea);
    sphere(upperBody, 0.055, [side * 0.09, 1.12, -0.32], 0x292522);
  }
  ellipsoid(upperBody, [0.035, 0.045, 0.03], [0, 1.04, -0.24], 0xd88d65);
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.062, 0.01, 8, 24, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x713c32 }),
  );
  smile.position.set(0, 0.98, -0.245);
  smile.rotation.set(0, Math.PI, Math.PI);
  upperBody.add(smile);

  for (const side of [-1, 1]) {
    ellipsoid(person, [0.15, 0.17, 0.22], [side * 0.18, 0.6, -0.18], look.pants);
    limb(person, [side * 0.18, 0.57, -0.2], [side * 0.18, 0.36, -0.53], 0.09, look.pants);
    ellipsoid(
      person,
      [0.11, 0.07, 0.16],
      [side * 0.18, 0.1, -0.36],
      0xe87540,
    );
  }
}

function makeTeacher(parent: THREE.Group): void {
  const person = new THREE.Group();
  person.position.set(-3.15, 0, -7.5);
  parent.add(person);

  const cardigan = 0xe2a51c;
  const cream = 0xf5ebda;
  const hair = 0x55423b;
  ellipsoid(person, [0.36, 0.53, 0.28], [0, 1.12, 0], cardigan);
  ellipsoid(person, [0.18, 0.34, 0.045], [0, 1.1, 0.285], cream);
  ellipsoid(person, [0.12, 0.13, 0.055], [-0.11, 1.38, 0.29], cream).rotation.z = -0.28;
  ellipsoid(person, [0.12, 0.13, 0.055], [0.11, 1.38, 0.29], cream).rotation.z = 0.28;
  for (const side of [-1, 1]) {
    limb(person, [side * 0.3, 1.3, 0], [side * 0.45, 1.02, 0.12], 0.125, cardigan);
    ellipsoid(person, [0.13, 0.14, 0.12], [side * 0.45, 0.98, 0.15], palette.skin);
    ellipsoid(person, [0.17, 0.11, 0.22], [side * 0.17, 0.66, 0], 0x393336);
    limb(person, [side * 0.17, 0.62, 0], [side * 0.17, 0.19, 0], 0.12, 0x393336);
    ellipsoid(person, [0.16, 0.09, 0.21], [side * 0.17, 0.085, 0.03], 0x66442f);
  }

  for (const side of [-1, 1]) ellipsoid(person, [0.08, 0.11, 0.075], [side * 0.29, 1.78, 0.015], 0xec9e70);
  ellipsoid(person, [0.32, 0.4, 0.29], [0, 1.8, 0], palette.skin);
  ellipsoid(person, [0.3, 0.15, 0.28], [0, 2.12, 0.025], hair);
  ellipsoid(person, [0.12, 0.21, 0.16], [-0.27, 1.99, 0.035], hair);
  ellipsoid(person, [0.12, 0.21, 0.16], [0.27, 1.99, 0.035], hair);
  ellipsoid(person, [0.16, 0.12, 0.12], [-0.18, 2.18, -0.01], hair);
  ellipsoid(person, [0.16, 0.12, 0.12], [0.18, 2.18, -0.01], hair);

  for (const side of [-1, 1]) {
    ellipsoid(person, [0.16, 0.18, 0.16], [side * 0.12, 1.82, 0.215], 0xfff8eb);
    sphere(person, 0.065, [side * 0.095, 1.82, 0.365], 0x282522);
    sphere(person, 0.018, [side * 0.078, 1.85, 0.38], 0xffffff);
  }
  ellipsoid(person, [0.045, 0.055, 0.04], [0, 1.72, 0.27], 0xd98d64);
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.07, 0.012, 8, 24, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x713c32 }),
  );
  smile.position.set(0, 1.66, 0.267);
  smile.rotation.set(0, 0, Math.PI);
  person.add(smile);

  box(person, [0.045, 0.36, 0.035], [-0.09, 1.36, 0.31], 0x2d70bd).rotation.z = -0.22;
  box(person, [0.045, 0.36, 0.035], [0.09, 1.36, 0.31], 0x2d70bd).rotation.z = 0.22;
  box(person, [0.3, 0.22, 0.07], [0, 1.15, 0.34], 0x2466ae);
  box(person, [0.2, 0.13, 0.025], [0, 1.15, 0.385], 0xe8f0ed);
}

function makeWindows(room: THREE.Group): void {
  const sideX = -13.8;
  const windowCenters = [-5.2, 0, 5.2];
  const windowWidth = 2.65;
  const windowHeight = 2.2;
  const wallThickness = 0.45;
  const wallHeight = 5.2;
  const windowBottom = 1.35;

  const spans: Array<[number, number]> = [[-10.5, -6.525], [-3.875, -1.325], [1.325, 3.875], [6.525, 10.5]];
  for (const [start, end] of spans) {
    box(room, [wallThickness, wallHeight, end - start], [sideX, wallHeight / 2, (start + end) / 2], palette.wall, { collider: true });
  }

  for (const z of windowCenters) {
    box(room, [wallThickness, windowBottom, windowWidth], [sideX, windowBottom / 2, z], palette.wall, { collider: true });
    const topHeight = wallHeight - windowBottom - windowHeight;
    box(room, [wallThickness, topHeight, windowWidth], [sideX, windowBottom + windowHeight + topHeight / 2, z], palette.wall, { collider: true });

    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(windowWidth, windowHeight),
      new THREE.MeshStandardMaterial({ color: 0xa9d9db, emissive: 0x567b78, emissiveIntensity: 0.18, roughness: 0.3, side: THREE.DoubleSide }),
    );
    pane.rotation.y = Math.PI / 2;
    pane.position.set(sideX + wallThickness / 2 + 0.015, windowBottom + windowHeight / 2, z);
    room.add(pane);

    const frameColor = 0xfaf5eb;
    box(room, [0.14, windowHeight + 0.18, 0.14], [sideX + 0.28, windowBottom + windowHeight / 2, z - windowWidth / 2], frameColor);
    box(room, [0.14, windowHeight + 0.18, 0.14], [sideX + 0.28, windowBottom + windowHeight / 2, z + windowWidth / 2], frameColor);
    box(room, [0.14, 0.13, windowWidth + 0.1], [sideX + 0.28, windowBottom, z], frameColor);
    box(room, [0.14, 0.13, windowWidth + 0.1], [sideX + 0.28, windowBottom + windowHeight, z], frameColor);
    box(room, [0.2, 0.07, windowWidth + 0.24], [sideX + 0.34, windowBottom, z], palette.woodLight);
  }

  for (const [start, end] of spans) {
    makeWainscot(room, [0.05, 0.92, end - start], [sideX + 0.25, 0.54, (start + end) / 2]);
  }
  for (const z of windowCenters) {
    makeWainscot(room, [0.05, 0.92, windowWidth], [sideX + 0.25, 0.54, z]);
  }
  box(room, [0.1, 0.08, 21], [sideX + 0.21, 1.04, 0], palette.trim);
}

function makeRearDoor(room: THREE.Group): void {
  const doorLeft = 8.7;
  const doorRight = 11.6;
  const backZ = 10.5;
  box(room, [doorLeft + 14, 5.2, 0.45], [(doorLeft - 14) / 2, 2.6, backZ], palette.wall, { collider: true });
  box(room, [14 - doorRight, 5.2, 0.45], [(doorRight + 14) / 2, 2.6, backZ], palette.wall, { collider: true });
  box(room, [doorRight - doorLeft, 2.55, 0.45], [(doorLeft + doorRight) / 2, 3.925, backZ], palette.wall);

  box(room, [0.16, 2.7, 0.2], [doorLeft, 1.35, backZ - 0.12], palette.wood);
  box(room, [0.16, 2.7, 0.2], [doorRight, 1.35, backZ - 0.12], palette.wood);
  box(room, [doorRight - doorLeft + 0.16, 0.16, 0.2], [(doorLeft + doorRight) / 2, 2.7, backZ - 0.12], palette.wood);

  const door = new THREE.Group();
  door.position.set(doorLeft + 0.04, 0, backZ + 0.2);
  door.rotation.y = -Math.PI / 2;
  room.add(door);
  box(door, [2.55, 2.5, 0.12], [1.275, 1.25, 0], 0xb77b4a);
  box(door, [0.08, 1.9, 0.04], [1.275, 1.25, -0.08], 0xd9a36c);
  sphere(door, 0.07, [2.25, 1.18, -0.1], 0xf2d28d);
}

function makeCabinetSnack(parent: THREE.Group, snack: SnackOption): THREE.Group {
  const treat = new THREE.Group();
  parent.add(treat);

  if (snack.id === 'cookie') {
    ellipsoid(treat, [0.07, 0.2, 0.23], [0, 0, 0], snack.color);
    for (const [y, z] of [[0.08, -0.1], [-0.07, -0.12], [0.12, 0.08], [-0.1, 0.12], [0, 0.02]]) {
      sphere(treat, 0.025, [0.071, y, z], 0x71442b);
    }
  } else if (snack.id === 'chips') {
    for (const [y, z, tilt] of [[-0.05, -0.12, -0.22], [0.02, 0, 0.16], [0.07, 0.12, -0.1]]) {
      const chip = ellipsoid(treat, [0.025, 0.15, 0.2], [0, y, z], snack.color);
      chip.rotation.x = tilt;
    }
  } else if (snack.id === 'popcorn') {
    for (const [y, z, size] of [
      [-0.03, 0, 0.1], [0.05, -0.12, 0.09], [0.06, 0.12, 0.1],
      [0.16, -0.05, 0.09], [0.15, 0.1, 0.08], [-0.13, -0.1, 0.08], [-0.12, 0.1, 0.09],
    ]) {
      sphere(treat, size, [0, y, z], snack.color);
    }
  } else if (snack.id === 'donut') {
    const donut = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.075, 12, 28),
      new THREE.MeshStandardMaterial({ color: snack.color, roughness: 0.62 }),
    );
    donut.rotation.y = Math.PI / 2;
    donut.position.x = 0.03;
    donut.castShadow = true;
    treat.add(donut);
    for (const [y, z, color] of [
      [0.19, -0.04, 0xfff0a8], [0.12, 0.16, 0xff74a3], [-0.12, 0.14, 0xf5ebd6],
      [-0.18, -0.05, 0x8dd5f0], [0, -0.19, 0xfff0a8],
    ]) {
      sphere(treat, 0.025, [0.08, y, z], color);
    }
  } else if (snack.id === 'chocolate') {
    box(treat, [0.12, 0.2, 0.38], [0, 0, 0], snack.color);
    for (const y of [-0.055, 0.055]) {
      for (const z of [-0.1, 0, 0.1]) {
        box(treat, [0.015, 0.07, 0.075], [0.067, y, z], 0x8b482e);
      }
    }
  } else if (snack.id === 'gummy') {
    for (const [y, z, color] of [
      [-0.08, -0.12, 0xff554b], [-0.08, 0.12, 0xffcc38],
      [0.09, -0.1, 0x62d86c], [0.09, 0.12, 0xe95bb5],
    ]) {
      ellipsoid(treat, [0.09, 0.12, 0.09], [0, y, z], color);
    }
  } else if (snack.id === 'pretzel') {
    for (const z of [-0.09, 0.09]) {
      const loop = new THREE.Mesh(
        new THREE.TorusGeometry(0.11, 0.045, 10, 20),
        new THREE.MeshStandardMaterial({ color: snack.color, roughness: 0.68 }),
      );
      loop.rotation.y = Math.PI / 2;
      loop.position.set(0, 0.02, z);
      loop.castShadow = true;
      treat.add(loop);
    }
    limb(treat, [0, -0.04, -0.18], [0, -0.12, 0], 0.045, snack.color);
    limb(treat, [0, -0.12, 0], [0, -0.04, 0.18], 0.045, snack.color);
  } else if (snack.id === 'wafer') {
    for (const z of [-0.12, 0, 0.12]) {
      const roll = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 0.38, 12),
        new THREE.MeshStandardMaterial({ color: snack.color, roughness: 0.66 }),
      );
      roll.rotation.x = Math.PI / 2;
      roll.position.set(0, 0, z);
      roll.castShadow = true;
      treat.add(roll);
    }
  } else {
    const biscuit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: snack.color, roughness: 0.7 }),
    );
    biscuit.rotation.z = Math.PI / 2;
    biscuit.castShadow = true;
    treat.add(biscuit);
    const filling = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.04, 24),
      new THREE.MeshStandardMaterial({ color: 0xf6e4b7, roughness: 0.7 }),
    );
    filling.rotation.z = Math.PI / 2;
    treat.add(filling);
  }

  return treat;
}

function makeSnackCabinet(room: THREE.Group): SnackCabinet {
  const root = new THREE.Group();
  root.name = 'Snack cabinet';
  room.add(root);

  const centerX = 7.12;
  const centerZ = 15.3;
  const frontX = 7.86;
  const bottomY = 0.28;
  const topY = 3.42;
  const middleY = (bottomY + topY) / 2;
  const width = 3.45;
  const depth = 1.42;
  const wood = new THREE.MeshStandardMaterial({ color: 0xffb52e, roughness: 0.48 });
  const woodLight = new THREE.MeshStandardMaterial({ color: 0xffca4e, roughness: 0.4 });
  const inside = new THREE.MeshStandardMaterial({ color: 0x93501e, roughness: 0.84 });
  const hingeMaterial = new THREE.MeshStandardMaterial({ color: 0x9a8673, roughness: 0.45, metalness: 0.35 });
  const handleMaterial = new THREE.MeshStandardMaterial({ color: 0xffe69b, roughness: 0.3 });

  colliders.push(new THREE.Box3(
    new THREE.Vector3(centerX - depth / 2, 0, centerZ - width / 2),
    new THREE.Vector3(centerX + depth / 2, 2.4, centerZ + width / 2),
  ));

  const hoverTargets: THREE.Object3D[] = [];
  const frontFrameX = frontX - 0.08;
  for (const z of [centerZ - width / 2 + 0.07, centerZ + width / 2 - 0.07]) {
    const sideFrame = new THREE.Mesh(
      new RoundedBoxGeometry(0.18, topY - bottomY - 0.12, 0.14, 4, 0.045),
      wood,
    );
    sideFrame.position.set(frontFrameX, middleY, z);
    sideFrame.castShadow = true;
    root.add(sideFrame);
    hoverTargets.push(sideFrame);
  }
  for (const y of [bottomY + 0.07, topY - 0.07]) {
    const horizontalFrame = new THREE.Mesh(
      new RoundedBoxGeometry(0.18, 0.14, width - 0.14, 4, 0.05),
      woodLight,
    );
    horizontalFrame.position.set(frontFrameX, y, centerZ);
    horizontalFrame.castShadow = true;
    root.add(horizontalFrame);
    hoverTargets.push(horizontalFrame);
  }

  box(
    root,
    [0.12, topY - bottomY - 0.22, width - 0.2],
    [centerX - depth / 2 + 0.12, middleY, centerZ],
    0xffb52e,
    { material: inside },
  );
  box(root, [0.12, topY - bottomY - 0.24, width - 0.2], [centerX - depth / 2 + 0.07, middleY, centerZ], 0xffb52e, { material: wood });
  for (const z of [centerZ - width / 2 + 0.07, centerZ + width / 2 - 0.07]) {
    box(root, [depth - 0.18, topY - bottomY - 0.22, 0.14], [centerX, middleY, z], 0xffb52e, { material: wood });
  }
  for (const y of [bottomY + 0.07, topY - 0.07]) {
    box(root, [depth - 0.12, 0.14, width - 0.18], [centerX + 0.03, y, centerZ], 0xffb52e, { material: wood });
  }

  const horizontalCell = (topY - bottomY - 0.28) / 3;
  const insideWidth = width - 0.28;
  const verticalCell = insideWidth / 3;
  const dividerX = frontFrameX;
  for (let column = 0; column <= 3; column += 1) {
    const z = centerZ + insideWidth / 2 - column * verticalCell;
    hoverTargets.push(box(root, [0.18, topY - bottomY - 0.14, 0.09], [dividerX, middleY, z], 0xffb52e, { material: woodLight }));
  }
  for (let row = 0; row <= 3; row += 1) {
    const y = topY - 0.08 - row * horizontalCell;
    hoverTargets.push(box(root, [0.18, 0.1, width - 0.14], [dividerX, y, centerZ], 0xffb52e, { material: woodLight }));
  }
  for (let row = 0; row < 3; row += 1) {
    const boundaryY = topY - 0.08 - (row + 1) * horizontalCell;
    const shelfY = row === 2 ? bottomY + 0.19 : boundaryY + 0.01;
    box(root, [depth - 0.16, 0.08, insideWidth], [centerX + 0.03, shelfY, centerZ], 0xffca4e, { material: woodLight });
  }

  const foods: SnackOption[][] = [
    [
      { id: 'cookie', name: '曲奇', icon: '🍪', color: 0xd89045 },
      { id: 'chips', name: '薯片', icon: '🥔', color: 0xf5c445 },
      { id: 'popcorn', name: '爆米花', icon: '🍿', color: 0xfff0c4 },
    ],
    [
      { id: 'donut', name: '甜甜圈', icon: '🍩', color: 0xe884a7 },
      { id: 'chocolate', name: '巧克力', icon: '🍫', color: 0x653a2d },
      { id: 'gummy', name: '软糖', icon: '🍬', color: 0xff71a6 },
    ],
    [
      { id: 'pretzel', name: '椒盐脆饼', icon: '🥨', color: 0xb86c36 },
      { id: 'wafer', name: '威化卷', icon: '🍥', color: 0xd7a86c },
      { id: 'sandwich-cookie', name: '夹心饼干', icon: '🍪', color: 0xb77a43 },
    ],
  ];
  const doors: SnackCabinetDoor[] = [];

  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      const doorWidth = verticalCell - 0.12;
      const doorHeight = horizontalCell - 0.12;
      const zCenter = centerZ + insideWidth / 2 - verticalCell * (column + 0.5);
      const yCenter = topY - 0.08 - horizontalCell * (row + 0.5);
      const hingeZ = zCenter + doorWidth / 2;
      const hingeOffset = row === 2 ? 0.22 : 0.14;
      const pivot = new THREE.Group();
      pivot.position.set(frontX - hingeOffset, yCenter, hingeZ - hingeOffset);
      root.add(pivot);

      const door = new THREE.Mesh(
        new RoundedBoxGeometry(0.1, doorHeight, doorWidth, 4, 0.035),
        new THREE.MeshStandardMaterial({
          color: [0xe94c51, 0x2180ed, 0x40b839, 0x944fd1, 0xff8e22, 0x64ced5, 0xa5cc29, 0x1678df, 0xe95c9b][row * 3 + column],
          roughness: 0.4,
        }),
      );
      door.position.set(0.04 + hingeOffset, 0, -doorWidth / 2 + hingeOffset);
      door.castShadow = true;
      door.receiveShadow = true;
      pivot.add(door);

      for (const hingeY of [-doorHeight * 0.29, doorHeight * 0.29]) {
        const hinge = box(
          pivot,
          [0.07, 0.17, 0.055],
          [0.1 + hingeOffset, hingeY, 0.01 + hingeOffset],
          0x9a8673,
          { material: hingeMaterial },
        );
        hoverTargets.push(hinge);
      }
      const handle = sphere(
        pivot,
        0.075,
        [0.12 + hingeOffset, 0, -doorWidth * 0.82 + hingeOffset],
        0xffe69b,
      );
      handle.material = handleMaterial;
      const hitTarget = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, doorHeight, doorWidth),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
      );
      hitTarget.position.set(0.08 + hingeOffset, 0, -doorWidth / 2 + hingeOffset);
      pivot.add(hitTarget);

      const contents = new THREE.Group();
      contents.position.set(centerX + (column === 2 ? -0.22 : 0.2), 0, zCenter - (column === 2 ? 0.2 : 0));
      root.add(contents);
      makeCabinetSnack(contents, foods[row][column]);
      contents.updateWorldMatrix(true, true);
      const snackBounds = new THREE.Box3().setFromObject(contents);
      const shelfTop = (row === 2 ? bottomY + 0.23 : topY - 0.08 - (row + 1) * horizontalCell + 0.05);
      contents.position.y += shelfTop - snackBounds.min.y;
      contents.visible = false;

      const highlight = new THREE.BoxHelper(pivot, 0xfff2b0);
      highlight.visible = false;
      room.add(highlight);
      const openAngle = [-1.42, -1.48, -1.55][column] - (row === 1 && column === 2 ? 0.01 : 0);
      doors.push({ snack: foods[row][column], pivot, hitTarget, highlight, contents, openAngle, open: false });
      hoverTargets.push(door, handle, hitTarget);
    }
  }

  const bounds = new THREE.Box3(
    new THREE.Vector3(centerX - depth / 2, bottomY, centerZ - width / 2),
    new THREE.Vector3(frontX + 0.08, topY, centerZ + width / 2),
  );
  const outline = new THREE.BoxHelper(root, 0xfff2b0);
  outline.visible = false;
  room.add(outline);
  return { root, bounds, hoverTargets, outline, doors };
}

export interface ClassroomScene {
  colliders: THREE.Box3[];
  snackCabinet: SnackCabinet;
  seats: ClassroomSeat[];
}

export function createClassroom(scene: THREE.Scene): ClassroomScene {
  colliders.length = 0;
  const room = new THREE.Group();
  scene.add(room);
  const wallMaterial = new THREE.MeshStandardMaterial({ color: palette.wall, roughness: 0.94 });
  const floorMaterial = makeFloorMaterial();
  const furnitureMaterials: FurnitureMaterials = {
    deskTop: makeWoodMaterial(),
    chairSeat: new THREE.MeshStandardMaterial({ color: palette.chair, roughness: 0.32 }),
    chairBack: new THREE.MeshStandardMaterial({ color: palette.chairLight, roughness: 0.3 }),
    apron: new THREE.MeshStandardMaterial({ color: palette.apron, roughness: 0.7 }),
    metal: new THREE.MeshStandardMaterial({ color: palette.metal, roughness: 0.38, metalness: 0.48 }),
  };
  box(room, [28, 0.3, 21], [0, -0.15, 0], palette.floor, { material: floorMaterial });
  box(room, [7.75, 0.3, 10.2], [10.125, -0.15, 15.6], palette.floor, { material: floorMaterial });

  box(room, [28, 5.2, 0.45], [0, 2.6, -10.5], palette.wall, { collider: true, material: wallMaterial });
  makeRearDoor(room);
  box(room, [0.45, 5.2, 21], [14, 2.6, 0], palette.wall, { collider: true, material: wallMaterial });
  box(room, [0.45, 5.2, 10], [6.25, 2.6, 15.5], palette.wall, { collider: true, material: wallMaterial });
  box(room, [0.45, 5.2, 10], [14, 2.6, 15.5], palette.wall, { collider: true, material: wallMaterial });
  box(room, [8.2, 5.2, 0.45], [10.15, 2.6, 20.5], palette.wall, { collider: true, material: wallMaterial });
  makeWindows(room);
  box(room, [28, 0.22, 0.28], [0, 0.12, -10.18], palette.trim);
  box(room, [22.7, 0.22, 0.28], [-2.65, 0.12, 10.18], palette.trim);
  box(room, [2.4, 0.22, 0.28], [12.8, 0.12, 10.18], palette.trim);
  makeWainscot(room, [28, 0.92, 0.05], [0, 0.54, -10.26]);
  makeWainscot(room, [0.05, 0.92, 21], [13.79, 0.54, 0]);
  box(room, [28, 0.08, 0.1], [0, 1.04, -10.21], palette.trim);
  box(room, [0.1, 0.08, 21], [13.79, 1.04, 0], palette.trim);

  box(room, [11.4, 2.35, 0.22], [0, 3.45, -10.22], palette.board);
  box(room, [0.16, 2.52, 0.28], [-5.73, 3.45, -10.04], palette.wood);
  box(room, [0.16, 2.52, 0.28], [5.73, 3.45, -10.04], palette.wood);
  box(room, [11.62, 0.16, 0.28], [0, 4.63, -10.04], palette.wood);
  box(room, [11.62, 0.16, 0.28], [0, 2.27, -10.04], palette.wood);
  box(room, [11.9, 0.13, 0.34], [0, 2.22, -10.03], palette.woodLight);
  box(room, [0.11, 0.92, 0.025], [-3.45, 3.49, -10.06], palette.ink);
  box(room, [0.88, 0.08, 0.025], [-3.08, 3.07, -10.06], palette.ink);
  box(room, [0.11, 0.48, 0.025], [2.82, 3.46, -10.06], palette.ink);
  box(room, [0.78, 0.08, 0.025], [3.15, 3.24, -10.06], palette.ink);

  box(room, [3.5, 0.18, 1.25], [0, 1.04, -7.7], palette.woodLight, {
    collider: true,
    material: furnitureMaterials.deskTop,
  });
  box(room, [3.15, 0.82, 1.05], [0, 0.51, -7.7], palette.wood, { collider: true });
  for (const legX of [-1.25, 1.25]) {
    box(room, [0.12, 0.45, 0.12], [legX, 0.23, -7.7], palette.metal, { material: furnitureMaterials.metal });
  }
  makeTeacher(room);

  const seats: ClassroomSeat[] = [];
  const rowPositions = [-3.65, 0.05, 3.75];
  const columns = [-8.45, -4.8, 4.8, 8.45];
  rowPositions.forEach((z, row) => columns.forEach((x, column) => {
    let sitSpot: ClassroomSeatPlacement | undefined;
    if (row === 2 && column === 0) {
      sitSpot = {
        id: 'rear-window',
        sittingPosition: [x, 1.3, z + 1.28],
        standingPosition: [-10.65, 1.65, z + 1.28],
        yaw: 0,
      };
    } else if (row === 1 && column === 2) {
      sitSpot = {
        id: 'middle-aisle',
        sittingPosition: [x, 1.3, z + 1.28],
        standingPosition: [3.05, 1.65, z + 1.28],
        yaw: 0,
      };
    }
    const madeSeat = makeDesk(room, x, z, row * 4 + column, furnitureMaterials, sitSpot);
    if (madeSeat) seats.push(madeSeat);
  }));

  box(room, [0.14, 0.01, 20], [-1.55, 0.01, 0], 0xf4dca6);
  box(room, [0.14, 0.01, 20], [1.55, 0.01, 0], 0xf4dca6);
  box(room, [0.08, 0.01, 20], [-11.55, 0.01, 0], 0xf4dca6);
  box(room, [0.08, 0.01, 20], [11.55, 0.01, 0], 0xf4dca6);
  box(room, [27, 0.01, 0.08], [0, 0.01, 6.1], 0xf4dca6);

  const ceiling = box(room, [27, 0.16, 20], [0, 5.15, 0], 0xffffff);
  ceiling.material = new THREE.MeshStandardMaterial({ color: 0xfaf5eb, roughness: 1, side: THREE.DoubleSide });
  const lightMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff1d2,
    emissive: 0xffc35e,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  for (const x of [-9, -4.5, 0, 4.5, 9]) {
    box(room, [1.2, 0.045, 0.7], [x, 5.04, -2.5], 0xfff0c4, { material: lightMaterial });
    const light = new THREE.PointLight(0xffdda0, 14, 9);
    light.position.set(x, 4.65, -2.5);
    scene.add(light);
  }
  for (const z of [-8, -2, 4, 9]) {
    const light = new THREE.PointLight(0xffdda0, 9, 8);
    light.position.set(0, 4.1, z);
    scene.add(light);
  }

  const snackCabinet = makeSnackCabinet(room);
  return { colliders, snackCabinet, seats };
}
