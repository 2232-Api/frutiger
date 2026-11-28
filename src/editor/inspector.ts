import type { EnvironmentSettings, SceneObject } from "../world/scene";
import { createNumericScrubber, type NumericEdit } from "./numeric-scrubber";

export type TransformProperty = "position" | "rotation" | "scale";
type NumberSetting = {
  [Key in keyof EnvironmentSettings]: EnvironmentSettings[Key] extends number ? Key : never;
}[keyof EnvironmentSettings];
type ColorSetting = Exclude<keyof EnvironmentSettings, NumberSetting>;

type EnvironmentControl = {
  key: NumberSetting;
  label: string;
  min: number;
  max?: number;
  step: number;
} | {
  key: ColorSetting;
  label: string;
};

const environmentGroups: { label: string; open?: boolean; controls: EnvironmentControl[] }[] = [
  {
    label: "Lighting",
    open: true,
    controls: [
      { key: "sunIntensity", label: "Sun intensity", min: 0, max: 8, step: 0.1 },
      { key: "sunColor", label: "Sun color" },
      { key: "sunAzimuth", label: "Sun direction", min: -360, max: 360, step: 1 },
      { key: "sunElevation", label: "Sun elevation", min: 0, max: 90, step: 1 },
      { key: "exposure", label: "Exposure", min: 0.1, max: 4, step: 0.05 },
    ],
  },
  {
    label: "Sky and fog",
    controls: [
      { key: "skyColor", label: "Sky color" },
      { key: "fogColor", label: "Fog color" },
      { key: "fogNear", label: "Fog start", min: 0, step: 0.5 },
      { key: "fogFar", label: "Fog end", min: 0.1, step: 0.5 },
    ],
  },
  {
    label: "Water and reflections",
    controls: [
      { key: "waterColor", label: "Water color" },
      { key: "waterMotion", label: "Water motion", min: 0, max: 3, step: 0.05 },
      { key: "reflections", label: "Reflections", min: 0, max: 2, step: 0.05 },
    ],
  },
  {
    label: "Vegetation and effects",
    controls: [
      { key: "vegetation", label: "Vegetation density", min: 0, max: 1, step: 0.05 },
      { key: "bloom", label: "Bloom", min: 0, max: 2, step: 0.05 },
    ],
  },
];

const transformRows: { key: TransformProperty; label: string; step: number; min?: number }[] = [
  { key: "position", label: "Position", step: 0.1 },
  { key: "rotation", label: "Rotation", step: 1 },
  { key: "scale", label: "Scale", step: 0.02, min: 0.001 },
];

type NumericField = ReturnType<typeof createNumericScrubber>;

export function createInspector(
  transformPanel: HTMLElement,
  environmentPanel: HTMLElement,
  onTransform: (key: TransformProperty, index: number, value: number, edit: NumericEdit) => void,
  onEnvironment: (key: keyof EnvironmentSettings, value: string | number, edit: NumericEdit) => void,
) {
  const transformFields = new Map<TransformProperty, NumericField[]>();
  const environmentFields = new Map<NumberSetting, NumericField>();
  const colorFields = new Map<ColorSetting, HTMLInputElement>();

  for (const { key, label, step, min } of transformRows) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "transform-row";
    const legend = document.createElement("legend");
    legend.textContent = label + (key === "rotation" ? " (°)" : key === "position" ? " (m)" : "");
    const coordinates = document.createElement("div");
    coordinates.className = "transform-coordinates";

    const fields = ["X", "Y", "Z"].map((axis, index) => {
      const labelElement = document.createElement("label");
      const axisText = document.createElement("span");
      axisText.className = `axis-${index}`;
      axisText.textContent = axis;
      const field = createNumericScrubber({
        label: `${label} ${axis}`, step, min,
        onEdit: (value, edit) => onTransform(key, index, key === "rotation" ? value * Math.PI / 180 : value, edit),
      });
      labelElement.append(axisText, field.element);
      coordinates.append(labelElement);
      return field;
    });

    transformFields.set(key, fields);
    fieldset.append(legend, coordinates);
    transformPanel.append(fieldset);
  }

  for (const group of environmentGroups) {
    const details = document.createElement("details");
    details.className = "environment-group";
    details.open = group.open ?? false;
    const summary = document.createElement("summary");
    summary.textContent = group.label;
    details.append(summary);

    for (const control of group.controls) {
      const label = document.createElement("label");
      label.className = "environment-control";
      const title = document.createElement("span");
      title.textContent = control.label;
      label.append(title);
      if ("step" in control) {
        const field = createNumericScrubber({
          ...control, onEdit: (value, edit) => onEnvironment(control.key, value, edit),
        });
        field.input.id = `env-${control.key}`;
        label.append(field.element);
        environmentFields.set(control.key, field);
      } else {
        const input = document.createElement("input");
        input.type = "color";
        input.id = `env-${control.key}`;
        input.setAttribute("aria-label", control.label);
        input.addEventListener("input", () => onEnvironment(control.key, input.value, "preview"));
        input.addEventListener("change", () => onEnvironment(control.key, input.value, "commit"));
        label.append(input);
        colorFields.set(control.key, input);
      }
      details.append(label);
    }
    environmentPanel.append(details);
  }

  return {
    setObject(object: SceneObject | undefined, fittedY?: number) {
      for (const [key, fields] of transformFields) {
        fields.forEach(({ input, setValue }, index) => {
          const followsTerrain = key === "position" && index === 1 && Boolean(object?.conformToTerrain);
          input.readOnly = followsTerrain;
          input.title = followsTerrain ? "Height follows the terrain" : "Drag to adjust, or click to type";
          const coordinate = followsTerrain && fittedY !== undefined ? fittedY : object?.[key][index];
          setValue(coordinate !== undefined && key === "rotation" ? coordinate * 180 / Math.PI : coordinate);
        });
      }
    },
    setFittedHeight(value: number | undefined) {
      const field = transformFields.get("position")?.[1];
      if (value !== undefined && field?.input.readOnly) field.setValue(value);
    },
    setEnvironment(settings: EnvironmentSettings) {
      const clearance = Math.min(0.01, (settings.fogFar - settings.fogNear) / 2);
      const near = environmentFields.get("fogNear");
      const far = environmentFields.get("fogFar");
      if (near) near.input.max = String(settings.fogFar - clearance);
      if (far) far.input.min = String(settings.fogNear + clearance);
      for (const [key, field] of environmentFields) field.setValue(settings[key]);
      for (const [key, field] of colorFields) field.value = settings[key];
    },
  };
}
