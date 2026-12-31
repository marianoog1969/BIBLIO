// MatrizPermisos.tsx — matriz roles × permisos (modelo Junta), en Tailwind estándar.
// Características: permisos agrupados, cambios pendientes marcados en ámbar hasta guardar,
// "dar/quitar todo" por grupo, "copiar de" otro rol, búsqueda, "solo diferencias",
// superadmin bloqueado (acceso total), guardado en lote y total concedidos por rol.
// Requiere la acción "gestionar_roles". Backend: get_roles_con_permisos, aplicar_permisos_lote.

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Lock, Save, Undo2 } from "lucide-react";
import { PERMISOS, GRUPOS } from "./permisos";
import { useConfirm } from "./store/confirm";
import { useToast } from "./store/toast";

interface Rol {
  id: number;
  nombre: string;
  descripcion?: string | null;
  esSistema: boolean;
  permisos: { permiso: string; activo: boolean }[];
}

export default function MatrizPermisos() {
  const { confirmar } = useConfirm();
  const { avisar } = useToast();
  const [nuevoRol, setNuevoRol] = useState("");
  const [roles, setRoles] = useState<Rol[]>([]);
  const [pend, setPend] = useState<Map<string, boolean>>(new Map()); // "rolId|clave" → valor deseado
  const [q, setQ] = useState("");
  const [soloDif, setSoloDif] = useState(false);
  const [saving, setSaving] = useState(false);

  const cargar = useCallback(async () => {
    try { setRoles(await invoke<Rol[]>("get_roles_con_permisos")); setPend(new Map()); }
    catch (e) { avisar(`No se pudieron cargar los roles: ${e}`, "error"); }
  }, [avisar]);
  useEffect(() => { cargar(); }, [cargar]);

  const esSuper = (r: Rol) => r.nombre.toLowerCase() === "superadmin";
  const base = (r: Rol, p: string) => esSuper(r) || (r.permisos.find(x => x.permiso === p)?.activo ?? false);
  const valor = (r: Rol, p: string) => pend.has(`${r.id}|${p}`) ? pend.get(`${r.id}|${p}`)! : base(r, p);

  const poner = (r: Rol, p: string, v: boolean) => setPend(m => {
    const n = new Map(m); const k = `${r.id}|${p}`;
    if (v === base(r, p)) n.delete(k); else n.set(k, v);
    return n;
  });
  const alternar = (r: Rol, p: string) => !esSuper(r) && poner(r, p, !valor(r, p));
  const grupoRol = (r: Rol, g: string, v: boolean) => PERMISOS.filter(p => p.grupo === g).forEach(p => poner(r, p.clave, v));
  const copiarDe = (destino: Rol, origenId: number) => {
    const o = roles.find(x => x.id === origenId); if (!o || esSuper(destino)) return;
    PERMISOS.forEach(p => poner(destino, p.clave, valor(o, p.clave)));
  };

  const filas = useMemo(() => {
    const t = q.trim().toLowerCase();
    return PERMISOS.filter(p => (!t || p.label.toLowerCase().includes(t) || p.clave.includes(t))
      && (!soloDif || new Set(roles.map(r => valor(r, p.clave))).size > 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, soloDif, roles, pend]);

  const cambios = Array.from(pend.entries()).map(([k, activo]) => {
    const [rolId, permiso] = k.split("|"); return { rolId: Number(rolId), permiso, activo };
  });

  const crearRol = async () => {
    try { await invoke("crear_rol", { nombre: nuevoRol }); setNuevoRol(""); await cargar(); avisar("Rol creado, sin permisos todavía."); }
    catch (e) { avisar(String(e), "error"); }
  };

  const guardar = async () => {
    if (!await confirmar(`¿Aplicar ${cambios.length} cambio(s)? Se aplican de inmediato a los usuarios de esos roles y quedan en la auditoría.`)) return;
    setSaving(true);
    try {
      const r = await invoke<number>("aplicar_permisos_lote", { cambios });
      avisar(`Permisos guardados (${r} cambios).`); await cargar();
    } catch (e) { avisar(`No se pudieron guardar: ${e}`, "error"); }
    finally { setSaving(false); }
  };

  const th = "px-3 py-2 text-xs font-semibold text-gray-600";
  const td = "px-3 py-2 border-t border-gray-200";

  return (
    <div className="panel flex flex-col min-h-0">
      <div className="px-6 py-3 border-b border-gray-200 flex items-center gap-3 flex-wrap">
        <input className="bg-white border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-44" placeholder="Buscar permiso…"
          value={q} onChange={e => setQ(e.target.value)} />
        <label className="text-sm flex items-center gap-2">
          <input type="checkbox" className="accent-blue-600" checked={soloDif} onChange={e => setSoloDif(e.target.checked)} />
          Solo diferencias entre roles
        </label>
        <div className="flex-1" />
        <input className="bg-white border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-32" placeholder="Nuevo rol…" aria-label="Nombre del nuevo rol"
          value={nuevoRol} onChange={e => setNuevoRol(e.target.value)} />
        <button className="btn-s py-1.5" disabled={!nuevoRol.trim() || cambios.length > 0} onClick={crearRol}>Crear rol</button>
        {cambios.length > 0 && <span className="text-sm text-amber-600 font-semibold">{cambios.length} sin guardar</span>}
        <button className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 disabled:opacity-50"
          disabled={!cambios.length || saving} onClick={() => setPend(new Map())}>
          <Undo2 className="w-4 h-4" /> Descartar
        </button>
        <button className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
          disabled={!cambios.length || saving} onClick={guardar}>
          <Save className="w-4 h-4" /> Guardar{cambios.length ? ` ${cambios.length}` : ""}
        </button>
      </div>

      <div className="flex-1 overflow-auto p-6">
        <table className="text-sm border-separate border-spacing-0">
          <thead>
            <tr>
              <th className={`${th} sticky top-0 left-0 z-20 bg-white text-left min-w-[320px]`}>Permiso</th>
              {roles.map(r => (
                <th key={r.id} className={`${th} sticky top-0 z-10 bg-white text-center min-w-[120px] align-top`}>
                  <div className="flex items-center justify-center gap-1">{esSuper(r) && <Lock className="w-3 h-3" />}{r.nombre}</div>
                  {!esSuper(r) && (
                    <select className="bg-white border border-gray-300 rounded text-xs py-0.5 mt-1 w-full font-normal" value=""
                      onChange={e => { if (e.target.value) copiarDe(r, Number(e.target.value)); }}>
                      <option value="">Copiar de…</option>
                      {roles.filter(o => o.id !== r.id).map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
                    </select>)}
                </th>))}
            </tr>
          </thead>
          <tbody>
            {GRUPOS.map(g => {
              const ps = filas.filter(p => p.grupo === g);
              if (!ps.length) return null;
              return (<Fragment key={g}>
                <tr>
                  <td className={`${td} sticky left-0 bg-gray-50 font-bold text-xs`}>{g}</td>
                  {roles.map(r => {
                    const todos = PERMISOS.filter(p => p.grupo === g).every(p => valor(r, p.clave));
                    return <td key={r.id} className={`${td} bg-gray-50 text-center`}>
                      {esSuper(r) ? <span className="text-xs text-gray-400">todo</span>
                        : <button className="text-xs underline text-gray-500 hover:text-gray-800"
                            onClick={() => grupoRol(r, g, !todos)}>{todos ? "quitar todo" : "dar todo"}</button>}
                    </td>;
                  })}
                </tr>
                {ps.map(p => (
                  <tr key={p.clave} className="hover:bg-gray-50">
                    <td className={`${td} sticky left-0 bg-white`}>{p.label}</td>
                    {roles.map(r => {
                      const v = valor(r, p.clave), cambiado = pend.has(`${r.id}|${p.clave}`);
                      return (
                        <td key={r.id} className={`${td} text-center`}>
                          <button type="button" disabled={esSuper(r)} onClick={() => alternar(r, p.clave)}
                            role="checkbox" aria-checked={v} aria-label={`${p.label} para ${r.nombre}`}
                            className={`w-7 h-7 rounded-md border font-bold transition
                              ${cambiado ? "ring-2 ring-amber-400" : ""}
                              ${v ? "bg-emerald-100 text-emerald-700 border-emerald-300" : "bg-slate-100 text-slate-400 border-slate-200"}
                              ${esSuper(r) ? "opacity-60 cursor-not-allowed" : "hover:brightness-95"}`}>
                            {v ? "✓" : "–"}
                          </button>
                        </td>);
                    })}
                  </tr>))}
              </Fragment>);
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className={`${td} sticky left-0 bg-white font-bold`}>Total concedidos</td>
              {roles.map(r => <td key={r.id} className={`${td} text-center font-bold`}>{PERMISOS.filter(p => valor(r, p.clave)).length}</td>)}
            </tr>
          </tfoot>
        </table>
        <p className="text-xs text-gray-500 mt-3">
          Pulsa una casilla para conceder o quitar un permiso. Los cambios quedan con borde ámbar hasta «Guardar».
          El rol superadmin tiene acceso total y no se puede modificar.
        </p>
      </div>
    </div>
  );
}
