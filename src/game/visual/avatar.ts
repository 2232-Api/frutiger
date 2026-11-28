import {
  BufferAttribute, Color, Group, LatheGeometry, MathUtils, Mesh, MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial, PlaneGeometry, SphereGeometry, SplineCurve, Vector2, Vector3,
  type BufferGeometry,
} from 'three/webgpu';
import { color, normalView, smoothstep, uniform, uv, vec2, vertexColor } from 'three/tsl';
import { disposeObject } from '../assets.ts';

type GroundHeight = (x: number, z: number) => number | undefined;

const hipHeight = 0.62;
const ankleHeight = 0.102;
const shadowSize = 1.65;
const up = new Vector3(0, 1, 0);

function tint(geometry: BufferGeometry, top: number, middle: number, bottom: number): void {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  const deep = new Color(top);
  const blue = new Color(middle);
  const aqua = new Color(bottom);
  const shade = new Color();
  for (let i = 0; i < positions.count; i += 1) {
    const y = (positions.getY(i) - min.y) / (max.y - min.y);
    shade.copy(blue).lerp(deep, MathUtils.smoothstep(y, 0.3, 0.87));
    shade.lerp(aqua, 1 - MathUtils.smoothstep(y, 0.035, 0.47)).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
}

function makeAcrylic(): MeshPhysicalNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({
    vertexColors: true, metalness: 0.12, roughness: 0.27,
    clearcoat: 1, clearcoatRoughness: 0.13, envMapIntensity: 0.76,
  });
  // A soft studio reflection across the curved shell supplements the scene lighting.
  const highlight = normalView.xy.sub(vec2(-0.28, 0.58)).div(vec2(0.53, 0.27)).length();
  const facing = smoothstep(0.12, 0.55, normalView.z);
  const gloss = smoothstep(0.18, 1.07, highlight).oneMinus().mul(facing).mul(0.46);
  const aqua = smoothstep(0.20, 0.64, vertexColor().g).mul(0.12);
  material.emissiveNode = color(0xc7e5ff).mul(gloss).add(color(0x28f9ff).mul(aqua));
  return material;
}

export class PlayerAvatar {
  readonly root = new Group();
  readonly rig = new Group();
  private readonly body = new Group();
  private readonly sphere = new SphereGeometry(1, 28, 18);
  private readonly leg = new SphereGeometry(1, 20, 14);
  private readonly shoe = new SphereGeometry(1, 24, 14);
  private readonly acrylic = makeAcrylic();
  private readonly shadow = new Mesh(new PlaneGeometry(shadowSize, shadowSize, 6, 6).rotateX(-Math.PI / 2),
    new MeshBasicNodeMaterial({ color: 0x142b35, transparent: true, depthWrite: false, toneMapped: false }));
  private readonly limbs = [-1, 1].map((side) => this.makeLimbs(side));
  private readonly ankle = new Vector3();
  private readonly knee = new Vector3();
  private readonly hip = new Vector3();
  private readonly bone = new Vector3();

  constructor() {
    this.root.name = 'Aqua player';
    tint(this.sphere, 0x0735b8, 0x106cf0, 0x09d9ee);
    tint(this.leg, 0x134dce, 0x1975ea, 0x169de1);
    const shoeVertices = this.shoe.getAttribute('position');
    for (let i = 0; i < shoeVertices.count; i += 1) shoeVertices.setY(i, Math.max(-0.83, shoeVertices.getY(i)));
    this.shoe.computeVertexNormals();
    tint(this.shoe, 0x0646c1, 0x1464e0, 0x0ca2cf);
    const profile = ([
      [0, 0.56], [0.22, 0.57], [0.34, 0.62], [0.37, 0.72], [0.35, 0.92],
      [0.30, 1.11], [0.22, 1.24], [0.12, 1.31], [0, 1.32],
    ] as const).map(([radius, y]) => new Vector2(radius, y - hipHeight));
    const torsoGeometry = new LatheGeometry(new SplineCurve(profile).getPoints(34), 36);
    torsoGeometry.scale(1, 1, 0.78);
    tint(torsoGeometry, 0x093cbe, 0x0f77f1, 0x08dae9);
    this.body.add(
      new Mesh(torsoGeometry, this.acrylic),
      this.ellipsoid(0, 1.58 - hipHeight, -0.02, 0.355, 0.355, 0.355),
    );
    this.rig.add(this.body);
    this.root.add(this.rig, this.shadow);
    const ambientShadow = smoothstep(0.09, 0.5, uv().sub(0.5).length()).oneMinus().mul(0.38);
    const [leftShadow, rightShadow] = this.limbs.map(({ contact }) =>
      smoothstep(0.01, 0.154, uv().sub(contact.xy).length()).oneMinus().mul(contact.z),
    );
    this.shadow.material.opacityNode = ambientShadow.add(leftShadow!.max(rightShadow!));
    // The patch follows the ground, so walking never invalidates the garden's static shadow map.
    this.shadow.frustumCulled = false;
  }

  pose(time: number, phase: number, stride: number, gait: number, running: number, groundHeight: GroundHeight): void {
    const step = phase * Math.PI * 2;
    const bob = Math.sin(time * 2.7) * 0.013 * (1 - gait) - Math.cos(step * 2) * 0.028 * gait;
    this.body.position.y = hipHeight + bob;
    this.body.rotation.set(-running * gait * 0.12, Math.sin(step) * gait * 0.075, Math.cos(step) * gait * 0.04);
    const { position } = this.root;
    const yaw = this.rig.rotation.y;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);

    for (const { side, arm, thigh, shin, foot, contact } of this.limbs) {
      const cycle = (phase + (side === 1 ? 0.5 : 0)) % 1;
      const stance = 0.56;
      const swing = MathUtils.clamp((cycle - stance) / (1 - stance), 0, 1);
      const reach = stride * stance / 2;
      const offset = cycle < stance
        ? (cycle / stance * 2 - 1) * reach
        : (1 - MathUtils.smoothstep(swing, 0, 1) * 2) * reach;
      const x = side * 0.195;
      const z = offset * gait + side * 0.025;
      const footZ = z - 0.075;
      const groundX = x * cos + footZ * sin;
      const groundZ = -x * sin + footZ * cos;
      const footGround = groundHeight(position.x + groundX, position.z + groundZ);
      const lift = Math.sin(swing * Math.PI) * gait * (0.15 + running * 0.10);
      contact.value.set(0.5 + groundX / shadowSize, 0.5 - groundZ / shadowSize, 0.31 * (1 - MathUtils.smoothstep(lift, 0, 0.21)));
      foot.position.set(x, (footGround ?? position.y) - position.y + ankleHeight + lift, footZ);
      this.ankle.set(x, foot.position.y, z + 0.035);
      this.hip.set(side * 0.175, hipHeight + bob, 0);
      this.knee.copy(this.hip).lerp(this.ankle, 0.48);
      this.knee.z -= Math.sqrt(Math.max(0.0016, 0.318 ** 2 - this.hip.distanceToSquared(this.ankle) / 4)) * 0.72;
      this.setBone(thigh, this.hip, this.knee, 0.114);
      this.setBone(shin, this.knee, this.ankle, 0.102);
      arm.rotation.x = offset * gait * (1.35 + running * 0.31) + Math.sin(time * 2.2 + side) * (1 - gait) * 0.03;
    }
  }

  fitShadow(groundHeight: GroundHeight): void {
    const { x, y, z } = this.root.position;
    const vertices = this.shadow.geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i += 1) {
      const ground = groundHeight(x + vertices.getX(i), z + vertices.getZ(i)) ?? y;
      vertices.setY(i, ground - y + 0.018);
    }
    vertices.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    disposeObject(this.root);
  }

  private makeLimbs(side: number) {
    const arm = new Group();
    arm.position.set(side * 0.278, 1.14 - hipHeight, 0.01);
    arm.rotation.z = side * 0.27;
    arm.add(this.ellipsoid(0, -0.24, 0, 0.128, 0.292, 0.142));
    this.body.add(arm);
    const thigh = new Mesh(this.leg, this.acrylic);
    const shin = new Mesh(this.leg, this.acrylic);
    const foot = new Mesh(this.shoe, this.acrylic);
    foot.scale.set(0.147, 0.119, 0.235);
    this.rig.add(thigh, shin, foot);
    return { side, arm, thigh, shin, foot, contact: uniform(new Vector3()) };
  }

  private ellipsoid(x: number, y: number, z: number, width: number, height: number, depth: number): Mesh {
    const mesh = new Mesh(this.sphere, this.acrylic);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    return mesh;
  }

  private setBone(mesh: Mesh, from: Vector3, to: Vector3, radius: number): void {
    mesh.position.copy(from).lerp(to, 0.5);
    this.bone.subVectors(from, to);
    mesh.scale.set(radius, this.bone.length() * 0.5 + 0.087, radius);
    mesh.quaternion.setFromUnitVectors(up, this.bone.normalize());
  }
}
