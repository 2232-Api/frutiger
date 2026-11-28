import type { EnvironmentSettings, SceneObject } from "../world/scene";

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
  slider?: boolean;
} | {
  key: ColorSetting;
  label: string;
};

const environmentGroups: { label: string; open?: boolean; controls: EnvironmentControl[] }[] = [
  {
    label: "Lighting",
    open: true,
    controls: [
      { key: "sunIntensity", label: "Sun intensity", min: 0, max: 8, step: 0.1, slider: true },
      { key: "sunColor", label: "Sun color" },
      { key: "sunAzimuth", label: "Sun direction", min: -360, max: 360, step: 1 },
      { key: "sunElevation", label: "Sun elevation", min: 0, max: 90, step: 1 },
      { key: "exposure", label: "Exposure", min: 0.1, max: 4, step: 0.05, slider: true },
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
      { key: "waterMotion", label: "Water motion", min: 0, max: 3, step: 0.05, slider: true },
      { key: "reflections", label: "Reflections", min: 0, max: 2, step: 0.05, slider: true },
    ],
  },
  {
    label: "Vegetation and effects",
    controls: [
      { key: "vegetation", label: "Vegetation density", min: 0, max: 1, step: 0.05, slider: true },
      { key: "bloom", label: "Bloom", min: 0, max: 2, step: 0.05, slider: true },
    ],
  },
];

const transformRows: { key: TransformProperty; label: string }[] = [
  { key: "position", label: "Position" },
  { key: "rotation", label: "Rotation" },
  { key: "scale", label: "Scale" },
];

function makeNumericInput(label: string, minimum?: number) {
  const field = document.createElement("input");
  field.type = "number";
  field.step = "any";
  if (minimum !== undefined) field.min = String(minimum);
  field.setAttribute("aria-label", label);
  return field;
}

export function createInspector(
  transformPanel: HTMLElement,
  environmentPanel: HTMLElement,
  onTransform: (key: TransformProperty, index: number, value: number) => void,
  onEnvironment: (key: keyof EnvironmentSettings, value: string | number, commit: boolean) => void,
) {
  const transformFields = new Map<TransformProperty, HTMLInputElement[]>();
  const environmentFields = new Map<keyof EnvironmentSettings, { input: HTMLInputElement; readout?: HTMLElement }>();

  for (const { key, label } of transformRows) {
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
      const input = makeNumericInput(`${label} ${axis}`, key === "scale" ? 0.001 : undefined);
      input.addEventListener("change", () => {
        const value = input.validity.valid ? input.valueAsNumber : Number.NaN;
        onTransform(key, index, key === "rotation" ? value * Math.PI / 180 : value);
      });
      labelElement.append(axisText, input);
      coordinates.append(labelElement);
      return input;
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
      const input = document.createElement("input");
      const numeric = "step" in control;
      const slider = numeric && control.slider;
      input.type = numeric ? slider ? "range" : "number" : "color";
      input.id = `env-${control.key}`;
      input.setAttribute("aria-label", control.label);
      if (numeric) {
        input.step = slider ? "any" : String(control.step);
        input.min = String(control.min);
        if (control.max !== undefined) input.max = String(control.max);
      }
      const readout = slider ? document.createElement("span") : undefined;
      const getValue = () => numeric
        ? !input.validity.rangeOverflow && !input.validity.rangeUnderflow ? input.valueAsNumber : Number.NaN
        : input.value;
      input.addEventListener("input", () => {
        if (readout) readout.textContent = Number(Number(input.value).toFixed(2)).toString();
        onEnvironment(control.key, getValue(), false);
      });
      input.addEventListener("change", () => onEnvironment(control.key, getValue(), true));
      label.append(title);
      if (readout) {
        label.classList.add("environment-slider");
        readout.setAttribute("aria-hidden", "true");
        readout.className = "range-readout";
        label.append(input, readout);
      } else label.append(input);
      details.append(label);
      environmentFields.set(control.key, { input, readout });
    }
    environmentPanel.append(details);
  }

  return {
    setObject(object: SceneObject | undefined, fittedY?: number) {
      for (const [key, fields] of transformFields) {
        fields.forEach((field, index) => {
          const followsTerrain = key === "position" && index === 1 && Boolean(object?.conformToTerrain);
          field.readOnly = followsTerrain;
          field.title = followsTerrain ? "Height follows the terrain" : "";
          const coordinate = followsTerrain && fittedY !== undefined ? fittedY : object?.[key][index];
          if (coordinate === undefined) {
            field.value = "";
            return;
          }
          const displayValue = key === "rotation" ? coordinate * 180 / Math.PI : coordinate;
          field.value = String(Number(displayValue.toFixed(3)));
        });
      }
    },
    setEnvironment(settings: EnvironmentSettings) {
      for (const [key, { input, readout }] of environmentFields) {
        input.value = String(settings[key]);
        if (readout) readout.textContent = Number(Number(input.value).toFixed(2)).toString();
      }
    },
  };
}
