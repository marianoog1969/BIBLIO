import { useEffect, useState } from "react";
import { IdCard, Plus, Search } from "lucide-react";
import { api, fecha, Lector, LECTOR_VACIO, Pagina, Prestamo } from "../api";
import { Lectura } from "../App";
import { useToast } from "../store/toast";
import { ImprimirCarnes, rolloDe } from "./Imprimir";
import { puede } from "../store/auth";
import { useConfirm } from "../store/confirm";
import { Buscador, Campo, Chip, Modal, Recorte, useAccion, useDatos, Vacio } from "../ui";

export default function Lectores({ lectura }: { lectura: Lectura | null }) {
  const [q, setQ] = useState("");
  const [todos, setTodos] = useState(false);
  const [datos, recargar] = useDatos(() => api.lectores(q, !todos), [q, todos], 200);
  const [sel, setSel] = useState<Lector | null>(null);
  const [carnes, setCarnes] = useState(false);
  const accion = useAccion();
  // Carné leído: abre la ficha.
  useEffect(() => { if (lectura) accion(async () => { const l = await api.lectorPorNumero(lectura.codigo); if (l) setSel(l); }); }, [lectura]); // eslint-disable-line
  return (
    <>
      <h1 className="sr-only">Lectores</h1>
      <div className="flex gap-3.5 mb-5">
        <Buscador icono={Search} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca un lector o lee su carné" aria-label="Buscar lectores"
          onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) accion(async () => { const l = await api.lectorPorNumero(q); if (l) { setSel(l); setQ(""); } }); }} />
        {puede("lectores.editar") && <button className="btn-g" onClick={() => setSel(LECTOR_VACIO)}><Plus className="w-5 h-5" />Añadir lector</button>}
      </div>
      <div className="flex items-center gap-2 mb-3">
        {([[false, "Activos"], [true, "Todos"]] as const).map(([v, t]) => <button key={t} className="chip" aria-pressed={todos === v} onClick={() => setTodos(v)}>{t}{todos === v && datos && <span className="opacity-70">{datos.total}</span>}</button>)}
        {puede("lectores.editar") && <button className="chip ml-auto" onClick={() => setCarnes(true)}><IdCard className="w-4 h-4" />Carnés</button>}
      </div>
      <div>
        {datos && (datos.total === 0 ? <Vacio>{q ? "Ningún lector coincide con la búsqueda." : "Todavía no hay lectores."}</Vacio> : (
          <table className="tabla">
            <thead><tr><th>Lector</th><th>Número</th><th>Documento</th><th>Teléfono</th><th>Préstamos</th></tr></thead>
            <tbody>{datos.filas.map((l) => (
              <tr key={l.id} className="cursor-pointer" onClick={() => setSel(l)}>
                <td><button className="font-semibold hover:underline text-left">{l.apellidos ? `${l.apellidos}, ${l.nombre}` : l.nombre}</button> {!l.activo && <Chip color="gris">Inactivo</Chip>}</td>
                <td className="tabular-nums">{l.numero}</td><td>{l.documento}</td><td>{l.telefono}</td>
                <td>{l.prestados} {l.vencidos > 0 && <Chip color="rojo">{l.vencidos} {l.vencidos === 1 ? "vencido" : "vencidos"}</Chip>}</td>
              </tr>))}</tbody>
          </table>))}
        {datos && <Recorte mostradas={datos.filas.length} total={datos.total} />}
      </div>
      {carnes && <ImprimirCarnes onCerrar={() => setCarnes(false)} />}
      {sel && <FichaLector lector={sel} onCerrar={() => { setSel(null); recargar(); }} />}
    </>
  );
}

function FichaLector({ lector, onCerrar }: { lector: Lector; onCerrar: () => void }) {
  const [l, setL] = useState(lector);
  const [prest] = useDatos<Pagina<Prestamo>>(() => (l.id && puede("prestamos.ver") ? api.prestamos("historial", "", l.id) : Promise.resolve({ filas: [], total: 0 })), []);
  const { confirmar } = useConfirm();
  const accion = useAccion();
  const { avisar } = useToast();
  const editar = puede("lectores.editar");
  const campo = (k: "numero" | "nombre" | "apellidos" | "documento" | "telefono" | "email", label: string, extra = {}) => (
    <Campo label={label}><input className="campo" value={l[k]} disabled={!editar} onChange={(e) => setL({ ...l, [k]: e.target.value })} {...extra} /></Campo>);
  return (
    <Modal titulo={l.id ? "Ficha del lector" : "Añadir lector"} onCerrar={onCerrar}>
      <form className="grid grid-cols-2 gap-4" onSubmit={async (e) => { e.preventDefault(); if (await accion(() => api.guardarLector(l), l.id ? "Cambios guardados." : "Lector añadido.")) onCerrar(); }}>
        {campo("nombre", "Nombre", { required: true, autoFocus: !l.id })}
        {campo("apellidos", "Apellidos")}
        {campo("numero", "Número de lector", { placeholder: "Se asigna solo si lo dejas vacío" })}
        {campo("documento", "DNI, NIE u otro documento (opcional)")}
        {campo("telefono", "Teléfono")}
        {campo("email", "Correo electrónico", { type: "email" })}
        <Campo label="Notas" className="col-span-2"><textarea className="campo" rows={2} disabled={!editar} value={l.notas} onChange={(e) => setL({ ...l, notas: e.target.value })} /></Campo>
        <label className="col-span-2 text-sm flex items-center gap-2"><input type="checkbox" disabled={!editar} checked={l.activo} onChange={(e) => setL({ ...l, activo: e.target.checked })} />Activo: puede llevarse libros</label>
        <div className="col-span-2 flex justify-end gap-2">
          {l.id && puede("lectores.eliminar") && <button type="button" className="btn-s mr-auto text-red-700" onClick={async () => {
            if (await confirmar(`¿Eliminar la ficha de ${l.nombre} ${l.apellidos}? No se puede deshacer.`) && await accion(() => api.eliminarLector(l.id!), "Lector eliminado.")) onCerrar();
          }}>Eliminar</button>}
          {l.id && editar && <button type="button" className="btn-s" onClick={() => accion(async () => avisar(`Guardado en ${await api.imprimirCarnes(l.id, false, rolloDe("carnes"))}`))}>Imprimir carné</button>}
          <button type="button" className="btn-s" onClick={onCerrar}>{editar ? "Cancelar" : "Cerrar"}</button>
          {editar && <button className="btn-p">Guardar</button>}
        </div>
      </form>
      {prest && prest.total > 0 && <>
        <h3 className="font-bold mt-6 mb-2">Préstamos ({prest.total})</h3>
        <div className="panel max-h-60 overflow-y-auto"><table className="tabla">
          <thead><tr><th>Libro</th><th>Prestado</th><th>Vence</th><th>Devuelto</th></tr></thead>
          <tbody>{prest.filas.map((p) => <tr key={p.id}><td>{p.titulo}</td><td>{fecha(p.fecha)}</td><td>{p.vencido ? <Chip color="rojo">{fecha(p.vence)}</Chip> : fecha(p.vence)}</td><td>{fecha(p.devuelto)}</td></tr>)}</tbody>
        </table></div>
      </>}
    </Modal>
  );
}
