import { useState } from "react";
import { Search } from "lucide-react";
import { api, fecha, Prestamo } from "../api";
import { puede } from "../store/auth";
import { Buscador, Chip, Recorte, useAccion, useDatos, Vacio } from "../ui";

const FILTROS = [["activos", "En curso"], ["vencidos", "Vencidos"], ["historial", "Historial"]];

export default function Prestamos() {
  const gestionar = puede("prestamos.gestionar");
  const [filtro, setFiltro] = useState("activos");
  const [q, setQ] = useState("");
  const [datos, recargar] = useDatos(() => api.prestamos(filtro, q), [filtro, q], 200);
  const accion = useAccion();
  const devolver = (p: Prestamo) => accion(() => api.devolver(p.id), `«${p.titulo}» devuelto por ${p.lector}.${p.ubicacion ? ` Colócalo en ${p.ubicacion}.` : ""}`).then(recargar);
  return (
    <>
      <h1 className="sr-only">Préstamos</h1>
      <div className="flex mb-5"><Buscador icono={Search} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca por libro o lector" aria-label="Buscar préstamos" /></div>
      <div className="flex gap-2 mb-3">
        {FILTROS.map(([k, t]) => <button key={k} className="chip" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{t}{filtro === k && datos && <span className="opacity-70">{datos.total}</span>}</button>)}
      </div>
      {datos && (datos.total === 0 ? <Vacio>{q ? "Ningún préstamo coincide con la búsqueda." : "No hay préstamos en esta lista."}</Vacio> : (
        <div className="overflow-x-auto"><table className="tabla">
          <thead><tr><th>Libro</th><th>Lector</th><th>Prestado</th><th>Vence</th>{filtro === "historial" ? <th>Devuelto</th> : gestionar && <th></th>}</tr></thead>
          <tbody>{datos.filas.map((p) => (
            <tr key={p.id}>
              <td><span className="font-semibold">{p.titulo}</span> <span className="block text-gray-500">{p.codigo}</span></td>
              <td>{p.lector} <span className="block text-gray-500">{p.numero}</span></td>
              <td>{fecha(p.fecha)}</td>
              <td>{p.vencido ? <Chip color="rojo">{fecha(p.vence)}</Chip> : fecha(p.vence)}{p.renovaciones > 0 && <span className="block text-gray-500">{p.renovaciones === 1 ? "1 renovación" : `${p.renovaciones} renovaciones`}</span>}</td>
              {filtro === "historial" ? <td>{fecha(p.devuelto)}</td> : gestionar && (
                <td><div className="flex gap-2 justify-end">
                  <button className="btn-m" onClick={() => accion(() => api.renovar(p.id), `«${p.titulo}» renovado.`).then(recargar)}>Renovar</button>
                  <button className="btn-m" onClick={() => devolver(p)}>Devolver</button>
                </div></td>)}
            </tr>))}</tbody>
        </table></div>))}
      {datos && <Recorte mostradas={datos.filas.length} total={datos.total} />}
    </>
  );
}
