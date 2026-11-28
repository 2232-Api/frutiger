"""Build the original Luma path light.

Run with Blender in background mode to export its scene through Blender's glTF
exporter. CPython produces an embedded GLB from the same meshes and materials,
so asset rebuilds also work on machines without Blender.
"""
from __future__ import annotations

import json
from math import cos, pi, sin, sqrt
from pathlib import Path
import struct
import sys
from typing import NamedTuple


class Shape(NamedTuple):
    name: str
    material: str
    points: list
    normals: list
    faces: list


FINISHES = {
    "Porcelain": ((0.82, 0.93, 0.94), 0.13, 0.24, (0.0, 0.0, 0.0)),
    "Sea glass": ((0.79, 0.94, 0.89), 0.0, 0.18, (0.0, 0.0, 0.0)),
    "Lens": ((0.84, 0.98, 0.95), 0.0, 0.135, (0.055, 0.24, 0.2)),
    "Satin steel": ((0.31, 0.44, 0.47), 0.75, 0.29, (0.0, 0.0, 0.0)),
}

GLASS_TRANSMISSION = {"Sea glass": 0.98, "Lens": 0.94}


def quad(faces, a, b, c, d):
    faces.extend(((a, b, c), (c, b, d)))


def lathe(name, finish, profile, segments=32):
    positions = []
    normals = []
    faces = []
    for i, (radius, height) in enumerate(profile):
        before = profile[max(0, i - 1)]
        after = profile[min(len(profile) - 1, i + 1)]
        dr = after[0] - before[0]
        dy = after[1] - before[1]
        length = sqrt(dr * dr + dy * dy)
        for j in range(segments):
            angle = j / segments * 2 * pi
            x, z = cos(angle), sin(angle)
            positions.append((radius * x, height, radius * z))
            normals.append((dy * x / length, -dr / length, dy * z / length))
            if i < len(profile) - 1:
                a = i * segments + j
                c = i * segments + (j + 1) % segments
                quad(faces, a, a + segments, c, c + segments)
    return Shape(name, finish, positions, normals, faces)


def torus(name, finish, center, major, minor):
    positions = []
    normals = []
    faces = []
    longitudes, sides = 40, 12
    for i in range(longitudes):
        angle = i / longitudes * 2 * pi
        for j in range(sides):
            section = j / sides * 2 * pi
            x = cos(angle) * (major + minor * cos(section))
            y = sin(angle) * (major + minor * cos(section))
            z = minor * sin(section)
            normal = (cos(angle) * cos(section), sin(angle) * cos(section), sin(section))
            positions.append((center[0] + x, center[1] + y, center[2] + z))
            normals.append(normal)
            a = i * sides + j
            b = ((i + 1) % longitudes) * sides + j
            c = i * sides + (j + 1) % sides
            d = ((i + 1) % longitudes) * sides + (j + 1) % sides
            quad(faces, a, b, c, d)
    return Shape(name, finish, positions, normals, faces)


def model():
    return [
        lathe("Sealed base", "Satin steel", [
            (0, 0), (0.23, 0), (0.25, 0.023), (0.25, 0.055), (0.225, 0.084), (0, 0.084),
        ]),
        lathe("Porcelain column", "Porcelain", [
            (0, .071), (0.204, .071), (.215, .087), (.194, .136), (.132, .24),
            (.091, .48), (.078, 1.07), (.095, 1.24), (.135, 1.423), (.132, 1.458), (.001, 1.478),
        ]),
        lathe("Aqua foot trim", "Sea glass", [
            (.193, .126), (.199, .133), (.201, .15), (.191, .171), (.181, .178),
        ]),
        torus("Rounded porcelain halo", "Porcelain", (0, 1.89, 0), .476, .116),
        torus("Halo back trim", "Sea glass", (0, 1.89, -.086), .472, .027),
        torus("Continuous lamp", "Lens", (0, 1.89, .092), .472, .034),
    ]


def blender_export(output):
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials = {}
    for name, (rgb, metalness, roughness, emissive) in FINISHES.items():
        material = bpy.data.materials.new(name)
        material.diffuse_color = (*rgb, 1.0)
        if material.node_tree is None:
            material.use_nodes = True
        shader = material.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (*rgb, 1.0)
        shader.inputs["Metallic"].default_value = metalness
        shader.inputs["Roughness"].default_value = roughness
        shader.inputs["Emission Color"].default_value = (*emissive, 1.0)
        shader.inputs["Emission Strength"].default_value = 1
        shader.inputs["Transmission Weight"].default_value = GLASS_TRANSMISSION.get(name, 0)
        materials[name] = material

    for name, finish, points, normals, faces in model():
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(x, -z, y) for x, y, z in points], [], faces)
        mesh.update()
        mesh.normals_split_custom_set_from_vertices([(x, -z, y) for x, y, z in normals])
        for polygon in mesh.polygons:
            polygon.use_smooth = True
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(materials[finish])

    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", export_yup=True)


def write_glb(output):
    positions = bytearray()
    glb = {
        "asset": {"version": "2.0", "generator": "Frutiger Luma asset source"},
        "extensionsUsed": ["KHR_materials_transmission"],
        "scene": 0,
        "scenes": [{"nodes": []}],
        "nodes": [],
        "meshes": [],
        "materials": [],
        "bufferViews": [],
        "accessors": [],
    }

    def accessor(values, component_type, accessor_type, format_string, target, bounds=False):
        while len(positions) % 4:
            positions.append(0)
        start = len(positions)
        for value in values:
            positions.extend(struct.pack(format_string, *value))
        view = len(glb["bufferViews"])
        glb["bufferViews"].append({
            "buffer": 0, "byteOffset": start, "byteLength": len(positions) - start, "target": target,
        })
        index = len(glb["accessors"])
        entry = {"bufferView": view, "componentType": component_type, "count": len(values), "type": accessor_type}
        if bounds:
            entry["min"] = [min(axis) for axis in zip(*values)]
            entry["max"] = [max(axis) for axis in zip(*values)]
        glb["accessors"].append(entry)
        return index

    for name, (rgb, metalness, roughness, emissive) in FINISHES.items():
        material = {
            "name": name, "emissiveFactor": emissive,
            "pbrMetallicRoughness": {
                "baseColorFactor": (*rgb, 1), "metallicFactor": metalness, "roughnessFactor": roughness,
            },
        }
        if name in GLASS_TRANSMISSION:
            material["extensions"] = {
                "KHR_materials_transmission": {"transmissionFactor": GLASS_TRANSMISSION[name]},
            }
        glb["materials"].append(material)

    for i, (name, finish, points, normals, faces) in enumerate(model()):
        attributes = {
            "POSITION": accessor(points, 5126, "VEC3", "<fff", 34962, bounds=True),
            "NORMAL": accessor(normals, 5126, "VEC3", "<fff", 34962),
        }
        indices = accessor([(vertex,) for face in faces for vertex in face], 5123, "SCALAR", "<H", 34963)
        glb["scenes"][0]["nodes"].append(i)
        glb["nodes"].append({"name": name, "mesh": i})
        glb["meshes"].append({
            "primitives": [{"attributes": attributes, "indices": indices, "material": list(FINISHES).index(finish)}],
        })

    while len(positions) % 4:
        positions.append(0)
    glb["buffers"] = [{"byteLength": len(positions)}]
    manifest = json.dumps(glb, separators=(",", ":")).encode()
    manifest += b" " * ((-len(manifest)) % 4)
    header = struct.pack("<4sII", b"glTF", 2, 28 + len(manifest) + len(positions))
    chunks = struct.pack("<I4s", len(manifest), b"JSON") + manifest
    chunks += struct.pack("<I4s", len(positions), b"BIN\x00") + positions
    output.write_bytes(header + chunks)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    folder = Path(args[0]) if args else Path(__file__).resolve().parents[2] / "public" / "game-assets"
    folder.mkdir(parents=True, exist_ok=True)
    output = folder / "luma-chime.glb"
    try:
        import bpy
    except ImportError:
        write_glb(output)
    else:
        blender_export(output)
    print(f"Built {output}")


if __name__ == "__main__":
    main()
