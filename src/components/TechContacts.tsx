import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Mail, Plus, Trash2, UserRound, X } from "lucide-react";
import { toast } from "../store";

/** Técnico del directorio: se guarda solo en este computador. */
export interface TechContact {
  id: string;
  name: string;
  phone: string;
  email: string;
}

const DIR_KEY = "bqc.routes.contacts.v1";
const ASSIGN_KEY = "bqc.routes.assign.v1";
const read = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? "") as T;
  } catch {
    return d;
  }
};

/** Directorio y a quién va cada ruta (clave ciudad|ruta|técnico), compartidos entre las tarjetas. */
let dir: TechContact[] = read(DIR_KEY, []);
let assign: Record<string, string> = read(ASSIGN_KEY, {});
const subs = new Set<() => void>();
/** Directorio abierto: se abre desde el botón Técnicos o desde "Agregar técnico…" en cualquier ruta. */
let dirOpen = false;
/** Ruta desde la que se abrió "Agregar técnico…": el técnico nuevo queda elegido ahí. */
let pendingSlot = '';
/** Dónde se abre el correo: Outlook en el navegador (Office 365) o el programa de correo del computador. */
type Mailer = 'owa' | 'app';
const MAILER_KEY = 'bqc.routes.mailer.v1';
let mailer: Mailer = localStorage.getItem(MAILER_KEY) === 'app' ? 'app' : 'owa';
const setMailer = (m: Mailer) => {
  mailer = m;
  localStorage.setItem(MAILER_KEY, m);
  subs.forEach((f) => f());
};
const setDirOpen = (v: boolean) => {
  dirOpen = v;
  subs.forEach((f) => f());
};
const emit = () => {
  localStorage.setItem(DIR_KEY, JSON.stringify(dir));
  localStorage.setItem(ASSIGN_KEY, JSON.stringify(assign));
  subs.forEach((f) => f());
};
function useContacts() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    return () => void subs.delete(f);
  }, []);
  return { dir, assign };
}

/** Celular para WhatsApp: solo números; 10 dígitos que empiezan por 3 son de Colombia (+57). */
export const waNumber = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return d.length === 10 && d.startsWith("3") ? `57${d}` : d;
};
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

/** Botón y panel para agregar, cambiar o quitar técnicos. */
export function TechDirectory() {
  const { dir: list } = useContacts();
  const open = dirOpen;
  const setOpen = (v: boolean | ((x: boolean) => boolean)) => setDirOpen(typeof v === 'function' ? v(dirOpen) : v);
  const [draft, setDraft] = useState({ name: "", phone: "", email: "" });
  const add = () => {
    if (!draft.name.trim())
      return toast("Escribe el nombre del técnico.", "warn");
    if (draft.email.trim() && !validEmail(draft.email))
      return toast("El correo no parece válido.", "warn");
    const id = crypto.randomUUID();
    dir = [
      ...dir,
      {
        id,
        name: draft.name.trim(),
        phone: draft.phone.trim(),
        email: draft.email.trim(),
      },
    ];
    if (pendingSlot) assign = { ...assign, [pendingSlot]: id };
    pendingSlot = '';
    setDraft({ name: "", phone: "", email: "" });
    emit();
  };
  const edit = (id: string, k: keyof Omit<TechContact, "id">, v: string) => {
    dir = dir.map((c) => (c.id === id ? { ...c, [k]: v } : c));
    emit();
  };
  const remove = (c: TechContact) => {
    if (!confirm(`¿Quitar a ${c.name} del directorio?`)) return;
    dir = dir.filter((x) => x.id !== c.id);
    assign = Object.fromEntries(
      Object.entries(assign).filter(([, v]) => v !== c.id),
    );
    emit();
  };
  return (
    <>
      <button
        className="btn-ghost py-1.5"
        onClick={() => ((pendingSlot = ''), setOpen((v) => !v))}
        title="Nombre, celular y correo de cada técnico, para mandarle su ruta"
      >
        <UserRound className="h-4 w-4" /> Técnicos ({list.length})
      </button>
      {open &&
        // Fuera de la barra (su desenfoque atraparía la ventana dentro de ella).
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-20"
            onClick={() => setOpen(false)}
          >
            <div
              className="glass w-full max-w-2xl space-y-3 p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2">
                <h3 className="flex-1 text-sm font-semibold text-slate-100">
                  Directorio de técnicos
                </h3>
                <button
                  className="btn-ghost !p-1.5"
                  onClick={() => setOpen(false)}
                  aria-label="Cerrar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-400">
                Para enviar: cierra esta ventana, elige el técnico en la ruta y toca WhatsApp o Correo. Se guarda solo en este computador. El celular con o sin +57 (si
                es de Colombia se agrega solo).
              </p>
              <div className="space-y-1.5">
                {list.map((c) => (
                  <div
                    key={c.id}
                    className="grid grid-cols-[1fr_9rem_1fr_auto] gap-1.5"
                  >
                    <input
                      className="input py-1 text-xs"
                      value={c.name}
                      onChange={(e) => edit(c.id, "name", e.target.value)}
                      aria-label="Nombre"
                    />
                    <input
                      className="input py-1 font-mono text-xs"
                      value={c.phone}
                      onChange={(e) => edit(c.id, "phone", e.target.value)}
                      aria-label="Celular"
                    />
                    <input
                      className="input py-1 text-xs"
                      value={c.email}
                      onChange={(e) => edit(c.id, "email", e.target.value)}
                      style={c.email && !validEmail(c.email) ? { borderColor: "#f43f5e" } : undefined}
                      title={c.email && !validEmail(c.email) ? "Correo incompleto" : undefined}
                      aria-label="Correo"
                    />
                    <button
                      className="btn-ghost !p-1.5 text-rose-300"
                      onClick={() => remove(c)}
                      aria-label={`Quitar a ${c.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {!list.length && (
                  <p className="text-xs text-slate-500">
                    Todavía no hay técnicos.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-[1fr_9rem_1fr_auto] gap-1.5 border-t border-white/10 pt-3">
                <input
                  className="input py-1 text-xs"
                  placeholder="Nombre"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
                <input
                  className="input py-1 font-mono text-xs"
                  placeholder="Celular"
                  value={draft.phone}
                  onChange={(e) =>
                    setDraft({ ...draft, phone: e.target.value })
                  }
                />
                <input
                  className="input py-1 text-xs"
                  placeholder="Correo"
                  value={draft.email}
                  onChange={(e) =>
                    setDraft({ ...draft, email: e.target.value })
                  }
                  onKeyDown={(e) => e.key === "Enter" && add()}
                />
                <button
                  className="btn-primary !px-2 !py-1 text-xs"
                  onClick={add}
                >
                  <Plus className="h-3.5 w-3.5" /> Agregar
                </button>
              </div>
              <label className="flex items-center gap-2 border-t border-white/10 pt-3 text-xs text-slate-300">
                El botón Correo abre
                <select className="input !w-auto !py-1 text-xs" value={mailer} onChange={(e) => setMailer(e.target.value as Mailer)}>
                  <option value="owa">Outlook en el navegador (Office 365)</option>
                  <option value="app">El programa de correo del computador</option>
                </select>
              </label>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

const WaIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden>
    <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.2 1.4 2.5 1.6.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l2 .9c.3.2.5.2.6.4.1.1.1.7-.1 1.3Z" />
  </svg>
);

/** Máximo de caracteres que Outlook y Windows aceptan sin problema en un enlace de correo. */
const MAIL_MAX = 1800;

/**
 * Elegir el técnico de esta ruta (o de esta parte) y mandarle la ruta por WhatsApp o por correo.
 * El texto siempre queda copiado también, por si el mensaje no se llena completo.
 */
export function SendBar({
  slot,
  subject,
  text,
  small,
}: {
  slot: string;
  subject: string;
  text: () => string;
  small?: boolean;
}) {
  const { dir: list, assign: a } = useContacts();
  const who = list.find((c) => c.id === a[slot]);
  const pick = (id: string) => {
    assign = { ...assign, [slot]: id };
    if (!id) delete assign[slot];
    emit();
  };
  const sz = small ? "!px-2 !py-0.5 text-[11px]" : "!px-2 !py-1 text-xs";
  const wa = async () => {
    const t = text();
    await navigator.clipboard.writeText(t).catch(() => undefined);
    const n = who ? waNumber(who.phone) : "";
    window.open(`https://wa.me/${n}?text=${encodeURIComponent(t)}`, "_blank");
    toast(
      n
        ? `WhatsApp de ${who!.name} abierto con su ruta (también quedó copiada).`
        : "Elige el contacto en WhatsApp. La ruta también quedó copiada.",
      "ok",
    );
  };
  const mail = async () => {
    if (!who?.email || !validEmail(who.email)) {
      setDirOpen(true);
      return toast(
        !who ? "Elige o agrega el técnico de esta ruta (con su correo)." : who.email ? `El correo de ${who.name} está incompleto: corrígelo en el directorio.` : `Agrega el correo de ${who.name} en el directorio.`,
        "warn",
      );
    }
    const t = text();
    await navigator.clipboard.writeText(t).catch(() => undefined);
    // Outlook en el navegador acepta mensajes más largos que el programa del computador.
    const max = mailer === "owa" ? 6000 : MAIL_MAX;
    const long = encodeURIComponent(t).length > max;
    const body = long ? "Hola, esta es tu ruta de hoy:\n\n(La ruta ya quedó copiada: pégala aquí con Ctrl+V)\n" : t;
    const q = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    if (mailer === "owa") window.open(`https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(who.email.trim())}&${q}`, "_blank");
    else window.location.href = `mailto:${encodeURIComponent(who.email.trim())}?${q}`;
    toast(long ? "Se abrió el correo. La ruta es larga: pégala en el mensaje con Ctrl+V." : `Correo para ${who.name} abierto con su ruta. Revisa y envía.`, "ok");
  };
  return (
    <div className="flex items-center gap-1">
      <select
        className={`input !w-auto max-w-[9rem] font-normal ${small ? "!py-0.5 text-[11px]" : "!py-1 text-xs"} ${who ? "" : "text-slate-400"}`}
        value={who?.id ?? ""}
        onChange={(e) => (e.target.value === '__add' ? ((pendingSlot = slot), setDirOpen(true)) : pick(e.target.value))}
        title="A qué técnico va esta ruta (se agregan en el botón Técnicos)"
        aria-label="Técnico"
      >
        <option value="">
          Elegir técnico…
        </option>
        {list.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        <option value="__add">➕ Agregar técnico…</option>
      </select>
      <button
        className={`btn-ghost ${sz} !border-emerald-500/40 !text-emerald-300`}
        onClick={() => void wa()}
        title={
          who?.phone
            ? `Abrir WhatsApp de ${who.name} con la ruta`
            : "Abrir WhatsApp con la ruta (sin técnico: eliges el contacto)"
        }
      >
        <WaIcon /> WhatsApp
      </button>
      <button
        className={`btn-ghost ${sz}`}
        onClick={() => void mail()}
        title={
          who?.email
            ? `Correo para ${who.email}`
            : "Elige un técnico con correo"
        }
      >
        <Mail className="h-3.5 w-3.5" /> Correo
      </button>
    </div>
  );
}
