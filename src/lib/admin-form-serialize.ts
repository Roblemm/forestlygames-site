/**
 * Stable signature of named form fields for dirty detection vs an initial baseline.
 * Includes disabled controls (their values still reflect what the user would revert to).
 */
export function serializeNamedFormFields(form: HTMLFormElement): string {
  const parts: string[] = [];

  for (const el of form.querySelectorAll<HTMLInputElement>("input[name]")) {
    const name = el.name;
    if (!name || el.type === "button" || el.type === "submit" || el.type === "reset" || el.type === "image" || el.type === "file") {
      continue;
    }
    if (el.type === "checkbox") continue;
    if (el.type === "radio") {
      if (!el.checked) continue;
      parts.push(`${name}=${normalizeFieldValue(el.value)}`);
      continue;
    }
    parts.push(`${name}=${normalizeFieldValue(el.value)}`);
  }

  const checkboxes = form.querySelectorAll<HTMLInputElement>("input[type=checkbox][name]");
  const groups = new Map<string, HTMLInputElement[]>();
  for (const cb of checkboxes) {
    const arr = groups.get(cb.name) ?? [];
    arr.push(cb);
    groups.set(cb.name, arr);
  }
  for (const name of Array.from(groups.keys()).sort()) {
    const list = groups.get(name)!;
    if (list.length === 1) {
      const cb = list[0];
      parts.push(`${name}=${cb.checked ? normalizeFieldValue(cb.value || "on") : ""}`);
    } else {
      const vals = list
        .filter((c) => c.checked)
        .map((c) => normalizeFieldValue(c.value || "on"))
        .sort();
      parts.push(`${name}=${vals.join("\u001f")}`);
    }
  }

  for (const el of form.querySelectorAll<HTMLSelectElement>("select[name]")) {
    if (!el.name) continue;
    if (el.multiple) {
      const vals = Array.from(el.selectedOptions).map((o) => normalizeFieldValue(o.value)).sort();
      parts.push(`${el.name}=${vals.join("\u001f")}`);
    } else {
      parts.push(`${el.name}=${normalizeFieldValue(el.value)}`);
    }
  }

  for (const el of form.querySelectorAll<HTMLTextAreaElement>("textarea[name]")) {
    if (!el.name) continue;
    parts.push(`${el.name}=${normalizeFieldValue(el.value)}`);
  }

  parts.sort();
  return parts.join("\n");
}

export function formSignature(form: HTMLFormElement | null, extras: string): string {
  if (!form) return extras;
  return `${serializeNamedFormFields(form)}\n${extras}`;
}

function normalizeFieldValue(v: string): string {
  return v.replace(/\r\n/g, "\n");
}
