export type Msg = { kind: "ok" | "warn" | "error"; text: string } | null;

const STYLE = {
  ok: "bg-green-50 text-green-900 border-green-300",
  warn: "bg-amber-50 text-amber-900 border-amber-300",
  error: "bg-red-50 text-red-900 border-red-300",
};

export default function Notice({ msg, children }: { msg: Msg; children?: React.ReactNode }) {
  if (!msg) return null;
  return (
    <div role={msg.kind === "error" ? "alert" : "status"}
      className={`rounded-lg border px-3 py-2 text-sm flex flex-wrap items-center gap-3 ${STYLE[msg.kind]}`}>
      <span className="flex-1">{msg.text}</span>{children}
    </div>
  );
}
