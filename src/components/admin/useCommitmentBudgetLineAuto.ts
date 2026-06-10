"use client";

import { useCallback, useRef, useState } from "react";

import { suggestsBudgetLineExpense } from "@/lib/commitment-person-slot";

function readNameFields(form: HTMLFormElement): { person: string; role: string } {
  const fd = new FormData(form);
  return {
    person: String(fd.get("personName") ?? "").trim(),
    role: String(fd.get("roleSlot") ?? "").trim(),
  };
}

export function useCommitmentBudgetLineAuto(initial: {
  person: string;
  role: string;
  isBudgetLine: boolean;
}) {
  const initialChecked = initial.isBudgetLine || suggestsBudgetLineExpense(initial.person, initial.role);
  const [budgetLineOnly, setBudgetLineOnly] = useState(initialChecked);
  const budgetLineRef = useRef(initialChecked);
  const manualRef = useRef(false);

  const setChecked = useCallback((checked: boolean) => {
    budgetLineRef.current = checked;
    setBudgetLineOnly(checked);
  }, []);

  /** Sync checkbox from name fields; returns the effective checked state for dirty tracking. */
  const syncFromForm = useCallback((form: HTMLFormElement | null): boolean => {
    if (!form) return budgetLineRef.current;
    const { person, role } = readNameFields(form);
    const suggested = suggestsBudgetLineExpense(person, role);
    let next = budgetLineRef.current;
    if (!manualRef.current) {
      next = suggested;
    } else if (!suggested) {
      manualRef.current = false;
      next = false;
    }
    setChecked(next);
    return next;
  }, [setChecked]);

  const setBudgetLineOnlyManual = useCallback(
    (checked: boolean) => {
      manualRef.current = true;
      setChecked(checked);
    },
    [setChecked],
  );

  const resetForRow = useCallback(
    (person: string, role: string, isBudgetLine: boolean) => {
      manualRef.current = false;
      setChecked(isBudgetLine || suggestsBudgetLineExpense(person, role));
    },
    [setChecked],
  );

  return { budgetLineOnly, syncFromForm, setBudgetLineOnlyManual, resetForRow };
}
