import type { Msg } from "@/components/Notice";

/** Shows a small popup in the corner of any page. For a message that belongs to a form, use Notice next to it. */
export const toast = (msg: NonNullable<Msg>) => dispatchEvent(new CustomEvent("toast", { detail: msg }));
