// Impresión de etiquetas de libro y carnés de lector.
import { useState } from "react";
import { api, Pendientes } from "../api";
import { useToast } from "../store/toast";
import { Campo, Modal, useAccion, useDatos } from "../ui";

/** Con `libro`, solo sus ejemplares; sin él, todos los pendientes de la biblioteca. */
export function ImprimirEtiquetas({ libro = null, onCerrar }: { libro?: number | null; onCerrar: () => void }) {
  const [desde, setDesde] = useState(1);
  return (
    <Imprimir titulo="Imprimir etiquetas" contar={libro === null ? api.pendientesEtiquetas : null} uno="etiqueta" varios="etiquetas"
      imprimir={(todos) => api.imprimirEtiquetas(libro, todos, desde)} onCerrar={onCerrar}>
      <p>Usa hojas A4 de 24 etiquetas adhesivas de 70 × 37 mm. Al imprimir, elige <b>tamaño real</b> o 100 %.</p>
      <Campo label="Primera etiqueta libre de la hoja (1 a 24)" className="w-72">
        <input type="number" min={1} max={24} className="campo" value={desde} onChange={(e) => setDesde(Number(e.target.value))} />
      </Campo>
    </Imprimir>);
}

export function ImprimirCarnes({ onCerrar }: { onCerrar: () => void }) {
  return (
    <Imprimir titulo="Imprimir carnés" contar={api.pendientesCarnes} uno="carné" varios="carnés" imprimir={(todos) => api.imprimirCarnes(null, todos)} onCerrar={onCerrar}>
      <p>Salen diez por hoja A4, en tamaño tarjeta y con líneas de corte. Llevan el nombre, el número, un código de barras y un QR.</p>
    </Imprimir>);
}

function Imprimir({ titulo, contar, uno, varios, imprimir, onCerrar, children }: {
  titulo: string; contar: (() => Promise<Pendientes>) | null; uno: string; varios: string;
  imprimir: (todos: boolean) => Promise<string>; onCerrar: () => void; children: React.ReactNode;
}) {
  const [n] = useDatos<Pendientes | null>(() => (contar ? contar() : Promise.resolve(null)), []);
  const [todos, setTodos] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const { avisar } = useToast();
  const accion = useAccion();
  const cuantas = n ? (todos ? n.total : n.pendientes) : null;
  return (
    <Modal titulo={titulo} onCerrar={onCerrar} ancho="max-w-lg">
      <form className="space-y-4 text-sm" onSubmit={async (e) => {
        e.preventDefault(); setOcupado(true);
        const bien = await accion(async () => avisar(`Guardado en ${await imprimir(todos)}`));
        setOcupado(false); if (bien) onCerrar();
      }}>
        {children}
        {n && (
          <fieldset className="space-y-2">
            <label className="flex items-center gap-2"><input type="radio" name="alcance" checked={!todos} onChange={() => setTodos(false)} />Solo lo que falta por imprimir ({n.pendientes})</label>
            <label className="flex items-center gap-2"><input type="radio" name="alcance" checked={todos} onChange={() => setTodos(true)} />Todo ({n.total})</label>
          </fieldset>)}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-s" onClick={onCerrar}>Cancelar</button>
          <button className="btn-p" disabled={ocupado || cuantas === 0}>{cuantas ? `Crear PDF con ${cuantas} ${cuantas === 1 ? uno : varios}` : "Crear PDF"}</button>
        </div>
      </form>
    </Modal>);
}
