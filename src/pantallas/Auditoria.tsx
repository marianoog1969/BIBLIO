import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { fecha } from "../api";
import { Cabecera, Campo, useDatos, Vacio } from "../ui";

interface Entrada { usuario: string; accion: string; detalle: string; fecha: string }

export default function Auditoria() {
  const [f, setF] = useState({ desde: "", hasta: "", q: "" });
  const [datos] = useDatos(() => invoke<Entrada[]>("obtener_auditoria", f), [f], 200);
  return (
    <>
      <Cabecera titulo="Auditoría" />
      <div className="flex gap-4 mb-4">
        <Campo label="Buscar" className="flex-1"><input className="campo" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Usuario, acción o detalle" /></Campo>
        <Campo label="Desde"><input type="date" className="campo" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></Campo>
        <Campo label="Hasta"><input type="date" className="campo" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></Campo>
      </div>
      <div className="panel overflow-hidden">
        {datos && (datos.length === 0 ? <Vacio>No hay registros con ese filtro.</Vacio> : (
          <table className="tabla"><thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead>
            <tbody>{datos.map((e, i) => <tr key={i}><td className="whitespace-nowrap">{fecha(e.fecha)} {e.fecha.slice(11, 16)}</td><td>{e.usuario}</td><td>{e.accion}</td><td>{e.detalle}</td></tr>)}</tbody></table>))}
        {datos?.length === 1000 && <p className="px-3 py-2 text-xs text-gray-500">Se muestran los 1000 más recientes.</p>}
      </div>
    </>
  );
}
