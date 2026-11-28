import { DoubleSide, MeshPhysicalMaterial } from "three";

export function solidGlass(thickness: number): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: 0xfbfffd,
    metalness: 0,
    roughness: 0.08,
    transmission: 1,
    ior: 1.5,
    thickness,
    attenuationColor: 0xd7f2e6,
    attenuationDistance: 3,
  });
}

export function paneGlass(thickness: number): MeshPhysicalMaterial {
  const glass = solidGlass(thickness);
  glass.roughness = 0.045;
  glass.side = DoubleSide;
  // Both sides of a pane use the same frame sample with one draw.
  glass.forceSinglePass = true;
  return glass;
}
