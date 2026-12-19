"use client";

import { useId } from "react";
import type { OptionField, OptionValue, OptionValues } from "@/lib/types";

interface OptionsFormProps {
  fields: OptionField[];
  values: OptionValues;
  disabled?: boolean;
  onChange: (name: string, value: OptionValue) => void;
}

const inputClass = "field";

function Field({ field, value, disabled, onChange }: { field: OptionField; value: OptionValue; disabled?: boolean; onChange: (value: OptionValue) => void }) {
  const id = useId();
  const label = (
    <label htmlFor={id} className="mb-2 block text-sm font-bold text-ink-900">
      {field.label}
      {field.kind === "range" ? <span className="ml-2 font-mono text-xs font-medium text-signal-700">{String(value)}</span> : null}
    </label>
  );
  const hint = field.hint ? <p className="mt-1.5 text-xs text-ink-700">{field.hint}</p> : null;

  switch (field.kind) {
    case "select":
      return (
        <div>
          {label}
          <select id={id} className={inputClass} disabled={disabled} value={String(value)} onChange={(event) => onChange(event.target.value)}>
            {field.choices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
          {hint}
        </div>
      );
    case "checkbox":
      return (
        <div className="flex min-h-[44px] items-center gap-3 self-end rounded-md border border-ink-400 bg-white px-4">
          <input id={id} type="checkbox" className="h-5 w-5 rounded accent-signal-700" disabled={disabled} checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />
          <label htmlFor={id} className="py-2 text-sm font-medium text-ink-900">
            {field.label}
          </label>
        </div>
      );
    case "range":
      return (
        <div>
          {label}
          <input id={id} type="range" className="h-11 w-full accent-signal-700" disabled={disabled} min={field.min} max={field.max} step={field.step} value={Number(value)} onChange={(event) => onChange(Number(event.target.value))} />
          {hint}
        </div>
      );
    case "number":
      return (
        <div>
          {label}
          <input id={id} type="number" className={inputClass} disabled={disabled} min={field.min} max={field.max} step={field.step} value={Number(value)} onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))} />
          {hint}
        </div>
      );
    case "color":
      return (
        <div>
          {label}
          <input id={id} type="color" className="h-11 w-20 cursor-pointer rounded-md border border-ink-400 bg-white p-1" disabled={disabled} value={String(value)} onChange={(event) => onChange(event.target.value)} />
        </div>
      );
    case "password":
      return (
        <div>
          {label}
          <input id={id} type="password" autoComplete="off" className={inputClass} disabled={disabled} value={String(value)} onChange={(event) => onChange(event.target.value)} />
        </div>
      );
    default:
      return (
        <div>
          {label}
          <input id={id} type="text" className={inputClass} disabled={disabled} placeholder={field.placeholder} value={String(value)} onChange={(event) => onChange(event.target.value)} />
          {hint}
        </div>
      );
  }
}

export default function OptionsForm({ fields, values, disabled, onChange }: OptionsFormProps) {
  const visible = fields.filter((field) => !field.showWhen || values[field.showWhen.name] === field.showWhen.equals);
  if (visible.length === 0) return null;
  return (
    <fieldset className="grid grid-cols-1 gap-x-6 gap-y-5 rounded-lg border border-ink-200 bg-paper-50 p-5 sm:grid-cols-2 sm:p-6" disabled={disabled}>
      <legend className="label px-2 text-ink-900">Options</legend>
      {visible.map((field) => (
        <Field key={field.name} field={field} value={values[field.name]} disabled={disabled} onChange={(value) => onChange(field.name, value)} />
      ))}
    </fieldset>
  );
}
