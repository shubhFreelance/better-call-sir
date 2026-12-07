"use client";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** A native select in the house style: rounded field, optional initial avatar, custom arrow and lavender focus ring. */
export function HouseSelect({ id, label, avatar, children, className, ...props }: ComponentPropsWithoutRef<"select"> & { id: string; label: ReactNode; avatar?: string }) {
  return (
    <div className={"house-select-field" + (className ? " " + className : "")}>
      <label htmlFor={id}>{label}</label>
      <div className="house-select" data-avatar={avatar ? "" : undefined}>
        {avatar && <span className="house-select-avatar" aria-hidden="true">{avatar.slice(0, 1).toUpperCase()}</span>}
        <select id={id} {...props}>{children}</select>
        <ChevronDown className="house-select-chevron" size={18} aria-hidden="true" />
      </div>
    </div>
  );
}
