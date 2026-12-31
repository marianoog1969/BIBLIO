import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Plus } from "lucide-react";
import { api, Rol, Usuario } from "../api";
import { Cabecera, Campo, Chip, Modal, useAccion, useDatos } from "../ui";

type Datos = Omit<Usuario, "id" | "rol"> & { id: number | null; password: string };

export default function Usuarios() {
  const [lista, recargar] = useDatos(api.usuarios, []);
  const [roles] = useDatos<Rol[]>(api.roles, []);
  const [sel, setSel] = useState<Datos | null>(null);
  const accion = useAccion();
  return (
    <>
      <Cabecera titulo="Usuarios"><button className="btn-p" disabled={!roles} onClick={() => setSel({ id: null, usuario: "", nombre: "", rolId: roles?.find((r) => r.nombre === "Consulta")?.id ?? roles![0].id, activo: true, password: "" })}><Plus className="w-4 h-4" />Añadir usuario</button></Cabecera>
      <div className="panel overflow-hidden"><table className="tabla">
        <thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Estado</th></tr></thead>
        <tbody>{lista?.map((u) => (
          <tr key={u.id} className="cursor-pointer" onClick={() => setSel({ ...u, password: "" })}>
            <td><button className="font-medium hover:underline">{u.usuario}</button></td><td>{u.nombre}</td><td>{u.rol}</td><td>{u.activo ? <Chip color="verde">Activo</Chip> : <Chip color="gris">Inactivo</Chip>}</td>
          </tr>))}</tbody>
      </table></div>
      {sel && roles && (
        <Modal titulo={sel.id ? "Editar usuario" : "Añadir usuario"} onCerrar={() => setSel(null)} ancho="max-w-md">
          <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await accion(() => invoke("guardar_usuario", { datos: sel }), "Usuario guardado.")) { setSel(null); recargar(); } }}>
            <Campo label="Usuario"><input className="campo" required autoFocus value={sel.usuario} onChange={(e) => setSel({ ...sel, usuario: e.target.value })} /></Campo>
            <Campo label="Nombre y apellidos"><input className="campo" required value={sel.nombre} onChange={(e) => setSel({ ...sel, nombre: e.target.value })} /></Campo>
            <Campo label="Rol"><select className="campo" value={sel.rolId} onChange={(e) => setSel({ ...sel, rolId: Number(e.target.value) })}>{roles.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select></Campo>
            <Campo label={sel.id ? "Contraseña nueva (vacía para no cambiarla)" : "Contraseña provisional"}><input type="password" autoComplete="new-password" className="campo" required={!sel.id} minLength={8} value={sel.password} onChange={(e) => setSel({ ...sel, password: e.target.value })} /></Campo>
            <p className="text-xs text-gray-500">Al menos 8 caracteres. El usuario tendrá que cambiarla al entrar.</p>
            <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={sel.activo} onChange={(e) => setSel({ ...sel, activo: e.target.checked })} />Activo: puede entrar en la aplicación</label>
            <div className="flex justify-end gap-2"><button type="button" className="btn-s" onClick={() => setSel(null)}>Cancelar</button><button className="btn-p">Guardar</button></div>
          </form>
        </Modal>)}
    </>
  );
}

export function CambiarContrasena({ onHecho, modal = false }: { onHecho: () => void; modal?: boolean }) {
  const [d, setD] = useState({ actual: "", nueva: "", repite: "" });
  const accion = useAccion();
  const form = (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (await accion(async () => { if (d.nueva !== d.repite) throw "Las contraseñas no coinciden."; await invoke("cambiar_mi_contrasena", { actual: d.actual, nueva: d.nueva }); }, "Contraseña cambiada.")) onHecho();
    }}>
      {([["actual", "Contraseña actual"], ["nueva", "Contraseña nueva"], ["repite", "Repite la nueva"]] as const).map(([k, t], i) => (
        <Campo key={k} label={t}><input type="password" className="campo" required autoFocus={i === 0} minLength={i ? 8 : undefined} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} /></Campo>))}
      <button className="btn-p w-full">Cambiar contraseña</button>
    </form>);
  return modal ? <Modal titulo="Cambiar mi contraseña" onCerrar={onHecho} ancho="max-w-sm">{form}</Modal> : form;
}
