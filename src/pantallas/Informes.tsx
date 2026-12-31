import { useState } from "react";
import { api } from "../api";
import { puede } from "../store/auth";
import { useToast } from "../store/toast";
import { Cabecera, useAccion } from "../ui";

const LISTADOS = [
  { id: "libros", titulo: "Catálogo de libros", desc: "Todos los libros, con signatura y ejemplares disponibles.", permiso: "libros.ver" },
  { id: "ubicaciones", titulo: "Inventario por ubicación", desc: "Cada ejemplar en su sala, estante y balda, para repasar las estanterías.", permiso: "libros.ver" },
  { id: "activos", titulo: "Préstamos en curso", desc: "Lo que está prestado ahora, ordenado por vencimiento.", permiso: "prestamos.ver" },
  { id: "vencidos", titulo: "Préstamos vencidos", desc: "Libros que ya deberían estar devueltos.", permiso: "prestamos.ver" },
  { id: "historial", titulo: "Historial de préstamos", desc: "Todos los préstamos, también los ya devueltos.", permiso: "prestamos.ver" },
  { id: "lectores", titulo: "Lectores", desc: "Todas las fichas, activas e inactivas.", permiso: "lectores.ver" },
];

export default function Informes() {
  const [ocupado, setOcupado] = useState(false);
  const { avisar } = useToast();
  const accion = useAccion();
  const sacar = async (id: string, formato: string) => {
    setOcupado(true);
    await accion(async () => avisar(`Guardado en ${await api.exportar(id, formato)}`));
    setOcupado(false);
  };
  return (
    <>
      <Cabecera titulo="Informes" />
      <p className="text-sm text-gray-600 mb-4">Se guardan en tu carpeta Descargas y se abren solos.</p>
      <ul className="panel divide-y divide-gray-200">
        {LISTADOS.filter((l) => puede(l.permiso)).map((l) => (
          <li key={l.id} className="flex items-center gap-3 px-5 py-4">
            <div className="flex-1"><p className="font-semibold">{l.titulo}</p><p className="text-sm text-gray-500">{l.desc}</p></div>
            {[["pdf", "PDF"], ["xlsx", "Excel"], ["csv", "CSV"]].map(([f, t]) => <button key={f} aria-label={`${l.titulo} en ${t}`} className="btn-s" disabled={ocupado} onClick={() => sacar(l.id, f)}>{t}</button>)}
          </li>))}
      </ul>
    </>
  );
}
